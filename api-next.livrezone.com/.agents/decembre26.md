# Décembre 2026 — Documentation complète du commit `1770ef7`

**Dépôt :** `github.com:livrezone-ops/livrezone-next-monorepo.git`  
**Plage poussée :** `ab9173b..1770ef7` (`main -> main`)  
**Volume :** **198 fichiers modifiés/ajoutés** (`25 027 insertions(+)`, `1 256 deletions(-)`)  
**Tests backend :** `OK (148 tests, 594 assertions)` — `0` erreur, `0` échec  
**Date de synthèse :** 24/12/2026  

---

## 1. Architecture globale après le push

```mermaid
flowchart LR
    User["Navigateur / Mobile"] --> CF["Cloudflare Edge (WAF, Bot Fight, Geo MA, Cache 1 mois)"]
    CF --> Caddy["Caddy + Coraza WAF (cloudflare_only)"]
    Caddy --> Next["Next.js 16.3 (livrezone-next :3000) + Chromium / PDF.js"]
    Caddy --> API["Laravel 13 / PHP 8.5 (api-next.livrezone.com)"]
    Next --> API
    API --> DB["MariaDB (nextlivrezonebd)"]
    API --> Meili["Meilisearch (index books)"]
    API --> Scraper["book-scraper (Python FastAPI :8000)"]
    API --> Storage["Disque public (/storage/covers/users/*) + SSD4server (/book-cover-proxy)"]
    API --> CFAPI["API Cloudflare (GraphQL Stats + purge_cache)"]
    API --> Umami["Umami Analytics API"]
    WA["Evolution API (WhatsApp)"] -->|X-Webhook-Secret| API
```

---

## 2. Upload multi-images des annonces (jusqu'à 10 photos)

### Objectif
Permettre aux vendeurs d'ajouter plusieurs photos par annonce selon leur formule d'abonnement tout en évitant les erreurs `HTTP 413`, la lenteur d'upload mobile et les fichiers orphelins sur disque.

### Architecture & flux complet

```mermaid
sequenceDiagram
    participant Client as Navigateur (ListingForm.tsx)
    participant Comp as image-compression.ts
    participant API as ListingManagerController / ListingUpsertRequest
    participant Svc as ListingImageService + ImageUploadService
    participant Disk as Storage public (covers/users/*)
    participant DB as MariaDB (listings + listing_images)

    Client->>Comp: Sélection photos (JPEG/PNG/WebP, 3-4 Mo)
    Comp-->>Client: Redimensionnement max 1200 px, WebP q=0.82 (~150-250 Ko, skip si < 350 Ko)
    Client->>API: POST multipart (cover_image, gallery_images[], remove_image_ids[])
    API->>Svc: maxImagesFor() + assertWithinQuota() (AVANT écriture disque)
    Svc->>Disk: Supprime images dans remove_image_ids (via Eloquent deleting)
    Svc->>DB: Promeut 1re image galerie si cover_path vide
    Svc->>Disk: Enregistre nouvelles images (covers/users/<random20>.webp)
    Svc->>DB: Renumérote sort_order (0, 1, 2...)
```

### Fichiers clés & responsabilités
| Couche | Fichier | Rôle / Transformation |
|---|---|---|
| **Migration** | `database/migrations/2026_12_23_000500_create_listing_images_table.php` | Table `listing_images` : `id`, `listing_id` (`cascadeOnDelete`), `path` (`varchar(255)`), `sort_order` (`unsignedTinyInteger`), index composite `(listing_id, sort_order)`. |
| **Modèle** | `app/Models/ListingImage.php` | Relation `belongsTo(Listing)`, accesseur `url` (`asset('storage/'.$path)`), hook `deleting` supprimant le fichier physique **uniquement** si `Listing::isUserUploadedCover($image->path)`. |
| **Quotas** | `app/Services/SubscriptionService.php` | Constante `MAX_LISTING_IMAGES` : **`free` = 2**, **`pro` = 5**, **`premium` = 10** (admin assimilé à `premium`). Méthode `getMaxListingImages(?Profile, ?User)`. |
| **Validation** | `app/Http/Requests/Api/ListingUpsertRequest.php` | Ajoute `gallery_images` (`max:10`), `gallery_images.*` (`image|mimes:jpeg,png,jpg,webp|max:4096`), `remove_image_ids[]`, `remove_cover`. |
| **Service métier** | `app/Services/ListingImageService.php` | `maxImagesFor()`, `countKeptImages()`, `assertWithinQuota()` (bloque avant toute écriture disque/DB ; ne bloque jamais une édition sans ajout de photo même après rétrogradation), `moveCoverToGallery()` (déplace une photo vendeur vers `sort_order = 0` si remplacée par la couverture catalogue), `syncImages()` (suppression Eloquent, promotion auto en `cover_path` si vide, renumérotation `sort_order`), `cloneForRepublish()` (copie physique vers un nouveau nom aléatoire pour éviter tout partage de fichier entre annonces). |
| **Upload / Stockage** | `app/Services/ImageUploadService.php` | Compression/stockage serveur dans `covers/users/<Str::random(20)>.webp` (+78 lignes), téléchargement depuis URL (`storeCoverFromUrl`). |
| **Nettoyage** | `app/Console/Commands/CleanupOrphanCovers.php` + `routes/console.php` | Commande `covers:cleanup-orphans` (`--dry-run`, `--min-age-hours=24`) planifiée quotidiennement à **`04:00`**. Supprime uniquement les fichiers orphelins absents de `listings`, `listing_images` et `orders` et modifiés depuis > 24 h. |
| **Compression front** | `next.livrezone.com/frontend/lib/image-compression.ts` | Utilise `createImageBitmap({ imageOrientation: "from-image" })` (repli `<img>`), redimensionne à `1200 px` max, encode en WebP `quality: 0.82` (repli JPEG), ignore si fichier déjà `< 350 Ko`. |
| **UI front** | `components/ListingForm.tsx` (+1 280/-202 lignes), `components/ListingDetailsCard.tsx` (+289 lignes) | Gestion multi-photos dans le formulaire (aperçu, suppression, quota selon plan) et galerie multi-images sur la fiche annonce. |

---

## 3. Microservice Python `book-scraper`, Scan Multi-ISBN & Admin Catalogue

### Objectif
Enrichir et corriger le catalogue `books` (700k+ fiches), automatiser l'identification multi-ISBN depuis une photo (100 % local sans IA) et permettre la publication groupée d'annonces.

### Microservice `book-scraper/` (Docker FastAPI)
- Connecté au réseau Docker rootless `livrezone_www` (`http://book-scraper:8000`, appelé par `php-fpm-8.5`).
- Sécurisé par en-tête `X-Scraper-Token` (`verify_internal_token`).
- **Endpoints (`book-scraper/app/main.py`)** :
  - `GET /health`
  - `GET /sources`
  - `POST /lookup` — agrégation multi-sources
  - `POST /covers` — recherche de couvertures haute qualité
  - `POST /classify` — classification automatique (catégorie, langue, niveau, matière)
  - `POST /extract-isbn` — extraction barcode / OCR depuis une photo (`UploadFile`)
- **Sources intégrées (`book-scraper/app/sources/`)** : `bnf_sru.py`, `sudoc_abes.py`, `loc_sru.py`, `open_library.py`, `google_books.py`, `apple_books.py`, `amazon_covers.py`, `custom_http.py`.
- **Fichiers infra** : `Dockerfile`, `docker-compose.yml`, `requirements.txt`, `.env.example` (`.env` exclu par `.gitignore`).

### Intégration Laravel & Frontend
- **Services Laravel** :
  - `BookScraperClientService.php` (client HTTP interne + `health()`).
  - `BookScraperSettingsService.php` (paramétrage dynamique des sources depuis l'admin).
  - `AdminBookService.php` + `AdminBookController.php` (CRUD catalogue, recherche, lookup, classification, rattachement des annonces orphelines par ISBN).
  - `BookCoverService.php` (inspection dimensions/MIME, remplacement upload/URL jusqu'à 1200 px WebP `q=88`, suppression anciennes variantes `.jpg/.jpeg/.png`, régénération miniatures `160`/`320` et purge Cloudflare automatique).
  - `IsbnScanService.php` (scan jusqu'à `20` ISBN par photo via `book-scraper`, recherche exacte locale + matches flous `MAX_FUZZY_MATCHES = 5`).
  - `ListingBulkPublishService.php` (`POST /api/listings/bulk` : publication d'un lot d'annonces issues du scan multi-ISBN avec isolation des erreurs élément par élément et respect du quota d'annonces gratuites).
- **Routes ajoutées (`routes/api.php`)** :
  - Utilisateurs connectés : `POST /api/books/external-lookup`, `POST /api/books/scan-isbn`, `POST /api/listings/bulk`.
  - Admin : `GET/POST /api/admin/books`, `GET/POST /api/admin/books/scraper/settings`, `POST /api/admin/books/{lookup,classify}`, `GET/POST /api/admin/books/{book}`, `POST /api/admin/books/{book}/{covers,cover,attach-listings}` *(convention WAF : `POST` pour les mutations)*.
- **Frontend** : `app/admin/books/page.tsx`, `components/admin/AdminBooksClient.tsx`, `components/admin/AdminBookScraperSettings.tsx`, `lib/admin-books-api.ts`.

---

## 4. Ebooks gratuits (libres de droit)

### Objectif
Proposer un catalogue public d'ebooks PDF libres de droit gérable depuis l'administration (scan de dossier, upload, prévisualisation PDF, extraction de couverture).

### Architecture & fichiers
- **Migration** : `2026_12_16_000001_create_ebooks_table.php` — table `ebooks` (`slug`, `title`, `author`, `description`, `category_code`, `language`, `license`, `file_path`, `file_name`, `file_size`, `file_hash`, `page_count`, `cover_path`, `downloads_count`, `is_published`, `published_at`).
- **Backend** : `app/Models/Ebook.php`, `app/Services/EbookService.php` (validation stricte du chemin dans `storage/app/ebooks`, licence par défaut `Domaine public — Libre de droit`, encodage couverture WebP), `app/Http/Controllers/Api/EbookController.php`, `app/Http/Controllers/Api/AdminEbookController.php`.
- **Routes API** :
  - Public : `GET /api/ebooks`, `GET /api/ebooks/{slug}`, `GET /api/ebooks/{slug}/download`.
  - Admin : `GET /api/admin/ebooks`, `POST /api/admin/ebooks/{scan,upload}`, `GET /api/admin/ebooks/{ebook}/pdf`, `POST /api/admin/ebooks/{ebook}`, `POST /api/admin/ebooks/{ebook}/{cover,delete}`.
- **Frontend** : `app/ebooks/page.tsx`, `app/ebooks/[slug]/page.tsx`, `app/admin/ebooks/page.tsx`, `components/admin/AdminEbooksClient.tsx`, `lib/ebooks-api.ts`, `lib/pdf-cover-extractor.ts` + assets locaux `public/vendor/pdfjs/{loader,pdf.min,pdf.worker.min}.mjs`.

---

## 5. Studio Marketing, Partage Social, QR Codes & Rendu OG Chromium

### Objectif
Générer des visuels HD prêts à poster (stories, posts, carrousels ZIP) avec typographie arabe/latine fidèle et liens de partage courts protégés.

### Architecture & fichiers
- **Templates isomorphes** : `lib/social-mockups.ts` (formats `story` | `post`, 9 templates : `selection-5`, `top-3-podium`, `grille-4`, `duo-livres`, `livre-star`, `collection-flash`, `story-realiste`, `main-librairie`, `ebook-gratuit` ; 100 % SVG inline sans emojis bruts).
- **Rendu serveur Chromium** : `lib/social-mockups-server.ts`, `app/api/admin/marketing/render/route.ts`, `app/api/admin/marketing/render-carousel/route.ts` (export ZIP carrousel, validé par `zod` et protégé par `getAdminUser()`).
- **Partage social & cache OG** : `app/api/og/share/route.ts` (cache mémoire LRU 40 entrées + disque `OG_CACHE_DIR` + `Cache-Control: public, max-age=86400, stale-while-revalidate=604800, immutable`), `app/partage/page.tsx`, `components/ShareRedirectClient.tsx`, `lib/share-token.ts` (encodage compact protégé contre les open-redirects).
- **Utilitaires autonomes sans dépendance** : `lib/qr-svg.ts` (QR Code SVG ISO 18004 mode Byte ECC Low v1..8), `lib/noto-fonts.ts`, polices `public/fonts/NotoSansArabic-{Regular,SemiBold,Bold,ExtraBold}.ttf`, `app/fonts/noto-{kufi-arabic,sans}-*.woff2`, fonds/mains `public/marketing/*`.
- **Amélioration Dockerfile (`next.livrezone.com/frontend/Dockerfile`)** :
  - Ajout de `font-noto-arabic` avec `chromium` (placé avant les `COPY --from=builder` pour préserver le cache Docker).
  - Pré-création de `/app/.next/cache/images` et `/app/.next/cache/fetch-cache` avec `chown -R node:node /app/.next/cache` pour corriger l'erreur `EACCES` sous `USER node`.

---

## 6. Bot WhatsApp (Evolution API)

### Objectif
Répondre automatiquement et de manière humanisée aux messages WhatsApp entrants référençant une annonce (`r-123`, ex. depuis une pub Facebook/Instagram).

### Fichiers & fonctionnement
- **Route** : `POST /api/whatsapp/webhook` → `WhatsAppWebhookController::handle()` (vérification obligatoire de l'en-tête `X-Webhook-Secret` via `hash_equals`).
- **Service** : `app/Services/WhatsAppBotService.php` (+ refacto `WhatsAppNotificationService.php`, +71 lignes) :
  - Regex `/\br-(\d+)\b/i` pour extraire la référence annonce.
  - Limitation de débit : `10` réponses/min (`RateLimiter`).
  - Déduplication : TTL `24 h`.
  - Délais humanisés : lecture `1000–1600 ms`, frappe `1500–3500 ms`, inter-message `350–800 ms`.
- **Variables `.env.example`** : `WHATSAPP_BOT_ENABLED=true`, `WHATSAPP_WEBHOOK_SECRET=`.
- **Tests** : `tests/Feature/WhatsAppWebhookBotTest.php` (`10` tests couvrant secret invalide, `external_ad_reply`, résolution `@lid`, références inexistantes/supprimées, insensibilité à la casse).

---

## 7. Authentification Mobile (Sanctum Bearer Token)

- **Contrôleur** : `app/Http/Controllers/Api/Auth/MobileAuthController.php`.
- **Routes** :
  - `POST /api/mobile/auth/login` (`throttle:auth`)
  - `GET /api/mobile/auth/google/redirect`
  - `POST /api/mobile/auth/logout` (`auth:sanctum`)
- **Objectif** : fournir une authentification par jeton Bearer pour l'application mobile/admin Android totalement indépendante des cookies de session navigateur.

---

## 8. Parrainage (solde dépensable & paliers Premium) & Coupons nominatifs

### Transformations métier majeures
- **Passage du modèle « attribution automatique » au modèle « solde dépensable & échange explicite »** :
  - `ReferralRewardService::evaluate()` vérifie les paliers éligibles et envoie la notification `ReferralRewardEligible` une seule fois par palier (sans créer de grant automatiquement).
  - `ReferralRewardService::redeem()` (`POST /api/referral/rewards/{reward}/redeem`, `throttle:15,1`, `201 Created`) exécute l'échange sous verrou pessimiste (`lockForUpdate`), déduit `referral_signups_spent`, respecte le cap mensuel sur les paliers `threshold_value > 1`, et convertit les `pro_days` en coupon équivalent pour un parrain déjà `premium`.
  - `cancelGrant()` recrédite le solde `signups_spent` si le coupon n'a pas encore servi.
- **Anti-adblock** : ajout de l'alias `POST /api/referral/visit` (en plus de `/api/referral/track`) et `lib/referral-storage.ts` (TTL 30 j aligné sur le cookie).
- **Coupons restreints & nominatifs (`discount_codes`)** :
  - `period` (`monthly` | `yearly` | `null`)
  - `subscription_type` (`pro` | `premium` | `null`)
  - `user_id` (`nullable`, `constrained('users')->cascadeOnDelete()` — évite qu'un coupon privé redevienne public lors de la suppression du compte propriétaire).
- **Nouveaux paliers / périodes** : ajout de `'semiannual'` dans `payments.period` et `'premium_days'` dans `referral_rewards.reward_type`.
- **Compatibilité tests SQLite** : dans `2026_12_22_235500_update_referral_and_payments_for_premium_ladder.php`, branche `DB::connection()->getDriverName() === 'sqlite'` via `Schema::table(...)->change()` dans `up()` et `down()` (supprime les anciennes contraintes `CHECK` ENUM SQLite tout en gardant les `ALTER TABLE ... MODIFY COLUMN` sur MariaDB/MySQL).

---

## 9. Prix entiers MAD, Recherche ISBN / Meilisearch & Chat épinglé

### Prix entiers MAD
- **Migration** : `2026_12_09_211500_enforce_integer_prices_on_listings_table.php` — arrondit `price`, `discount_price`, `pack_price`, `pack_discount_price`, garantit `discount_price < price` et convertit en entiers non signés (avec garde `sqlite`).
- **Frontend** : `next.livrezone.com/frontend/lib/price.ts` (`toNumericPrice`, `toIntPrice`, `hasValidDiscount`, `effectivePrice`).
- **Validation** : `ListingUpsertRequest` exige `integer|min:0` (`lt:price` pour `discount_price`).
- **Tests** : `tests/Feature/ListingIntegerPriceTest.php` (`3` tests).

### Normalisation ISBN / EAN-13 & Meilisearch
- **Support** : `app/Support/Isbn.php` (`normalizeTo13`, `resolveSearchQuery`, `compact`).
- **Validation annonces** : `ListingUpsertRequest` accepte désormais tout code EAN-13 (`^\d{13}$`, `requirePrefix978Or979: false`).
- **Meilisearch** : `ConfigureBookSearch.php` (`books:configure-search`) configure désormais `searchableAttributes` (exclut `cover_url`, `id`, `authors_list`, IDs de filtres) et `typoTolerance` pour des recherches ISBN exactes sans faux positifs.
- **Correction d'ordre de route (`routes/api.php`)** : `/books/search` déplacé **avant** `/books/{idOrIsbn}` (sinon masqué par le catch-all).
- **Tests** : `BookAutocompleteServiceTest.php` (`5` tests), `CatalogueRateLimitTest.php` (`4` tests), `IsbnTest.php` aligné EAN-13.

### Chat épinglé
- **Migration** : `2026_12_22_204600_add_is_pinned_to_chat_threads_table.php` — colonnes `is_pinned_user_one` et `is_pinned_user_two` indépendantes par participant, synchronisées web/mobile.
- **Route** : `POST /api/chat/threads/{thread}/pin` (`ChatController::togglePin`).

---

## 10. Statistiques Admin & Sécurité Cloudflare / Cache 1 mois

### Dashboard Stats (`admin/stats`)
- `app/Services/AdminStatsService.php` (fuseau `Africa/Casablanca`, agrégation MariaDB + API Umami auto-hébergée via `Http::pool()` + cache).
- `app/Http/Controllers/Api/AdminStatsController.php` (`GET /api/admin/stats`).
- Frontend : `app/admin/stats/page.tsx`, `components/admin/AdminStatsClient.tsx`.

### Dashboard Sécurité (`admin/securite`)
- `app/Services/AdminSecurityService.php` (API GraphQL Cloudflare plan Free, périodes `1 / 7 / 14 / 30` j, cache 60 s).
- `app/Http/Controllers/Api/AdminSecurityController.php` (`GET /api/admin/security`, `GET /api/admin/security/export`).
- Frontend : `app/admin/securite/page.tsx`, `components/admin/AdminSecurityClient.tsx`, entrée dans `AdminShell.tsx`.

### Cache 1 mois (`2592000` s), `/book-cover-proxy` stateless & Purge auto
- **`public/.htaccess`** : `<IfModule mod_headers.c>` pose `Header set Cache-Control "public, max-age=2592000"` sur `\.(webp|jpe?g|png|gif|svg|ico|avif)$` (photos d'annonces `/storage/covers/*` passées de `BYPASS` à `cf-cache-status: HIT`).
- **`routes/web.php`** : `Cache-Control: public, max-age=2592000` + `->withoutMiddleware([EncryptCookies, AddQueuedCookiesToResponse, StartSession, ShareErrorsFromSession, PreventRequestForgery])` sur `covers.show` (`/book-cover-proxy/{path}`) → **zéro `set-cookie`**, `cf-cache-status: HIT`.
- **`config/services.php`** : `'cloudflare' => ['zone_id', 'api_token', 'purge_token']`.
- **`app/Services/CloudflareCacheService.php`** : purge ciblée `POST .../zones/{zone_id}/purge_cache` par lots de 30 URLs (original + miniatures `160` et `320` + anciennes extensions supprimées), utilise `Listing::isUserUploadedCover()` (compatible PHP 8.5 sans warning de dépréciation), non bloquant en cas d'erreur réseau/API.
- **`app/Services/BookCoverService.php`** : injecte `CloudflareCacheService` et appelle `purgeBookCovers($purgedPaths)` dans `storeCatalogCover()`.
- **Vérifications** : `CloudflareCacheServiceTest` (`3` tests, `Http::fake()`), test réel sur `9780634087400.webp` (`HIT → MISS → HIT`).
- **Rappel infra (hors repo)** : Caddy (`trusted_proxies` Cloudflare, `(cloudflare_only)` sur 13 domaines), exemption Coraza `id:900003` (`ARGS:publisher`), logrotate `/etc/logrotate.d/caddy-coraza`, watchdog `--resolve 127.0.0.1`, 5 Custom Rules + 4 Cache Rules + Bot Fight Mode Cloudflare, `ANTI_SCRAPING_MAX_REQUESTS=30` et garde `/books/null` (`-87 %` trafic bots sur `livrezone.com`).

---

## 11. Récapitulatif des 8 migrations poussées

| Migration | Table(s) | Changement principal |
|---|---|---|
| `2026_12_09_211500_enforce_integer_prices_on_listings_table.php` | `listings` | Arrondi et conversion des prix en entiers non signés (garde `sqlite`). |
| `2026_12_16_000001_create_ebooks_table.php` | `ebooks` | Création du catalogue d'ebooks PDF libres de droit. |
| `2026_12_22_204600_add_is_pinned_to_chat_threads_table.php` | `chat_threads` | Colonnes `is_pinned_user_one` et `is_pinned_user_two`. |
| `2026_12_22_233000_add_period_to_discount_codes_table.php` | `discount_codes` | Colonne `period` (`monthly` / `yearly` / `null`). |
| `2026_12_22_235500_update_referral_and_payments_for_premium_ladder.php` | `payments`, `referral_rewards`, `discount_codes` | `semiannual`, `premium_days`, `subscription_type` + branche SQLite `up()`/`down()`. |
| `2026_12_23_000500_create_listing_images_table.php` | `listing_images` | Table galerie multi-images (`listing_id`, `path`, `sort_order`). |
| `2026_12_23_001000_add_spendable_balance_to_referrals.php` | `profiles`, `referral_reward_grants` | Colonnes `referral_signups_spent` et `signups_spent`. |
| `2026_12_23_001500_add_user_id_to_discount_codes_table.php` | `discount_codes` | Colonne nominative `user_id` (`cascadeOnDelete`). |

---

## 12. Contrôles qualité, exclusions & commandes utiles

- **Exclusions Git respectées** : `.env`, `.env.bak*`, `book-scraper/.env`, et les 26 entrées `.agents/backups-20261209/`, `.agents/backups-20261209-prices/`, `.agents/caddy-backups/*`.
- **Scan secrets avant push** : propre (uniquement clés vides ou placeholders dans `.env.example`).
- **Tests PHPUnit complets (`Unit` + `Feature`)** : **`OK (148 tests, 594 assertions)`** (`0` erreur, `0` échec), incluant `CloudflareCacheServiceTest`, `ThumbnailServiceTest`, `BookAutocompleteServiceTest`, `CatalogueRateLimitTest`, `ListingIntegerPriceTest`, `WhatsAppWebhookBotTest`, `IsbnTest` et `ReferralTest`.

```bash
# Suite de tests backend complète (SQLite :memory:)
sudo DOCKER_HOST=unix:///run/user/1001/docker.sock docker exec php-fpm-8.5 \
  php /var/www/html/api-next.livrezone.com/vendor/bin/phpunit \
  -c /var/www/html/api-next.livrezone.com/phpunit.xml

# Simuler le nettoyage des images orphelines
sudo DOCKER_HOST=unix:///run/user/1001/docker.sock docker exec php-fpm-8.5 \
  php /var/www/html/api-next.livrezone.com/artisan covers:cleanup-orphans --dry-run

# Vider les caches Laravel
sudo DOCKER_HOST=unix:///run/user/1001/docker.sock docker exec php-fpm-8.5 \
  php /var/www/html/api-next.livrezone.com/artisan optimize:clear
```
