# Hop by Hop

A static course site that teaches networking, containers, Kubernetes, cloud, security, identity, delivery and operations to frontend engineers. Each lesson is a stop on a transit map. A line is a topic, a station is a lesson, and the express route follows one request from the browser to a pod and back.

Built with Astro and Starlight. Interactive pieces are React islands styled with Tailwind v4 and shadcn/ui. The Astro shell and the lesson components use plain CSS. `docs/design.md` is the contract, and `docs/curriculum.md` lists every station.

## Where it runs

The site is live at https://hop-by-hop.vercel.app. Vercel builds and deploys every push to `main`, and it runs `pnpm build` with no extra settings. The `site` value in `astro.config.mjs` holds that URL, so change it there if the address changes.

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

### Adding a lesson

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
- `index.mdx` in a line folder is the line overview. It is not a station and has no rail position. It lists the line's stations by itself, so a new lesson shows up on `/<line>/` with no edit there.
- The rail, the previous and next links, the line page and the home map all read the frontmatter, so no other file lists a lesson.
- The reading path is the guided tour, then the lines in order, then the case files. "Next stop" follows the sidebar order, and the home page's "Continue where you left off" button follows the path. Three links are set by hand with `next` and `prev` frontmatter: the tour to the first Network lesson, that lesson back to the tour, and the Express route overview to the first case file. Change the first Network lesson or the first case file and you change those links too. `pnpm test` fails when they stop matching.
- Add the lesson's row to the line's table in `docs/curriculum.md`. `pnpm test` lays the home map out from that file, so a lesson missing there is never checked for crowding. When a line grows and the map test reports overlapping labels, lengthen that line's waypoints in `src/data/lines.ts`.
- `express` marks a lesson as a stop on the express route, wherever its folder is. Pages inside `src/content/docs/express/` are ordinary stations, so they do not set `express`. On the express line page the first station is the guided tour and every later one is a case file.
- `interchange` and `express` show on the lesson page as "Also part of" chips. The `express` chip opens the "Stop N" heading on the guided tour, so the tour needs one `## Stop N. Name` heading per express number.
- In MDX, write placeholders such as `<like-this>` and braces inside backticks. A bare `<like-this>` fails the build.
- Import lesson components with `import Flow from '@components/Flow.astro'`. Islands need `client:visible`: `<Quiz client:visible questions={[...]} />`.
- A `FrontendTerms` block compares a frontend idea to the new one. Say where the comparison stops being true in a second paragraph.
- Diagrams drawn by hand go inside `Figure` and use the `hbh-*` classes from `src/styles/diagram.css`. Use `Flow` and `Sequence` when the diagram is boxes and arrows.

### Adding a glossary term

Add an entry to a file in `src/content/glossary/`. Each file is a YAML list, and an id may appear in only one file across the folder.

```yaml
- id: cidr
  term: CIDR
  short: A way to write a range of IP addresses as one address and a prefix length.
  lesson: /network/cidr-and-subnets/
```

Use it in a lesson with `<Term id="cidr">CIDR</Term>` or list it in `<Terms ids={['cidr']} />`. The `/glossary/` page picks it up with no other edit.

### Adding a command to the cheat sheet

The cheat sheet at `/cheatsheet/` reads `src/data/cheatsheet.yaml`. Add one entry to the list.

```yaml
- group: cluster
  question: Which pods are behind this Service?
  command: |-
    kubectl get endpointslices -n shop -l kubernetes.io/service-name=shop-api
  look: >-
    Each address is a pod IP on the `targetPort`. `<unset>` means no pod matches the selector.
  lesson: /kubernetes/services/
```

- `group` is one of the ids in `GROUPS` in `src/data/cheatsheet.ts`. A new group is one more line there.
- `command` is copied from a code block in the lesson, in the lesson's own form. Keep its placeholders, flags and sample names. Do not write a command from memory or add a flag the lesson does not use.
- `question` is what the reader asks, in plain words. `look` is one or two sentences on what to look for in the output. Take it from the lesson's own reading of the output.
- `lesson` is the lesson's URL path. Its line colour appears as a small mark next to the link.
- `pnpm test` fails when `lesson` does not point at a file in `src/content/docs/`, or when the command's lines do not appear back to back in that file. Indentation is ignored, so a command copied from a list item matches.
- The filter, the copy buttons and the group lists need no other edit.

### Adding a widget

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

### Adding a line

A line is a topic with its own colour, a folder of lessons and a track on the home map. Do the steps in this order.

1. Pick the id. It is the folder name and the URL, so use one lowercase word such as `observability`.
2. Add an entry to `LINES` in `src/data/lines.ts`. The order of the list is the order of the sidebar groups and the line switcher.

   ```ts
   {
     id: 'observability',
     name: 'Observability',
     bullet: 'B',
     colour: { day: '#1F6F8B', night: '#5BB8D9' },
     style: 'single',
     description: 'One sentence on what the line teaches.',
     geometry: { waypoints: [{ x: 100, y: 1300 }, { x: 640, y: 1300 }] },
   },
   ```

   - `bullet` is one letter that no other line uses. Cloud has `A` because Containers has `C`.
   - `colour` needs a day and a night hex. `--hbh-line-<id>` is generated from them, so no CSS changes. Pick colours whose text stays at 4.5:1 on the page and panel after the 20% ink mix in `src/styles/theme.css`.
   - `style` is `'single'`. Only the express line is `'double'`, and the map treats it as the trunk.
   - `geometry.waypoints` is the line's track on the home map, in map units. The map is `MAP_WIDTH` (1360) wide and grows downward to fit. The coordinates above are placeholders. The nine existing lines fill the map, so expect to give the new line its own row below the others, or to move a neighbour, and judge the result on `/`.
3. Draw the track with the rules that `src/lib/mapLayout.ts` and `src/lib/mapLayout.test.ts` enforce.
   - Give at least two points. A line with fewer is not drawn, and the test fails.
   - Make every segment horizontal, vertical or at 45 degrees, so `|dx|` equals `|dy|` on a diagonal.
   - Lesson 1 sits on the first point and the last lesson on the last point. The stations in between spread evenly along the path in `sidebar.order`.
   - Corners are rounded with a radius of 26. A leg too short to hold the curve gets a tighter one.
   - Do not cross another track. Labels are placed last. Each one must stay inside the map and clear of every track, station and other label. A tight track gets steeper tilted labels and may still fail, so lengthen it.
4. Create `src/content/docs/<id>/index.mdx`. The description repeats the line's sentence. The body is two or three plain sentences on what the line teaches and who it is for, then the component.

   ```mdx
   ---
   title: Observability
   description: "One sentence on what the line teaches."
   sidebar:
     order: 0
   ---

   import LineOverview from '@components/LineOverview.astro';

   Write the opening from the lesson titles and descriptions. Promise no topic that no lesson covers.

   <LineOverview line="observability" />
   ```

   Before the first lesson exists the page says "No stations yet." and the map draws the empty track.
5. Add the lessons as described in "Adding a lesson". Lessons can name the new id in `interchange`, because the schema reads the id list from `LINES`.
6. Create `src/content/glossary/<id>.yaml` for the line's terms. It is a YAML list and may start as `[]`. A term id may appear in only one file across the folder.
7. Add a `## <name>` section to `docs/curriculum.md`, where `<name>` is the `name` from `LINES`. Use the same table columns as the other lines, with the slug in backticks. `mapLayout.test.ts` builds the full map from this file, so without the section the new line's labels are never checked.
8. Run the checks.

   ```sh
   pnpm test
   pnpm check:content src/content/docs/<id>
   pnpm check:content --links
   pnpm typecheck
   pnpm build
   pnpm preview
   ```

   Open `/` and check that the new track and its labels sit clear of the others. Open `/<id>/` and one lesson in both themes and at 390px wide.

The sidebar, rail, accent colour and `check:content` need nothing more. Two places name the lines by hand, so update them yourself: the Lines table in `docs/design.md` and the site description in `src/pages/index.astro`.
