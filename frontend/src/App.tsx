import { useEffect, useState, useRef } from "react";
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { FileText, Target, Edit3, MessageSquare, Cpu, CheckCircle, ChevronUp, Zap } from "lucide-react";
import { Navbar } from "./components/Navbar";
import { Hero } from "./components/Hero";
import { InputSection } from "./components/InputSection";
import { PipelineStepper } from "./components/PipelineStepper";
import type { StageStatus } from "./components/PipelineStepper";
import { ResultsView } from "./components/ResultsView";
import { HistoryModal } from "./components/HistoryModal";
import ParticleDrift from "./components/ParticleDrift";
import { api } from "./api";
import type { PipelineRun } from "./types";

gsap.registerPlugin(ScrollTrigger);

export default function App() {
  const [jdText, setJdText] = useState("");
  const [resumeText, setResumeText] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [pipelineRun, setPipelineRun] = useState<PipelineRun | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  // DOM refs for scroll-driven UI — avoids setState re-renders on every scroll tick
  const progressBarRef = useRef<HTMLDivElement>(null);
  const floatingHudRef = useRef<HTMLDivElement>(null);

  const [stages, setStages] = useState([
    { id: "jd_analysis",    name: "JD Analysis Agent",    role: "Parses requirements, seniority & keywords", icon: FileText,    status: "idle" as StageStatus, durationMs: undefined as number | undefined },
    { id: "resume_matching",name: "Resume Matching Agent", role: "Semantic embeddings & gap analysis",        icon: Target,      status: "idle" as StageStatus, durationMs: undefined as number | undefined },
    { id: "resume_tailoring",name: "Resume Tailoring Agent",role: "Elevates bullets without hallucination",  icon: Edit3,       status: "idle" as StageStatus, durationMs: undefined as number | undefined },
    { id: "interview_prep", name: "Interview Prep Agent",  role: "Technical & behavioral talking points",    icon: MessageSquare,status:"idle" as StageStatus, durationMs: undefined as number | undefined },
  ]);

  const lenisRef = useRef<Lenis | null>(null);
  const stepperRef = useRef<HTMLDivElement>(null);
  const howItWorksRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const lenis = new Lenis({
      duration: 1.2,
      easing: t => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
    });
    lenisRef.current = lenis;

    // Drive scroll-UI directly on DOM refs — no React setState, no re-renders
    lenis.on("scroll", () => {
      ScrollTrigger.update();
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      const progress = maxScroll > 0 ? Math.min(1, Math.max(0, window.scrollY / maxScroll)) : 0;
      if (progressBarRef.current) {
        progressBarRef.current.style.width = `${progress * 100}%`;
      }
      if (floatingHudRef.current) {
        const visible = window.scrollY > 400;
        floatingHudRef.current.style.opacity = visible ? "1" : "0";
        floatingHudRef.current.style.pointerEvents = visible ? "auto" : "none";
        floatingHudRef.current.style.transform = visible ? "translateY(0)" : "translateY(12px)";
      }
    });

    const updateRaf = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(updateRaf);
    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(updateRaf);
      lenis.destroy();
      ScrollTrigger.getAll().forEach(t => t.kill());
    };
  }, []);

  useEffect(() => {
    const ctx = gsap.context(() => {
      if (howItWorksRef.current) {
        const header = howItWorksRef.current.querySelector(".how-header");
        const cards = howItWorksRef.current.querySelectorAll(".step-card");
        if (header) {
          gsap.from(header, {
            opacity: 0,
            y: 30,
            duration: 0.8,
            ease: "power3.out",
            scrollTrigger: {
              trigger: howItWorksRef.current,
              start: "top 80%",
            },
          });
        }
        if (cards.length) {
          gsap.from(cards, {
            opacity: 0,
            y: 40,
            duration: 0.75,
            stagger: 0.12,
            ease: "power3.out",
            scrollTrigger: {
              trigger: howItWorksRef.current,
              start: "top 72%",
            },
          });
        }
      }
    });

    return () => ctx.revert();
  }, []);

  const scrollTo = (selector: string) => {
    const el = document.querySelector(selector);
    if (el && lenisRef.current) lenisRef.current.scrollTo(el as HTMLElement, { offset: -70 });
  };

  const handleRunPipeline = async () => {
    if (!jdText.trim() || !resumeText.trim()) return;
    setIsLoading(true);
    setErrorMessage(null);
    setPipelineRun({
      id: "streaming",
      created_at: new Date().toISOString(),
      jd_text: jdText,
      resume_text: resumeText,
      status: "in_progress",
    });
    setStages(prev => prev.map(s => ({ ...s, status: "idle", durationMs: undefined })));
    if (stepperRef.current && lenisRef.current) lenisRef.current.scrollTo(stepperRef.current, { offset: -80 });

    const stageField: Record<string, keyof PipelineRun> = {
      jd_analysis: "jd_analysis",
      resume_matching: "match_result",
      resume_tailoring: "tailored_resume",
      interview_prep: "interview_prep",
    };

    try {
      await api.runPipelineStream(jdText, resumeText, (ev) => {
        if (ev.type === "start" && ev.id) {
          setPipelineRun(prev => prev ? { ...prev, id: ev.id!, created_at: ev.created_at || prev.created_at } : prev);
        } else if (ev.type === "stage" && ev.stage) {
          setStages(prev => prev.map(s => s.id === ev.stage
            ? { ...s, status: ev.status || s.status, durationMs: ev.duration_ms ?? s.durationMs }
            : s
          ));
          if (ev.status === "completed" && ev.data) {
            const field = stageField[ev.stage];
            setPipelineRun(prev => {
              if (!prev) return prev;
              const next: PipelineRun = { ...prev, [field]: ev.data };
              if (ev.stage === "jd_analysis") next.role_title = ev.data.role_title;
              if (ev.stage === "resume_matching") next.match_score = ev.data.match_score;
              return next;
            });
          }
        } else if (ev.type === "done" && ev.run) {
          setPipelineRun(ev.run);
        } else if (ev.type === "error") {
          throw new Error(ev.error || "Pipeline execution failed.");
        }
      });
    } catch (err: any) {
      setErrorMessage(err.message || "Pipeline failed. Ensure the FastAPI backend is running on port 8010.");
      setStages(prev => prev.map(s => s.status === "running" ? { ...s, status: "error" } : s));
    } finally {
      setIsLoading(false);
    }
  };

  const handleSelectHistoryRun = (run: PipelineRun) => {
    setPipelineRun(run);
    setJdText(run.jd_text || "");
    setResumeText(run.resume_text || "");
    setStages(prev => prev.map(s => ({ ...s, status: "completed", durationMs: run.stage_times?.[s.id] || 250 })));
    if (stepperRef.current && lenisRef.current) lenisRef.current.scrollTo(stepperRef.current, { offset: -80 });
  };

  // How it works steps config
  const steps = [
    { n: "01", title: "JD Analysis Agent", desc: "Extracts role title, seniority tier, non-negotiable skills, nice-to-haves, and ATS keywords into a strict Pydantic JSON schema.", color: "#6366f1", glow: "rgba(99,102,241,0.25)" },
    { n: "02", title: "Resume Matching Agent", desc: "Computes cosine semantic similarity with sentence-transformers embeddings to score candidate alignment, matched skills, and gap areas.", color: "#10b981", glow: "rgba(16,185,129,0.2)" },
    { n: "03", title: "Resume Tailoring Agent", desc: "Rewrites weak bullets using the Google X-Y-Z formula (action + metric + impact) — grounded in real experience, no hallucination.", color: "#a855f7", glow: "rgba(168,85,247,0.2)" },
    { n: "04", title: "Interview Prep Agent", desc: "Generates realistic technical and STAR behavioral questions, equipping you with talking points anchored in your actual projects.", color: "#22d3ee", glow: "rgba(34,211,238,0.2)" },
  ];

  return (
    <div style={{ minHeight: "100vh", background: "#08090f", color: "#e2e8f0", overflowX: "hidden", position: "relative" }}>
      {/* Top scroll progress bar — width driven by DOM ref, no React re-render */}
      <div style={{
        position: "fixed", top: 0, left: 0, right: 0, height: 3, zIndex: 9999,
        pointerEvents: "none",
      }}>
        <div
          ref={progressBarRef}
          style={{
            height: "100%", width: "0%",
            background: "linear-gradient(90deg, #6366f1, #a855f7, #22d3ee)",
            boxShadow: "0 0 12px rgba(34,211,238,0.6), 0 0 5px rgba(99,102,241,0.8)",
          }}
        />
      </div>

      {/* WebGL Particle Drift Background */}
      <ParticleDrift
        style={{ position: "fixed", inset: 0, zIndex: 0, pointerEvents: "none" }}
        background="transparent"
        baseColor="#6366f1"
        accentColor="#22d3ee"
        density={90}
        speed={40}
        dotSize={4.5}
        hover={160}
        linkDistance={160}
        interactiveOnWindow={true}
      />

      {/* Global grid overlay */}
      <div style={{
        position: "fixed", inset: 0, pointerEvents: "none", zIndex: 1,
        backgroundImage: "linear-gradient(rgba(99,102,241,0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(99,102,241,0.03) 1px, transparent 1px)",
        backgroundSize: "40px 40px",
      }} />

      <div style={{ position: "relative", zIndex: 2 }}>
        <Navbar onOpenHistory={() => setHistoryOpen(true)} onGetStarted={() => scrollTo("#pipeline")} />

        <Hero onStartPipeline={() => scrollTo("#pipeline")} onHowItWorks={() => scrollTo("#how-it-works")} isProcessing={isLoading} />

        {/* Input Section */}
        <InputSection
          jdText={jdText} setJdText={setJdText}
          resumeText={resumeText} setResumeText={setResumeText}
          onRunPipeline={handleRunPipeline} isLoading={isLoading}
        />

        {/* Pipeline Stepper */}
        <div ref={stepperRef} style={{ width: "100%", maxWidth: 1280, margin: "0 auto", padding: "0 24px 48px", scrollMarginTop: 88 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Cpu size={16} color="#22d3ee" />
              <span style={{
                fontFamily: "'Outfit', sans-serif", fontWeight: 700, fontSize: 13,
                textTransform: "uppercase", letterSpacing: "0.12em", color: "#94a3b8",
              }}>
                Multi-Agent Execution Pipeline
              </span>
            </div>
            {pipelineRun && (
              <span style={{ display: "flex", alignItems: "center", gap: 6, fontFamily: "'JetBrains Mono', monospace", fontSize: 11.5, color: pipelineRun.status === "in_progress" ? "#22d3ee" : "#10b981" }}>
                <CheckCircle size={13} /> {pipelineRun.status === "in_progress" ? "Streaming Live..." : "Complete"}
              </span>
            )}
          </div>
          <PipelineStepper stages={stages} />
        </div>

        {/* Error */}
        {errorMessage && (
          <div style={{ width: "100%", maxWidth: 1280, margin: "0 auto", padding: "0 24px 24px" }}>
            <div style={{
              padding: "16px 20px", borderRadius: 14,
              background: "rgba(244,63,94,0.08)", border: "1px solid rgba(244,63,94,0.25)",
              fontFamily: "'Inter', sans-serif", fontSize: 14, color: "#fda4af",
              display: "flex", justifyContent: "space-between", alignItems: "center",
            }}>
              <span>{errorMessage}</span>
              <button
                onClick={() => setErrorMessage(null)}
                style={{ background: "none", border: "none", cursor: "pointer", fontFamily: "'Inter', sans-serif", fontSize: 12, color: "#64748b", textDecoration: "underline" }}
              >Dismiss</button>
            </div>
          </div>
        )}

        {/* Results */}
        {pipelineRun && <ResultsView runData={pipelineRun} />}

        {/* How It Works */}
        <section ref={howItWorksRef} id="how-it-works" style={{ width: "100%", maxWidth: 1280, margin: "0 auto", padding: "60px 24px 80px", scrollMarginTop: 88 }}>
          <div className="how-header" style={{ textAlign: "center", maxWidth: 600, margin: "0 auto 52px" }}>
            <span style={{
              fontFamily: "'JetBrains Mono', monospace", fontSize: 11,
              textTransform: "uppercase", letterSpacing: "0.18em", color: "#22d3ee",
            }}>
              Autonomous Architecture
            </span>
            <h2 style={{
              fontFamily: "'Outfit', sans-serif", fontWeight: 900,
              fontSize: "clamp(28px, 4vw, 40px)", color: "white",
              letterSpacing: "-0.025em", marginTop: 8,
            }}>
              How Career Copilot Works
            </h2>
            <p style={{ fontFamily: "'Inter', sans-serif", fontSize: 15, color: "#64748b", marginTop: 12, lineHeight: 1.7 }}>
              Four specialized agents coordinated by the AURA Orchestrator pass structured JSON across a validated pipeline, persisting every run's state to SQLite.
            </p>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 20 }} className="steps-grid">
            {steps.map(step => (
              <div
                key={step.n}
                className="step-card"
                style={{
                  padding: "24px 20px", borderRadius: 20,
                  background: "rgba(10,13,22,0.75)", backdropFilter: "blur(16px)",
                  border: "1px solid rgba(255,255,255,0.07)",
                  borderTop: `2px solid ${step.color}60`,
                  boxShadow: "0 8px 32px -12px rgba(0,0,0,0.5)",
                  transition: "transform 0.25s ease, box-shadow 0.25s ease, border-color 0.25s ease",
                }}
                onMouseEnter={e => {
                  e.currentTarget.style.transform = "translateY(-4px)";
                  e.currentTarget.style.boxShadow = `0 20px 50px -12px ${step.glow}`;
                  e.currentTarget.style.borderColor = `${step.color}55`;
                }}
                onMouseLeave={e => {
                  e.currentTarget.style.transform = "";
                  e.currentTarget.style.boxShadow = "0 8px 32px -12px rgba(0,0,0,0.5)";
                  e.currentTarget.style.borderColor = "rgba(255,255,255,0.07)";
                }}
              >
                <div style={{
                  width: 44, height: 44, borderRadius: 12, marginBottom: 18,
                  background: `${step.color}18`,
                  border: `1px solid ${step.color}30`,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontFamily: "'Outfit', sans-serif", fontWeight: 900, fontSize: 15, color: step.color,
                }}>
                  {step.n}
                </div>
                <h4 style={{ fontFamily: "'Outfit', sans-serif", fontWeight: 700, fontSize: 15.5, color: "#f1f5f9", marginBottom: 8 }}>
                  {step.title}
                </h4>
                <p style={{ fontFamily: "'Inter', sans-serif", fontSize: 13, color: "#64748b", lineHeight: 1.7 }}>
                  {step.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Footer */}
        <footer style={{
          borderTop: "1px solid rgba(255,255,255,0.05)",
          padding: "32px 24px", textAlign: "center",
        }}>
          <div style={{ maxWidth: 1280, margin: "0 auto", display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
            <p style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, color: "#475569" }}>
              © 2026 Career Copilot · Multi-Agent AI Job-Search Orchestration
            </p>
            <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
              {[
                { label: "Copilot Pipeline", href: "#pipeline" },
                { label: "How It Works", href: "#how-it-works" },
              ].map(l => (
                <a key={l.label} href={l.href} style={{ fontFamily: "'Inter', sans-serif", fontSize: 13, color: "#475569", textDecoration: "none", transition: "color 0.2s" }}
                  onMouseEnter={e => e.currentTarget.style.color = "#94a3b8"}
                  onMouseLeave={e => e.currentTarget.style.color = "#475569"}
                >{l.label}</a>
              ))}
              <button
                onClick={() => setHistoryOpen(true)}
                style={{ background: "none", border: "none", cursor: "pointer", fontFamily: "'Inter', sans-serif", fontSize: 13, color: "#475569", transition: "color 0.2s" }}
                onMouseEnter={e => e.currentTarget.style.color = "#94a3b8"}
                onMouseLeave={e => e.currentTarget.style.color = "#475569"}
              >Past Runs</button>
            </div>
          </div>
        </footer>
      </div>

      {/* Floating HUD — always rendered, shown/hidden via opacity DOM ref */}
      <div
        ref={floatingHudRef}
        style={{
          position: "fixed", bottom: 28, right: 28, zIndex: 90,
          display: "flex", alignItems: "center", gap: 10,
          opacity: 0, pointerEvents: "none",
          transform: "translateY(12px)",
          transition: "opacity 0.25s ease, transform 0.25s ease",
        }}
      >
          <button
            onClick={() => scrollTo("#pipeline")}
            style={{
              display: "flex", alignItems: "center", gap: 8,
              padding: "10px 18px", borderRadius: 9999,
              background: "rgba(13, 17, 30, 0.88)", backdropFilter: "blur(16px)",
              border: "1px solid rgba(99, 102, 241, 0.4)",
              color: "#f1f5f9", cursor: "pointer",
              fontFamily: "'Outfit', sans-serif", fontWeight: 700, fontSize: 12.5,
              boxShadow: "0 8px 30px -6px rgba(0,0,0,0.65), 0 0 20px -4px rgba(99,102,241,0.35)",
              transition: "all 0.2s ease",
            }}
            onMouseEnter={e => {
              e.currentTarget.style.transform = "translateY(-2px)";
              e.currentTarget.style.borderColor = "rgba(34, 211, 238, 0.7)";
              e.currentTarget.style.boxShadow = "0 12px 35px -6px rgba(0,0,0,0.7), 0 0 24px -2px rgba(34,211,238,0.4)";
            }}
            onMouseLeave={e => {
              e.currentTarget.style.transform = "";
              e.currentTarget.style.borderColor = "rgba(99, 102, 241, 0.4)";
              e.currentTarget.style.boxShadow = "0 8px 30px -6px rgba(0,0,0,0.65), 0 0 20px -4px rgba(99,102,241,0.35)";
            }}
          >
            <Zap size={14} color="#22d3ee" />
            <span>Workspace</span>
          </button>

          <button
            onClick={() => {
              if (lenisRef.current) lenisRef.current.scrollTo(0, { duration: 1.2 });
              else window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            style={{
              width: 42, height: 42, borderRadius: "50%",
              display: "flex", alignItems: "center", justifyContent: "center",
              background: "rgba(13, 17, 30, 0.88)", backdropFilter: "blur(16px)",
              border: "1px solid rgba(255, 255, 255, 0.14)",
              color: "#cbd5e1", cursor: "pointer",
              boxShadow: "0 8px 30px -6px rgba(0,0,0,0.65)",
              transition: "all 0.2s ease",
            }}
            title="Scroll to Top"
            onMouseEnter={e => {
              e.currentTarget.style.transform = "translateY(-2px)";
              e.currentTarget.style.color = "white";
              e.currentTarget.style.borderColor = "rgba(255, 255, 255, 0.35)";
            }}
            onMouseLeave={e => {
              e.currentTarget.style.transform = "";
              e.currentTarget.style.color = "#cbd5e1";
              e.currentTarget.style.borderColor = "rgba(255, 255, 255, 0.14)";
            }}
          >
            <ChevronUp size={18} />
          </button>
      </div>

      <HistoryModal isOpen={historyOpen} onClose={() => setHistoryOpen(false)} onSelectRun={handleSelectHistoryRun} />

      <style>{`
        .steps-grid { grid-template-columns: repeat(4,1fr); }
        @media (max-width: 900px) { .steps-grid { grid-template-columns: repeat(2,1fr); } }
        @media (max-width: 560px) { .steps-grid { grid-template-columns: 1fr; } }
      `}</style>
    </div>
  );
}
