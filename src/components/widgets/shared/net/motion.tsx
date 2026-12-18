import type { ReactNode } from 'react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion, type Transition } from 'motion/react';

// Motion's "user" setting drops transforms and layout moves but keeps fades.
// useTransition also zeroes the duration, so nothing moves under prefers-reduced-motion.
// The div is the size container for the widgets' @ variants. The lesson column is narrower
// than the viewport when the sidebar is open, so viewport breakpoints would pick the wrong layout.
export function NetMotion({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <div className="@container">{children}</div>
    </MotionConfig>
  );
}

export function useTransition(): (options?: { delay?: number }) => Transition {
  const reduceMotion = useReducedMotion();
  return ({ delay = 0 } = {}) => (reduceMotion ? { duration: 0 } : { duration: 0.22, ease: 'easeOut', delay });
}

interface RevealProps {
  /** The fade runs when this changes. */
  changeKey: string;
  as?: 'div' | 'p' | 'span' | 'dd';
  className?: string;
  children: ReactNode;
}

// Fades and lifts its content in when `changeKey` changes. The first render stays still,
// because nothing on the page moves until the reader acts.
export function Reveal({ changeKey, as = 'div', className, children }: RevealProps) {
  const transition = useTransition();
  const Tag = motion[as];
  return (
    <AnimatePresence initial={false}>
      <Tag key={changeKey} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={transition()} className={className}>
        {children}
      </Tag>
    </AnimatePresence>
  );
}
