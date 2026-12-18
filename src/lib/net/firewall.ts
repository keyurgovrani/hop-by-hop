import _clamp from 'lodash/clamp';
import _find from 'lodash/find';
import _findIndex from 'lodash/findIndex';
import _map from 'lodash/map';
import _max from 'lodash/max';
import _upperFirst from 'lodash/upperFirst';
import { formatIpv4, locateAddress, parseCidr, parseIpv4 } from './cidr';
import { fail, isFailure, ok, type NetError, type Parsed } from './result';

export type Action = 'allow' | 'deny';
export type Direction = 'inbound' | 'outbound';
export type PacketProtocol = 'tcp' | 'udp' | 'icmp';
export type RuleProtocol = PacketProtocol | 'any';
export type PresetId = 'stateful' | 'stateless';

/** One row of the list. `ports` and `cidr` stay as typed so a half-written rule can sit in the list. */
export interface Rule {
  id: string;
  action: Action;
  direction: Direction;
  protocol: RuleProtocol;
  /** `any`, one port, or a range such as `8000-8100`. Ignored for icmp and any. */
  ports: string;
  /** Source range for inbound rules, destination range for outbound rules. */
  cidr: string;
}

export interface Packet {
  direction: Direction;
  protocol: PacketProtocol;
  /** Destination port. Zero for icmp. */
  port: number;
  /** The machine on the far side: the sender for inbound, the receiver for outbound. */
  address: number;
}

export interface PortRange {
  from: number;
  to: number;
}

/** `ruleId` is null when no rule matched and the default deny decided. */
export interface Decision {
  action: Action;
  ruleId: string | null;
}

/** True when no rule matched and the packet fell through to the default deny. */
export const isDefaultDeny = (decision: Decision) => decision.action === 'deny' && decision.ruleId === null;

export interface Reply {
  packet: Packet;
  decision: Decision;
  /** Allowed because the firewall remembers the request, with no rule. */
  tracked: boolean;
}

/** `reply` is null when the request was denied, because nothing answers a dropped packet. */
export interface Exchange {
  request: Decision;
  reply: Reply | null;
}

export interface Preset {
  label: string;
  stateful: boolean;
  blurb: string;
  rules: Rule[];
}

// The client's side of a connection uses a random high port. A reply is addressed to it.
export const EPHEMERAL_PORT = 49152;

const MAX_PORT = 65535;
const PORT_TEXT = /^(\d+)(?:\s*-\s*(\d+))?$/;

const usesPorts = (protocol: RuleProtocol) => protocol === 'tcp' || protocol === 'udp';

export function parsePorts(text: string): Parsed<PortRange> {
  const trimmed = text.trim().toLowerCase();
  if (trimmed === 'any') return ok({ from: 1, to: MAX_PORT });
  const match = PORT_TEXT.exec(trimmed);
  if (!match) return fail({ code: 'ports-format', message: `"${text.trim()}" is not a port. Use a number such as 443, a range such as 8000-8100, or any.` });
  const from = Number(match[1]);
  const to = match[2] === undefined ? from : Number(match[2]);
  if (from < 1 || to > MAX_PORT) return fail({ code: 'ports-range', message: `Ports run from 1 to ${MAX_PORT}.` });
  if (from > to) return fail({ code: 'ports-order', message: `The range starts at ${from} and ends at ${to}. Put the smaller number first.` });
  return ok({ from, to });
}

/** What is wrong with each field of a rule, or null when the field is fine. */
export function validateRule(rule: Rule): { ports: NetError | null; cidr: NetError | null } {
  const ports = usesPorts(rule.protocol) ? parsePorts(rule.ports) : null;
  const cidr = parseCidr(rule.cidr);
  return { ports: ports && isFailure(ports) ? ports.error : null, cidr: isFailure(cidr) ? cidr.error : null };
}

export function ruleMatches({ rule, packet }: { rule: Rule; packet: Packet }): boolean {
  if (rule.direction !== packet.direction) return false;
  if (rule.protocol !== 'any' && rule.protocol !== packet.protocol) return false;
  const cidr = parseCidr(rule.cidr);
  if (isFailure(cidr) || locateAddress({ cidr: cidr.value, address: packet.address }) !== 'inside') return false;
  if (!usesPorts(rule.protocol)) return true;
  const ports = parsePorts(rule.ports);
  return !isFailure(ports) && packet.port >= ports.value.from && packet.port <= ports.value.to;
}

/** First match wins. A packet no rule matches is denied. */
export function decide({ rules, packet }: { rules: readonly Rule[]; packet: Packet }): Decision {
  const rule = _find(rules, (candidate) => ruleMatches({ rule: candidate, packet }));
  return { action: rule?.action ?? 'deny', ruleId: rule?.id ?? null };
}

/** The packet that answers `packet`: the other direction, addressed to the client's high port. */
export function replyTo(packet: Packet): Packet {
  return {
    ...packet,
    direction: packet.direction === 'inbound' ? 'outbound' : 'inbound',
    port: packet.protocol === 'icmp' ? 0 : EPHEMERAL_PORT,
  };
}

export function sendPacket({ rules, packet, stateful }: { rules: readonly Rule[]; packet: Packet; stateful: boolean }): Exchange {
  const request = decide({ rules, packet });
  if (request.action === 'deny') return { request, reply: null };
  const replyPacket = replyTo(packet);
  return stateful
    ? { request, reply: { packet: replyPacket, decision: { action: 'allow', ruleId: null }, tracked: true } }
    : { request, reply: { packet: replyPacket, decision: decide({ rules, packet: replyPacket }), tracked: false } };
}

/** Reads the packet form. A packet has one port, never a range. */
export function buildPacket({
  direction,
  protocol,
  port,
  address,
}: {
  direction: Direction;
  protocol: PacketProtocol;
  port: string;
  address: string;
}): Parsed<Packet> {
  const parsedAddress = parseIpv4(address);
  if (isFailure(parsedAddress)) return parsedAddress;
  if (protocol === 'icmp') return ok({ direction, protocol, port: 0, address: parsedAddress.value });
  const parsedPort = parsePorts(port);
  if (isFailure(parsedPort)) return parsedPort;
  if (parsedPort.value.from !== parsedPort.value.to || port.trim().toLowerCase() === 'any') {
    return fail({ code: 'port-single', message: 'A packet has one port. Type a number such as 443.' });
  }
  return ok({ direction, protocol, port: parsedPort.value.from, address: parsedAddress.value });
}

export function describePacket(packet: Packet): string {
  const direction = packet.direction === 'inbound' ? 'Inbound' : 'Outbound';
  const place = packet.direction === 'inbound' ? 'from' : 'to';
  const protocol = packet.protocol.toUpperCase();
  const port = packet.protocol === 'icmp' ? '' : ` port ${packet.port}`;
  return `${direction} ${protocol}${port} ${place} ${formatIpv4(packet.address)}`;
}

const ruleNumber = ({ rules, ruleId }: { rules: readonly Rule[]; ruleId: string }) => _findIndex(rules, { id: ruleId }) + 1;

function decisionSentence({ rules, decision }: { rules: readonly Rule[]; decision: Decision }): string {
  if (decision.ruleId === null) return 'no rule matches, so the default deny drops it.';
  const verb = decision.action === 'allow' ? 'allows' : 'denies';
  return `rule ${ruleNumber({ rules, ruleId: decision.ruleId })} ${verb} it because it is the first rule that matches.`;
}

/** One sentence per packet that says which rule decided and why. */
export function explainExchange({ rules, exchange }: { rules: readonly Rule[]; exchange: Exchange }): { request: string; reply: string | null } {
  const request = _upperFirst(decisionSentence({ rules, decision: exchange.request }));
  const { reply } = exchange;
  if (!reply) return { request, reply: null };
  if (reply.tracked) return { request, reply: 'The reply is allowed with no rule, because the firewall remembers the request.' };
  const label = reply.packet.protocol === 'icmp' ? 'a new ICMP packet' : `a new packet to port ${reply.packet.port}`;
  const blocked = reply.decision.ruleId === null;
  const fix = blocked ? ` Add an ${reply.packet.direction} allow rule for ports 1024-${MAX_PORT} to let replies through.` : '';
  return { request, reply: `The reply is ${label}, and ${decisionSentence({ rules, decision: reply.decision })}${fix}` };
}

export interface RowOutcome {
  /** Which packet this rule decided, if any. */
  role: 'request' | 'reply' | null;
  /** A packet read down the list as far as this rule. */
  checked: boolean;
}

/** What happened at each row of the list, for lighting up the rule that matched. */
export function rowOutcomes({ rules, exchange }: { rules: readonly Rule[]; exchange: Exchange }): RowOutcome[] {
  const positionOf = (decision: Decision) => (decision.ruleId === null ? rules.length - 1 : _findIndex(rules, { id: decision.ruleId }));
  const requestAt = exchange.request.ruleId === null ? -1 : positionOf(exchange.request);
  const replyAt = !exchange.reply || exchange.reply.decision.ruleId === null ? -1 : positionOf(exchange.reply.decision);
  const checkedUpTo = Math.max(positionOf(exchange.request), exchange.reply && !exchange.reply.tracked ? positionOf(exchange.reply.decision) : -1);
  return _map(rules, (_rule, index) => ({
    role: index === requestAt ? 'request' : index === replyAt ? 'reply' : null,
    checked: index <= checkedUpTo,
  }));
}

export function newRule({ rules }: { rules: readonly Rule[] }): Rule {
  const highest = _max(_map(rules, (rule) => Number(rule.id.slice(1)))) ?? 0;
  return { id: `r${highest + 1}`, action: 'allow', direction: 'inbound', protocol: 'tcp', ports: '443', cidr: '0.0.0.0/0' };
}

/** Moves a rule up (negative offset) or down. A move past either end stops at the end. */
export function moveRule({ rules, id, offset }: { rules: readonly Rule[]; id: string; offset: number }): Rule[] {
  const from = _findIndex(rules, { id });
  if (from === -1) return [...rules];
  const to = _clamp(from + offset, 0, rules.length - 1);
  const moved = rules.toSpliced(from, 1);
  return moved.toSpliced(to, 0, rules[from]);
}

const STATEFUL_RULES: Rule[] = [
  { id: 'r1', action: 'deny', direction: 'inbound', protocol: 'tcp', ports: '443', cidr: '198.51.100.0/24' },
  { id: 'r2', action: 'allow', direction: 'inbound', protocol: 'tcp', ports: '443', cidr: '0.0.0.0/0' },
  { id: 'r3', action: 'allow', direction: 'inbound', protocol: 'tcp', ports: '22', cidr: '203.0.113.0/24' },
  { id: 'r4', action: 'allow', direction: 'outbound', protocol: 'tcp', ports: '443', cidr: '0.0.0.0/0' },
];

// The stateless list is the same, plus the two rules that let replies cross: one for replies to
// inbound requests (leaving the server) and one for replies to the server's own calls (arriving).
const STATELESS_RULES: Rule[] = [
  ...STATEFUL_RULES,
  { id: 'r5', action: 'allow', direction: 'outbound', protocol: 'tcp', ports: `1024-${MAX_PORT}`, cidr: '0.0.0.0/0' },
  { id: 'r6', action: 'allow', direction: 'inbound', protocol: 'tcp', ports: `1024-${MAX_PORT}`, cidr: '0.0.0.0/0' },
];

export const PRESETS: Record<PresetId, Preset> = {
  stateful: {
    label: 'Stateful',
    stateful: true,
    blurb: 'Like a cloud security group. The reply to an allowed request comes back with no rule.',
    rules: STATEFUL_RULES,
  },
  stateless: {
    label: 'Stateless',
    stateful: false,
    blurb: 'Like a network ACL. Every packet is checked alone, so a reply needs a rule of its own.',
    rules: STATELESS_RULES,
  },
};
