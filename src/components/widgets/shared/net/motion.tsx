import type { ReactNode } from 'react';
import { MotionConfig, useReducedMotion, type Transition } from 'motion/react';

// Motion's "user" setting drops transforms and layout moves but keeps fades.
// useTransition also zeroes the duration, so nothing moves under prefers-reduced-motion.
export function NetMotion({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

export function useTransition(): (options?: { delay?: number }) => Transition {
  const reduceMotion = useReducedMotion();
  return ({ delay = 0 } = {}) => (reduceMotion ? { duration: 0 } : { duration: 0.22, ease: 'easeOut', delay });
}
