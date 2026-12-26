import time
import uuid
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from typing import Dict, Any, Callable, Optional

from agents.jd_agent import analyze_job_description
from agents.matching_agent import match_resume_to_jd
from agents.tailor_agent import tailor_resume
from agents.interview_agent import generate_interview_prep
from database import save_run

class Orchestrator:
    @staticmethod
    def run(
        jd_text: str,
        resume_text: str,
        on_event: Optional[Callable[[Dict[str, Any]], None]] = None,
    ) -> Dict[str, Any]:
        run_id = str(uuid.uuid4())
        timeline = []
        stage_times: Dict[str, float] = {}
        stage_errors: Dict[str, str] = {}
        lock = threading.Lock()

        def emit(event: Dict[str, Any]) -> None:
            if on_event:
                on_event(event)

        def run_stage(name: str, fn):
            emit({"type": "stage", "stage": name, "status": "running"})
            t0 = time.time()
            try:
                result = fn()
                ms = round((time.time() - t0) * 1000, 1)
                with lock:
                    timeline.append({"stage": name, "status": "success", "duration_ms": ms})
                    stage_times[name] = ms
                emit({"type": "stage", "stage": name, "status": "completed", "duration_ms": ms, "data": result})
                return result
            except Exception as exc:
                ms = round((time.time() - t0) * 1000, 1)
                with lock:
                    timeline.append({"stage": name, "status": "failed", "duration_ms": ms, "error": str(exc)})
                    stage_errors[name] = str(exc)
                emit({"type": "stage", "stage": name, "status": "error", "duration_ms": ms, "error": str(exc)})
                return None

        record: Dict[str, Any] = {
            "id": run_id,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "jd_text": jd_text,
            "resume_text": resume_text,
            "status": "in_progress",
            "error": None,
        }
        emit({"type": "start", "id": run_id, "created_at": record["created_at"]})

        jd_analysis = run_stage("jd_analysis", lambda: analyze_job_description(jd_text))
        record["jd_analysis"] = jd_analysis
        record["role_title"] = (jd_analysis or {}).get("role_title", "Target Role")

        # Stage 2 needs stage 1 output
        match_result = None
        if jd_analysis:
            match_result = run_stage("resume_matching", lambda: match_resume_to_jd(jd_analysis, resume_text))
        else:
            stage_errors["resume_matching"] = "Skipped: JD analysis failed"

        record["match_result"] = match_result
        record["match_score"] = (match_result or {}).get("match_score", 0.0)

        # Stages 3 & 4 are independent — run concurrently to cut wall-clock latency
        tailored, interview = None, None
        if jd_analysis:
            gap = match_result or {}
            with ThreadPoolExecutor(max_workers=2) as pool:
                f_tailor = pool.submit(run_stage, "resume_tailoring", lambda: tailor_resume(resume_text, jd_analysis, gap))
                f_interview = pool.submit(run_stage, "interview_prep", lambda: generate_interview_prep(jd_analysis, resume_text))
                tailored, interview = f_tailor.result(), f_interview.result()
        else:
            stage_errors["resume_tailoring"] = "Skipped: JD analysis failed"
            stage_errors["interview_prep"] = "Skipped: JD analysis failed"
        record["tailored_resume"] = tailored
        record["interview_prep"] = interview

        any_success = any(e["status"] == "success" for e in timeline)
        record["status"] = "completed" if any_success else "failed"
        record["error"] = "; ".join(stage_errors.values()) if stage_errors else None
        record["timeline"] = timeline
        record["stage_times"] = stage_times
        record["stage_errors"] = stage_errors

        save_run(record)
        emit({"type": "done", "run": record})
        return record
