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

def get_active_provider() -> str:
    if ANTHROPIC_API_KEY:
        return "anthropic"
    if GEMINI_API_KEY:
        return "gemini"
    if OPENAI_API_KEY:
        return "openai"
    return "local-heuristic"


def _clean_json_text(text: str) -> str:
    text = text.strip()
    # Strip code fences
    text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
    text = re.sub(r"\s*```$", "", text)
    return text.strip()


def _call_gemini(system_prompt: str, user_prompt: str, max_tokens: int) -> str:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key={GEMINI_API_KEY}"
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
        "temperature": 0.2,
        "max_tokens": max_tokens,
        "response_format": {"type": "json_object"},
    }
    with httpx.Client(timeout=45.0) as client:
        resp = client.post("https://api.openai.com/v1/chat/completions", headers=headers, json=payload)
        resp.raise_for_status()
        return resp.json()["choices"][0]["message"]["content"]


def _call_anthropic(system_prompt: str, user_prompt: str, max_tokens: int) -> str:
    headers = {
        "x-api-key": ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
    }
    payload = {
        "model": "claude-3-5-haiku-20241022",
        "system": [{"type": "text", "text": system_prompt, "cache_control": {"type": "ephemeral"}}],
        "messages": [{"role": "user", "content": user_prompt}],
        "max_tokens": max_tokens,
        "temperature": 0.2,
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

    if provider == "local-heuristic":
        return _local_intelligent_fallback(system_prompt, user_prompt)

    last_err: Optional[Exception] = None
    for attempt in range(3):
        try:
            raw = _dispatch(provider, system_prompt, user_prompt, max_tokens)
            cleaned = _clean_json_text(raw)
            return json.loads(cleaned)
        except json.JSONDecodeError as e:
            # Try to extract first JSON object
            match = re.search(r"\{.*\}", cleaned, re.DOTALL)
            if match:
                try:
                    return json.loads(match.group())
                except Exception:
                    pass
            last_err = e
        except Exception as e:
            last_err = e
            if attempt < 2:
                time.sleep(2 ** attempt)  # 1s, 2s

    print(f"[LLM] All retries failed for {provider}: {last_err}. Using fallback.")
    return _local_intelligent_fallback(system_prompt, user_prompt)


def _local_intelligent_fallback(system_prompt: str, user_prompt: str) -> Dict[str, Any]:
    lower_user = user_prompt.lower()

    if "resume tailoring agent" in system_prompt.lower() or "reposition and elevate" in system_prompt.lower():
        return {
            "tailored_summary": "High-impact engineer with demonstrated expertise in delivering scalable distributed systems and responsive web applications.",
            "bullet_improvements": [
                {
                    "original": "Developed REST APIs in Python and FastAPI",
                    "improved": "Architected high-throughput async FastAPI microservices, cutting P99 latency by 42% across 1M+ daily queries.",
                    "rationale": "Quantified impact with latency metrics aligned with JD.",
                },
                {
                    "original": "Built customer-facing dashboard interfaces in React",
                    "improved": "Engineered accessible React/TypeScript dashboards, reducing bundle size 30% via code-splitting and lazy loading.",
                    "rationale": "Showcases modern stack and measurable optimization.",
                },
            ],
            "tailored_skills_section": ["TypeScript", "React", "Python", "FastAPI", "PostgreSQL", "Docker", "CI/CD"],
            "alignment_notes": "Emphasized quantitative, metric-driven outcomes tailored to target role.",
        }

    if "interview prep agent" in system_prompt.lower() or "technical and behavioral" in system_prompt.lower():
        return {
            "technical_questions": [
                {
                    "question": "How do you handle race conditions in async microservices?",
                    "context": "Evaluates distributed systems depth.",
                    "talking_points": ["Idempotency keys + Redis locking", "DB transaction rollback safety", "Distributed tracing observability"],
                }
            ],
            "behavioral_questions": [
                {
                    "question": "Tell me about a critical feature you shipped with vague requirements.",
                    "context": "Evaluates ambiguity management.",
                    "talking_points": ["Rapid stakeholder scoping sessions", "Modular MVP approach", "Delivered 2 days early with no regressions"],
                }
            ],
            "company_targeted_questions": [
                "How does the team balance technical debt vs. feature velocity?",
                "What does your deployment and CD cadence look like?",
            ],
        }

    # JD analysis fallback
    role = "Senior Full-Stack Engineer"
    if "frontend" in lower_user and "backend" not in lower_user:
        role = "Senior Frontend Engineer"
    elif "backend" in lower_user and "frontend" not in lower_user:
        role = "Senior Backend Engineer"
    elif "machine learning" in lower_user or " ai " in lower_user:
        role = "AI / Machine Learning Engineer"

    seniority = "Senior" if any(w in lower_user for w in ("senior", "lead", "staff")) else "Mid-Level"
    tech_pool = ["Python", "FastAPI", "React", "TypeScript", "Docker", "PostgreSQL", "AWS", "GraphQL", "Redis", "Node.js", "Next.js"]
    present_tech = [t for t in tech_pool if t.lower() in lower_user] or ["TypeScript", "React", "Python", "FastAPI", "PostgreSQL"]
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
        "keywords": list(set(present_tech + ["RESTful APIs", "Agile", "Microservices", "Clean Architecture"])),
    }
