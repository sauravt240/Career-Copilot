from typing import Dict, Any, List
from pydantic import BaseModel, Field
from llm_client import call_llm

class InterviewQuestion(BaseModel):
    question: str
    context: str
    talking_points: List[str] = Field(default_factory=list)

class InterviewPrepResult(BaseModel):
    technical_questions: List[InterviewQuestion] = Field(default_factory=list)
    behavioral_questions: List[InterviewQuestion] = Field(default_factory=list)
    company_targeted_questions: List[str] = Field(default_factory=list)

def generate_interview_prep(jd_analysis: Dict[str, Any], resume_text: str) -> Dict[str, Any]:
    if not resume_text or not resume_text.strip():
        raise ValueError("Resume text cannot be empty.")

    system_prompt = (
        "You are the Interview Prep Agent in Career Copilot. "
        "Generate tailored technical and behavioral interview questions with 3 talking points each, grounded in the resume. "
        "Return ONLY JSON:\n"
        '{"technical_questions": [{"question": string, "context": string, "talking_points": [string]}], '
        '"behavioral_questions": [{"question": string, "context": string, "talking_points": [string]}], '
        '"company_targeted_questions": [string]}'
    )
    user_prompt = (
        f"Role: {jd_analysis.get('role_title', 'Role')} ({jd_analysis.get('seniority_level', 'Mid')})\n"
        f"Responsibilities: {'; '.join(jd_analysis.get('key_responsibilities', []))}\n"
        f"Skills: {', '.join(jd_analysis.get('required_skills', []))}\n\n"
        f"Resume:\n{resume_text.strip()}"
    )
    result = call_llm(system_prompt, user_prompt, stage="interview_prep")
    validated = InterviewPrepResult(
        technical_questions=[InterviewQuestion(**q) for q in result.get("technical_questions", [])],
        behavioral_questions=[InterviewQuestion(**q) for q in result.get("behavioral_questions", [])],
        company_targeted_questions=result.get("company_targeted_questions", []),
    )
    return validated.model_dump()
