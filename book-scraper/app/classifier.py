import json
from typing import Optional

from google import genai

from .schemas import ClassifyRequest, ClassifyResponse, TaxonomyOptions

DEFAULT_CHILDS: dict[str, list[str]] = {
    "Littérature": ["Romans", "Poésie et théâtre", "Essais et biographies", "BD", "Mangas", "Divers"],
    "Jeunesse": ["Petite enfance", "Histoires et contes", "Premières lectures", "Romans jeunesse", "Activités et coloriage", "Divers"],
    "Scolaire": ["Manuels scolaires", "Cahiers et exercices", "Examens et concours", "Matériel éducatif", "Histoires éducatives", "Divers"],
    "Universitaire et professionnel": [
        "Sciences et technologie",
        "Informatique",
        "Médecine et santé",
        "Économie et gestion",
        "Droit",
        "Sciences humaines",
        "Formation professionnelle",
        "Divers",
    ],
    "Religion": ["Quran", "Hadith", "Fiqh", "Sira", "Spiritualité", "Autres", "Divers"],
    "Vie pratique et loisirs": [
        "Développement personnel",
        "Cuisine et maison",
        "Arts et culture",
        "Sport et loisirs",
        "Voyage",
        "Santé et nutrition",
        "Divers",
    ],
}

DEFAULT_LEVELS = [
    "Préscolaire",
    "C1",
    "C2",
    "C3",
    "C4",
    "C5",
    "C6",
    "1AC",
    "2AC",
    "3AC",
    "Tronc commun",
    "1re année BAC",
    "2e année BAC",
    "Supérieur",
    "Formation professionnelle",
    "Indéterminé",
    "Non applicable",
]

DEFAULT_SUBJECTS = [
    "Arabe",
    "Français",
    "Anglais",
    "Espagnol",
    "Mathématiques",
    "Physique-Chimie",
    "Sciences de la vie et de la Terre",
    "Histoire-Géographie",
    "Philosophie",
    "Informatique",
    "Réseau",
    "Data sciense",
    "Big Data",
    "Statistique",
    "finance des marchés",
    "Comptabilité",
    "Audit",
    "Économie-Gestion",
    "Droit",
    "Éducation islamique",
    "Arts",
    "Éducation physique",
    "Médecine et santé",
    "Sciences humaines",
    "Formation professionnelle",
    "Autre",
    "Indéterminée",
    "Non applicable",
]


def _resolve_taxonomy(taxonomy: Optional[TaxonomyOptions]) -> tuple[dict[str, list[str]], list[str], list[str]]:
    if taxonomy and taxonomy.categories:
        cat_map = {c.parent: c.children or ["Divers"] for c in taxonomy.categories if c.parent}
        levels = taxonomy.levels or DEFAULT_LEVELS
        subjects = taxonomy.subjects or DEFAULT_SUBJECTS
        return cat_map, levels, subjects
    return DEFAULT_CHILDS, DEFAULT_LEVELS, DEFAULT_SUBJECTS


def _build_system_instruction(cat_map: dict[str, list[str]], levels: list[str], subjects: list[str]) -> str:
    cat_lines = "\n".join(f"- {parent} : {' | '.join(children)}" for parent, children in cat_map.items())
    return f"""
Tu es un documentaliste et bibliothécaire expert. Classifie le livre fourni selon les règles strictes :

1. CATÉGORIES PARENT ET SOUS-CATÉGORIES AUTORISÉES (STRICTEMENT DANS CETTE LISTE) :
{cat_lines}

2. NIVEAUX AUTORISÉS :
{' | '.join(levels)}

3. MATIÈRES AUTORISÉES :
{' | '.join(subjects)}

4. RÈGLES CRUCIALES POUR MATIÈRE ET NIVEAU :
- Pour "Littérature", "Jeunesse", "Religion", "Vie pratique et loisirs" :
  => level = "Non applicable"
  => subject = "Non applicable"
- Seules les catégories "Scolaire" et "Universitaire et professionnel" peuvent avoir un level et un subject réels (ou "Indéterminé" / "Autre").
- La langue du livre n'est PAS sa matière (sauf manuel d'apprentissage de la langue).

5. FORMAT DE RÉPONSE ATTENDU (JSON STRICT) :
{{
  "category_parent": "...",
  "category_child": "...",
  "subject": "...",
  "level": "..."
}}
""".strip()


def _sanitize_classification(
    raw: dict,
    cat_map: dict[str, list[str]],
    allowed_levels: list[str],
    allowed_subjects: list[str],
) -> tuple[str, str, str, str]:
    allowed_parents = list(cat_map.keys())
    cat_p = str(raw.get("category_parent", "")).strip()
    cat_c = str(raw.get("category_child", "")).strip()
    subj = str(raw.get("subject", "")).strip()
    lvl = str(raw.get("level", "")).strip()

    if cat_p not in allowed_parents:
        lower_p = cat_p.lower()
        if any(w in lower_p for w in ("roman", "poésie", "théâtre", "essai", "biographie", "littérature", "bd", "manga")):
            cat_p = "Littérature" if "Littérature" in allowed_parents else allowed_parents[0]
        elif any(w in lower_p for w in ("jeunesse", "enfant", "conte", "petite enfance")):
            cat_p = "Jeunesse" if "Jeunesse" in allowed_parents else allowed_parents[0]
        elif any(w in lower_p for w in ("scolaire", "manuel", "cahier", "exercice")):
            cat_p = "Scolaire" if "Scolaire" in allowed_parents else allowed_parents[0]
        elif any(w in lower_p for w in ("universitaire", "professionnel", "droit", "économie", "médecine", "informatique", "science")):
            cat_p = "Universitaire et professionnel" if "Universitaire et professionnel" in allowed_parents else allowed_parents[0]
        elif any(w in lower_p for w in ("religion", "islam", "spiritualité", "quran", "fiqh")):
            cat_p = "Religion" if "Religion" in allowed_parents else allowed_parents[0]
        else:
            cat_p = "Vie pratique et loisirs" if "Vie pratique et loisirs" in allowed_parents else allowed_parents[0]

    allowed_sub = cat_map.get(cat_p, ["Divers"])
    if cat_c not in allowed_sub:
        matched = next(
            (sub for sub in allowed_sub if sub.lower() in cat_c.lower() or cat_c.lower() in sub.lower()),
            None,
        )
        cat_c = matched or allowed_sub[0]

    if cat_p not in ("Scolaire", "Universitaire et professionnel"):
        subj = "Non applicable"
        lvl = "Non applicable"
    else:
        if lvl not in allowed_levels:
            fallback_sup = next((l for l in allowed_levels if "supérieur" in l.lower()), None)
            lvl = fallback_sup if (cat_p == "Universitaire et professionnel" and fallback_sup) else "Indéterminé"
        if subj not in allowed_subjects:
            subj = "Autre" if "Autre" in allowed_subjects else allowed_subjects[0]

    return cat_p, cat_c, subj, lvl


def classify_book_with_gemini(req: ClassifyRequest) -> ClassifyResponse:
    """Classify a book into Livrezone's strict taxonomy using Gemini."""
    api_key = (req.tokens.gemini_api_key or "").strip()
    if not api_key:
        raise ValueError("Clé API Gemini manquante. Configurez GEMINI_API_KEY dans les paramètres.")

    model_name = (req.tokens.gemini_model or "gemini-2.5-flash").strip() or "gemini-2.5-flash"
    cat_map, allowed_levels, allowed_subjects = _resolve_taxonomy(req.taxonomy)
    system_instruction = _build_system_instruction(cat_map, allowed_levels, allowed_subjects)

    user_prompt = (
        "Classifie ce livre selon la taxonomie :\n"
        f"- ISBN: {req.isbn_13 or 'Non renseigné'}\n"
        f"- Titre: {req.title}\n"
        f"- Auteur(s): {', '.join(req.authors) if req.authors else 'Non renseigné'}\n"
        f"- Éditeur: {req.publisher or 'Non renseigné'}\n"
        f"- Langue: {req.language or 'Non renseignée'}\n"
        f"- Description: {(req.description or '')[:800]}\n"
    )

    client = genai.Client(api_key=api_key)
    response = client.models.generate_content(
        model=model_name,
        contents=user_prompt,
        config={
            "system_instruction": system_instruction,
            "response_mime_type": "application/json",
            "temperature": 0.1,
        },
    )

    raw_text = (response.text or "").strip()
    if raw_text.startswith("```json"):
        raw_text = raw_text[7:]
    elif raw_text.startswith("```"):
        raw_text = raw_text[3:]
    if raw_text.endswith("```"):
        raw_text = raw_text[:-3]

    parsed = json.loads(raw_text.strip())
    if isinstance(parsed, list):
        parsed = parsed[0] if parsed else {}

    cat_p, cat_c, subj, lvl = _sanitize_classification(parsed, cat_map, allowed_levels, allowed_subjects)
    return ClassifyResponse(
        category_parent=cat_p,
        category_child=cat_c,
        subject=subj,
        level=lvl,
        model_used=model_name,
        raw=parsed if isinstance(parsed, dict) else None,
    )
