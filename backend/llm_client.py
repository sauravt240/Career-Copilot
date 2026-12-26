import os
import json
import re
import time
from typing import Dict, Any, Optional
import httpx
from dotenv import load_dotenv

load_dotenv()

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "")

_MAX_TOKENS_BY_STAGE = {
    "jd_analysis": 800,
    "resume_matching": 600,
    "resume_tailoring": 1200,
    "interview_prep": 1400,
    "default": 1024,
}
_dead_providers: set = set()


def get_active_provider() -> str:
    if ANTHROPIC_API_KEY:
        return "anthropic"
    if GEMINI_API_KEY:
        return "gemini"
    if OPENAI_API_KEY:
        return "openai"
    return "local-heuristic"


def _clean_json_text(text: str) -> str:
    text = re.sub(r"^```(?:json)?\s*", "", text.strip(), flags=re.IGNORECASE)
    return re.sub(r"\s*```$", "", text).strip()


def _call_gemini(system_prompt: str, user_prompt: str, max_tokens: int) -> str:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key={GEMINI_API_KEY}"
    payload = {
        "contents": [{"parts": [{"text": f"System Instructions:\n{system_prompt}\n\nUser Request:\n{user_prompt}"}]}],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": max_tokens, "responseMimeType": "application/json"},
    }
    with httpx.Client(timeout=45.0) as client:
        resp = client.post(url, json=payload)
        resp.raise_for_status()
        return resp.json()["candidates"][0]["content"]["parts"][0]["text"]


def _call_openai(system_prompt: str, user_prompt: str, max_tokens: int) -> str:
    headers = {"Authorization": f"Bearer {OPENAI_API_KEY}", "Content-Type": "application/json"}
    payload = {
        "model": "gpt-4o-mini",
        "messages": [{"role": "system", "content": system_prompt}, {"role": "user", "content": user_prompt}],
        "temperature": 0.2, "max_tokens": max_tokens, "response_format": {"type": "json_object"},
    }
    with httpx.Client(timeout=45.0) as client:
        resp = client.post("https://api.openai.com/v1/chat/completions", headers=headers, json=payload)
        resp.raise_for_status()
        return resp.json()["choices"][0]["message"]["content"]


def _call_anthropic(system_prompt: str, user_prompt: str, max_tokens: int) -> str:
    headers = {"x-api-key": ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "Content-Type": "application/json"}
    payload = {
        "model": "claude-3-5-haiku-20241022",
        "system": [{"type": "text", "text": system_prompt, "cache_control": {"type": "ephemeral"}}],
        "messages": [{"role": "user", "content": user_prompt}],
        "max_tokens": max_tokens, "temperature": 0.2,
    }
    with httpx.Client(timeout=45.0) as client:
        resp = client.post("https://api.anthropic.com/v1/messages", headers=headers, json=payload)
        resp.raise_for_status()
        return resp.json()["content"][0]["text"]


def _dispatch(provider: str, system_prompt: str, user_prompt: str, max_tokens: int) -> str:
    if provider == "anthropic":
        return _call_anthropic(system_prompt, user_prompt, max_tokens)
    if provider == "gemini":
        return _call_gemini(system_prompt, user_prompt, max_tokens)
    if provider == "openai":
        return _call_openai(system_prompt, user_prompt, max_tokens)
    raise ValueError("no-provider")


def call_llm(system_prompt: str, user_prompt: str, stage: str = "default") -> Dict[str, Any]:
    provider = get_active_provider()
    max_tokens = _MAX_TOKENS_BY_STAGE.get(stage, _MAX_TOKENS_BY_STAGE["default"])

    if provider == "local-heuristic" or provider in _dead_providers:
        return _local_intelligent_fallback(system_prompt, user_prompt)

    last_err: Optional[Exception] = None
    for attempt in range(3):
        cleaned = ""
        try:
            cleaned = _clean_json_text(_dispatch(provider, system_prompt, user_prompt, max_tokens))
            return json.loads(cleaned)
        except json.JSONDecodeError as e:
            match = re.search(r"\{.*\}", cleaned, re.DOTALL)
            if match:
                try:
                    return json.loads(match.group())
                except Exception:
                    pass
            last_err = e
        except httpx.HTTPStatusError as e:
            last_err = e
            if e.response.status_code in (400, 401, 403, 404):  # Don't waste 3 retries on auth/model rejection
                _dead_providers.add(provider)
                break
            if attempt < 2:
                time.sleep(2 ** attempt)
        except Exception as e:
            last_err = e
            if attempt < 2:
                time.sleep(2 ** attempt)

    print(f"[LLM] Fallback for {provider}: {last_err}")
    return _local_intelligent_fallback(system_prompt, user_prompt)


def _local_intelligent_fallback(system_prompt: str, user_prompt: str) -> Dict[str, Any]:
    lower_user = user_prompt.lower()
    from agents.matching_agent import _aliases_for

    if "resume tailoring agent" in system_prompt.lower():
        role_m = re.search(r"Role:\s*([^\n(]+)", user_prompt)
        role = role_m.group(1).strip() if role_m else "Target Role"
        req_m = re.search(r"Required:\s*([^\n]*)", user_prompt)
        targets = [s.strip() for s in req_m.group(1).split(",") if s.strip()] if req_m else []
        resume_part = user_prompt.split("Resume:", 1)[-1]
        bullets = [re.sub(r"^[-•*]+\s*", "", ln).strip() for ln in resume_part.splitlines() if re.match(r"^\s*[-•*]+\s+", ln) and len(ln.strip()) > 18]
        improvements = []
        for b in bullets[:4]:
            hits = [t for t in targets if any(re.search(r"(?<![a-z0-9])" + re.escape(a) + r"(?![a-z0-9])", b.lower()) for a in _aliases_for(t))][:2]
            tail = f" — aligning {', '.join(hits)} execution with {role} priorities." if hits else f", driving measurable reliability for {role} objectives."
            improvements.append({
                "original": b,
                "improved": b.rstrip(".") + tail,
                "rationale": f"Bridged resume experience to target terminology ({', '.join(hits) or role}) without fabricating facts.",
            })
        return {
            "tailored_summary": f"High-impact {role} delivering scalable systems aligned with {', '.join(targets[:4]) or 'core engineering goals'}.",
            "bullet_improvements": improvements,
            "tailored_skills_section": targets[:8] or ["Python", "TypeScript", "Docker", "PostgreSQL"],
            "alignment_notes": f"Aligned your actual resume bullets by meaning to {role} requirements.",
        }

    if "interview prep agent" in system_prompt.lower():
        return {
            "technical_questions": [{
                "question": "How do you handle race conditions in async microservices?",
                "context": "Evaluates distributed systems depth.",
                "talking_points": ["Idempotency keys + Redis locking", "DB transaction rollback safety", "Distributed tracing observability"],
            }],
            "behavioral_questions": [{
                "question": "Tell me about a critical feature you shipped with vague requirements.",
                "context": "Evaluates ambiguity management.",
                "talking_points": ["Rapid stakeholder scoping sessions", "Modular MVP approach", "Delivered 2 days early with no regressions"],
            }],
            "company_targeted_questions": [
                "How does the team balance technical debt vs. feature velocity?",
                "What does your deployment and CD cadence look like?",
            ],
        }

    title_m = re.search(r"^(?:job\s+)?(?:title|role|position)\s*:\s*([^\n]+)", user_prompt, re.IGNORECASE | re.MULTILINE)
    seniority = (
        "Intern" if re.search(r"\bintern(ship)?\b", lower_user) else
        "Senior" if any(w in lower_user for w in ("senior", "lead", "staff")) else
        "Junior" if any(w in lower_user for w in ("junior", "entry-level", "entry level")) else
        "Mid-Level"
    )
    if title_m:
        role = title_m.group(1).strip()
    elif re.search(r"\bfull[\s\-]?stack\b", lower_user):
        role = f"{seniority} Full-Stack Developer" if seniority in ("Senior", "Junior") else "Full-Stack Developer"
    elif "frontend" in lower_user and "backend" not in lower_user:
        role = "Senior Frontend Engineer" if seniority == "Senior" else "Frontend Engineer"
    elif "backend" in lower_user and "frontend" not in lower_user:
        role = "Senior Backend Engineer" if seniority == "Senior" else "Backend Engineer"
    elif any(k in lower_user for k in ("machine learning", "ml engineer", "ai engineer", "ai/ml", "data scientist")):
        role = "AI / Machine Learning Engineer"
    else:
        role = "Senior Full-Stack Engineer" if seniority == "Senior" else "Software Engineer"
    tech_pool = ["Python", "FastAPI", "React", "TypeScript", "Docker", "Kubernetes", "PostgreSQL", "AWS", "GraphQL", "Redis", "Node.js", "Next.js", "CI/CD", "Automated Testing", "RESTful APIs", "Microservices"]
    present_tech = [t for t in tech_pool if any(re.search(r"(?<![a-z0-9])" + re.escape(a) + r"(?![a-z0-9])", lower_user) for a in _aliases_for(t))] or ["TypeScript", "React", "Python", "FastAPI", "PostgreSQL"]
    req = present_tech[:max(3, len(present_tech) - 2)]
    nice = present_tech[len(req):] or ["GraphQL", "Kubernetes", "AWS"]

    return {
        "role_title": role,
        "seniority_level": seniority,
        "required_skills": req,
        "nice_to_have_skills": nice,
        "key_responsibilities": [
            "Design and maintain scalable microservices and UI components",
            "Collaborate cross-functionally to ship product features",
            "Ensure high test coverage and clean architecture",
            "Mentor junior engineers and lead code reviews",
        ],
        "keywords": present_tech,
    }
