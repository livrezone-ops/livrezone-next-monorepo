const MS_PER_DAY = 86_400_000;

/**
 * Formate l'ancienneté d'une publication par rapport à aujourd'hui (jours calendaires) :
 * - 0 jour       -> "aujourd'hui"
 * - 1 à 29 jours -> "depuis X j"
 * - 30 à 364 j   -> "depuis X m"
 * - >= 365 j     -> "depuis X a"
 *
 * Utilise `publishedAt` en priorité, avec repli sur `fallbackDate` (ex: `created_at`)
 * si `published_at` n'est pas renseigné.
 */
export function formatPublishedAgo(
  publishedAt?: string | null,
  fallbackDate?: string | null,
): string | null {
  const raw = publishedAt || fallbackDate;
  if (!raw) return null;

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;

  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const dateUtc = Date.UTC(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  const diffDays = Math.max(0, Math.floor((todayUtc - dateUtc) / MS_PER_DAY));

  if (diffDays === 0) return "aujourd'hui";
  if (diffDays < 30) return `depuis ${diffDays} j`;
  if (diffDays < 365) return `depuis ${Math.floor(diffDays / 30)} m`;
  return `depuis ${Math.floor(diffDays / 365)} a`;
}
