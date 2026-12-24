import type { Metadata } from "next";
import Link from "next/link";
import InfoPage from "@/components/InfoPage";
import { ShieldCheck, Database, Camera, Bell, Lock, Trash2, Mail } from "lucide-react";

export const metadata: Metadata = {
  title: "Politique de confidentialité | LivreZone",
  description:
    "Politique de confidentialité de la plateforme web LivreZone et de l'application mobile Android LivreZone : données collectées, permissions, sécurité et suppression de compte.",
};

export default function ConfidentialitePage() {
  return (
    <InfoPage
      title="Politique de confidentialité"
      badge="Dernière mise à jour : Décembre 2026"
      description="La présente politique explique comment LivreZone (site livrezone.com et application Android com.livrezone.mobile) collecte, utilise et protège vos données personnelles conformément à la loi marocaine n° 09-08."
    >
      <section className="space-y-3">
        <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2 border-b border-gray-100 pb-2">
          <ShieldCheck className="w-5 h-5 text-violet-700 shrink-0" />
          1. Responsable du traitement
        </h2>
        <p className="text-sm text-gray-600 leading-relaxed">
          La plateforme <strong className="text-gray-900">LivreZone</strong> (site web{" "}
          <strong className="text-gray-900">livrezone.com</strong> et application mobile{" "}
          <strong className="text-gray-900">LivreZone</strong>) est éditée par l&apos;équipe LivreZone. Pour toute question relative à vos données personnelles, vous pouvez nous contacter à l&apos;adresse{" "}
          <a href="mailto:contact@livrezone.com" className="text-violet-700 font-semibold hover:underline">
            contact@livrezone.com
          </a>{" "}
          ou par téléphone au <strong className="text-gray-900">+212 7 11 21 41 31</strong>.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2 border-b border-gray-100 pb-2">
          <Database className="w-5 h-5 text-violet-700 shrink-0" />
          2. Données collectées et finalités
        </h2>
        <ul className="list-disc list-inside space-y-2 text-sm text-gray-600">
          <li>
            <strong className="text-gray-900">Informations de compte :</strong> nom, pseudo, adresse e-mail, ville et numéro de téléphone/WhatsApp (facultatif) utilisés pour créer votre compte, vous authentifier (e-mail ou Google OAuth) et permettre aux acheteurs/vendeurs de vous contacter.
          </li>
          <li>
            <strong className="text-gray-900">Contenu publié :</strong> titres, prix, descriptions et photographies des livres mis en vente, demandes de livres et avatar de profil.
          </li>
          <li>
            <strong className="text-gray-900">Messagerie intégrée :</strong> messages échangés dans le chat afin d&apos;assurer le suivi des discussions entre utilisateurs.
          </li>
          <li>
            <strong className="text-gray-900">Sécurité technique :</strong> jetons d&apos;authentification chiffrés et journaux techniques nécessaires au maintien du service et à la prévention des abus.
          </li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2 border-b border-gray-100 pb-2">
          <Camera className="w-5 h-5 text-violet-700 shrink-0" />
          3. Permissions de l&apos;application mobile Android
        </h2>
        <ul className="list-disc list-inside space-y-2 text-sm text-gray-600">
          <li>
            <strong className="text-gray-900">Appareil photo (CAMERA) :</strong> utilisé uniquement à votre demande pour scanner les codes-barres ISBN sur votre téléphone ou prendre la photo d&apos;un livre. L&apos;image du code-barres est analysée localement sur votre appareil et n&apos;est pas envoyée sur nos serveurs.
          </li>
          <li>
            <strong className="text-gray-900">Galerie / Sélecteur système :</strong> vous choisissez vous-même les images à importer pour vos annonces ou votre photo de profil ; l&apos;application n&apos;accède pas au reste de votre galerie.
          </li>
          <li>
            <strong className="text-gray-900">Notifications (POST_NOTIFICATIONS) :</strong> facultatives et désactivables à tout moment dans le menu de l&apos;application, pour vous alerter de nouveaux messages ou commandes en ligne.
          </li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2 border-b border-gray-100 pb-2">
          <Bell className="w-5 h-5 text-violet-700 shrink-0" />
          4. Partage des données et publicité
        </h2>
        <p className="text-sm text-gray-600 leading-relaxed">
          LivreZone ne vend et ne loue <strong className="text-gray-900">jamais</strong> vos données personnelles à des tiers, et l&apos;application mobile n&apos;intègre aucun SDK publicitaire ni traceur publicitaire. Les informations liées à vos annonces (titre, prix, ville et moyens de contact choisis) sont affichées aux autres utilisateurs uniquement pour permettre les transactions.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2 border-b border-gray-100 pb-2">
          <Lock className="w-5 h-5 text-violet-700 shrink-0" />
          5. Sécurité et conservation
        </h2>
        <p className="text-sm text-gray-600 leading-relaxed">
          Toutes les communications entre l&apos;application mobile, le site web et nos serveurs sont chiffrées en transit via <strong className="text-gray-900">HTTPS/TLS</strong>. Les mots de passe sont hachés et les jetons d&apos;accès restent stockés localement de façon privée sur votre appareil. Vos données sont conservées tant que votre compte est actif.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2 border-b border-gray-100 pb-2">
          <Trash2 className="w-5 h-5 text-violet-700 shrink-0" />
          6. Vos droits et suppression du compte
        </h2>
        <p className="text-sm text-gray-600 leading-relaxed">
          Conformément à la loi n° 09-08, vous disposez d&apos;un droit d&apos;accès, de rectification et de suppression de vos données personnelles. Vous pouvez demander la suppression complète de votre compte et de toutes les données associées à tout moment par e-mail à{" "}
          <a href="mailto:contact@livrezone.com?subject=Suppression%20de%20compte%20LivreZone" className="text-violet-700 font-semibold hover:underline">
            contact@livrezone.com
          </a>{" "}
          ou via notre{" "}
          <Link href="/contact" className="text-violet-700 font-semibold hover:underline">
            formulaire de contact
          </Link>
          . La suppression est effectuée sous 7 jours ouvrés.
        </p>
      </section>

      <div className="p-4 rounded-xl bg-violet-50 border border-violet-200 flex items-center gap-3 text-sm text-violet-950">
        <Mail className="w-5 h-5 text-violet-700 shrink-0" />
        <span>
          Contact protection des données :{" "}
          <a href="mailto:contact@livrezone.com" className="font-semibold underline">
            contact@livrezone.com
          </a>
        </span>
      </div>
    </InfoPage>
  );
}
