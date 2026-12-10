import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Camera,
  ChevronDown,
  Lock,
  Bell,
  Search,
  ShieldCheck,
  Sparkles,
  CheckCircle2,
  MapPin,
} from 'lucide-react';
import { ASSET_IMAGES, SAMPLE_CAMPUS_REPORTS } from '../lib/sampleData';
import type { AppPage, ItemReport } from '../types';
import { ItemImage } from '../components/ItemImage';
import { APPLE_EASE, MagneticButton, MagneticTiltCard, Reveal } from '../components/MotionPrimitives';
import { ThemeToggle } from '../components/ThemeToggle';

interface LandingPageProps {
  isAuthenticated: boolean;
  publicReports: ItemReport[];
  onNavigate: (page: AppPage) => void;
  onSelectReport: (report: ItemReport) => void;
}

const FAQ_ITEMS = [
  {
    q: 'How does Retrace AI match lost items with found submissions?',
    a: 'Every new report is analyzed across four signals: multimodal image similarity, object attributes and descriptions, campus or venue zone proximity, and chronological alignment. Matches are ranked by confidence score and delivered directly to your dashboard.',
  },
  {
    q: 'How do you prevent someone else from claiming my belongings?',
    a: 'When a finder logs an item, distinctive details—such as stickers, engravings, scratches, or accessories—are stored in a private verification vault never shown publicly. Claimants must answer tailored questions about those hidden details before contact is enabled.',
  },
  {
    q: 'Is my email address or phone number ever shared with strangers?',
    a: 'Never. Personal contact details stay strictly private. Once ownership is verified, Retrace opens a built-in private relay thread so both parties can agree on a safe public campus or venue pickup desk.',
  },
  {
    q: 'Can universities, airports, or large events manage disputes?',
    a: 'Yes. Verified administrators have a dedicated console to review reports, inspect AI match confidence, resolve disputed claims, and remove suspicious listings.',
  },
];

export function LandingPage({
  isAuthenticated,
  publicReports,
  onNavigate,
  onSelectReport,
}: LandingPageProps) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const liveFound = publicReports.filter((r) => r.type === 'found').slice(0, 3);
  const showcaseRecovered =
    liveFound.length >= 3
      ? liveFound
      : SAMPLE_CAMPUS_REPORTS.filter((s) => s.type === 'found')
          .slice(0, 3)
          .map((s) => ({
            ...s,
            reporterId: 'sample',
            isSample: true,
          }));

  return (
    <div className="min-h-screen bg-white dark:bg-[#0B0B0D] text-[#1D1D1F] dark:text-[#F5F5F7]">
      {/* Apple Translucent 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 bg-white/80 dark:bg-[#0B0B0D]/80 backdrop-blur-xl border-b border-black/[0.06] dark:border-white/[0.08]">
        <div className="max-w-[1160px] mx-auto px-6 h-14 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => onNavigate('landing')}
            className="text-[19px] font-semibold tracking-[-0.018em] text-[#1D1D1F] dark:text-[#F5F5F7] hover:text-[#0071E3] dark:hover:text-[#0A84FF] transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Retrace
          </button>

          <nav className="hidden md:flex items-center gap-2 text-[13px] font-medium text-[#1D1D1F]/75 dark:text-[#F5F5F7]/75">
            <a href="#how-it-works" className="apple-nav-link whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#ai-matching" className="apple-nav-link whitespace-nowrap shrink-0">
              AI Matching
            </a>
            <a href="#verification" className="apple-nav-link whitespace-nowrap shrink-0">
              Verification
            </a>
            <a href="#faq" className="apple-nav-link whitespace-nowrap shrink-0">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeToggle />
            <MagneticButton
              onClick={() => onNavigate(isAuthenticated ? 'dashboard' : 'login')}
              className="apple-btn-primary px-4 py-1.5 text-[13px] font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-full whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isAuthenticated ? 'Open Workspace' : 'Sign In'}
            </MagneticButton>
          </div>
        </div>
      </header>

      {/* Hero Section — Centered Apple Editorial Layout + Floating Product Stage */}
      <section className="max-w-[1160px] mx-auto px-6 pt-16 pb-20 sm:pt-24 sm:pb-28">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, ease: APPLE_EASE }}
          className="text-center max-w-3xl mx-auto"
        >
          <p className="text-[14px] font-medium text-[#0071E3] dark:text-[#0A84FF] mb-4">
            Intelligent Campus &amp; Venue Recovery
          </p>
          <h1 className="text-[clamp(2.65rem,5.4vw,4.5rem)] font-semibold tracking-[-0.024em] leading-[1.07] text-[#1D1D1F] dark:text-[#F5F5F7] mb-6">
            Lost Something? Let&apos;s Find It.
          </h1>
          <p className="text-lg sm:text-[21px] leading-[1.48] text-[#86868B] dark:text-[#A1A1A6] max-w-2xl mx-auto mb-10 font-normal">
            An intelligent way to reconnect lost belongings with the people who matter.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3.5">
            <MagneticButton
              onClick={() => onNavigate('report-lost')}
              className="apple-btn-primary inline-flex items-center gap-2 px-7 py-3.5 text-[15px] font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-full whitespace-nowrap cursor-pointer shadow-[0_4px_16px_rgba(0,113,227,0.24)]"
            >
              I Lost Something
              <ArrowRight className="w-4 h-4 btn-arrow" />
            </MagneticButton>
            <MagneticButton
              onClick={() => onNavigate('report-found')}
              className="apple-btn-dark inline-flex items-center gap-2 px-7 py-3.5 text-[15px] font-medium text-white dark:text-[#1D1D1F] bg-[#1D1D1F] dark:bg-[#F5F5F7] hover:bg-black dark:hover:bg-white rounded-full whitespace-nowrap cursor-pointer"
            >
              <Camera className="w-4 h-4 btn-icon" />
              I Found Something
            </MagneticButton>
          </div>
          <div className="mt-5">
            <button
              type="button"
              onClick={() => onNavigate('search')}
              className="apple-link inline-flex items-center gap-1.5 text-sm font-medium text-[#0071E3] dark:text-[#0A84FF] hover:underline cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              Or search found items turned in across campus
              <ArrowRight className="w-3.5 h-3.5 btn-arrow" />
            </button>
          </div>
        </motion.div>

        {/* Visual Product Stage */}
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.75, delay: 0.14, ease: APPLE_EASE }}
          className="mt-16"
        >
          <MagneticTiltCard className="rounded-[28px] bg-[#F5F5F7] dark:bg-[#141416] border border-black/[0.06] dark:border-white/[0.09] p-3 sm:p-5 shadow-[0_24px_60px_rgba(0,0,0,0.06)] dark:shadow-[0_24px_64px_rgba(0,0,0,0.5)]">
            <div className="relative rounded-[20px] overflow-hidden bg-white dark:bg-[#161618] border border-black/[0.06] dark:border-white/[0.08]">
              <div className="grid lg:grid-cols-12 items-stretch">
                <div className="lg:col-span-7 relative min-h-[300px] sm:min-h-[420px] overflow-hidden apple-img-container">
                  <img
                    src={ASSET_IMAGES.heroLibrary}
                    alt="Modern university library reading hall protected by Retrace"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover apple-img-zoom"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent pointer-events-none" />
                  <div className="absolute bottom-6 left-6 right-6 text-white">
                    <p className="text-xs font-medium text-white/80 mb-1">
                      Central Library · 2nd Floor Reading Room
                    </p>
                    <p className="text-xl sm:text-2xl font-semibold tracking-[-0.015em] max-w-md leading-snug">
                      Photographed, matched, and verified in under two minutes.
                    </p>
                  </div>
                </div>

                <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between bg-white dark:bg-[#161618]">
                  <div className="space-y-6">
                    <div className="flex items-center justify-between pb-4 border-b border-black/[0.06] dark:border-white/[0.08]">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF]">
                        <Sparkles className="w-4 h-4" />
                        AI Match Identified
                      </div>
                      <span className="font-mono text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">
                        94% Confidence
                      </span>
                    </div>

                    <div className="flex items-center gap-4 group">
                      <div className="w-20 h-16 rounded-xl overflow-hidden shrink-0 border border-black/[0.06] dark:border-white/[0.08]">
                        <ItemImage
                          src={ASSET_IMAGES.blackLaptop}
                          alt="Matte black 14-inch laptop"
                          category="Electronics"
                          className="w-full h-full apple-img-zoom"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[15px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                          Matte Black 14-inch Laptop
                        </p>
                        <p className="text-xs text-[#86868B] dark:text-[#98989D] mt-0.5">
                          Central Library · Found 35 mins after lost report
                        </p>
                      </div>
                    </div>

                    {/* Clean Signal Alignment Bars */}
                    <div className="space-y-3 pt-1">
                      {[
                        { label: 'Visual Similarity', score: 92 },
                        { label: 'Description Overlap', score: 96 },
                        { label: 'Location & Time', score: 95 },
                      ].map((metric) => (
                        <div key={metric.label} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-[#86868B] dark:text-[#98989D]">{metric.label}</span>
                            <span className="font-mono font-medium text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">
                              {metric.score}%
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-[#F5F5F7] dark:bg-white/[0.1] overflow-hidden">
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${metric.score}%` }}
                              transition={{ duration: 0.9, delay: 0.35, ease: APPLE_EASE }}
                              className="h-full rounded-full bg-[#0071E3] dark:bg-[#0A84FF]"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-6 mt-6 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-4">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1D7A38] dark:text-[#30D158]">
                      <Lock className="w-3.5 h-3.5" />
                      Hidden details protected
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate(isAuthenticated ? 'matches' : 'login')}
                      className="apple-link text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      Try live flow
                      <ArrowRight className="w-3.5 h-3.5 btn-arrow" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </MagneticTiltCard>
        </motion.div>
      </section>

      {/* Section 1: How It Works */}
      <section id="how-it-works" className="bg-[#F5F5F7] dark:bg-[#111113] py-24">
        <div className="max-w-[1160px] mx-auto px-6">
          <Reveal className="max-w-2xl mb-16">
            <p className="text-sm font-medium text-[#0071E3] dark:text-[#0A84FF] mb-2">How It Works</p>
            <h2 className="text-3xl sm:text-[42px] font-semibold tracking-[-0.02em] leading-[1.12] text-[#1D1D1F] dark:text-[#F5F5F7]">
              Effortless from first report to safe return.
            </h2>
          </Reveal>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                num: '01',
                title: 'Report in seconds',
                desc: 'Log a missing item or drag in a found photograph with location and approximate time.',
                icon: Camera,
              },
              {
                num: '02',
                title: 'AI matches signals',
                desc: 'Gemini Vision compares photos, descriptions, campus zones, and timestamps automatically.',
                icon: Sparkles,
              },
              {
                num: '03',
                title: 'Verify blindly',
                desc: 'Owners answer questions about private marks—stickers, scratches, or accessories—kept out of view.',
                icon: ShieldCheck,
              },
              {
                num: '04',
                title: 'Coordinate safely',
                desc: 'Approved claims unlock a private relay chat to arrange pickup without sharing phone numbers.',
                icon: CheckCircle2,
              },
            ].map((step, i) => {
              const Icon = step.icon;
              return (
                <Reveal key={step.num} delay={i * 0.06}>
                  <div className="group h-full apple-card apple-card-hover rounded-2xl p-7 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between mb-6">
                        <div className="w-10 h-10 rounded-full bg-[#F5F5F7] dark:bg-[#252528] group-hover:bg-[#0071E3]/10 dark:group-hover:bg-[#0A84FF]/15 flex items-center justify-center text-[#0071E3] dark:text-[#0A84FF] transition-colors duration-300">
                          <Icon className="w-5 h-5" />
                        </div>
                        <span className="font-mono text-xs text-[#86868B] dark:text-[#98989D]">
                          {step.num}
                        </span>
                      </div>
                      <h3 className="text-lg font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] mb-2">
                        {step.title}
                      </h3>
                      <p className="text-sm text-[#86868B] dark:text-[#A1A1A6] leading-relaxed">
                        {step.desc}
                      </p>
                    </div>
                  </div>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 2: AI-Powered Matching */}
      <section id="ai-matching" className="bg-white dark:bg-[#0B0B0D] py-24">
        <div className="max-w-[1160px] mx-auto px-6">
          <div className="grid lg:grid-cols-12 gap-12 items-center">
            <Reveal className="lg:col-span-5 space-y-5">
              <p className="text-sm font-medium text-[#0071E3] dark:text-[#0A84FF]">AI-Powered Matching</p>
              <h2 className="text-3xl sm:text-[40px] font-semibold tracking-[-0.02em] leading-[1.12] text-[#1D1D1F] dark:text-[#F5F5F7]">
                Understands what you lost—even from a brief note.
              </h2>
              <p className="text-base text-[#86868B] dark:text-[#A1A1A6] leading-relaxed">
                You shouldn&apos;t have to search every building desk manually. Retrace extracts
                visual attributes from found photographs and scores every candidate across vision,
                language, space, and time.
              </p>
              <div className="pt-2 grid grid-cols-2 gap-6 border-t border-black/[0.06] dark:border-white/[0.08]">
                <div>
                  <p className="font-mono text-2xl font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">
                    4 Signals
                  </p>
                  <p className="text-xs text-[#86868B] dark:text-[#98989D] mt-1">
                    Vision, text, location &amp; timeline
                  </p>
                </div>
                <div>
                  <p className="font-mono text-2xl font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">
                    Real-Time
                  </p>
                  <p className="text-xs text-[#86868B] dark:text-[#98989D] mt-1">
                    Ranked automatically on submission
                  </p>
                </div>
              </div>
            </Reveal>

            <Reveal delay={0.1} className="lg:col-span-7">
              <div className="rounded-[24px] bg-[#F5F5F7] dark:bg-[#141416] p-6 sm:p-8 border border-black/[0.05] dark:border-white/[0.08] space-y-4">
                <div className="apple-card apple-card-hover rounded-2xl p-5 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <div className="w-11 h-11 rounded-xl bg-[#0071E3]/10 dark:bg-[#0A84FF]/15 text-[#0071E3] dark:text-[#0A84FF] flex items-center justify-center shrink-0">
                      <Sparkles className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        Multimodal Comparison Complete
                      </p>
                      <p className="text-xs text-[#86868B] dark:text-[#98989D] mt-0.5">
                        Scanned open campus catalog · 3 high-relevance signals aligned
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-sm font-semibold text-[#0071E3] dark:text-[#0A84FF] tabular-nums shrink-0">
                    94%
                  </span>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="apple-card apple-card-hover rounded-2xl p-5">
                    <p className="text-xs font-medium text-[#86868B] dark:text-[#98989D] mb-2">
                      Lost Report
                    </p>
                    <p className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      Black Dell 14-inch Laptop
                    </p>
                    <p className="text-xs text-[#86868B] dark:text-[#98989D] mt-1.5 leading-relaxed">
                      Central Library · 2nd Floor Window Tables · 13:45
                    </p>
                  </div>
                  <div className="apple-card apple-card-hover rounded-2xl p-5">
                    <p className="text-xs font-medium text-[#0071E3] dark:text-[#0A84FF] mb-2">
                      Matched Found Photo
                    </p>
                    <p className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      Matte Black 14-inch Laptop
                    </p>
                    <p className="text-xs text-[#86868B] dark:text-[#98989D] mt-1.5 leading-relaxed">
                      Central Library · 2nd Floor East Study Desk · 14:20
                    </p>
                  </div>
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* Section 3 & 4: Secure Ownership Verification + Smart Notifications Bento */}
      <section id="verification" className="bg-[#F5F5F7] dark:bg-[#111113] py-24">
        <div className="max-w-[1160px] mx-auto px-6 grid lg:grid-cols-12 gap-6 items-stretch">
          {/* Secure Ownership Verification */}
          <Reveal className="lg:col-span-7">
            <MagneticTiltCard
              dark
              className="h-full bg-[#1D1D1F] dark:bg-[#18181B] text-white rounded-[28px] border border-white/10 p-8 sm:p-11"
            >
              <div>
                <div className="w-11 h-11 rounded-2xl bg-white/10 flex items-center justify-center mb-6">
                  <Lock className="w-5 h-5 text-white" />
                </div>
                <p className="text-sm font-medium text-[#64B5F6] mb-2">
                  Secure Ownership Verification
                </p>
                <h2 className="text-2xl sm:text-[34px] font-semibold tracking-[-0.018em] leading-[1.14] mb-4">
                  Only the true owner knows the details.
                </h2>
                <p className="text-[15px] text-white/70 leading-relaxed max-w-lg mb-8">
                  Sensitive markings—like a sticker underneath a laptop, initials inside a leather
                  wallet, or a lanyard fob brand—stay encrypted in a private server vault. Retrace AI
                  evaluates every claim without leaking a single clue.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-6 pt-6 border-t border-white/10 text-sm">
                <div>
                  <p className="font-semibold text-white">Blind Q&amp;A Challenge</p>
                  <p className="text-xs text-white/60 mt-1 leading-relaxed">
                    Tailored questions verify authenticity before handoff begins.
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-white">Private Return Relay</p>
                  <p className="text-xs text-white/60 mt-1 leading-relaxed">
                    Zero exposed emails or phone numbers during pickup coordination.
                  </p>
                </div>
              </div>
            </MagneticTiltCard>
          </Reveal>

          {/* Smart Notifications */}
          <Reveal delay={0.08} className="lg:col-span-5">
            <MagneticTiltCard className="h-full apple-card rounded-[28px] p-8 sm:p-10">
              <div>
                <div className="w-11 h-11 rounded-2xl bg-[#0071E3]/10 dark:bg-[#0A84FF]/15 text-[#0071E3] dark:text-[#0A84FF] flex items-center justify-center mb-6">
                  <Bell className="w-5 h-5" />
                </div>
                <p className="text-sm font-medium text-[#0071E3] dark:text-[#0A84FF] mb-2">
                  Smart Notifications
                </p>
                <h2 className="text-2xl sm:text-[28px] font-semibold tracking-[-0.018em] leading-[1.16] text-[#1D1D1F] dark:text-[#F5F5F7] mb-3">
                  Know the moment your item turns up.
                </h2>
                <p className="text-sm text-[#86868B] dark:text-[#A1A1A6] leading-relaxed mb-7">
                  Instant alerts notify owners of high-confidence matches, verification approvals,
                  and pickup messages.
                </p>
              </div>

              <div className="space-y-3">
                {[
                  {
                    title: '94% Match Found',
                    desc: 'Matte Black 14-inch Laptop · Central Library',
                    tone: 'text-[#0071E3] dark:text-[#0A84FF]',
                  },
                  {
                    title: 'Ownership Verified',
                    desc: 'Private relay unlocked for safe desk pickup',
                    tone: 'text-[#1D7A38] dark:text-[#30D158]',
                  },
                  {
                    title: 'Item Marked Returned',
                    desc: 'Recovery confirmed by both parties',
                    tone: 'text-[#1D1D1F] dark:text-[#F5F5F7]',
                  },
                ].map((alert) => (
                  <div
                    key={alert.title}
                    className="apple-card-subtle-hover rounded-2xl bg-[#F5F5F7] dark:bg-[#222225] hover:bg-white dark:hover:bg-[#2A2A2E] px-4 py-3.5 border border-black/[0.04] dark:border-white/[0.07]"
                  >
                    <p className={`text-xs font-semibold ${alert.tone}`}>{alert.title}</p>
                    <p className="text-xs text-[#86868B] dark:text-[#98989D] mt-0.5">{alert.desc}</p>
                  </div>
                ))}
              </div>
            </MagneticTiltCard>
          </Reveal>
        </div>
      </section>

      {/* Section 5: Successfully Recovered & Recently Turned-In Items */}
      <section className="bg-white dark:bg-[#0B0B0D] py-24">
        <div className="max-w-[1160px] mx-auto px-6">
          <Reveal className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-12">
            <div>
              <p className="text-sm font-medium text-[#0071E3] dark:text-[#0A84FF] mb-2">
                Campus Recovery Showcase
              </p>
              <h2 className="text-3xl sm:text-[40px] font-semibold tracking-[-0.02em] leading-[1.12] text-[#1D1D1F] dark:text-[#F5F5F7]">
                Belongings back where they belong.
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('search')}
              className="apple-link inline-flex items-center gap-1.5 text-sm font-medium text-[#0071E3] dark:text-[#0A84FF] hover:underline whitespace-nowrap cursor-pointer"
            >
              Browse full catalog
              <ArrowRight className="w-4 h-4 btn-arrow" />
            </button>
          </Reveal>

          <div className="grid md:grid-cols-3 gap-7">
            {showcaseRecovered.map((item, idx) => (
              <Reveal key={item.id} delay={idx * 0.06}>
                <button
                  type="button"
                  onClick={() => {
                    if (publicReports.some((r) => r.id === item.id)) {
                      onSelectReport(item as ItemReport);
                    } else {
                      onNavigate(isAuthenticated ? 'dashboard' : 'login');
                    }
                  }}
                  className="w-full text-left apple-card apple-card-hover rounded-[22px] overflow-hidden flex flex-col group cursor-pointer"
                >
                  <div className="aspect-[4/3] w-full overflow-hidden bg-[#F5F5F7] dark:bg-[#1C1C1F]">
                    <ItemImage
                      src={item.imageUrl}
                      alt={item.title}
                      category={item.category}
                      className="w-full h-full apple-img-zoom"
                    />
                  </div>
                  <div className="p-6 flex-1 flex flex-col">
                    <div className="flex items-center gap-2 text-xs text-[#86868B] dark:text-[#98989D] mb-2">
                      <span className="font-medium text-[#1D7A38] dark:text-[#30D158]">
                        {item.status === 'returned' ? 'Recovered' : 'Verified Intake'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.category}</span>
                    </div>
                    <h3 className="text-[17px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] group-hover:text-[#0071E3] dark:group-hover:text-[#0A84FF] transition-colors mb-2">
                      {item.title}
                    </h3>
                    <p className="text-xs text-[#86868B] dark:text-[#98989D] flex items-center gap-1.5 mt-auto pt-2">
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{item.campusZone || item.location}</span>
                    </p>
                  </div>
                </button>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Section 6: Frequently Asked Questions */}
      <section id="faq" className="bg-[#F5F5F7] dark:bg-[#111113] py-24">
        <div className="max-w-[820px] mx-auto px-6">
          <Reveal className="text-center mb-12">
            <p className="text-sm font-medium text-[#0071E3] dark:text-[#0A84FF] mb-2">
              Questions &amp; Answers
            </p>
            <h2 className="text-3xl sm:text-[38px] font-semibold tracking-[-0.02em] text-[#1D1D1F] dark:text-[#F5F5F7]">
              Everything you need to know.
            </h2>
          </Reveal>

          <div className="apple-card rounded-[24px] divide-y divide-black/[0.06] dark:divide-white/[0.08] overflow-hidden">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full px-6 sm:px-8 py-5 text-left flex items-center justify-between gap-4 cursor-pointer hover:bg-[#F5F5F7]/50 dark:hover:bg-white/[0.04] transition-colors"
                    aria-expanded={isOpen}
                  >
                    <span className="text-[15px] sm:text-base font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      {item.q}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#86868B] dark:text-[#98989D] shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-[#0071E3] dark:text-[#0A84FF]' : ''
                      }`}
                    />
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.24, ease: APPLE_EASE }}
                        className="overflow-hidden"
                      >
                        <p className="px-6 sm:px-8 pb-6 text-sm text-[#86868B] dark:text-[#A1A1A6] leading-relaxed">
                          {item.a}
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Final Conversion Band */}
      <section className="bg-white dark:bg-[#0B0B0D] py-20 border-t border-black/[0.06] dark:border-white/[0.08]">
        <div className="max-w-[780px] mx-auto px-6 text-center">
          <h2 className="text-3xl sm:text-[38px] font-semibold tracking-[-0.02em] text-[#1D1D1F] dark:text-[#F5F5F7] mb-4">
            Ready to reunite what matters?
          </h2>
          <p className="text-base text-[#86868B] dark:text-[#A1A1A6] mb-8">
            Report a missing belonging or log a found item in less than a minute.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3.5">
            <MagneticButton
              onClick={() => onNavigate('report-lost')}
              className="apple-btn-primary inline-flex items-center gap-2 px-7 py-3.5 text-[15px] font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-full cursor-pointer"
            >
              I Lost Something
              <ArrowRight className="w-4 h-4 btn-arrow" />
            </MagneticButton>
            <MagneticButton
              onClick={() => onNavigate('report-found')}
              className="apple-btn-dark inline-flex items-center gap-2 px-7 py-3.5 text-[15px] font-medium text-white dark:text-[#1D1D1F] bg-[#1D1D1F] dark:bg-[#F5F5F7] hover:bg-black dark:hover:bg-white rounded-full cursor-pointer"
            >
              <Camera className="w-4 h-4 btn-icon" />
              I Found Something
            </MagneticButton>
            <MagneticButton
              onClick={() => onNavigate('search')}
              className="apple-btn-secondary inline-flex items-center gap-2 px-7 py-3.5 text-[15px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7] bg-[#F5F5F7] dark:bg-[#1C1C1F] hover:bg-[#EBEBF0] dark:hover:bg-[#2C2C2E] border border-transparent dark:border-white/[0.08] rounded-full cursor-pointer"
            >
              <Search className="w-4 h-4 text-[#86868B] dark:text-[#98989D] btn-icon" />
              Search Found Items
            </MagneticButton>
          </div>
        </div>
      </section>

      {/* Minimal Apple-Style Footer */}
      <footer className="bg-[#F5F5F7] dark:bg-[#111113] border-t border-black/[0.06] dark:border-white/[0.08] py-8">
        <div className="max-w-[1160px] mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#86868B] dark:text-[#98989D]">
          <div className="flex items-center gap-2.5">
            <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">Retrace</span>
            <span aria-hidden="true">·</span>
            <span>AI-Powered Lost &amp; Found Recovery</span>
          </div>
          <span>© {new Date().getFullYear()} Retrace. Privacy-first campus &amp; venue recovery.</span>
        </div>
      </footer>
    </div>
  );
}
