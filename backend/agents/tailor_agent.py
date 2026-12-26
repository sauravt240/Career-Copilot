from typing import Dict, Any, List
from pydantic import BaseModel, Field
from llm_client import call_llm

class BulletImprovement(BaseModel):
    original: str
    improved: str
    rationale: str

class TailoredResumeResult(BaseModel):
    tailored_summary: str = Field(default="")
    bullet_improvements: List[BulletImprovement] = Field(default_factory=list)
    tailored_skills_section: List[str] = Field(default_factory=list)
    alignment_notes: str = Field(default="")

def tailor_resume(resume_text: str, jd_analysis: Dict[str, Any], gap_analysis: Dict[str, Any]) -> Dict[str, Any]:
    if not resume_text or not resume_text.strip():
        raise ValueError("Resume text cannot be empty.")

    system_prompt = (
        "You are the Resume Tailoring Agent in Career Copilot. "
        "Rewrite weak resume bullets using the Google X-Y-Z formula without fabricating facts. "
        "Bridge semantically equivalent resume terms to the JD's terminology (e.g. Postgres -> PostgreSQL, HTTP endpoints -> RESTful APIs). "
        "Return ONLY JSON:\n"
        '{"tailored_summary": string, "bullet_improvements": [{"original": string, "improved": string, "rationale": string}], '
        '"tailored_skills_section": [string], "alignment_notes": string}'
    )
    user_prompt = (
        f"Role: {jd_analysis.get('role_title', 'Target Role')} ({jd_analysis.get('seniority_level', 'Mid')})\n"
        f"Required: {', '.join(jd_analysis.get('required_skills', []))}\n"
        f"Matched: {', '.join(gap_analysis.get('matched_skills', []))}\n"
        f"Gaps to highlight if genuine: {', '.join(gap_analysis.get('missing_skills', []))}\n\n"
        f"Resume:\n{resume_text.strip()}"
    )
    result = call_llm(system_prompt, user_prompt, stage="resume_tailoring")
    validated = TailoredResumeResult(
        tailored_summary=result.get("tailored_summary", ""),
        bullet_improvements=[BulletImprovement(**b) for b in result.get("bullet_improvements", [])],
        tailored_skills_section=result.get("tailored_skills_section", []),
        alignment_notes=result.get("alignment_notes", ""),
    )
    return validated.model_dump()