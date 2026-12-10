import React, { useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Check, Sparkles } from 'lucide-react';

export const APPLE_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function PageTransition({
  pageKey,
  children,
}: {
  pageKey: string;
  children: React.ReactNode;
}) {
  const prefersReduced = useReducedMotion();

  return (
    <motion.div
      key={pageKey}
      initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={prefersReduced ? { opacity: 1 } : { opacity: 0, y: -4 }}
      transition={{ duration: prefersReduced ? 0 : 0.26, ease: APPLE_EASE }}
    >
      {children}
    </motion.div>
  );
}

export function Reveal({
  children,
  delay = 0,
  className = '',
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();

  return (
    <motion.div
      initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{
        duration: prefersReduced ? 0 : 0.4,
        delay: prefersReduced ? 0 : delay,
        ease: APPLE_EASE,
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Crisp floating focal card with smooth integer-pixel lift, layered shadow,
 * and subtle ambient cursor sheen — zero 3D tilt, zero text scaling, and zero
 * permanent GPU layer promotion so text always renders vector-sharp.
 */
export function MagneticTiltCard({
  children,
  className = '',
  dark = false,
}: {
  children: React.ReactNode;
  className?: string;
  maxTilt?: number;
  dark?: boolean;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const prefersReduced = useReducedMotion();
  const [sheen, setSheen] = useState<{ x: number; y: number; active: boolean }>({
    x: 50,
    y: 50,
    active: false,
  });

  const canTrackPointer = () => {
    if (prefersReduced || typeof window === 'undefined') return false;
    return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!canTrackPointer() || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
    setSheen({ x, y, active: true });
  };

  const handleMouseLeave = () => {
    setSheen((prev) => (prev.active ? { ...prev, active: false } : prev));
  };

  return (
    <div
      ref={ref}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`relative h-full overflow-hidden ${
        dark ? 'apple-card-dark-hover' : 'apple-card-hover'
      } ${className}`}
    >
      {!prefersReduced && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            opacity: sheen.active ? 1 : 0,
            background: `radial-gradient(460px circle at ${sheen.x}% ${sheen.y}%, ${
              dark ? 'rgba(255, 255, 255, 0.075)' : 'rgba(0, 113, 227, 0.045)'
            }, transparent 68%)`,
          }}
        />
      )}
      <div className="relative z-10 h-full flex flex-col justify-between">{children}</div>
    </div>
  );
}

/**
 * Crisp tactile Apple button with smooth integer-pixel lift, soft shadow,
 * and icon micro-motion — zero fractional scaling or subpixel drift so button
 * lettering remains razor-sharp at rest and on hover.
 */
export function MagneticButton({
  children,
  className = '',
  onClick,
  type = 'button',
  disabled = false,
  ariaLabel,
}: {
  children: React.ReactNode;
  className?: string;
  onClick?: React.MouseEventHandler<HTMLButtonElement>;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
  ariaLabel?: string;
  strength?: number;
}) {
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      aria-label={ariaLabel}
      className={`apple-btn ${className}`}
    >
      {children}
    </button>
  );
}

export function AiScanningOverlay({
  activeStep,
  steps,
  title = 'Retrace AI is analyzing your report',
}: {
  activeStep: number;
  steps: string[];
  title?: string;
}) {
  const progress = Math.min(100, Math.round(((activeStep + 1) / steps.length) * 100));

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: APPLE_EASE }}
      className="rounded-2xl bg-[#F5F5F7] dark:bg-[#1C1C1F] border border-black/[0.06] dark:border-white/[0.09] p-6 space-y-5"
    >
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="relative w-10 h-10 rounded-full bg-white dark:bg-[#252528] shadow-sm border border-black/[0.06] dark:border-white/[0.1] flex items-center justify-center">
            <motion.div
              animate={{ scale: [1, 1.3, 1], opacity: [0.35, 0, 0.35] }}
              transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute inset-0 rounded-full border-2 border-[#0071E3] dark:border-[#0A84FF]"
            />
            <Sparkles className="w-4 h-4 text-[#0071E3] dark:text-[#0A84FF]" />
          </div>
          <div>
            <p className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">{title}</p>
            <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] mt-0.5">
              Comparing visual details, descriptions, location, and timeline
            </p>
          </div>
        </div>
        <span className="font-mono text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF] tabular-nums">
          {progress}%
        </span>
      </div>

      {/* Smooth Apple Progress Bar */}
      <div className="h-1.5 w-full bg-black/[0.07] dark:bg-white/[0.1] rounded-full overflow-hidden">
        <motion.div
          className="h-full bg-[#0071E3] dark:bg-[#0A84FF] rounded-full"
          initial={{ width: '12%' }}
          animate={{ width: `${progress}%` }}
          transition={{ duration: 0.45, ease: APPLE_EASE }}
        />
      </div>

      <div className="grid sm:grid-cols-3 gap-3">
        {steps.map((label, idx) => {
          const done = idx < activeStep;
          const current = idx === activeStep;
          return (
            <div
              key={label}
              className={`rounded-xl px-3.5 py-2.5 text-xs transition-colors flex items-center gap-2 ${
                current
                  ? 'bg-white dark:bg-[#252528] text-[#1D1D1F] dark:text-[#F5F5F7] shadow-sm font-medium'
                  : done
                  ? 'bg-white/70 dark:bg-[#252528]/60 text-[#1D7A38] dark:text-[#30D158]'
                  : 'text-[#6E6E73] dark:text-[#98989D]'
              }`}
            >
              {done ? (
                <Check className="w-3.5 h-3.5 text-[#1D7A38] dark:text-[#30D158] shrink-0" />
              ) : (
                <span
                  className={`font-mono text-[11px] shrink-0 ${
                    current
                      ? 'text-[#0071E3] dark:text-[#0A84FF] font-semibold'
                      : 'text-[#6E6E73] dark:text-[#98989D]'
                  }`}
                >
                  0{idx + 1}
                </span>
              )}
              <span className="truncate">{label}</span>
            </div>
          );
        })}
      </div>
    </motion.div>
  );
}
