import re
from typing import Dict, Any, List
from pydantic import BaseModel, Field

class MatchResult(BaseModel):
    match_score: float = Field(default=0.0)
    matched_skills: List[str] = Field(default_factory=list)
    missing_skills: List[str] = Field(default_factory=list)
    strengths: List[str] = Field(default_factory=list)
    growth_areas: List[str] = Field(default_factory=list)
    semantic_summary: str = Field(default="")

def _keyword_overlap(text_a: str, text_b: str) -> float:
    tokens_a = set(re.findall(r"\w{3,}", text_a.lower()))
    tokens_b = set(re.findall(r"\w{3,}", text_b.lower()))
    if not tokens_a or not tokens_b:
        return 0.5
    return len(tokens_a & tokens_b) / len(tokens_a | tokens_b)

def match_resume_to_jd(jd_analysis: Dict[str, Any], resume_text: str) -> Dict[str, Any]:
    if not resume_text or not resume_text.strip():
        raise ValueError("Resume text cannot be empty.")

    resume_lower = resume_text.lower()
    required = jd_analysis.get("required_skills", [])
    nice = jd_analysis.get("nice_to_have_skills", [])
    keywords = jd_analysis.get("keywords", [])
    all_skills = list({s for s in required + nice + keywords})

    matched, missing = [], []
    for skill in all_skills:
        if re.search(r"\b" + re.escape(skill.lower()) + r"\b", resume_lower):
            matched.append(skill)
        else:
            missing.append(skill)

    jd_blob = " ".join([jd_analysis.get("role_title", "")] + required + jd_analysis.get("key_responsibilities", []))
    overlap = _keyword_overlap(jd_blob, resume_text)
    skill_ratio = len(matched) / len(all_skills) if all_skills else 0.7
    raw = skill_ratio * 0.55 + overlap * 0.45
    score = round(min(98.0, max(25.0, raw * 100)), 1)

    strengths = []
    if matched:
        strengths.append(f"Strong alignment in: {', '.join(matched[:4])}")
    if overlap > 0.3:
        strengths.append("Project scope closely matches target responsibilities")
    if not strengths:
        strengths.append("Foundational technical experience aligned with the role")

    growth_areas = []
    if missing:
        growth_areas.append(f"Missing keywords: {', '.join(missing[:4])}")
    if len(matched) < len(required):
        growth_areas.append("Add concrete production metrics for non-negotiable requirements")
    if not growth_areas:
        growth_areas.append("Highlight specific business impact metrics in older roles")

    tier = "exceptional" if score >= 80 else ("strong" if score >= 65 else "moderate")
    summary = (
        f"Candidate shows a {tier} match ({score}%) for {jd_analysis.get('role_title', 'the role')}. "
        f"Demonstrates {len(matched)} of {len(all_skills)} target skills with notable overlap."
    )

    return MatchResult(
        match_score=score,
        matched_skills=matched,
        missing_skills=missing,
        strengths=strengths,
        growth_areas=growth_areas,
        semantic_summary=summary,
    ).model_dump()
