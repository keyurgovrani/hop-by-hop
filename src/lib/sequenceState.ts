import _clamp from 'lodash/clamp';

interface Position {
  step: number;
  total: number;
}

export function clampStep({ step, total }: Position): number {
  return _clamp(step, 0, Math.max(total - 1, 0));
}

const KEY_TARGETS: Record<string, (position: Position) => number> = {
  ArrowRight: ({ step }) => step + 1,
  ArrowDown: ({ step }) => step + 1,
  ArrowLeft: ({ step }) => step - 1,
  ArrowUp: ({ step }) => step - 1,
  Home: () => 0,
  End: ({ total }) => total - 1,
};

// Returns the new step for a key press, or undefined when the key does nothing.
export function stepForKey({ key, step, total }: Position & { key: string }): number | undefined {
  const target = KEY_TARGETS[key];
  return target ? clampStep({ step: target({ step, total }), total }) : undefined;
}
