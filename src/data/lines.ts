// No imports here: scripts/check-content.mjs loads this file in plain Node,
// where lodash's extensionless subpaths do not resolve.

// One entry per line. A line is a folder under src/content/docs/ named by its id.
// Adding a line means adding an entry here and a folder with an index.mdx.

export interface MapPoint {
  x: number;
  y: number;
}

// Filled in by the map builder. An empty list means the line is not drawn yet.
export interface LineGeometry {
  waypoints: readonly MapPoint[];
}

export interface LineColour {
  day: string;
  night: string;
}

export interface Line {
  id: string;
  name: string;
  /** Single letter shown inside the line bullet. */
  bullet: string;
  colour: LineColour;
  /** The express route is drawn as a double line. */
  style: 'single' | 'double';
  /** One sentence. Also the description in the line folder's index.mdx. */
  description: string;
  geometry: LineGeometry;
}

export const LINES = [
  {
    id: 'network',
    name: 'Network',
    bullet: 'N',
    colour: { day: '#0A6FD6', night: '#4DA3FF' },
    style: 'single',
    description: 'Addresses, names, routes and ports, and how a packet finds the right machine.',
    geometry: { waypoints: [] },
  },
  {
    id: 'containers',
    name: 'Containers',
    bullet: 'C',
    colour: { day: '#00897B', night: '#2CC5B5' },
    style: 'single',
    description: 'What a container is, how an image gets built and how Docker runs it on one machine.',
    geometry: { waypoints: [] },
  },
  {
    id: 'kubernetes',
    name: 'Kubernetes',
    bullet: 'K',
    colour: { day: '#5B4BDB', night: '#9B8CFF' },
    style: 'single',
    description: 'How a cluster places pods on machines and routes traffic to them through Services and Ingress.',
    geometry: { waypoints: [] },
  },
  {
    id: 'cloud',
    name: 'Cloud',
    bullet: 'A',
    colour: { day: '#C96A00', night: '#FFA940' },
    style: 'single',
    description: 'The building blocks AWS, Google Cloud and Azure all offer under different names: virtual networks, load balancers and NAT.',
    geometry: { waypoints: [] },
  },
  {
    id: 'security',
    name: 'Security',
    bullet: 'S',
    colour: { day: '#D62F3A', night: '#FF6B72' },
    style: 'single',
    description: 'Who may talk to what, and how TLS, firewalls, policies and secrets enforce it.',
    geometry: { waypoints: [] },
  },
  {
    id: 'identity',
    name: 'Identity',
    bullet: 'I',
    colour: { day: '#8A6A00', night: '#E3B341' },
    style: 'single',
    description: 'Who you are, what you may do, and the secrets that prove it.',
    geometry: { waypoints: [] },
  },
  {
    id: 'delivery',
    name: 'Delivery',
    bullet: 'D',
    colour: { day: '#23873A', night: '#5CCB6B' },
    style: 'single',
    description: 'How code becomes a running version: builds, registries, Helm, Terraform and rollouts.',
    geometry: { waypoints: [] },
  },
  {
    id: 'operations',
    name: 'Operations',
    bullet: 'O',
    colour: { day: '#B5338A', night: '#E56BBB' },
    style: 'single',
    description: 'How you watch a running system, find the broken hop and fix it.',
    geometry: { waypoints: [] },
  },
  {
    id: 'express',
    name: 'Express route',
    bullet: 'X',
    colour: { day: '#0F2233', night: '#EAF1F7' },
    style: 'double',
    description: 'One request from your browser to a pod and back, with a stop at each hop that matters on the way.',
    geometry: { waypoints: [] },
  },
] as const satisfies readonly Line[];

export type LineId = (typeof LINES)[number]['id'];

// Tuple form that z.enum() accepts.
export const LINE_IDS = LINES.map((line) => line.id) as [LineId, ...LineId[]];

export const LINES_BY_ID = Object.fromEntries(
  LINES.map((line) => [line.id, line]),
) as unknown as Record<LineId, Line & { id: LineId }>;

export function isLineId(value: string): value is LineId {
  return value in LINES_BY_ID;
}
