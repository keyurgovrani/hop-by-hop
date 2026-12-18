# Hop by Hop

A static course site that teaches networking, containers, Kubernetes, cloud, security, identity, delivery and operations to frontend engineers. Each lesson is a stop on a transit map. A line is a topic, a station is a lesson, and the express route follows one request from the browser to a pod and back.

Built with Astro and Starlight. Interactive pieces are React islands styled with Tailwind v4 and shadcn/ui. The Astro shell and the lesson components use plain CSS. `docs/design.md` is the contract, and `docs/curriculum.md` lists every station.

## Run it

Node 22.23 or newer and pnpm.

```sh
pnpm install
pnpm dev                # http://localhost:4321
pnpm build              # static site in dist/
pnpm preview            # serve dist/
pnpm test               # Vitest, including the content checker
pnpm typecheck          # astro check
pnpm check:content src/content/docs/network/ip-addresses.mdx
pnpm check:content src/content/docs/network     # a whole folder
pnpm check:content --links                      # every lesson, glossary file and internal link
```

`check:content` reads lessons and glossary files and exits non-zero with `file: reason` lines. It checks frontmatter, MDX syntax, `@components/...` imports, components used without an import, glossary ids in `Term` and `Terms`, and (with `--links`) internal links. It writes nothing to `.astro/` or `dist/`. Run it before you hand a lesson over.

## Add things

### A lesson

Create `src/content/docs/<line>/<slug>.mdx`. The folder is the line. Copy `src/content/docs/network/ip-addresses.mdx`, which uses every lesson component in template order.

```yaml
---
title: CIDR and subnets
description: How one line like 10.0.0.0/16 names a whole range of addresses.
sidebar:
  order: 3
interchange: [cloud]   # optional, other lines this station connects to
express: 4             # optional, stop number on the express route
---
```

- `sidebar.order` is the station number. Two lessons in a line must not share one.
- `index.mdx` in a line folder is the line overview. It is not a station and has no rail position.
- `express` marks a lesson as a stop on the express route, wherever its folder is. Pages inside `src/content/docs/express/` are ordinary stations, so they do not set `express`.
- In MDX, write placeholders such as `<like-this>` and braces inside backticks. A bare `<like-this>` fails the build.
- Import lesson components with `import Flow from '@components/Flow.astro'`. Islands need `client:visible`: `<Quiz client:visible questions={[...]} />`.
- A `FrontendTerms` block compares a frontend idea to the new one. Say where the comparison stops being true in a second paragraph.
- Diagrams drawn by hand go inside `Figure` and use the `hbh-*` classes from `src/styles/diagram.css`. Use `Flow` and `Sequence` when the diagram is boxes and arrows.

### A glossary term

Add an entry to a file in `src/content/glossary/`. Each file is a YAML list, and an id may appear in only one file across the folder.

```yaml
- id: cidr
  term: CIDR
  short: A way to write a range of IP addresses as one address and a prefix length.
  lesson: /network/cidr-and-subnets/
```

Use it in a lesson with `<Term id="cidr">CIDR</Term>` or list it in `<Terms ids={['cidr']} />`. The `/glossary/` page picks it up with no other edit.

### A widget

Edit `src/components/widgets/<Name>.tsx`. Keep the file name and the default export, because lessons import them. Put the pure logic in `src/lib/` with a Vitest test. Wrap the widget in `WidgetPanel` and build its controls from `src/components/ui/`.

```tsx
import { WidgetPanel } from '@components/WidgetPanel';
import { Slider } from '@/components/ui/slider';

export default function CidrExplorer() {
  return (
    <WidgetPanel title="CIDR explorer" description="Move the slider to change the prefix length.">
      <Slider defaultValue={[24]} max={32} />
    </WidgetPanel>
  );
}
```

Components available in `@/components/ui/`: badge, button, checkbox, collapsible, input, label, radio-group, select, separator, slider, switch, table, tabs, toggle, toggle-group, tooltip. To add another, run `pnpm dlx shadcn@latest add <name>`, then read the new file once. Strip `ring` and `shadow` classes, and use named `group/<name>` and `peer/<name>` variants only. Colours come from the theme tokens, so no hex values.

### A line

Add one entry to `LINES` in `src/data/lines.ts` (id, name, bullet letter, day and night colours, description) and create `src/content/docs/<id>/index.mdx`. The sidebar, rail, accent colour, `check:content` and the home page all read that list.
