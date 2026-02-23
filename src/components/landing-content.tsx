"use client";

import { useState, useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";

/* ────────────────────────────────────────────────
   Blue Orange Digital — Helm Landing Page
   Design: Mission Control × Editorial
   Fonts: Syne (display) + DM Sans (body)
   ──────────────────────────────────────────────── */

const NAVY = "#0F1D2F";
const NAVY_MID = "#162A42";
const NAVY_LIGHT = "#1E3654";
const ORANGE = "#FF6B2C";
const CREAM = "#F7F5F0";
const SLATE = "#94A3B8";

const NAV_SECTIONS = [
  { id: "what", label: "What is Helm?" },
  { id: "guide", label: "User Guide" },
  { id: "admin", label: "Admin" },
  { id: "build", label: "Build" },
  { id: "claude", label: "Claude Code" },
];

/* ─── Scroll-triggered reveal ─── */
function Reveal({
  children,
  className = "",
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          obs.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={className}
      style={{
        opacity: visible ? 1 : 0,
        transform: visible ? "translateY(0)" : "translateY(32px)",
        transition: `opacity 0.7s cubic-bezier(0.22,1,0.36,1) ${delay}ms, transform 0.7s cubic-bezier(0.22,1,0.36,1) ${delay}ms`,
      }}
    >
      {children}
    </div>
  );
}

/* ─── Grain overlay ─── */
function GrainOverlay() {
  return (
    <div
      className="animate-grain pointer-events-none fixed inset-0 z-[100] opacity-[0.025]"
      style={{
        backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`,
        width: "200%",
        height: "200%",
      }}
    />
  );
}

/* ─── Diagonal divider ─── */
function DiagonalDivider({
  from,
  to,
  flip,
}: {
  from: string;
  to: string;
  flip?: boolean;
}) {
  return (
    <div className="relative h-20 md:h-32" style={{ background: from }}>
      <svg
        viewBox="0 0 1440 100"
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full"
      >
        <polygon
          points={flip ? "0,100 1440,0 1440,100" : "0,0 1440,100 0,100"}
          fill={to}
        />
      </svg>
    </div>
  );
}

/* ─── Geometric accent ─── */
function GeoAccent({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 80 80"
      fill="none"
      className={`pointer-events-none ${className}`}
    >
      <rect
        x="4"
        y="4"
        width="72"
        height="72"
        rx="4"
        stroke={ORANGE}
        strokeWidth="1.5"
        opacity="0.3"
      />
      <rect
        x="16"
        y="16"
        width="48"
        height="48"
        rx="3"
        stroke={ORANGE}
        strokeWidth="1"
        opacity="0.15"
      />
      <circle cx="40" cy="40" r="6" fill={ORANGE} opacity="0.2" />
    </svg>
  );
}

interface LandingContentProps {
  isLoggedIn: boolean;
}

export function LandingContent({ isLoggedIn }: LandingContentProps) {
  const [activeSection, setActiveSection] = useState("");
  const [showTechnical, setShowTechnical] = useState(false);
  const [scrollY, setScrollY] = useState(0);

  const ctaHref = isLoggedIn ? "/dashboard" : "/api/auth/signin";
  const ctaLabel = isLoggedIn ? "Enter the App" : "Log In";

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActiveSection(entry.target.id);
        }
      },
      { rootMargin: "-40% 0px -40% 0px" },
    );
    for (const s of NAV_SECTIONS) {
      const el = document.getElementById(s.id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onScroll = () => setScrollY(window.scrollY);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div
      className="min-h-screen"
      style={{ fontFamily: "'DM Sans', sans-serif", background: CREAM }}
    >
      <GrainOverlay />

      {/* ─── Sticky CTA ─── */}
      <div className="fixed right-5 bottom-5 z-50">
        <Link
          href={ctaHref}
          className="animate-pulse-glow group flex items-center gap-2.5 rounded-full px-7 py-3.5 text-[15px] font-semibold text-white transition-all hover:scale-105 active:scale-95"
          style={{ background: ORANGE }}
        >
          {ctaLabel}
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="transition-transform group-hover:translate-x-0.5"
          >
            <path d="M5 12h14M12 5l7 7-7 7" />
          </svg>
        </Link>
      </div>

      {/* ─── Nav ─── */}
      <nav
        className="sticky top-0 z-40 border-b backdrop-blur-xl transition-all duration-300"
        style={{
          background:
            scrollY > 50
              ? `${NAVY}ee`
              : `${NAVY}cc`,
          borderColor: `${ORANGE}15`,
        }}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-3">
          <div className="flex items-center gap-3">
            <div
              className="flex h-8 w-8 items-center justify-center rounded-md text-sm font-extrabold text-white"
              style={{
                background: `linear-gradient(135deg, ${ORANGE}, #FF8F5C)`,
              }}
            >
              H
            </div>
            <span
              className="text-[17px] font-bold tracking-tight text-white"
              style={{ fontFamily: "'Syne', sans-serif" }}
            >
              Helm
            </span>
          </div>

          <div className="hidden items-center gap-0.5 md:flex">
            {NAV_SECTIONS.map((s) => (
              <a
                key={s.id}
                href={`#${s.id}`}
                className="rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-all duration-200"
                style={{
                  color:
                    activeSection === s.id ? ORANGE : `${SLATE}`,
                  background:
                    activeSection === s.id
                      ? `${ORANGE}15`
                      : "transparent",
                }}
              >
                {s.label}
              </a>
            ))}
          </div>

          <Link
            href={ctaHref}
            className="flex items-center gap-1.5 rounded-full px-5 py-2 text-[13px] font-semibold text-white transition-all hover:brightness-110"
            style={{ background: ORANGE }}
          >
            {ctaLabel}
            <span className="text-[11px]">&rarr;</span>
          </Link>
        </div>
      </nav>

      {/* ═══════════════════════════════════════════
          HERO
          ═══════════════════════════════════════════ */}
      <section
        className="relative overflow-hidden px-6 pt-24 pb-0 md:pt-32"
        style={{
          background: `linear-gradient(160deg, ${NAVY} 0%, ${NAVY_MID} 50%, ${NAVY_LIGHT} 100%)`,
        }}
      >
        {/* Dot grid bg */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage: `radial-gradient(${ORANGE} 1px, transparent 1px)`,
            backgroundSize: "32px 32px",
            transform: `translateY(${scrollY * 0.05}px)`,
          }}
        />

        {/* Geometric accents */}
        <GeoAccent className="absolute top-20 left-10 h-20 w-20 opacity-40 md:h-28 md:w-28" />
        <GeoAccent className="absolute right-16 bottom-40 h-16 w-16 rotate-45 opacity-30 md:h-24 md:w-24" />

        {/* Floating status bar */}
        <div className="animate-float-in relative mx-auto max-w-5xl">
          <div className="mb-10 flex items-center justify-center">
            <div
              className="flex items-center gap-3 rounded-full border px-5 py-2"
              style={{
                borderColor: `${ORANGE}30`,
                background: `${ORANGE}08`,
              }}
            >
              <span
                className="h-2 w-2 animate-pulse rounded-full"
                style={{ background: ORANGE }}
              />
              <span
                className="text-[13px] font-medium tracking-wide uppercase"
                style={{ color: `${ORANGE}cc`, fontFamily: "'DM Sans', sans-serif" }}
              >
                Powered by Blue Orange Digital
              </span>
            </div>
          </div>

          <h1
            className="mx-auto mb-8 max-w-4xl text-center text-[clamp(2.5rem,6vw,4.5rem)] leading-[1.05] font-extrabold tracking-tight text-white"
            style={{ fontFamily: "'Syne', sans-serif" }}
          >
            Your AI crew.{" "}
            <span
              style={{
                background: `linear-gradient(135deg, ${ORANGE}, #FFB088)`,
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
              }}
            >
              Orchestrated.
            </span>
            <br />
            <span className="text-[0.65em] font-medium tracking-normal" style={{ color: SLATE }}>
              Multi-step workflows that research, draft, and execute — while you
              stay in control.
            </span>
          </h1>

          <div
            className="mx-auto mb-16 max-w-2xl text-center text-[17px] leading-relaxed"
            style={{ color: `${SLATE}` }}
          >
            Helm runs structured AI agents across your tools. They follow
            multi-stage campaigns, write in your voice, and pause for your
            approval at every checkpoint. Not another chatbot — a crew that does real work.
          </div>

          <div className="flex flex-wrap items-center justify-center gap-4 pb-20">
            <Link
              href={ctaHref}
              className="group flex items-center gap-2 rounded-full px-8 py-3.5 text-[16px] font-semibold text-white shadow-lg transition-all hover:scale-[1.03] hover:shadow-xl"
              style={{
                background: `linear-gradient(135deg, ${ORANGE}, #FF8F5C)`,
                boxShadow: `0 8px 32px ${ORANGE}40`,
              }}
            >
              {isLoggedIn ? "Get Started" : "Log In to Get Started"}
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="transition-transform group-hover:translate-x-0.5"
              >
                <path d="M5 12h14M12 5l7 7-7 7" />
              </svg>
            </Link>
            <a
              href="#guide"
              className="rounded-full border px-8 py-3.5 text-[16px] font-medium transition-all hover:bg-white/5"
              style={{
                borderColor: "rgba(255,255,255,0.15)",
                color: "rgba(255,255,255,0.7)",
              }}
            >
              See How It Works
            </a>
          </div>

          {/* Ticker */}
          <div className="overflow-hidden border-t pb-1" style={{ borderColor: `${ORANGE}15` }}>
            <div className="animate-ticker flex whitespace-nowrap py-4">
              {[...Array(2)].map((_, i) => (
                <div key={i} className="flex items-center gap-8 pr-8">
                  {[
                    "RESEARCH",
                    "DRAFT",
                    "REVIEW",
                    "APPROVE",
                    "DEPLOY",
                    "FOLLOW UP",
                    "SYNC",
                    "REPORT",
                  ].map((word) => (
                    <span
                      key={`${i}-${word}`}
                      className="flex items-center gap-3 text-[11px] font-bold tracking-[0.25em] uppercase"
                      style={{ color: `${ORANGE}40` }}
                    >
                      <span
                        className="h-1 w-1 rounded-full"
                        style={{ background: `${ORANGE}60` }}
                      />
                      {word}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <DiagonalDivider from={NAVY_LIGHT} to={CREAM} />

      {/* ═══════════════════════════════════════════
          WHAT IS HELM?
          ═══════════════════════════════════════════ */}
      <section id="what" className="px-6 py-24">
        <div className="mx-auto max-w-6xl">
          <Reveal>
            <div className="mb-16 text-center">
              <span
                className="mb-4 inline-block rounded-full px-4 py-1.5 text-[11px] font-bold tracking-[0.2em] uppercase"
                style={{
                  background: `${ORANGE}10`,
                  color: ORANGE,
                  border: `1px solid ${ORANGE}20`,
                }}
              >
                The Big Picture
              </span>
              <h2
                className="mt-5 text-4xl font-extrabold tracking-tight md:text-5xl"
                style={{
                  fontFamily: "'Syne', sans-serif",
                  color: NAVY,
                }}
              >
                What is Helm?
              </h2>
              <p
                className="mx-auto mt-5 max-w-2xl text-[17px] leading-relaxed"
                style={{ color: "#5A6B7F" }}
              >
                Helm orchestrates AI agents that do real work across your tools —
                not just chat. Each agent follows a structured workflow, asks for
                your approval at key moments, and learns your voice over time.
              </p>
            </div>
          </Reveal>

          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {[
              {
                icon: (
                  <svg viewBox="0 0 32 32" fill="none" className="h-7 w-7">
                    <rect x="4" y="4" width="24" height="24" rx="6" stroke={ORANGE} strokeWidth="2" />
                    <circle cx="12" cy="13" r="2.5" fill={ORANGE} />
                    <circle cx="20" cy="13" r="2.5" fill={ORANGE} />
                    <path d="M11 20c1-1.5 3-2.5 5-2.5s4 1 5 2.5" stroke={ORANGE} strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                ),
                title: "Agents That Actually Do Things",
                desc: "Your agents research companies, draft personalized emails, update your CRM, deploy event pages, and manage outreach campaigns from start to finish.",
              },
              {
                icon: (
                  <svg viewBox="0 0 32 32" fill="none" className="h-7 w-7">
                    <path d="M6 16h4l3-8 4 16 3-8h6" stroke={ORANGE} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                ),
                title: "Multi-Stage Workflows",
                desc: "Every campaign follows a structured pipeline. Agents move through stages automatically, pausing only when they need your sign-off.",
              },
              {
                icon: (
                  <svg viewBox="0 0 32 32" fill="none" className="h-7 w-7">
                    <path d="M8 24V10l4-4h8l4 4v14" stroke={ORANGE} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M12 18h8M12 22h5" stroke={ORANGE} strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                ),
                title: "Writes Like You",
                desc: "Helm learns your writing style during onboarding — tone, sign-off, formality. Every piece of content sounds like you wrote it.",
              },
              {
                icon: (
                  <svg viewBox="0 0 32 32" fill="none" className="h-7 w-7">
                    <path d="M16 6v6M16 24v2M6 16h2M24 16h2" stroke={ORANGE} strokeWidth="2" strokeLinecap="round" />
                    <circle cx="16" cy="16" r="5" stroke={ORANGE} strokeWidth="2" />
                    <path d="M16 14v4l2 1" stroke={ORANGE} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                ),
                title: "Approvals, Not Surprises",
                desc: "Nothing goes out without your OK. Agents surface approval requests in-app and via Slack with automatic reminders. After three follow-ups, unresolved items escalate to an admin.",
              },
              {
                icon: (
                  <svg viewBox="0 0 32 32" fill="none" className="h-7 w-7">
                    <rect x="5" y="8" width="22" height="16" rx="4" stroke={ORANGE} strokeWidth="2" />
                    <path d="M10 16h2M14 16h2M18 16h2" stroke={ORANGE} strokeWidth="2" strokeLinecap="round" />
                  </svg>
                ),
                title: "Chat With Your Agents",
                desc: "Have a conversation with any agent. It knows your active campaigns, pending actions, and context. Start new work or check on what's running.",
              },
              {
                icon: (
                  <svg viewBox="0 0 32 32" fill="none" className="h-7 w-7">
                    <rect x="6" y="6" width="20" height="20" rx="3" stroke={ORANGE} strokeWidth="2" />
                    <path d="M10 18l4-4 3 3 5-5" stroke={ORANGE} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                ),
                title: "Full Visibility",
                desc: "See running agents, per-agent cost budgets, audit logs, and campaign progress in one dashboard. Set warning and auto-pause thresholds. Every action is logged and traceable.",
              },
            ].map((card, i) => (
              <Reveal key={card.title} delay={i * 100}>
                <div
                  className="group rounded-2xl border p-7 transition-all duration-300 hover:-translate-y-1"
                  style={{
                    background: "white",
                    borderColor: "#E8E4DE",
                    boxShadow: "0 1px 3px rgba(15,29,47,0.04)",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = `${ORANGE}40`;
                    e.currentTarget.style.boxShadow = `0 8px 30px rgba(15,29,47,0.08), 0 0 0 1px ${ORANGE}15`;
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = "#E8E4DE";
                    e.currentTarget.style.boxShadow = "0 1px 3px rgba(15,29,47,0.04)";
                  }}
                >
                  <div
                    className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl"
                    style={{ background: `${ORANGE}08`, border: `1px solid ${ORANGE}15` }}
                  >
                    {card.icon}
                  </div>
                  <h3
                    className="mb-2.5 text-[17px] font-bold tracking-tight"
                    style={{
                      fontFamily: "'Syne', sans-serif",
                      color: NAVY,
                    }}
                  >
                    {card.title}
                  </h3>
                  <p className="text-[14px] leading-relaxed" style={{ color: "#5A6B7F" }}>
                    {card.desc}
                  </p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ─── Pull Quote ─── */}
      <Reveal>
        <div
          className="relative overflow-hidden px-6 py-16"
          style={{
            background: `linear-gradient(135deg, ${ORANGE}, #FF8F5C)`,
          }}
        >
          <div
            className="pointer-events-none absolute inset-0 opacity-10"
            style={{
              backgroundImage: `radial-gradient(white 1px, transparent 1px)`,
              backgroundSize: "24px 24px",
            }}
          />
          <p
            className="relative mx-auto max-w-3xl text-center text-2xl leading-snug font-bold text-white md:text-3xl"
            style={{ fontFamily: "'Syne', sans-serif" }}
          >
            &ldquo;It&rsquo;s like having a team of analysts who never sleep,
            never forget, and always ask before doing anything risky.&rdquo;
          </p>
        </div>
      </Reveal>

      {/* ═══════════════════════════════════════════
          USER GUIDE
          ═══════════════════════════════════════════ */}
      <section id="guide" className="px-6 py-24" style={{ background: CREAM }}>
        <div className="mx-auto max-w-4xl">
          <Reveal>
            <div className="mb-16 text-center">
              <span
                className="mb-4 inline-block rounded-full px-4 py-1.5 text-[11px] font-bold tracking-[0.2em] uppercase"
                style={{
                  background: `${ORANGE}10`,
                  color: ORANGE,
                  border: `1px solid ${ORANGE}20`,
                }}
              >
                Getting Started
              </span>
              <h2
                className="mt-5 text-4xl font-extrabold tracking-tight md:text-5xl"
                style={{ fontFamily: "'Syne', sans-serif", color: NAVY }}
              >
                Your Quick-Start Guide
              </h2>
              <p className="mx-auto mt-5 max-w-xl text-[17px] leading-relaxed" style={{ color: "#5A6B7F" }}>
                No technical skills required. First login to first campaign in minutes.
              </p>
            </div>
          </Reveal>

          <div className="space-y-8">
            {/* First-Time Steps */}
            <Reveal delay={100}>
              <div
                className="overflow-hidden rounded-2xl border"
                style={{ background: "white", borderColor: "#E8E4DE" }}
              >
                <div
                  className="px-8 py-4"
                  style={{
                    background: `linear-gradient(135deg, ${NAVY}, ${NAVY_MID})`,
                  }}
                >
                  <h3
                    className="text-lg font-bold text-white"
                    style={{ fontFamily: "'Syne', sans-serif" }}
                  >
                    First Time? Start Here
                  </h3>
                </div>
                <div className="space-y-0 divide-y" style={{ borderColor: "#F0ECE6" }}>
                  {[
                    {
                      n: "01",
                      title: "Log in with Google SSO",
                      desc: "Click the button above and sign in with your Google account. No passwords — it's the same Google login you already use.",
                    },
                    {
                      n: "02",
                      title: "Complete Your Profile",
                      desc: "Three quick steps: your role & company, communication style preferences, and a writing sample so the AI matches your voice.",
                    },
                    {
                      n: "03",
                      title: "Land on Your Dashboard",
                      desc: "Your home base with active campaigns, running agents, pending approvals, and recent activity — all at a glance.",
                    },
                  ].map((step) => (
                    <div
                      key={step.n}
                      className="flex gap-5 px-8 py-6"
                      style={{ borderColor: "#F0ECE6" }}
                    >
                      <span
                        className="mt-0.5 shrink-0 text-[28px] font-extrabold leading-none"
                        style={{
                          fontFamily: "'Syne', sans-serif",
                          color: `${ORANGE}25`,
                        }}
                      >
                        {step.n}
                      </span>
                      <div>
                        <h4
                          className="mb-1 text-[15px] font-bold"
                          style={{ color: NAVY }}
                        >
                          {step.title}
                        </h4>
                        <p className="text-[14px] leading-relaxed" style={{ color: "#5A6B7F" }}>
                          {step.desc}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </Reveal>

            {/* Day-to-Day */}
            <Reveal delay={200}>
              <div
                className="overflow-hidden rounded-2xl border"
                style={{ background: "white", borderColor: "#E8E4DE" }}
              >
                <div
                  className="px-8 py-4"
                  style={{
                    background: `linear-gradient(135deg, ${NAVY}, ${NAVY_MID})`,
                  }}
                >
                  <h3
                    className="text-lg font-bold text-white"
                    style={{ fontFamily: "'Syne', sans-serif" }}
                  >
                    Day-to-Day: Working With Your Agents
                  </h3>
                </div>
                <div className="space-y-0 divide-y" style={{ borderColor: "#F0ECE6" }}>
                  {[
                    {
                      n: "01",
                      title: "Open Chat",
                      desc: "Click into any agent's chat. New conversations get a greeting asking if you want to start a campaign or check on existing ones.",
                    },
                    {
                      n: "02",
                      title: "Start or Manage a Campaign",
                      desc: "\"Start a new ABM campaign targeting fintech\" or \"What's the status of my Q1 outreach?\" The agent knows your active work.",
                    },
                    {
                      n: "03",
                      title: "Review Approvals",
                      desc: "When an agent finishes a stage, it pauses and asks for your approval — in-app and on Slack. Review, approve, or request changes.",
                    },
                    {
                      n: "04",
                      title: "Check Campaign Progress",
                      desc: "Dashboard shows every campaign with color-coded badges: green (running), red (needs attention), yellow (paused).",
                    },
                  ].map((step) => (
                    <div
                      key={step.n}
                      className="flex gap-5 px-8 py-6"
                      style={{ borderColor: "#F0ECE6" }}
                    >
                      <span
                        className="mt-0.5 shrink-0 text-[28px] font-extrabold leading-none"
                        style={{
                          fontFamily: "'Syne', sans-serif",
                          color: `${ORANGE}25`,
                        }}
                      >
                        {step.n}
                      </span>
                      <div>
                        <h4 className="mb-1 text-[15px] font-bold" style={{ color: NAVY }}>
                          {step.title}
                        </h4>
                        <p className="text-[14px] leading-relaxed" style={{ color: "#5A6B7F" }}>
                          {step.desc}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </Reveal>

            {/* Key Concepts */}
            <Reveal delay={300}>
              <div
                className="overflow-hidden rounded-2xl border"
                style={{ background: "white", borderColor: "#E8E4DE" }}
              >
                <div
                  className="px-8 py-4"
                  style={{
                    background: `linear-gradient(135deg, ${NAVY}, ${NAVY_MID})`,
                  }}
                >
                  <h3
                    className="text-lg font-bold text-white"
                    style={{ fontFamily: "'Syne', sans-serif" }}
                  >
                    Key Concepts (Plain English)
                  </h3>
                </div>
                <div className="grid gap-3 p-6 sm:grid-cols-2">
                  {[
                    {
                      term: "Persona",
                      def: "A named identity for your agents — like a department. 'Sales Bot' or 'Research Assistant.' Each gets its own Slack channel and default workflow.",
                    },
                    {
                      term: "Workflow",
                      def: "A sequence of steps an agent follows. Example: Research \u2192 Draft \u2192 Review \u2192 Send \u2192 Follow Up.",
                    },
                    {
                      term: "Skill",
                      def: "A single capability — 'research a company on Apollo' or 'draft a personalized email.' Skills are the building blocks of workflows.",
                    },
                    {
                      term: "Approval",
                      def: "A checkpoint where the agent pauses and asks you to review before continuing. Nothing leaves without your say-so.",
                    },
                    {
                      term: "Agent Instance",
                      def: "A running persona + workflow combo. Think of it as an active campaign with its own state, budget, and progress.",
                    },
                    {
                      term: "Integrations",
                      def: "Connections to Slack, Apollo, HubSpot, Asana, Google, Luma, Zest, Sanity CMS, and more. Agents use these to do real work in your existing stack.",
                    },
                  ].map((item) => (
                    <div
                      key={item.term}
                      className="rounded-xl p-4"
                      style={{ background: `${CREAM}` }}
                    >
                      <span
                        className="text-[12px] font-bold tracking-wide uppercase"
                        style={{ color: ORANGE }}
                      >
                        {item.term}
                      </span>
                      <p className="mt-1.5 text-[13px] leading-relaxed" style={{ color: "#5A6B7F" }}>
                        {item.def}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════
          ADMIN FEATURES
          ═══════════════════════════════════════════ */}
      <DiagonalDivider from={CREAM} to={NAVY} />
      <section
        id="admin"
        className="relative px-6 py-24"
        style={{
          background: `linear-gradient(170deg, ${NAVY} 0%, ${NAVY_MID} 100%)`,
        }}
      >
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage: `radial-gradient(${ORANGE} 1px, transparent 1px)`,
            backgroundSize: "40px 40px",
          }}
        />
        <div className="relative mx-auto max-w-5xl">
          <Reveal>
            <div className="mb-16 text-center">
              <span
                className="mb-4 inline-block rounded-full border px-4 py-1.5 text-[11px] font-bold tracking-[0.2em] uppercase"
                style={{
                  background: `${ORANGE}10`,
                  color: ORANGE,
                  borderColor: `${ORANGE}25`,
                }}
              >
                For Administrators
              </span>
              <h2
                className="mt-5 text-4xl font-extrabold tracking-tight text-white md:text-5xl"
                style={{ fontFamily: "'Syne', sans-serif" }}
              >
                Admin Features & Access
              </h2>
              <p className="mx-auto mt-5 max-w-xl text-[17px] leading-relaxed" style={{ color: SLATE }}>
                Admins have the keys to the kingdom. Here&rsquo;s what you can do and
                where to find it.
              </p>
            </div>
          </Reveal>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[
              {
                title: "Integrations",
                desc: "Connect 11 services: Slack, Apollo, HubSpot, Asana, Google, Google Analytics, Luma, Zest, Sanity CMS, and more. API keys or OAuth.",
                where: "Integrations",
              },
              {
                title: "Personas & Slack Apps",
                desc: "Create agent personas, each with its own Slack bot app and channel. Assign workflows, configure personality, sync Google Drive folders.",
                where: "Personas / Agents",
              },
              {
                title: "Campaign Assets",
                desc: "End-to-end campaign pipeline: create Luma event pages, build Zest email campaigns, manage Sanity CMS content — all orchestrated by your agents.",
                where: "Personas / Agents",
              },
              {
                title: "Cost Tracking",
                desc: "Monitor AI spend in real time. Set per-agent budgets with configurable warning and auto-pause thresholds.",
                where: "Costs",
              },
              {
                title: "Audit Log",
                desc: "Every action recorded — executions, approvals, profile changes, integrations. Full compliance traceability.",
                where: "Audit Log",
              },
              {
                title: "Skills & Workflows",
                desc: "Build custom skills, compose multi-stage workflows. Set approvals, rejection paths, durations.",
                where: "Skills / Workflows",
              },
              {
                title: "Google Drive Sync",
                desc: "Connect Google Drive folders to personas for automatic knowledge ingestion. Content is synced on a schedule with hash-based deduplication.",
                where: "Personas",
              },
              {
                title: "Profile & Settings",
                desc: "Update business identity, communication preferences, writing style. Changes propagate instantly.",
                where: "Settings",
              },
            ].map((item, i) => (
              <Reveal key={item.title} delay={i * 80}>
                <div
                  className="group rounded-xl border p-6 transition-all duration-300 hover:-translate-y-0.5"
                  style={{
                    background: "rgba(255,255,255,0.03)",
                    borderColor: "rgba(255,255,255,0.06)",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = "rgba(255,255,255,0.06)";
                    e.currentTarget.style.borderColor = `${ORANGE}30`;
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = "rgba(255,255,255,0.03)";
                    e.currentTarget.style.borderColor = "rgba(255,255,255,0.06)";
                  }}
                >
                  <h3
                    className="mb-2 text-[16px] font-bold text-white"
                    style={{ fontFamily: "'Syne', sans-serif" }}
                  >
                    {item.title}
                  </h3>
                  <p className="mb-4 text-[13px] leading-relaxed" style={{ color: SLATE }}>
                    {item.desc}
                  </p>
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold tracking-wide"
                    style={{
                      background: `${ORANGE}12`,
                      color: ORANGE,
                      border: `1px solid ${ORANGE}20`,
                    }}
                  >
                    <span className="h-1 w-1 rounded-full" style={{ background: ORANGE }} />
                    {item.where}
                  </span>
                </div>
              </Reveal>
            ))}
          </div>

          <Reveal delay={500}>
            <div
              className="mt-12 rounded-xl border p-6 text-center"
              style={{
                background: `${ORANGE}08`,
                borderColor: `${ORANGE}20`,
              }}
            >
              <h3
                className="mb-2 text-[16px] font-bold"
                style={{ fontFamily: "'Syne', sans-serif", color: ORANGE }}
              >
                Need Admin Access?
              </h3>
              <p className="text-[14px]" style={{ color: SLATE }}>
                Reach out to your team lead or post in{" "}
                <span className="font-semibold text-white">#helm-support</span> on Slack.
              </p>
            </div>
          </Reveal>
        </div>
      </section>
      <DiagonalDivider from={NAVY_MID} to={CREAM} />

      {/* ═══════════════════════════════════════════
          BUILD YOUR OWN
          ═══════════════════════════════════════════ */}
      <section id="build" className="px-6 py-24" style={{ background: CREAM }}>
        <div className="mx-auto max-w-4xl">
          <Reveal>
            <div className="mb-16 text-center">
              <span
                className="mb-4 inline-block rounded-full px-4 py-1.5 text-[11px] font-bold tracking-[0.2em] uppercase"
                style={{
                  background: `${ORANGE}10`,
                  color: ORANGE,
                  border: `1px solid ${ORANGE}20`,
                }}
              >
                For Power Users
              </span>
              <h2
                className="mt-5 text-4xl font-extrabold tracking-tight md:text-5xl"
                style={{ fontFamily: "'Syne', sans-serif", color: NAVY }}
              >
                Build Your Own Workflows
              </h2>
              <p className="mx-auto mt-5 max-w-xl text-[17px] leading-relaxed" style={{ color: "#5A6B7F" }}>
                Create custom personas, workflows, and skills tailored to your
                team&rsquo;s exact needs.
              </p>
            </div>
          </Reveal>

          <div className="space-y-6">
            {[
              {
                title: "Creating a Persona",
                steps: [
                  "Go to **Sidebar \u2192 Personas** and click **Create Persona**.",
                  "Name it (e.g., \"Enterprise BDR Bot\"), pick a default workflow, assign a Slack channel.",
                  "Configure personality traits via the JSON config \u2014 aggressiveness, follow-up cadence, industry focus.",
                  "Hit **Save**. Your persona is ready to power agent instances.",
                ],
              },
              {
                title: "Building a Workflow",
                steps: [
                  "Go to **Sidebar \u2192 Workflows** and click **Create Workflow**.",
                  "Add skills in order \u2014 each is a pipeline stage: Research \u2192 Enrichment \u2192 Draft \u2192 Review \u2192 Send.",
                  "For each skill, decide: approval required? If rejected, which stage to loop back to?",
                  "Save \u2014 versioned automatically. Iterate without breaking running campaigns.",
                ],
              },
              {
                title: "Creating a Custom Skill",
                steps: [
                  "Go to **Sidebar \u2192 Skills** and click **Create Skill**.",
                  "Name it, pick a category (Research, Outreach, Content, CRM), write the prompt template.",
                  "Assign tools (e.g., apollo.searchPeople, slack.sendMessage) \u2014 integrations the skill can use.",
                  "Optionally set a default approval config (who can approve? binary yes/no or selection?).",
                ],
              },
            ].map((section, si) => (
              <Reveal key={section.title} delay={si * 120}>
                <div
                  className="overflow-hidden rounded-2xl border"
                  style={{ background: "white", borderColor: "#E8E4DE" }}
                >
                  <div className="flex items-center gap-3 border-b px-7 py-5" style={{ borderColor: "#F0ECE6" }}>
                    <span
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-[13px] font-bold text-white"
                      style={{ background: ORANGE }}
                    >
                      {si + 1}
                    </span>
                    <h3
                      className="text-[17px] font-bold"
                      style={{ fontFamily: "'Syne', sans-serif", color: NAVY }}
                    >
                      {section.title}
                    </h3>
                  </div>
                  <div className="space-y-0 divide-y" style={{ borderColor: "#F0ECE6" }}>
                    {section.steps.map((step, i) => (
                      <div key={i} className="flex gap-4 px-7 py-4">
                        <span
                          className="mt-1 shrink-0 text-[12px] font-bold tabular-nums"
                          style={{ color: `${ORANGE}50` }}
                        >
                          {String(i + 1).padStart(2, "0")}
                        </span>
                        <p
                          className="text-[14px] leading-relaxed"
                          style={{ color: "#5A6B7F" }}
                          dangerouslySetInnerHTML={{
                            __html: step.replace(
                              /\*\*(.*?)\*\*/g,
                              `<strong style="color:${NAVY};font-weight:600">$1</strong>`,
                            ),
                          }}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════
          CLAUDE CODE
          ═══════════════════════════════════════════ */}
      <DiagonalDivider from={CREAM} to={NAVY} flip />
      <section
        id="claude"
        className="relative px-6 py-24"
        style={{
          background: `linear-gradient(170deg, ${NAVY} 0%, ${NAVY_MID} 100%)`,
        }}
      >
        <div className="relative mx-auto max-w-4xl">
          <Reveal>
            <div className="mb-10 text-center">
              <span
                className="mb-4 inline-block rounded-full border px-4 py-1.5 text-[11px] font-bold tracking-[0.2em] uppercase"
                style={{
                  background: `${ORANGE}10`,
                  color: ORANGE,
                  borderColor: `${ORANGE}25`,
                }}
              >
                For Developers
              </span>
              <h2
                className="mt-5 text-4xl font-extrabold tracking-tight text-white md:text-5xl"
                style={{ fontFamily: "'Syne', sans-serif" }}
              >
                Interacting via Claude Code
              </h2>
              <p className="mx-auto mt-5 max-w-xl text-[17px] leading-relaxed" style={{ color: SLATE }}>
                Helm is built with Claude Code as a first-class development
                interface. Build features and extend functionality from the terminal.
              </p>
            </div>
          </Reveal>

          <Reveal delay={150}>
            <div className="text-center">
              <button
                onClick={() => setShowTechnical(!showTechnical)}
                className="inline-flex items-center gap-2.5 rounded-full border px-7 py-3 font-semibold transition-all duration-200"
                style={{
                  borderColor: `${ORANGE}30`,
                  background: `${ORANGE}${showTechnical ? "15" : "08"}`,
                  color: ORANGE,
                }}
              >
                {showTechnical ? "Hide" : "Show"} Technical Details
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="transition-transform duration-200"
                  style={{
                    transform: showTechnical ? "rotate(180deg)" : "rotate(0deg)",
                  }}
                >
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>
            </div>
          </Reveal>

          {showTechnical && (
            <div className="mt-10 space-y-5">
              {/* Setup */}
              <div
                className="overflow-hidden rounded-xl border"
                style={{ background: "rgba(255,255,255,0.03)", borderColor: "rgba(255,255,255,0.06)" }}
              >
                <div className="border-b px-6 py-4" style={{ borderColor: "rgba(255,255,255,0.06)" }}>
                  <h3
                    className="text-[15px] font-bold text-white"
                    style={{ fontFamily: "'Syne', sans-serif" }}
                  >
                    Getting Started
                  </h3>
                </div>
                <div
                  className="space-y-2 p-5 font-mono text-[13px]"
                  style={{ background: "rgba(0,0,0,0.2)", color: "#C8D6E5" }}
                >
                  {[
                    { cmd: "git clone <repo-url> && cd helm", comment: "" },
                    { cmd: "pnpm install", comment: "" },
                    { cmd: "cp .env.example .env", comment: "# configure DB & API keys" },
                    { cmd: "pnpm dev", comment: "# starts on localhost:3000" },
                  ].map((line) => (
                    <p key={line.cmd}>
                      <span style={{ color: ORANGE }}>$</span>{" "}
                      {line.cmd}
                      {line.comment && (
                        <span style={{ color: "#4A5568" }}> {line.comment}</span>
                      )}
                    </p>
                  ))}
                </div>
              </div>

              {/* Slash Commands */}
              <div
                className="overflow-hidden rounded-xl border"
                style={{ background: "rgba(255,255,255,0.03)", borderColor: "rgba(255,255,255,0.06)" }}
              >
                <div className="border-b px-6 py-4" style={{ borderColor: "rgba(255,255,255,0.06)" }}>
                  <h3
                    className="text-[15px] font-bold text-white"
                    style={{ fontFamily: "'Syne', sans-serif" }}
                  >
                    Key Slash Commands
                  </h3>
                </div>
                <div className="space-y-2 p-5">
                  {[
                    { cmd: "/start-task", desc: "Begin tracked work \u2014 primes knowledge, assesses complexity, routes to the right workflow" },
                    { cmd: "/brainstorm", desc: "Collaborative design session \u2014 explores approaches, produces a design doc" },
                    { cmd: "/review-design", desc: "5-agent parallel review gate (PM, Architect, Designer, Security, CTO)" },
                    { cmd: "/prime", desc: "Load relevant knowledge base facts before starting work" },
                    { cmd: "/create-issue", desc: "Create a well-structured GitHub Issue with scope and DoD" },
                    { cmd: "/self-reflect", desc: "Extract learnings from recent work into the knowledge base" },
                    { cmd: "/pr-shepherd", desc: "Monitor a PR through CI, reviews, and thread resolution to merge" },
                  ].map((item) => (
                    <div
                      key={item.cmd}
                      className="flex items-start gap-3 rounded-lg px-4 py-3"
                      style={{ background: "rgba(0,0,0,0.15)" }}
                    >
                      <code
                        className="mt-0.5 shrink-0 rounded px-2 py-0.5 text-[12px] font-bold"
                        style={{ background: `${ORANGE}15`, color: ORANGE }}
                      >
                        {item.cmd}
                      </code>
                      <span className="text-[13px] leading-relaxed" style={{ color: SLATE }}>
                        {item.desc}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Architecture + Directories side by side on lg */}
              <div className="grid gap-5 lg:grid-cols-2">
                <div
                  className="overflow-hidden rounded-xl border"
                  style={{ background: "rgba(255,255,255,0.03)", borderColor: "rgba(255,255,255,0.06)" }}
                >
                  <div className="border-b px-6 py-4" style={{ borderColor: "rgba(255,255,255,0.06)" }}>
                    <h3
                      className="text-[15px] font-bold text-white"
                      style={{ fontFamily: "'Syne', sans-serif" }}
                    >
                      Architecture
                    </h3>
                  </div>
                  <div className="space-y-3 p-5">
                    {[
                      ["Framework", "Next.js 16 (App Router)"],
                      ["Database", "PostgreSQL + Prisma ORM"],
                      ["AI Engine", "Anthropic Claude SDK"],
                      ["Auth", "NextAuth.js (Google SSO)"],
                      ["Integrations", "11 adapters (Slack, CRM, CMS\u2026)"],
                      ["Notifications", "Slack + SSE events"],
                      ["Testing", "Vitest + RTL"],
                      ["Quality", "TDD, 100% coverage target"],
                      ["Dev Flow", "Metaswarm orchestration"],
                    ].map(([k, v]) => (
                      <div key={k} className="flex items-center justify-between text-[13px]">
                        <span style={{ color: SLATE }}>{k}</span>
                        <span className="font-medium text-white">{v}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div
                  className="overflow-hidden rounded-xl border"
                  style={{ background: "rgba(255,255,255,0.03)", borderColor: "rgba(255,255,255,0.06)" }}
                >
                  <div className="border-b px-6 py-4" style={{ borderColor: "rgba(255,255,255,0.06)" }}>
                    <h3
                      className="text-[15px] font-bold text-white"
                      style={{ fontFamily: "'Syne', sans-serif" }}
                    >
                      Key Directories
                    </h3>
                  </div>
                  <div className="space-y-1 p-4 font-mono text-[12px]">
                    {[
                      ["src/app/api/", "API routes"],
                      ["src/server/services/", "Business logic"],
                      ["src/server/agents/", "Prompt builders"],
                      ["src/server/integrations/", "Adapters"],
                      ["src/components/", "React UI"],
                      ["prisma/schema.prisma", "DB schema"],
                      ["docs/plans/", "Design docs"],
                      [".beads/knowledge/", "Knowledge base"],
                    ].map(([path, desc]) => (
                      <div
                        key={path}
                        className="flex gap-3 rounded-md px-3 py-2"
                        style={{ background: "rgba(0,0,0,0.15)" }}
                      >
                        <span className="shrink-0" style={{ color: ORANGE }}>
                          {path}
                        </span>
                        <span style={{ color: "#4A5568" }}>{desc}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ═══════════════════════════════════════════
          FOOTER
          ═══════════════════════════════════════════ */}
      <footer
        className="border-t px-6 py-14"
        style={{ background: NAVY, borderColor: "rgba(255,255,255,0.05)" }}
      >
        <div className="mx-auto max-w-4xl text-center">
          <div className="mb-5 flex items-center justify-center gap-3">
            <div
              className="flex h-8 w-8 items-center justify-center rounded-md text-[13px] font-extrabold text-white"
              style={{
                background: `linear-gradient(135deg, ${ORANGE}, #FF8F5C)`,
              }}
            >
              H
            </div>
            <span
              className="text-[17px] font-bold tracking-tight text-white"
              style={{ fontFamily: "'Syne', sans-serif" }}
            >
              Helm
            </span>
          </div>
          <p className="text-[14px]" style={{ color: SLATE }}>
            Built by{" "}
            <a
              href="https://blueorange.digital"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold transition-colors hover:text-white"
              style={{ color: ORANGE }}
            >
              Blue Orange Digital
            </a>
          </p>
          <p className="mt-2 text-[12px]" style={{ color: "#3A4B5F" }}>
            AI Agent Orchestration Platform &middot; Powered by Claude
          </p>
        </div>
      </footer>
    </div>
  );
}
