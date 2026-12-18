import { useState } from 'react';
import _every from 'lodash/every';
import _mapValues from 'lodash/mapValues';
import { parsePortFields, type PortLimits, type PortParse } from '@lib/portMapping';

// Port inputs as text, so a half-typed "30" is allowed. `numbers` holds the last complete set of
// valid ports, and the picture keeps showing it until the next valid set arrives.
export function usePortFields<Key extends string>({ initial, limits }: { initial: Record<Key, number>; limits: Record<Key, PortLimits> }) {
  const [texts, setTexts] = useState(() => _mapValues(initial, String) as Record<Key, string>);
  const [numbers, setNumbers] = useState(initial);
  const parsed = parsePortFields({ texts, limits });

  const setText = ({ key, text }: { key: Key; text: string }) => {
    const nextTexts = { ...texts, [key]: text };
    setTexts(nextTexts);
    const next = parsePortFields({ texts: nextTexts, limits });
    if (_every(next, 'ok')) setNumbers(_mapValues(next, (result: PortParse) => (result as { value: number }).value) as Record<Key, number>);
  };

  return { texts, numbers, parsed, setText, valid: _every(parsed, 'ok') };
}
