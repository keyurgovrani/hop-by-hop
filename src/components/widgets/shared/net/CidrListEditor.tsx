import { useEffect, useId, useRef } from 'react';
import { Check, Plus, X } from 'lucide-react';
import _isEmpty from 'lodash/isEmpty';
import _map from 'lodash/map';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { parseCidr } from '@lib/net/cidr';

interface CidrListEditorProps {
  entries: string[];
  onChange: (entries: string[]) => void;
  /** Names each row for screen readers: "<itemLabel> 1". */
  itemLabel: string;
  /** Rows that hold the address being tested. Same order as `entries`. */
  matches?: boolean[];
}

// A list of CIDR text boxes. Each row checks its own text, so a typo shows next to the box that has it.
export function CidrListEditor({ entries, onChange, itemLabel, matches }: CidrListEditorProps) {
  const listId = useId();
  const addButton = useRef<HTMLButtonElement>(null);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const justAdded = useRef(false);

  // Move focus into the row the reader just added.
  useEffect(() => {
    if (!justAdded.current) return;
    justAdded.current = false;
    inputs.current[entries.length - 1]?.focus();
  }, [entries.length]);

  return (
    <div>
      <ul className="grid list-none gap-2">
        {_map(entries, (entry, index) => {
          const parsed = parseCidr(entry);
          const message = !parsed.ok && !_isEmpty(entry.trim()) ? parsed.error.message : null;
          const matched = matches?.[index] === true;
          const errorId = `${listId}-error-${index}`;
          return (
            <li key={index}>
              <div className="flex items-center gap-2">
                <Input
                  ref={(node) => {
                    inputs.current[index] = node;
                  }}
                  value={entry}
                  onChange={(event) => onChange(entries.with(index, event.target.value))}
                  aria-label={`${itemLabel} ${index + 1}`}
                  aria-invalid={message !== null}
                  aria-describedby={message ? errorId : undefined}
                  spellCheck={false}
                  autoComplete="off"
                  placeholder="10.0.0.0/16"
                  className={cn('font-mono', matched && 'border-primary bg-accent')}
                />
                {matched && (
                  <Badge className="shrink-0">
                    <Check aria-hidden="true" />
                    Match
                  </Badge>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  className="shrink-0"
                  aria-label={`Remove ${itemLabel.toLowerCase()} ${index + 1}`}
                  onClick={() => {
                    onChange(entries.toSpliced(index, 1));
                    addButton.current?.focus();
                  }}
                >
                  <X aria-hidden="true" />
                </Button>
              </div>
              {message && (
                <p id={errorId} className="mt-1 text-sm text-destructive">
                  {message}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <Button
        ref={addButton}
        variant="outline"
        size="sm"
        className="mt-2"
        onClick={() => {
          justAdded.current = true;
          onChange([...entries, '']);
        }}
      >
        <Plus aria-hidden="true" />
        Add {itemLabel.toLowerCase()}
      </Button>
    </div>
  );
}
