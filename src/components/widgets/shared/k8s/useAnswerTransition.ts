import { useReducedMotion } from 'motion/react';

// One transition for every movement that answers a reader's action. A reader who asks for
// less motion gets none: a zero duration jumps straight to the end state.
export function useAnswerTransition() {
  const reduceMotion = useReducedMotion();
  return reduceMotion ? { duration: 0 } : { duration: 0.25, ease: 'easeOut' as const };
}
