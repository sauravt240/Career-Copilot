from typing import Dict, Any, List
from pydantic import BaseModel, Field
from llm_client import call_llm

class JDAnalysisResult(BaseModel):
    role_title: str = Field(default="Software Engineer")
    seniority_level: str = Field(default="Mid-Level")
    required_skills: List[str] = Field(default_factory=list)
    nice_to_have_skills: List[str] = Field(default_factory=list)
    key_responsibilities: List[str] = Field(default_factory=list)
    keywords: List[str] = Field(default_factory=list)

def analyze_job_description(jd_text: str) -> Dict[str, Any]:
    if not jd_text or not jd_text.strip():
        raise ValueError("Job description cannot be empty.")

    system_prompt = (
        "You are the JD Analysis Agent in Career Copilot. "
        "Analyze the job description and return ONLY a JSON object with these fields "
        "(include ONLY technical skills, tools, and domain competencies—never locations, cities, job types like Full-time/Remote, or title words like Intern/Developer):\n"
        '{"role_title": string, "seniority_level": string, "required_skills": [string], '
        '"nice_to_have_skills": [string], "key_responsibilities": [string], "keywords": [string]}'
    )
    result = call_llm(system_prompt, f"Job description:\n\n{jd_text.strip()}", stage="jd_analysis")
    validated = JDAnalysisResult(
        role_title=result.get("role_title", "Software Engineer"),
        seniority_level=result.get("seniority_level", "Mid-Level"),
        required_skills=result.get("required_skills", []),
        nice_to_have_skills=result.get("nice_to_have_skills", []),
        key_responsibilities=result.get("key_responsibilities", []),
        keywords=result.get("keywords", []),
    )
    return validated.model_dump()
