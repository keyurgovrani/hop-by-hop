# Hop by Hop: design and build contract

Every agent working on this repo reads this file first. It is the single source for the design, the file layout and the rules for content.

## Goal

A static learning site that teaches networking, containers, Kubernetes, cloud infrastructure, security, delivery and operations to a frontend engineer. The reader knows JavaScript, React, `fetch()`, browser DevTools and npm. The reader does not know what a subnet, a pod or a firewall rule is.

The site must stay general. It is a reference anyone can use, so it teaches the standard concepts of the field and is not tied to one company or one incident.

## The idea

The site follows one request. A browser calls `fetch()`, and the request travels through DNS, TLS, a CDN and WAF, a load balancer, an Ingress, a Service and a pod, then the pod calls a third-party API through a NAT gateway whose IP the third party allowlists. Each hop is a lesson.

The look is a transit map. A track is a line with its own colour. A lesson is a station on that line. A lesson that matters to two lines is an interchange station. The home page is the map, and a reader clicks a station to open its lesson.

Site name: Hop by Hop. Home headline: "Follow one request from your browser to a pod, and back."

## Stack

- Astro with Starlight, MDX content, React islands for interactive pieces.
- Tailwind CSS v4 and shadcn/ui for every control inside a React island: buttons, tabs, inputs, selects, sliders, switches, toggle groups, tooltips, tables, badges. The shadcn components live in `src/components/ui/` and take their colours, radius and fonts from the map theme, so they do not look like stock shadcn.
- `lucide-react` for icons.
- `motion` for animation inside React islands. `@xyflow/react` only where a widget needs a draggable node graph.
- Vitest for the pure logic in `src/lib/`.
- pnpm. Node 22 or newer.
- Deployed on Vercel as a static build.

Check the current Starlight and Astro docs through Context7 before using an API. Do not rely on memory for config shapes.

## Lines

Each line is a folder under `src/content/docs/`. The line id is the folder name.

| Id | Line name | Bullet | Day colour | Night colour |
|---|---|---|---|---|
| `network` | Network | N | `#087EA4` | `#58C4DC` |
| `containers` | Containers | C | `#2E8C7C` | `#44AC99` |
| `kubernetes` | Kubernetes | K | `#454C9C` | `#8891EC` |
| `cloud` | Cloud | A | `#C76A15` | `#F0A055` |
| `security` | Security | S | `#A6423A` | `#E0857F` |
| `identity` | Identity | I | `#866A00` | `#E3C45C` |
| `delivery` | Delivery | D | `#2E6B25` | `#8CC77C` |
| `operations` | Operations | O | `#AE3F86` | `#E68BC8` |
| `express` | Express route | X | ink, drawn as a double line | ink |

Line metadata lives in one file, `src/data/lines.ts`: id, name, bullet letter, both colours, a one-sentence description and the map geometry. Adding a line means adding one entry there and one folder.

The full station list is in `docs/curriculum.md`.

## Adding a lesson

A lesson is one MDX file at `src/content/docs/<line>/<slug>.mdx`. The line comes from the folder. Frontmatter:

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

`title`, `description` and `sidebar.order` are Starlight's own fields. `interchange` and `express` are the only custom fields. The map, the line rail and the previous and next links all read these fields, so a new file appears everywhere with no other edit.

## Lesson template

Every lesson uses these parts in this order. Headings are sentence case.

1. Opening paragraph, no heading. Two or three sentences on what the thing is and why a frontend engineer runs into it.
2. `<FrontendTerms>`. One comparison to something the reader already knows, such as CORS, a dev proxy, `localhost:3000` or an npm registry. Say where the comparison stops being true.
3. `## How it works`. The explanation, with at least one diagram.
4. `## See it yourself`. Real commands with sample output and a line on how to read the output.
5. `## When it breaks`. A table with three columns: what you see, what it usually means, what to check first.
6. `## Words to know`. `<Terms ids={[...]} />`, which lists glossary entries.
7. `<Quiz>`. Three or four questions that test understanding, not recall of a definition.
8. `## Go deeper`. Two to four links to primary sources: kubernetes.io, docs.docker.com, MDN, an RFC, a cloud provider's docs, Cloudflare Learning Center. Link only to a page you fetched and confirmed exists.

A lesson runs 500 to 900 words of prose, not counting code and tables.

## Writing rules

- Write to "you". Short sentences. Plain words.
- Define every term the first time it appears in a lesson, in the same sentence. No acronym goes unexplained.
- One name per thing. If the lesson says "allowlist", it never switches to "whitelist", except once to say they mean the same.
- Teach the standard concept first. Then show how AWS, Google Cloud and Azure name it, in a small table, where the names differ.
- Commands are real and runnable. Use `kubectl`, `docker`, `dig`, `curl -v`, `openssl s_client`, `nc`, `traceroute`, `ip`, `ss`, `helm`, `terraform`. Write placeholders as `<like-this>`. Show realistic output.
- Kubernetes manifests use the current stable API versions. Check them against kubernetes.io.
- Load the `pstack:unslop` skill before writing prose and apply it.

## Privacy rule

The site has a public URL. Nothing from any real company goes in.

- IP addresses come from the documentation ranges `192.0.2.0/24`, `198.51.100.0/24` and `203.0.113.0/24`, or from the private ranges `10.0.0.0/8`, `172.16.0.0/12` and `192.168.0.0/16`.
- Domains are `example.com`, `example.org` or names under `.example`.
- Service names are generic: `shop-web`, `shop-api`, `checkout`, `payments-partner`.
- No customer, tenant, cluster, account or person names.

## Components for lessons

The foundation build provides these. Lessons import them from `@components/...`.

| Component | Kind | Use |
|---|---|---|
| `FrontendTerms` | Astro | The frontend comparison box. |
| `Terms` | Astro | Lists glossary entries by id. |
| `Term` | Astro | Inline glossary word with a CSS tooltip. |
| `Quiz` | React island | Questions passed as a prop. Saves the result in `localStorage`. |
| `Flow` | Astro, SVG | A chain of hops with arrows, from a data prop. For topology and path diagrams. |
| `Sequence` | React island | Actors and messages from a data prop, stepped one message at a time. For DNS lookups, TLS handshakes and similar exchanges. |
| `Figure` | Astro | Wraps a hand-written inline SVG with a caption and the diagram styles. |

Code blocks use Starlight's built-in Expressive Code. Use a terminal frame for commands and a file-name title for manifests and config files.

### Diagram rules

- Diagrams are SVG drawn in code. No raster images.
- Strokes and fills use the CSS variables from the theme, so diagrams follow the day and night maps.
- A box is a place where something runs. An arrow is traffic and points the way the request travels. A dashed border is a network boundary such as a VPC, a subnet, a namespace or a cluster.
- Every diagram has a caption and an accessible title.
- The layout keeps edge labels clear of each other, of boxes and of dashed borders, and routes an arrow around boxes it does not connect. It cannot shrink a long row: a `row` Flow wider than about 1320px scrolls sideways at 1440px, so give a chain of six or more boxes with long details `direction="column"`.

## Glossary

YAML files at `src/content/glossary/`. Each writer owns one file, named in `docs/curriculum.md`. A term belongs to the lesson that teaches it. To mention a term another writer owns, link to its lesson with a normal link. Each entry:

```yaml
- id: cidr
  term: CIDR
  short: A way to write a range of IP addresses as one address and a prefix length, such as 10.0.0.0/16.
  lesson: /network/cidr-and-subnets/
```

Ids are unique across all files. The glossary page lists every entry with search.

## Widgets

React islands in `src/components/widgets/<Name>.tsx`. The logic each one needs lives in `src/lib/` as pure functions with Vitest tests. A widget works with the keyboard, shows visible focus and respects `prefers-reduced-motion`.

| Widget | What the reader does |
|---|---|
| `RequestJourney` | Steps one request through every hop. Each hop shows what it reads from the packet and links to its lesson. |
| `CidrExplorer` | Types a CIDR and sees the range, the mask, the address count and the bits. Tests whether an IP falls inside one CIDR or a list of them. |
| `FirewallSimulator` | Edits an ordered rule list and sends a test packet. The first matching rule lights up. Has a stateful preset and a stateless preset. |
| `NatEgress` | Sees pods with private IPs leave through a NAT gateway. Toggles a static egress IP and watches a third party's allowlist accept or reject the call. |
| `LayerStack` | Clicks a network layer and sees the header it adds, and which devices and tools work at that layer. |
| `StatusTriage` | Picks a symptom such as 502, 503, 504, connection refused, timeout, NXDOMAIN or a certificate error. Sees which hop is the likely cause and the first command to run. |
| `ServiceTypes` | Switches between ClusterIP, NodePort and LoadBalancer and sees who can reach the pod from where. |
| `IngressRouter` | Edits host and path rules and types a URL. Sees which rule and Service receive it. |
| `NetworkPolicyPlayground` | Picks a policy preset and clicks a source pod and a target pod. Sees whether the call is allowed and which rule decided. |
| `PortMapping` | Follows a port through `docker run -p` and through a Service's `port`, `targetPort` and `nodePort`. |
| `RolloutStrategies` | Plays a rolling, blue-green or canary rollout and watches pods and traffic shift. |

The foundation build ships a stub for each widget with its final name, so lessons can import it before the real one exists.

## Visual design

### Colour

The palette is react.dev's.

Day map: page `#FFFFFF`, panel `#F6F7F9`, ink `#23272F`, muted ink `#404756`, rule line `#EBECF0`, accent `#087EA4`, code background `#EBECF0`.

Night map: page `#23272F`, panel `#343A46`, ink `#F6F7F9`, muted ink `#BCC1CD`, rule line `#404756`, accent `#149ECA`, code background `#16181D`.

Line colours are in the Lines table. The accent colours links, filled buttons and selected controls on every page. The label on a filled accent is the page colour, because white on `#149ECA` is only 3.1:1. A lesson page uses its own line colour for its rail, bullets and callout borders. Other line colours appear only on the map and on interchange bullets.

`pnpm check:contrast` reads these values and checks the pairs the theme uses, at 4.5:1 for text and 3:1 for line colours, fills and control edges. Accent text belongs on the page colour only. On a panel it falls under 4.5:1.

### Type

Geist sets headings, the header and every control. Spectral sets lesson prose, in 400, 400 italic and 600. JetBrains Mono sets code. All three are self-hosted through Fontsource, latin only, and declared in `src/styles/fonts.css`. Geist's ascent minus its descent equals its cap height, so text sits centred in buttons, inputs and badges with no metric overrides. A different font needs that measured again.

Scale, in rem: 0.833, 1, 1.2, 1.44, 1.728, 2.074, 2.488. Geist text is 1.0625rem with a line height of 1.65. Lesson prose is Spectral at 1.0625rem with a line height of 1.75 and a measure of at most 72 characters. Headings use weight 700 with tight tracking. No all-caps labels.

### Shapes

- A station is a circle with a page-coloured fill and a thick line-coloured stroke. An interchange is a larger pill with a small bullet for each connected line.
- A line bullet is a filled circle in the line colour holding the bullet letter.
- Panels and controls have an 8px radius, and a panel has a 1px rule line border. Inline code has a 4px radius. No drop shadows. The map is flat.
- Lines on the map run horizontal, vertical or at 45 degrees, with rounded joins.

### Layout

- Home: the headline, one sentence, then "Start here" with three numbered steps in reading order. Step 1 is the guided tour, step 2 is "Start the Network line" and step 3 is the case files. A "Continue where you left off" button sits beside the "Start here" heading. It stays hidden until some lesson is marked read, then points at the first unread lesson on the reading path. After the steps come the cheat sheet and glossary links and the full map. Under the map, the `RequestJourney` widget and one row per line with its description and station count.
- Reading path: the guided tour, then the lines in the order of the Lines table (Network to Operations), then the case files. "Next stop" at the foot of a lesson walks it. Three links are set by hand in frontmatter: the tour's `next` goes to the first Network lesson, that lesson's `prev` goes back to the tour, and the Express route overview's `next` goes to the first case file. `src/data/readingPath.test.ts` fails when one of them stops matching.
- Lesson: the left rail is the current line drawn as a vertical strip of stations. The current station is filled. A lesson ends with a "Mark as read" button. Lessons marked read, saved in `localStorage`, have a tick. The header shows the line bullet, the station name and the next stop. Under the title, "Also part of" chips name the other lines the station belongs to. The Express route chip opens the station's hop on the guided tour. The content column is left aligned.
- Phone width: the map becomes a vertical list of lines, each a strip of stations.

### Motion

One automatic animation only: on the home page a dot travels the express route once when the map loads. Everything else moves only in answer to the reader. All motion stops under `prefers-reduced-motion`.

### Avoid

All-caps eyebrow labels, meta text joined with middle dots, arrows appended to link text, identical rounded cards with soft shadows, gradient washes, monospace for small labels.

## Code rules

- No single-letter variable names, including in loops and callbacks.
- Prefer declarative code. Use lodash per-method imports, such as `import _groupBy from 'lodash/groupBy'`, where a lodash function fits.
- A utility that takes two or more arguments takes one object with named keys.
- Comments are short and say why, in plain words. No comment restates the code.
- React islands are styled with Tailwind classes and built from the shadcn components in `src/components/ui/`. A widget does not hand-write a control that shadcn provides.
- The Astro shell and the Astro lesson components use plain CSS with the theme variables.
- Tailwind colours map to the same theme variables. No raw hex value appears in a component.
- Any Tailwind `group` or `peer` is named, such as `group/station` with `group-hover/station:`. Never a bare `group`.

## File ownership

| Path | Owner |
|---|---|
| `astro.config.mjs`, `src/styles/`, `src/data/lines.ts`, `src/content.config.ts`, lesson components, sidebar override | Foundation |
| `src/components/widgets/<Name>.tsx`, `src/lib/` | Widget builders |
| `src/components/map/`, home page | Map builder |
| `src/content/docs/<line>/`, `src/content/glossary/<line>.yaml` | The writer for that line |

An agent edits only the paths it owns. If it needs a change elsewhere, it reports the need and does not make the edit.

## Checks

- `pnpm build` builds the whole site.
- `pnpm test` runs Vitest.
- `pnpm check:content <path...>` validates the frontmatter and compiles the MDX of the given files without a full build. Writers run this on their own files.
