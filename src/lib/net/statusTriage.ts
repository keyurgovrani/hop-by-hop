import _find from 'lodash/find';
import _findIndex from 'lodash/findIndex';
import _flatMap from 'lodash/flatMap';
import _includes from 'lodash/includes';
import _map from 'lodash/map';

export type HopId = 'browser' | 'dns' | 'tcp' | 'tls' | 'edge' | 'lb' | 'ingress' | 'service' | 'pod' | 'nat' | 'partner';

export interface Hop {
  id: HopId;
  label: string;
  /** What happens at this hop, in a few words. */
  detail: string;
}

export type SymptomId = '401' | '403' | '404' | '502' | '503' | '504' | 'refused' | 'timeout' | 'reset' | 'nxdomain' | 'certificate';

/** A hop worth checking, and what to look for there. */
export interface Suspect {
  hop: HopId;
  look: string;
}

export interface RuledOut {
  hops: HopId[];
  because: string;
}

export interface Symptom {
  id: SymptomId;
  label: string;
  group: 'status' | 'connection';
  /** The text the reader sees in the browser or in curl. */
  sees: string;
  meaning: string;
  /** Most likely first. */
  suspects: Suspect[];
  ruledOut: RuledOut[];
  command: { run: string; read: string };
}

export type HopState = 'likely' | 'possible' | 'ruled-out' | 'neutral';

export interface HopView {
  hop: Hop;
  state: HopState;
  /** What to look for at this hop. Only suspects have one. */
  look: string | null;
}

/** The request path from the browser to the partner, in the order the request travels. */
export const HOPS: Hop[] = [
  { id: 'browser', label: 'Browser', detail: 'Sends the request and shows the error' },
  { id: 'dns', label: 'DNS lookup', detail: 'Turns the hostname into an IP address' },
  { id: 'tcp', label: 'TCP connect', detail: 'Opens a connection to that address and port' },
  { id: 'tls', label: 'TLS handshake', detail: 'Checks the certificate and agrees on keys' },
  { id: 'edge', label: 'CDN and WAF', detail: 'Caches responses and blocks bad requests' },
  { id: 'lb', label: 'Load balancer', detail: 'Spreads connections across healthy targets' },
  { id: 'ingress', label: 'Ingress', detail: 'Matches the host and path to a Service' },
  { id: 'service', label: 'Service', detail: 'A steady address in front of the pods' },
  { id: 'pod', label: 'Pod', detail: 'Runs your app' },
  { id: 'nat', label: 'NAT gateway', detail: "Sends the pod's calls out to the internet" },
  { id: 'partner', label: 'Partner API', detail: 'A third-party service your app calls' },
];

// Any HTTP status proves the first three hops worked, because a response only exists once they did.
const GOT_A_RESPONSE: RuledOut = {
  hops: ['dns', 'tcp', 'tls'],
  because: 'You got an HTTP response, so the name resolved, the connection opened and the handshake finished.',
};

export const SYMPTOMS: Symptom[] = [
  {
    id: '401',
    label: '401',
    group: 'status',
    sees: '401 Unauthorized',
    meaning: 'The server read the request and does not know who you are. The credentials are missing, expired or wrong.',
    suspects: [
      { hop: 'pod', look: 'The app, or the login layer inside it, rejected the token. Check the Authorization header and the token expiry.' },
      { hop: 'ingress', look: 'An auth setting on the Ingress can answer 401 before the app sees the request.' },
    ],
    ruledOut: [GOT_A_RESPONSE, { hops: [], because: 'A network fault. Something read your request and chose to refuse it.' }],
    command: {
      run: 'curl -i https://<hostname>/<path> -H "Authorization: Bearer <token>"',
      read: 'Look for a WWW-Authenticate header and read the body. Either one often names what is missing.',
    },
  },
  {
    id: '403',
    label: '403',
    group: 'status',
    sees: '403 Forbidden',
    meaning: 'The server understood the request and refuses it. Your account lacks permission, or a rule blocks you.',
    suspects: [
      { hop: 'pod', look: 'The app checked your role and said no. Check what the signed-in user may do.' },
      { hop: 'edge', look: 'A WAF rule or an IP block can answer 403 before your app is reached. Check the WAF logs.' },
      { hop: 'ingress', look: 'A source-range allowlist on the Ingress returns 403 to addresses outside it.' },
    ],
    ruledOut: [GOT_A_RESPONSE],
    command: {
      run: 'curl -i https://<hostname>/<path>',
      read: 'Compare the server header and the body with a reply from your own app. A block page you did not write comes from the WAF or a proxy.',
    },
  },
  {
    id: '404',
    label: '404',
    group: 'status',
    sees: '404 Not Found',
    meaning: 'The server answered, but nothing lives at that path.',
    suspects: [
      { hop: 'ingress', look: 'No rule matches the host and path, so the default backend answers 404. Check the Ingress rules.' },
      { hop: 'pod', look: 'The app has no route or record for that path. Check the path, the method and the id.' },
      { hop: 'edge', look: 'A CDN can serve a cached 404, or send the path to the wrong origin.' },
    ],
    ruledOut: [GOT_A_RESPONSE],
    command: {
      run: 'curl -i https://<hostname>/<path>',
      read: 'A bare "404 page not found" body usually comes from the Ingress controller. A body in your app\'s own format comes from the app.',
    },
  },
  {
    id: '502',
    label: '502',
    group: 'status',
    sees: '502 Bad Gateway',
    meaning: 'A proxy in front of your app got no usable answer from it. The app crashed, closed the connection or spoke the wrong protocol.',
    suspects: [
      { hop: 'pod', look: 'The app crashed, restarted or closed the connection. Check restarts and logs.' },
      { hop: 'service', look: 'The Service sends traffic to the wrong targetPort, so the proxy reaches nothing that speaks HTTP.' },
      { hop: 'ingress', look: 'The proxy expects https from the backend and gets http, or the reverse.' },
    ],
    ruledOut: [GOT_A_RESPONSE, { hops: [], because: 'A dead proxy. The proxy that answered is running, because it produced this response.' }],
    command: {
      run: 'kubectl get pods -n <namespace>',
      read: 'Check STATUS and RESTARTS. A pod in CrashLoopBackOff, or a restart count that keeps rising, explains the 502.',
    },
  },
  {
    id: '503',
    label: '503',
    group: 'status',
    sees: '503 Service Unavailable',
    meaning: 'A proxy has nowhere healthy to send the request. No pod is ready, or the app says it is overloaded.',
    suspects: [
      { hop: 'service', look: 'No ready pod sits behind the Service. Pods fail their readiness check, or the selector matches none.' },
      { hop: 'lb', look: 'The load balancer sees no healthy target. Check the health check path and port.' },
      { hop: 'pod', look: 'The app itself can answer 503 while it starts up, drains or sheds load.' },
    ],
    ruledOut: [GOT_A_RESPONSE],
    command: {
      run: 'kubectl get endpointslices -n <namespace> -l kubernetes.io/service-name=<service-name>',
      read: 'An empty ENDPOINTS column means no ready pod backs the Service. Then run kubectl get pods and read the READY column.',
    },
  },
  {
    id: '504',
    label: '504',
    group: 'status',
    sees: '504 Gateway Timeout',
    meaning: 'A proxy waited for your app and gave up. The app was too slow, or something it calls was.',
    suspects: [
      { hop: 'pod', look: 'A slow query or a slow call to another service. Check the logs for where the time went.' },
      { hop: 'partner', look: 'When the app waits on a partner API, a slow partner shows up here as a 504.' },
      { hop: 'lb', look: 'The load balancer idle timeout can be shorter than the request takes.' },
      { hop: 'ingress', look: 'The proxy read timeout can be shorter than the request takes.' },
    ],
    ruledOut: [GOT_A_RESPONSE, { hops: [], because: 'A closed port. The proxy connected to something and then waited.' }],
    command: {
      run: "curl -sS -o /dev/null -w 'total %{time_total}s\\n' https://<hostname>/<path>",
      read: 'The time is how long the proxy waited. A round number such as 30 or 60 seconds points at a timeout setting on a proxy.',
    },
  },
  {
    id: 'refused',
    label: 'Connection refused',
    group: 'connection',
    sees: 'Connection refused',
    meaning: 'The machine you reached answered at once with a reset. Nothing listens on that port.',
    suspects: [
      { hop: 'pod', look: 'The app is not running, or it listens on another port, or only on 127.0.0.1.' },
      { hop: 'service', look: 'The Service targetPort does not match the port the app listens on.' },
      { hop: 'lb', look: 'The load balancer has no listener on this port.' },
    ],
    ruledOut: [
      { hops: ['dns'], because: 'You had an IP address, so DNS worked.' },
      { hops: [], because: 'A firewall that drops packets. A drop ends in a timeout, not an instant refusal.' },
      { hops: ['tls'], because: 'The handshake never started, because no connection opened.' },
    ],
    command: {
      run: 'nc -vz <hostname> <port>',
      read: 'The line "Connection refused" confirms it. Then run ss -tln on the target machine, or exec into the pod, to see which ports really listen.',
    },
  },
  {
    id: 'timeout',
    label: 'Connection timed out',
    group: 'connection',
    sees: 'Connection timed out',
    meaning: 'Your packets got no answer at all. Something dropped them, or the address cannot be reached.',
    suspects: [
      { hop: 'tcp', look: 'A firewall, a security group or a route drops the packets. Check the rules for this port and your source address.' },
      { hop: 'lb', look: 'The load balancer security group may not allow your address.' },
      { hop: 'nat', look: "For calls out of a cluster, the partner may not allow the gateway's public address. Check its allowlist." },
    ],
    ruledOut: [
      { hops: ['dns'], because: 'You had an IP address, so DNS worked.' },
      { hops: [], because: 'A closed port. A closed port refuses at once and does not stay silent.' },
      { hops: ['tls'], because: 'The handshake never started, because no connection opened.' },
    ],
    command: {
      run: 'nc -vz -w 5 <hostname> <port>',
      read: 'Five seconds with no answer confirms a drop. Check the firewall or security group rules for this port next.',
    },
  },
  {
    id: 'reset',
    label: 'Connection reset',
    group: 'connection',
    sees: 'Connection reset by peer',
    meaning: 'A connection that was open got cut. The other side, or a device in between, sent a reset.',
    suspects: [
      { hop: 'lb', look: 'A load balancer or proxy closed an idle connection, or a target failed its health check.' },
      { hop: 'pod', look: 'The app crashed or closed the socket in the middle of the request.' },
      { hop: 'nat', look: 'A NAT gateway forgets idle connections after a timeout. The next packet on one gets a reset.' },
      { hop: 'tls', look: 'Plain HTTP sent to an https port, or an old TLS version, can end in a reset.' },
    ],
    ruledOut: [
      { hops: ['dns'], because: 'You had an IP address, so DNS worked.' },
      { hops: [], because: 'A closed port. A closed port refuses before any connection exists.' },
    ],
    command: {
      run: 'curl -v https://<hostname>/<path>',
      read: 'Note when the reset arrives. Before "Connected to" the listener is at fault. During the TLS lines it is the handshake. After the request line it is the app or a proxy.',
    },
  },
  {
    id: 'nxdomain',
    label: 'Name not resolved',
    group: 'connection',
    sees: 'ERR_NAME_NOT_RESOLVED or Could not resolve host',
    meaning: 'The name has no address. The DNS server said the name does not exist, or it could not be reached.',
    suspects: [
      { hop: 'dns', look: 'The record is missing, misspelled or not created yet. Check the hostname and the DNS zone.' },
      { hop: 'browser', look: 'The machine may use a resolver that cannot see the name, such as one behind a VPN or a private zone.' },
    ],
    ruledOut: [{ hops: ['tcp', 'tls', 'edge', 'lb', 'ingress', 'service', 'pod', 'nat', 'partner'], because: 'No connection opened, so nothing after the lookup has run.' }],
    command: {
      run: 'dig <hostname>',
      read: 'The status line says NXDOMAIN when the name does not exist. NOERROR with an empty ANSWER section means the name exists but has no record of that type. SERVFAIL or a timeout points at the resolver.',
    },
  },
  {
    id: 'certificate',
    label: 'Certificate error',
    group: 'connection',
    sees: 'NET::ERR_CERT_DATE_INVALID or certificate verify failed',
    meaning: 'The server showed a certificate your client does not accept. It expired, names another host, or comes from an issuer your client does not trust.',
    suspects: [
      { hop: 'tls', look: 'Check the expiry date, the names on the certificate and the chain of issuers.' },
      { hop: 'edge', look: 'When a CDN ends TLS, it serves its own certificate for your hostname. Check that one.' },
      { hop: 'lb', look: 'The load balancer holds the certificate and may have an old or wrong one attached.' },
      { hop: 'ingress', look: 'A missing TLS Secret makes the controller serve its default fake certificate.' },
    ],
    ruledOut: [
      { hops: ['dns', 'tcp'], because: 'The name resolved and the connection opened. The failure is in the handshake.' },
      { hops: ['service', 'pod', 'nat', 'partner'], because: 'Your app never ran, because the request was never sent.' },
    ],
    command: {
      run: 'openssl s_client -connect <hostname>:443 -servername <hostname> </dev/null | openssl x509 -noout -subject -issuer -dates',
      read: 'Compare notAfter with today and the subject name with your hostname. A subject that says "Kubernetes Ingress Controller Fake Certificate" means the Ingress has no valid TLS Secret.',
    },
  },
];

/** Marks every hop for one symptom: the first suspect is likely, the rest possible, the ruled-out ones done. */
export function triage({ symptomId }: { symptomId: SymptomId }): { symptom: Symptom; path: HopView[] } {
  const symptom = _find(SYMPTOMS, { id: symptomId }) as Symptom;
  const ruledOutHops = _flatMap(symptom.ruledOut, 'hops');
  const path = _map(HOPS, (hop): HopView => {
    const suspectIndex = _findIndex(symptom.suspects, { hop: hop.id });
    if (suspectIndex !== -1) return { hop, state: suspectIndex === 0 ? 'likely' : 'possible', look: symptom.suspects[suspectIndex].look };
    return { hop, state: _includes(ruledOutHops, hop.id) ? 'ruled-out' : 'neutral', look: null };
  });
  return { symptom, path };
}
