import type { ReactNode } from 'react';
import { Check, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

// The stock destructive badge fades to 60% in the night map and loses contrast, so it is held at full strength.
export function VerdictBadge({ allowed, children }: { allowed: boolean; children: ReactNode }) {
  return (
    <Badge variant={allowed ? 'default' : 'destructive'} className="dark:data-[variant=destructive]:bg-destructive">
      {allowed ? <Check aria-hidden="true" /> : <X aria-hidden="true" />}
      {children}
    </Badge>
  );
}
