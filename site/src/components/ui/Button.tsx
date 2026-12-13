"use client";

import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

type Variant = "primary" | "secondary" | "quiet" | "danger";

const styles: Record<Variant, string> = {
  primary: "bg-accent text-on-accent hover:bg-accent-hover",
  secondary: "bg-surface text-ink border border-line-strong hover:bg-surface-2",
  quiet: "text-ink hover:bg-surface-2",
  danger: "bg-bad-soft text-bad border border-bad/40 hover:bg-bad hover:text-on-accent",
};

const base = "group inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors duration-150 disabled:opacity-50 disabled:pointer-events-none";
const spring = { type: "spring" as const, stiffness: 600, damping: 30, mass: 0.6 };

function useMotionProps() {
  const reduced = useReducedMotion();
  return reduced ? {} : { whileHover: { y: -1 }, whileTap: { scale: 0.97 }, transition: spring };
}

function Nudge({ children }: { children: ReactNode }) {
  return <span className="inline-flex transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transform-none">{children}</span>;
}

type ButtonProps = Omit<ComponentProps<typeof motion.button>, "children"> & { variant?: Variant; icon?: ReactNode; children: ReactNode };

export function Button({ variant = "secondary", icon, className = "", children, ...rest }: ButtonProps) {
  const motionProps = useMotionProps();
  return (
    <motion.button {...motionProps} {...rest} className={`${base} ${styles[variant]} ${className}`}>
      {children}
      {icon ? <Nudge>{icon}</Nudge> : null}
    </motion.button>
  );
}

const MotionLink = motion.create(Link);

type LinkProps = { href: string; variant?: Variant; icon?: ReactNode; className?: string; children: ReactNode; prefetch?: boolean };

export function ButtonLink({ href, variant = "secondary", icon, className = "", children, prefetch }: LinkProps) {
  const motionProps = useMotionProps();
  return (
    <MotionLink {...motionProps} href={href} prefetch={prefetch} className={`${base} ${styles[variant]} ${className}`}>
      {children}
      {icon ? <Nudge>{icon}</Nudge> : null}
    </MotionLink>
  );
}

export function Arrow() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
  );
}
