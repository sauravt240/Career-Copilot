import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

interface AuraCompanionOrbProps {
  isProcessing?: boolean;
}

export const AuraCompanionOrb: React.FC<AuraCompanionOrbProps> = ({ isProcessing = false }) => {
  const dockSocketRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const orbRef = useRef<HTMLDivElement>(null);
  const placeholderRef = useRef<HTMLDivElement>(null);
  const statusTextRef = useRef<HTMLSpanElement>(null);
  const statusDotRef = useRef<HTMLSpanElement>(null);

  // All physics via refs — zero React re-renders on scroll/mouse
  const mouseRef = useRef({ x: -1, y: -1 });
  const posRef = useRef({ x: -1, y: -1 });
  const isDockedRef = useRef(true);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    // Place orb at dock socket initially
    const snapToDock = () => {
      if (!dockSocketRef.current || !orbRef.current) return;
      const r = dockSocketRef.current.getBoundingClientRect();
      posRef.current.x = r.left + r.width / 2;
      posRef.current.y = r.top + r.height / 2;
      mouseRef.current.x = posRef.current.x;
      mouseRef.current.y = posRef.current.y;
    };
    snapToDock();

    const setDocked = (docked: boolean) => {
      if (isDockedRef.current === docked) return;
      isDockedRef.current = docked;

      // Update container border/shadow via DOM
      if (containerRef.current) {
        containerRef.current.style.border = docked
          ? "1px solid rgba(34,211,238,0.35)"
          : "1px dashed rgba(34,211,238,0.2)";
        containerRef.current.style.boxShadow = docked
          ? "0 4px 24px -8px rgba(34,211,238,0.35), inset 0 1px 0 rgba(255,255,255,0.06)"
          : "0 4px 16px -8px rgba(0,0,0,0.5)";
      }
      // Show/hide placeholder ring
      if (placeholderRef.current) {
        placeholderRef.current.style.opacity = docked ? "0" : "1";
      }
      if (dockSocketRef.current) {
        dockSocketRef.current.style.border = docked
          ? "1px solid rgba(34,211,238,0.2)"
          : "1.5px dashed rgba(34,211,238,0.5)";
        dockSocketRef.current.style.background = docked
          ? "rgba(34,211,238,0.04)"
          : "rgba(34,211,238,0.08)";
      }
      if (statusTextRef.current) {
        statusTextRef.current.textContent = docked ? "STATUS: DOCKED" : "STATUS: TRACKING";
        statusTextRef.current.style.color = docked ? "rgba(148,163,184,0.7)" : "#38bdf8";
      }
      if (statusDotRef.current) {
        statusDotRef.current.style.background = docked ? "#10b981" : "#22d3ee";
        statusDotRef.current.style.boxShadow = docked ? "0 0 8px #10b981" : "0 0 8px #22d3ee";
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      mouseRef.current.x = e.clientX;
      mouseRef.current.y = e.clientY;
    };

    const onScroll = () => {
      if (!dockSocketRef.current) {
        setDocked(window.scrollY < 200);
        return;
      }
      const rect = dockSocketRef.current.getBoundingClientRect();
      const inView = rect.top > 20 && rect.bottom < window.innerHeight - 20;
      setDocked(window.scrollY < 240 && inView);
    };

    window.addEventListener("mousemove", onMouseMove, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    // RAF physics loop — no setState, pure DOM mutations
    const tick = () => {
      let targetX: number;
      let targetY: number;

      if (isDockedRef.current && dockSocketRef.current) {
        const r = dockSocketRef.current.getBoundingClientRect();
        targetX = r.left + r.width / 2;
        targetY = r.top + r.height / 2;
      } else {
        targetX = mouseRef.current.x;
        targetY = mouseRef.current.y;
        // Keep inside viewport
        targetX = Math.max(24, Math.min(window.innerWidth - 24, targetX));
        targetY = Math.max(24, Math.min(window.innerHeight - 24, targetY));
      }

      // Init position on first frame
      if (posRef.current.x < 0) {
        posRef.current.x = targetX;
        posRef.current.y = targetY;
      }

      const ease = isDockedRef.current ? 0.14 : 0.10;
      const dx = targetX - posRef.current.x;
      const dy = targetY - posRef.current.y;
      posRef.current.x += dx * ease;
      posRef.current.y += dy * ease;

      if (orbRef.current) {
        const speed = Math.sqrt(dx * dx + dy * dy);
        const stretch = isDockedRef.current ? 1 : Math.min(1.18, 1 + speed * 0.006);
        const angle = speed > 0.5 ? Math.atan2(dy, dx) * (180 / Math.PI) : 0;
        orbRef.current.style.transform =
          `translate3d(${posRef.current.x}px,${posRef.current.y}px,0) translate(-50%,-50%) rotate(${angle}deg) scale(${stretch},${2 - stretch})`;
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("scroll", onScroll);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      {/* ─── Hero Dock Container ─── */}
      <div
        ref={containerRef}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 12,
          padding: "8px 16px 8px 10px",
          borderRadius: 9999,
          background: "rgba(10,13,22,0.85)",
          backdropFilter: "blur(20px)",
          WebkitBackdropFilter: "blur(20px)",
          border: "1px solid rgba(34,211,238,0.35)",
          boxShadow: "0 4px 24px -8px rgba(34,211,238,0.35), inset 0 1px 0 rgba(255,255,255,0.06)",
          transition: "border 0.3s ease, box-shadow 0.3s ease",
          userSelect: "none",
        }}
      >
        {/* Socket */}
        <div
          ref={dockSocketRef}
          style={{
            width: 36, height: 36, borderRadius: "50%",
            display: "flex", alignItems: "center", justifyContent: "center",
            background: "rgba(34,211,238,0.04)",
            border: "1px solid rgba(34,211,238,0.2)",
            transition: "all 0.3s ease",
            position: "relative",
          }}
        >
          {/* Placeholder (hidden while docked) */}
          <div
            ref={placeholderRef}
            style={{
              opacity: 0, transition: "opacity 0.3s ease",
              width: 14, height: 14, borderRadius: "50%",
              border: "1.5px solid rgba(34,211,238,0.6)",
              display: "flex", alignItems: "center", justifyContent: "center",
              animation: "pulse-slow 2s infinite ease-in-out",
            }}
          >
            <div style={{
              width: 4, height: 4, borderRadius: "50%",
              background: "#22d3ee", boxShadow: "0 0 6px #22d3ee",
            }} />
          </div>
        </div>

        {/* Label */}
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{
              fontFamily: "'Outfit', sans-serif", fontWeight: 800,
              fontSize: 11, letterSpacing: "0.15em", textTransform: "uppercase",
              background: "linear-gradient(90deg, #38bdf8, #818cf8)",
              WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
            }}>
              AURA CORE
            </span>
            <span
              ref={statusDotRef}
              style={{
                width: 6, height: 6, borderRadius: "50%",
                background: "#10b981", boxShadow: "0 0 8px #10b981",
                animation: "pulse-slow 1.5s infinite ease-in-out",
              }}
            />
          </div>
          <span
            ref={statusTextRef}
            style={{
              fontFamily: "'JetBrains Mono', monospace", fontSize: 10,
              color: "rgba(148,163,184,0.7)", fontWeight: 600, letterSpacing: "0.05em",
            }}
          >
            STATUS: DOCKED
          </span>
        </div>
      </div>

      {/* ─── Roaming Orb (Portal to body, zero React re-renders) ─── */}
      {createPortal(
        <div
          ref={orbRef}
          style={{
            position: "fixed", top: 0, left: 0,
            width: 38, height: 38,
            zIndex: 99990, pointerEvents: "none",
            willChange: "transform",
          }}
        >
          {/* Glow */}
          <div style={{
            position: "absolute", inset: -14, borderRadius: "50%",
            background: isProcessing
              ? "radial-gradient(circle, rgba(245,158,11,0.5), rgba(34,211,238,0.3), transparent 70%)"
              : "radial-gradient(circle, rgba(34,211,238,0.55) 0%, rgba(99,102,241,0.3) 45%, transparent 72%)",
            filter: "blur(10px)",
            animation: "pulse-slow 2.2s infinite ease-in-out",
          }} />
          {/* Orbit ring */}
          <div style={{
            position: "absolute", inset: -5, borderRadius: "50%",
            border: "1px dashed rgba(34,211,238,0.4)",
            animation: "spin 9s linear infinite",
          }} />
          {/* Orb body */}
          <div style={{
            position: "relative", width: "100%", height: "100%",
            borderRadius: "50%",
            border: "1.5px solid rgba(255,255,255,0.6)",
            overflow: "hidden",
            display: "flex", alignItems: "center", justifyContent: "center",
            background: isProcessing
              ? "radial-gradient(circle at 35% 35%, #fed7aa 0%, #f59e0b 35%, #6366f1 75%, #080a14)"
              : "radial-gradient(circle at 35% 35%, #bae6fd 0%, #38bdf8 32%, #6366f1 72%, #0a0f1d)",
            boxShadow: "0 0 22px rgba(34,211,238,0.65), inset 0 0 12px rgba(255,255,255,0.4), 0 6px 20px rgba(0,0,0,0.7)",
          }}>
            {/* Glare */}
            <div style={{
              position: "absolute", top: 3, left: 6,
              width: 13, height: 6, borderRadius: "50%",
              background: "rgba(255,255,255,0.55)",
              transform: "rotate(-25deg)", filter: "blur(0.8px)",
            }} />
            {/* Core */}
            <div style={{
              width: 7, height: 7, borderRadius: "50%",
              background: "#fff",
              boxShadow: "0 0 8px #fff, 0 0 18px #38bdf8, 0 0 28px rgba(34,211,238,0.9)",
            }} />
          </div>
        </div>,
        document.body
      )}
    </>
  );
};
