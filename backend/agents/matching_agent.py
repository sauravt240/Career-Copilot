import re
from difflib import SequenceMatcher
from typing import Dict, Any, List
from pydantic import BaseModel, Field

try:
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.metrics.pairwise import cosine_similarity
except Exception:
    TfidfVectorizer = None

# shortcut: static tech/domain alias map + TF-IDF chunk cosine; upgrade to live LLM or warmed embeddings if non-tech synonyms are missed
_ALIAS_GROUPS = (
    ("postgresql", "postgres", "psql", "rdbms", "relational database"),
    ("kubernetes", "k8s", "container orchestration", "helm"),
    ("docker", "containerization", "containerized", "containers", "dockerfile"),
    ("ci/cd", "continuous integration", "continuous delivery", "continuous deployment", "github actions", "gitlab ci", "jenkins", "deployment pipeline", "deployment pipelines"),
    ("restful apis", "rest apis", "rest api", "restful services", "http apis", "http api", "web apis", "rest"),
    ("microservices", "distributed systems", "distributed services", "distributed backend services", "distributed web applications", "soa"),
    ("automated testing", "unit testing", "unit tests", "integration testing", "test coverage", "pytest", "jest", "vitest"),
    ("aws", "amazon web services", "ec2", "s3", "lambda", "cloud infrastructure"),
    ("typescript", "ts"), ("javascript", "js", "ecmascript"), ("react", "reactjs", "react.js"),
    ("next.js", "nextjs"), ("node.js", "nodejs", "express"), ("tailwind css", "tailwind", "tailwindcss"),
    ("asynchronous programming", "asynchronous", "async", "asyncio", "concurrency", "kafka", "rabbitmq"),
    ("backend development", "backend", "back-end", "server-side", "backend engineering", "node.js", "express", "fastapi", "django"),
    ("clean architecture", "clean code", "solid", "modular architecture", "maintainability"),
    ("agile", "agile sprints", "scrum", "kanban"),
    ("performance optimization", "optimized", "high-throughput", "low-latency", "scalability"),
    ("ai / machine learning", "machine learning", "ml", "artificial intelligence", "llm", "llms", "generative ai"),
)
_NON_SKILL_RE = re.compile(r"^(?:full[- ]?time|part[- ]?time|contract|freelance|intern(?:ship)?|remote|hybrid|on[- ]?site|fresher|developer|engineer|full[- ]?stack|ai[- ]?focused)$", re.I)

class MatchResult(BaseModel):
    match_score: float = Field(default=0.0)
    matched_skills: List[str] = Field(default_factory=list)
    missing_skills: List[str] = Field(default_factory=list)
    strengths: List[str] = Field(default_factory=list)
    growth_areas: List[str] = Field(default_factory=list)
    semantic_summary: str = Field(default="")

def _aliases_for(skill: str) -> List[str]:
    s = skill.lower().strip()
    out = [s]
    for grp in _ALIAS_GROUPS:
        if any(re.search(r"(?<![a-z0-9.])" + re.escape(t) + r"(?![a-z0-9.])", s) for t in grp):
            out.extend(grp)
    return list(dict.fromkeys(out))

def _chunk_similarity(query: str, chunks: List[str]) -> float:
    if not query.strip() or not chunks:
        return 0.0
    if TfidfVectorizer:
        try:
            vec = TfidfVectorizer(ngram_range=(1, 2), stop_words="english")
            mat = vec.fit_transform([query] + chunks)
            return float(cosine_similarity(mat[0:1], mat[1:]).max())
        except Exception:
            pass
    q = query.lower()
    return max(SequenceMatcher(None, q, c.lower()).ratio() for c in chunks)

def match_resume_to_jd(jd_analysis: Dict[str, Any], resume_text: str) -> Dict[str, Any]:
    if not resume_text or not resume_text.strip():
        raise ValueError("Resume text cannot be empty.")

    resume_lower = resume_text.lower()
    chunks = [re.sub(r"^[-•*]\s*", "", ln).strip() for ln in resume_text.splitlines() if len(ln.strip()) > 12]
    required = [s for s in jd_analysis.get("required_skills", []) if s and not _NON_SKILL_RE.match(s.strip())]
    nice = [s for s in jd_analysis.get("nice_to_have_skills", []) if s and not _NON_SKILL_RE.match(s.strip())]
    # Only fall back to keywords if no explicit skills exist (keywords often carry location/job-type noise)
    base = required + nice if (required or nice) else [s for s in jd_analysis.get("keywords", []) if s and not _NON_SKILL_RE.match(s.strip())]
    all_skills = list(dict.fromkeys(base))

    matched, missing, equiv_notes = [], [], []
    for skill in all_skills:
        aliases = _aliases_for(skill)
        hit = next((a for a in aliases if re.search(r"(?<![a-z0-9.])" + re.escape(a) + r"(?![a-z0-9.])", resume_lower)), None)
        if hit or _chunk_similarity(skill, chunks) >= 0.42:
            matched.append(skill)
            if hit and hit != skill.lower():
                equiv_notes.append(f"{skill} (~{hit})")
        else:
            missing.append(skill)

    req_set = {r.lower() for r in required}
    req_ratio = (sum(1 for s in matched if s.lower() in req_set) / len(required)) if required else 0.75
    sec = [s for s in all_skills if s.lower() not in req_set]
    sec_ratio = (sum(1 for s in matched if s.lower() not in req_set) / len(sec)) if sec else req_ratio
    skill_score = min(1.0, req_ratio * 0.88 + sec_ratio * 0.16) if all_skills else 0.72

    resps = jd_analysis.get("key_responsibilities", []) or [jd_analysis.get("role_title", "")]
    sem_sim = sum(_chunk_similarity(r, chunks) for r in resps) / len(resps)
    score = round(min(98.0, max(25.0, (skill_score * 0.80 + min(1.0, sem_sim * 2.2) * 0.20) * 100)), 1)

    strengths = [f"Strong alignment in: {', '.join(matched[:4])}"] if matched else ["Foundational technical experience aligned with the role"]
    if equiv_notes:
        strengths.append(f"Matched by meaning: {', '.join(equiv_notes[:3])}")
    if sem_sim >= 0.25:
        strengths.append("Project scope closely matches target responsibilities")

    growth_areas = [f"Missing keywords: {', '.join(missing[:4])}"] if missing else []
    if sum(1 for s in matched if s.lower() in req_set) < len(required):
        growth_areas.append("Add concrete production metrics for non-negotiable requirements")
    if not growth_areas:
        growth_areas.append("Highlight specific business impact metrics in older roles")

    tier = "exceptional" if score >= 80 else ("strong" if score >= 65 else ("moderate" if score >= 45 else "developing"))
    return MatchResult(
        match_score=score,
        matched_skills=matched,
        missing_skills=missing,
        strengths=strengths,
        growth_areas=growth_areas,
        semantic_summary=f"Candidate shows a {tier} semantic match ({score}%) for {jd_analysis.get('role_title', 'the role')}. Demonstrates {len(matched)} of {len(all_skills)} target skills including meaning-equivalent terms.",
    ).model_dump()
