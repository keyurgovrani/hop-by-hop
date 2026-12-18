import _find from 'lodash/find';
import _findIndex from 'lodash/findIndex';
import _flatMap from 'lodash/flatMap';
import _map from 'lodash/map';
import _omit from 'lodash/omit';
import _reverse from 'lodash/reverse';
import _slice from 'lodash/slice';
import _uniq from 'lodash/uniq';
import _uniqBy from 'lodash/uniqBy';

export type LayerModel = 'osi' | 'tcpip';

export interface Device {
  name: string;
  /** One line on what the device does at this layer. */
  note: string;
}

/** One row of the stack. In the TCP/IP model a row can cover several OSI layers. */
export interface StackLayer {
  key: string;
  label: string;
  /** OSI layer numbers this row covers, highest first. */
  numbers: number[];
  /** What the data is called at this layer. */
  unit: string;
  /** One sentence on what the layer is for. */
  job: string;
  /** Name of the header in the packet picture. Null when the layer adds no header of its own. */
  headerName: string | null;
  /** What the layer adds to the data. */
  header: string;
  /** What this layer uses to say where data goes. */
  addressedBy: string;
  devices: Device[];
  /** Commands and programs that show what happens at this layer. */
  tools: string[];
}

export interface PacketPart {
  name: string;
  /** True for the header the selected layer adds. */
  added: boolean;
}

interface OsiLayer extends Omit<StackLayer, 'key' | 'numbers' | 'label'> {
  number: number;
  name: string;
}

const OSI_LAYERS: OsiLayer[] = [
  {
    number: 7,
    name: 'Application',
    unit: 'Data',
    job: 'Gives programs a shared language, such as HTTP for the web or DNS for names.',
    headerName: 'HTTP message',
    header: "The program's own headers. An HTTP request has a request line such as GET /orders and headers such as Host and Authorization.",
    addressedBy: 'A URL or a hostname, such as https://shop.example.com/orders.',
    devices: [
      { name: 'Layer 7 load balancer', note: 'Reads the host, path and headers, then picks a backend.' },
      { name: 'Reverse proxy', note: 'Takes your request, calls the backend itself and relays the answer.' },
      { name: 'WAF', note: 'Reads requests and blocks ones that look like attacks.' },
      { name: 'API gateway', note: 'Checks keys and rate limits, then routes calls to services.' },
      { name: 'CDN', note: 'Answers repeat requests from a cache close to the reader.' },
    ],
    tools: ['curl -v', 'Browser DevTools Network tab', 'dig'],
  },
  {
    number: 6,
    name: 'Presentation',
    unit: 'Data',
    job: 'Agrees how data is encoded, compressed and encrypted.',
    headerName: 'TLS record',
    header: 'A TLS record header that says how long the encrypted block is. The data after it is encrypted.',
    addressedBy: 'Nothing. This layer does not address anything.',
    devices: [{ name: 'TLS-terminating proxy', note: 'Decrypts https so the services behind it can read plain HTTP.' }],
    tools: ['openssl s_client', 'curl -v'],
  },
  {
    number: 5,
    name: 'Session',
    unit: 'Data',
    job: 'Keeps one conversation going between two programs.',
    headerName: null,
    header: 'No separate header on the wire. A login cookie, a TLS session or a connection pool does this work inside the program.',
    addressedBy: 'A session id, such as a cookie value.',
    devices: [],
    tools: ['Browser DevTools Application tab'],
  },
  {
    number: 4,
    name: 'Transport',
    unit: 'Segment',
    job: 'Gets data to the right program on the machine, and for TCP gets it there in order.',
    headerName: 'TCP header',
    header: 'A TCP or UDP header with the source port and the destination port. TCP adds sequence numbers and flags such as SYN and ACK.',
    addressedBy: 'A port number, such as 443 for https.',
    devices: [
      { name: 'Layer 4 load balancer', note: 'Spreads connections by address and port. It never reads the HTTP request.' },
      { name: 'Stateful firewall', note: 'Tracks each connection, so a reply comes back with no rule.' },
      { name: 'NAT gateway', note: 'Rewrites the source address and the source port on the way out.' },
    ],
    tools: ['nc -vz', 'ss -tln', 'tcpdump'],
  },
  {
    number: 3,
    name: 'Network',
    unit: 'Packet',
    job: 'Carries data across many networks to the right machine.',
    headerName: 'IP header',
    header: 'An IP header with the source address, the destination address, a hop limit called TTL and the protocol inside, such as TCP.',
    addressedBy: 'An IP address, such as 192.0.2.10.',
    devices: [
      { name: 'Router', note: 'Looks at the destination address and picks the next hop.' },
      { name: 'Layer 3 switch', note: 'A switch that can also route between networks.' },
      { name: 'Packet-filter firewall', note: 'Allows or drops packets by address, without tracking connections.' },
      { name: 'NAT gateway', note: 'Swaps private source addresses for its public one.' },
      { name: 'VPN gateway', note: 'Wraps packets inside encrypted packets for another network.' },
    ],
    tools: ['ping', 'traceroute', 'ip route'],
  },
  {
    number: 2,
    name: 'Data link',
    unit: 'Frame',
    job: 'Moves data between two machines on the same local network.',
    headerName: 'Ethernet header',
    header: 'An Ethernet header with the source MAC address and the destination MAC address, and a checksum at the end. Wi-Fi uses a similar frame.',
    addressedBy: 'A MAC address, the hardware address of a network card, such as 00:00:5e:00:53:01.',
    devices: [
      { name: 'Switch', note: 'Learns which MAC address sits behind which port and forwards frames there.' },
      { name: 'Bridge', note: 'Joins two local networks into one.' },
      { name: 'Wi-Fi access point', note: 'Moves frames between wireless clients and the wired network.' },
    ],
    tools: ['ip neigh', 'arp -a', 'Wireshark'],
  },
  {
    number: 1,
    name: 'Physical',
    unit: 'Bits',
    job: 'Turns bits into electrical, light or radio signals.',
    headerName: null,
    header: 'No header. This layer sends the bits as signals.',
    addressedBy: 'Nothing. A cable or a radio channel carries the signal.',
    devices: [
      { name: 'Cable', note: 'Copper or fibre that carries the signal.' },
      { name: 'Hub', note: 'Repeats every signal to every port.' },
      { name: 'Repeater', note: 'Boosts a signal so it travels further.' },
    ],
    tools: ['ethtool', 'ip link'],
  },
];

interface TcpipGroup {
  key: string;
  label: string;
  numbers: number[];
  /** Replaces the text taken from the first OSI layer in the group. */
  overrides?: Partial<Pick<StackLayer, 'unit' | 'job' | 'headerName' | 'header'>>;
}

const TCPIP_GROUPS: TcpipGroup[] = [
  {
    key: 'tcpip-application',
    label: 'Application',
    numbers: [7, 6, 5],
    overrides: {
      job: 'Everything the program says: HTTP, DNS, TLS encryption and the session around them.',
      header: "The program's own headers, such as the HTTP request line and headers. For https, TLS wraps them in an encrypted record.",
    },
  },
  { key: 'tcpip-transport', label: 'Transport', numbers: [4] },
  { key: 'tcpip-internet', label: 'Internet', numbers: [3] },
  {
    key: 'tcpip-link',
    label: 'Link',
    numbers: [2, 1],
    overrides: {
      job: 'Moves data between machines on one local network, over cable or radio.',
      header: 'An Ethernet header with MAC addresses and a checksum. The bits then go out as a signal.',
    },
  },
];

const osiByNumber = (number: number) => _find(OSI_LAYERS, { number }) as OsiLayer;

/** The rows to draw, top of the stack first. */
export function layersFor({ model }: { model: LayerModel }): StackLayer[] {
  if (model === 'osi') {
    return _map(OSI_LAYERS, ({ number, name, ...rest }) => ({ ...rest, key: `osi-${number}`, label: name, numbers: [number] }));
  }
  return _map(TCPIP_GROUPS, ({ key, label, numbers, overrides }) => {
    const base = _omit(osiByNumber(numbers[0]), ['number', 'name']);
    const members = _map(numbers, osiByNumber);
    return {
      ...base,
      ...overrides,
      key,
      label,
      numbers,
      devices: _uniqBy(_flatMap(members, 'devices'), 'name'),
      tools: _uniq(_flatMap(members, 'tools')),
    };
  });
}

export const rowOf = ({ layers, number }: { layers: readonly StackLayer[]; number: number }) =>
  _find(layers, (layer) => layer.numbers.includes(number)) ?? layers[0];

/**
 * The packet as it leaves the selected layer, outermost header first. Each layer wraps what the
 * layers above it built, so selecting a lower layer shows more headers around the same data.
 */
export function packetAt({ layers, number }: { layers: readonly StackLayer[]; number: number }): PacketPart[] {
  const selected = rowOf({ layers, number });
  const wrapping = _reverse(_slice(layers, 0, _findIndex(layers, { key: selected.key }) + 1));
  return _flatMap(wrapping, (layer) => (layer.headerName === null ? [] : [{ name: layer.headerName, added: layer === selected }]));
}
