import { cn } from '@/lib/utils';

interface ManifestViewProps {
  fileName: string;
  yaml: string;
  className?: string;
}

// A file-style frame around a manifest. The scroll area takes focus so the keyboard can reach long lines.
export function ManifestView({ fileName, yaml, className }: ManifestViewProps) {
  return (
    <figure className={cn('min-w-0', className)}>
      <figcaption className="rounded-t-md border border-b-0 bg-card px-3 py-1.5 text-sm text-muted-foreground">{fileName}</figcaption>
      <pre
        role="region"
        tabIndex={0}
        aria-label={`${fileName} contents`}
        className="overflow-x-auto rounded-b-md border bg-background p-3 font-mono text-sm leading-relaxed"
      >
        <code>{yaml}</code>
      </pre>
    </figure>
  );
}
