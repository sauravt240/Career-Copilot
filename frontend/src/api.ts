import type { PipelineRun, RunHistoryItem, JDAnalysis, MatchResult, TailoredResume, InterviewPrep } from "./types";

const API_BASE = (import.meta.env.VITE_API_URL || "http://127.0.0.1:8010").replace(/\/$/, "");

async function request<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const url = `${API_BASE}${endpoint}`;
  try {
    const res = await fetch(url, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options?.headers || {}),
      },
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({ detail: res.statusText }));
      throw new Error(errData.detail || `Server error: ${res.status}`);
    }

    return await res.json();
  } catch (err: any) {
    console.error(`API error at ${endpoint}:`, err);
    throw err;
  }
}

export interface PipelineStreamEvent {
  type: "start" | "stage" | "done" | "error";
  id?: string;
  created_at?: string;
  stage?: string;
  status?: "running" | "completed" | "error";
  duration_ms?: number;
  data?: any;
  run?: PipelineRun;
  error?: string;
}

export const api = {
  getHealth: () => request<{ status: string; active_llm_provider: string }>("/health"),

  analyzeJD: (jd_text: string) =>
    request<JDAnalysis>("/analyze-jd", {
      method: "POST",
      body: JSON.stringify({ jd_text }),
    }),

  matchResume: (jd_analysis: JDAnalysis, resume_text: string) =>
    request<MatchResult>("/match-resume", {
      method: "POST",
      body: JSON.stringify({ jd_analysis, resume_text }),
    }),

  tailorResume: (resume_text: string, jd_analysis: JDAnalysis, gap_analysis: MatchResult) =>
    request<TailoredResume>("/tailor-resume", {
      method: "POST",
      body: JSON.stringify({ resume_text, jd_analysis, gap_analysis }),
    }),

  interviewPrep: (jd_analysis: JDAnalysis, resume_text: string) =>
    request<InterviewPrep>("/interview-prep", {
      method: "POST",
      body: JSON.stringify({ jd_analysis, resume_text }),
    }),

  runPipeline: (jd_text: string, resume_text: string) =>
    request<PipelineRun>("/run-pipeline", {
      method: "POST",
      body: JSON.stringify({ jd_text, resume_text }),
    }),

  runPipelineStream: async (jd_text: string, resume_text: string, onEvent: (ev: PipelineStreamEvent) => void): Promise<void> => {
    const res = await fetch(`${API_BASE}/run-pipeline-stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jd_text, resume_text }),
    });
    if (!res.ok || !res.body) {
      throw new Error((await res.json().catch(() => ({}))).detail || `Server error: ${res.status}`);
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const line of lines) {
        if (line.trim()) onEvent(JSON.parse(line));
      }
    }
    if (buf.trim()) onEvent(JSON.parse(buf));
  },

  getHistory: () => request<RunHistoryItem[]>("/history"),

  getRunById: (run_id: string) => request<PipelineRun>(`/history/${run_id}`),
};
