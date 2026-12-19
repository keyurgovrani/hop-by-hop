import _findIndex from 'lodash/findIndex';

export interface Hop {
  id: string;
  /** The tab label. */
  name: string;
  /** The express stop this hop is. The browser starts the request, so it has none. */
  stop?: number;
  /** One thing in the request this hop looks at, and what it holds in the example. */
  reads: { field: string; value: string };
  /** Two sentences in plain words. */
  note: string;
  href: string;
  /** Title of the lesson at `href`. */
  lesson: string;
}

// One example request: the browser calls shop.example.com/api/orders, and the pod calls a partner on the way.
export const HOPS: readonly Hop[] = [
  {
    id: 'browser',
    name: 'Browser',
    reads: { field: 'The URL', value: 'https://shop.example.com/api/orders' },
    note: 'The browser splits the URL into a scheme, a host and a path. It has no address for the host yet, so DNS comes first.',
    href: '/network/http/',
    lesson: 'HTTP',
  },
  {
    id: 'dns',
    name: 'DNS',
    stop: 1,
    reads: { field: 'The name', value: 'shop.example.com' },
    note: 'The browser asks a resolver which IP address goes with that name. A cache on the machine or the resolver often answers without a fresh lookup.',
    href: '/network/dns/',
    lesson: 'DNS',
  },
  {
    id: 'tls',
    name: 'TLS',
    stop: 2,
    reads: { field: 'SNI', value: 'shop.example.com' },
    note: 'The browser connects to that address and starts a TLS handshake. The name travels in the handshake as SNI, so the server can pick the right certificate to show.',
    href: '/network/tls-and-certificates/',
    lesson: 'TLS and certificates',
  },
  {
    id: 'cdn-and-waf',
    name: 'CDN and WAF',
    stop: 3,
    reads: { field: 'Path and headers', value: 'GET /api/orders, Cookie, User-Agent' },
    note: 'The edge reads the path and the headers to decide whether it can answer from its cache. A web application firewall at the same spot can reject the request before it reaches your servers.',
    href: '/network/cdn/',
    lesson: 'CDNs and the edge',
  },
  {
    id: 'load-balancer',
    name: 'Load balancer',
    stop: 4,
    reads: { field: 'Destination port', value: '443' },
    note: 'The load balancer reads the port the request arrived on and picks one healthy backend. A layer 7 balancer also reads the Host header and the path, and a layer 4 balancer does not.',
    href: '/network/load-balancers/',
    lesson: 'Load balancers',
  },
  {
    id: 'ingress',
    name: 'Ingress',
    stop: 5,
    reads: { field: 'Host header and path', value: 'shop.example.com/api/orders' },
    note: 'The ingress controller matches the host and the path against its rules. The matching rule names the Service that receives the request.',
    href: '/kubernetes/ingress/',
    lesson: 'Ingress',
  },
  {
    id: 'service',
    name: 'Service',
    stop: 6,
    reads: { field: 'Destination address and port', value: '10.96.0.20, port 80' },
    note: 'A Service is one stable address that stands in for a changing set of pods. A call to that address goes to one ready pod, though many ingress controllers skip the address and connect to a ready pod directly.',
    href: '/kubernetes/services/',
    lesson: 'Services',
  },
  {
    id: 'pod',
    name: 'Pod',
    stop: 7,
    reads: { field: 'Path and port', value: 'GET /api/orders on port 8080' },
    note: 'The container sees an ordinary HTTP request on its own port and writes a response. To build that response it calls a partner API, and that call leaves the cluster next.',
    href: '/kubernetes/pod-networking/',
    lesson: 'Pod networking',
  },
  {
    id: 'nat-gateway',
    name: 'NAT gateway',
    stop: 8,
    reads: { field: 'Source address', value: "The node's private address, which replaced the pod address 10.244.1.5" },
    note: 'A private address means nothing on the internet, so the partner could never answer it. The NAT gateway swaps it for its own public address and remembers the swap so the reply finds its way back.',
    href: '/cloud/nat-gateways-and-egress-ips/',
    lesson: 'NAT gateways and egress IPs',
  },
  {
    id: 'allowlist',
    name: 'Partner allowlist',
    stop: 9,
    reads: { field: 'Source address', value: '203.0.113.10, the gateway address' },
    note: 'The partner compares the source address with the list of addresses it allows. The call passes only while the gateway address is on that list, which is why that address has to stay the same.',
    href: '/security/ip-allowlisting/',
    lesson: 'IP allowlisting',
  },
];

// How far along the track the packet sits, as a percentage of its width.
export function packetPosition({ step, total }: { step: number; total: number }): number {
  return total > 1 ? (step / (total - 1)) * 100 : 0;
}

// Tabs report a hop id. A missing id falls back to the first hop.
export function stepOfHop(id: string): number {
  return Math.max(_findIndex(HOPS, { id }), 0);
}
