import { useState } from 'react';
import _every from 'lodash/every';
import _mapValues from 'lodash/mapValues';
import { parsePort, parsePortFields, type PortLimits } from '@lib/portMapping';

// Port inputs as text, so a half-typed "30" is allowed. `numbers` keeps each field's last valid
// value, so a valid edit takes effect at once and a bad one leaves the old number in place.
export function usePortFields<Key extends string>({ initial, limits }: { initial: Record<Key, number>; limits: Record<Key, PortLimits> }) {
  const [texts, setTexts] = useState(() => _mapValues(initial, String) as Record<Key, string>);
  const [numbers, setNumbers] = useState(initial);
  const parsed = parsePortFields({ texts, limits });

  const setText = ({ key, text }: { key: Key; text: string }) => {
    setTexts({ ...texts, [key]: text });
    const result = parsePort({ text, ...limits[key] });
    if (result.ok) setNumbers({ ...numbers, [key]: result.value });
  };

  return { texts, numbers, parsed, setText, valid: _every(parsed, 'ok') };
}
