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
    colour: { day: '#087EA4', night: '#58C4DC' },
    style: 'single',
    description: 'Addresses, names, routes and ports, and how a packet finds the right machine.',
    geometry: { waypoints: [{ x: 60, y: 440 }, { x: 672, y: 440 }] },
  },
  {
    id: 'containers',
    name: 'Containers',
    bullet: 'C',
    colour: { day: '#2E8C7C', night: '#44AC99' },
    style: 'single',
    description: 'What a container is, how an image gets built and how Docker runs it on one machine.',
    geometry: { waypoints: [{ x: 100, y: 850 }, { x: 388, y: 850 }] },
  },
  {
    id: 'kubernetes',
    name: 'Kubernetes',
    bullet: 'K',
    colour: { day: '#454C9C', night: '#8891EC' },
    style: 'single',
    description: 'How a cluster places pods on machines and routes traffic to them through Ingress and Services.',
    geometry: { waypoints: [{ x: 470, y: 850 }, { x: 1070, y: 850 }] },
  },
  {
    id: 'cloud',
    name: 'Cloud',
    bullet: 'A',
    colour: { day: '#C76A15', night: '#F0A055' },
    style: 'single',
    description: 'The building blocks AWS, Google Cloud and Azure all offer under different names: virtual networks, load balancers and NAT.',
    geometry: { waypoints: [{ x: 1230, y: 440 }, { x: 712, y: 440 }] },
  },
  {
    id: 'security',
    name: 'Security',
    bullet: 'S',
    colour: { day: '#A6423A', night: '#E0857F' },
    style: 'single',
    description: 'Who may talk to what, and how TLS, firewalls, policies and secrets enforce it.',
    geometry: { waypoints: [{ x: 1255, y: 1100 }, { x: 615, y: 1100 }] },
  },
  {
    id: 'identity',
    name: 'Identity',
    bullet: 'I',
    colour: { day: '#866A00', night: '#E3C45C' },
    style: 'single',
    description: 'Who you are, what you may do, and the secrets that prove it.',
    geometry: { waypoints: [{ x: 130, y: 195 }, { x: 548, y: 195 }] },
  },
  {
    id: 'delivery',
    name: 'Delivery',
    bullet: 'D',
    colour: { day: '#2E6B25', night: '#8CC77C' },
    style: 'single',
    description: 'How code becomes a running version: builds, registries, Helm, Terraform and rollouts.',
    geometry: { waypoints: [{ x: 660, y: 195 }, { x: 1040, y: 195 }] },
  },
  {
    id: 'operations',
    name: 'Operations',
    bullet: 'O',
    colour: { day: '#AE3F86', night: '#E68BC8' },
    style: 'single',
    description: 'How you watch a running system, find the broken hop and fix it.',
    geometry: { waypoints: [{ x: 110, y: 1100 }, { x: 490, y: 1100 }] },
  },
  {
    id: 'express',
    name: 'Express route',
    bullet: 'X',
    colour: { day: '#23272F', night: '#F6F7F9' },
    style: 'double',
    description: 'One request from your browser to a pod and back, with a stop at each hop that matters on the way.',
    geometry: { waypoints: [{ x: 70, y: 645 }, { x: 1290, y: 645 }] },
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
