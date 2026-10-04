#!/usr/bin/env python3
"""
Rapport de stats Umami pour livrezone.com — sans dépendance externe (Python 3 stdlib).

Usage :
  python3 stats.py                          # depuis la mise en service (21/09/2026)
  python3 stats.py --days 7                 # les 7 derniers jours
  python3 stats.py --start 2026-10-01 --end 2026-10-04
  python3 stats.py --json                   # sortie JSON brute

Par défaut, l'URL et les identifiants sont lus dans infra-umami/.env (à côté du
script, sur le serveur). Pour lancer depuis une autre machine :
  python3 stats.py --url https://umami.livrezone.com --user admin \
      --password '...' --website-id fde83f16-4cc8-469f-b905-87aaf000a8be
"""

import argparse
import json
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

# Mise en service d'Umami (2026-09-21 00:00 UTC)
DEPLOY_EPOCH_MS = 1789948800000

# Dimensions de l'API metrics (noms valides en Umami 2.20, cf /openapi.json)
DIMENSIONS = [
    ("Pages les plus vues", "path"),
    ("Sources de trafic", "referrer"),
    ("Événements", "event"),
    ("Navigateurs", "browser"),
    ("Systèmes", "os"),
    ("Appareils", "device"),
    ("Pays", "country"),
    ("UTM source", "utmSource"),
    ("UTM campaign", "utmCampaign"),
]


def load_env(beside_script: Path) -> dict:
    """Lit le .env voisin s'il existe (défauts server-side)."""
    env = {}
    env_file = beside_script / ".env"
    if env_file.exists():
        for line in env_file.read_text().splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, value = line.split("=", 1)
                env[key.strip()] = value.strip()
    return env


def api(base: str, path: str, token: str | None = None, data: dict | None = None) -> object:
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    req = urllib.request.Request(
        base + path,
        data=json.dumps(data).encode() if data is not None else None,
        headers=headers,
        method="POST" if data is not None else "GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            raw = resp.read().decode()
            return json.loads(raw) if raw.strip() else {}
    except urllib.error.HTTPError as e:
        body = e.read().decode()[:200]
        if e.code == 401:
            sys.exit(f"Erreur {e.code} : identifiants refusés par {base} ({body})")
        sys.exit(f"Erreur HTTP {e.code} sur {path} : {body}")


def fmt_ms(ms: int) -> str:
    if ms < 60:
        return f"{ms}s"
    return f"{ms // 60}min{ms % 60:02d}"


def main() -> None:
    here = Path(__file__).resolve().parent
    env = load_env(here)

    parser = argparse.ArgumentParser(description="Stats Umami livrezone.com")
    parser.add_argument("--url", default=env.get("UMAMI_URL", "http://192.168.1.202:3030"))
    parser.add_argument("--user", default=env.get("UMAMI_ADMIN_USER", "admin"))
    parser.add_argument("--password", default=env.get("UMAMI_ADMIN_PASS", ""))
    parser.add_argument("--website-id", default=env.get("UMAMI_WEBSITE_ID", ""))
    parser.add_argument("--days", type=int, help="période glissante : N derniers jours")
    parser.add_argument("--start", help="début (YYYY-MM-DD, UTC)")
    parser.add_argument("--end", help="fin (YYYY-MM-DD, UTC)")
    parser.add_argument("--json", action="store_true", help="sortie JSON brute")
    args = parser.parse_args()

    if not (args.password and args.website_id):
        sys.exit("Identifiants manquants : lancer depuis le serveur (avec infra-umami/.env) "
                 "ou passer --password et --website-id.")

    # Période
    end_dt = datetime.now(timezone.utc).replace(hour=23, minute=59, second=59)
    if args.end:
        end_dt = datetime.strptime(args.end, "%Y-%m-%d").replace(
            hour=23, minute=59, second=59, tzinfo=timezone.utc)
    if args.days:
        start_dt = end_dt - timedelta(days=args.days)
    elif args.start:
        start_dt = datetime.strptime(args.start, "%Y-%m-%d").replace(tzinfo=timezone.utc)
    else:
        start_dt = datetime.fromtimestamp(DEPLOY_EPOCH_MS / 1000, tz=timezone.utc)
    query = f"startAt={int(start_dt.timestamp() * 1000)}&endAt={int(end_dt.timestamp() * 1000)}"

    # Login
    login = api(args.url, "/api/auth/login",
                data={"username": args.user, "password": args.password})
    token = login["token"]

    stats = api(args.url, f"/api/websites/{args.website_id}/stats?{query}", token)

    if args.json:
        out = {"periode": {"debut": start_dt.date().isoformat(),
                           "fin": end_dt.date().isoformat()}, "stats": stats, "metrics": {}}
        for _, dim in DIMENSIONS:
            out["metrics"][dim] = api(
                args.url, f"/api/websites/{args.website_id}/metrics?type={dim}&{query}", token)
        print(json.dumps(out, indent=1, ensure_ascii=False))
        return

    visits = stats.get("visits", 0)
    pageviews = stats.get("pageviews", 0)
    bounces = stats.get("bounces", 0)
    bounce_rate = f"{bounces / visits * 100:.0f} %" if visits else "-"
    avg_time = fmt_ms(round(stats.get("totaltime", 0) / visits)) if visits else "-"

    print(f"═══ Umami livrezone.com — {start_dt.date().isoformat()} → {end_dt.date().isoformat()} ═══\n")
    print(f"  Pages vues      : {pageviews}")
    print(f"  Visiteurs       : {stats.get('visitors', 0)}")
    print(f"  Visites         : {visits}")
    print(f"  Taux de rebond  : {bounce_rate}")
    print(f"  Durée moy/visite: {avg_time}\n")

    for label, dim in DIMENSIONS:
        rows = api(args.url, f"/api/websites/{args.website_id}/metrics?type={dim}&{query}", token)
        if not rows:
            continue
        print(f"── {label} ──")
        for row in rows[:10]:
            print(f"   {str(row['x'])[:60]:<60} {row['y']:>5}")
        print()


if __name__ == "__main__":
    main()
