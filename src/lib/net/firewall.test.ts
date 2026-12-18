import { describe, expect, it } from 'vitest';
import { parseIpv4 } from './cidr';
import {
  EPHEMERAL_PORT,
  PRESETS,
  buildPacket,
  decide,
  describePacket,
  explainExchange,
  moveRule,
  newRule,
  parsePorts,
  replyTo,
  rowOutcomes,
  sendPacket,
  validateRule,
  type Packet,
  type Rule,
} from './firewall';

function addressOf(text: string): number {
  const parsed = parseIpv4(text);
  if (!parsed.ok) throw new Error(`bad fixture ${text}`);
  return parsed.value;
}

const inbound = (port: number, from: string, protocol: Packet['protocol'] = 'tcp'): Packet => ({
  direction: 'inbound',
  protocol,
  port,
  address: addressOf(from),
});

describe('parsePorts', () => {
  it('reads any, one port and a range', () => {
    expect(parsePorts('any')).toEqual({ ok: true, value: { from: 1, to: 65535 } });
    expect(parsePorts(' 443 ')).toEqual({ ok: true, value: { from: 443, to: 443 } });
    expect(parsePorts('8000 - 8100')).toEqual({ ok: true, value: { from: 8000, to: 8100 } });
  });

  it.each([
    ['', 'ports-format'],
    ['http', 'ports-format'],
    ['0', 'ports-range'],
    ['70000', 'ports-range'],
    ['9000-8000', 'ports-order'],
  ])('rejects %j with code %s', (text, code) => {
    const parsed = parsePorts(text);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error.code).toBe(code);
  });
});

describe('decide', () => {
  const { rules } = PRESETS.stateful;

  it('takes the first matching rule, so a deny above an allow wins', () => {
    expect(decide({ rules, packet: inbound(443, '198.51.100.9') })).toEqual({ action: 'deny', ruleId: 'r1' });
    expect(decide({ rules, packet: inbound(443, '192.0.2.50') })).toEqual({ action: 'allow', ruleId: 'r2' });
  });

  it('denies by default when no rule matches', () => {
    expect(decide({ rules, packet: inbound(8080, '192.0.2.50') })).toEqual({ action: 'deny', ruleId: null });
    expect(decide({ rules, packet: inbound(22, '192.0.2.50') })).toEqual({ action: 'deny', ruleId: null });
  });

  it('matches a source range and a direction', () => {
    expect(decide({ rules, packet: inbound(22, '203.0.113.77') })).toEqual({ action: 'allow', ruleId: 'r3' });
    expect(decide({ rules, packet: { ...inbound(443, '192.0.2.50'), direction: 'outbound' } }).ruleId).toBe('r4');
  });

  it('checks the port range edges', () => {
    const range: Rule[] = [{ id: 'r1', action: 'allow', direction: 'inbound', protocol: 'tcp', ports: '8000-8100', cidr: '0.0.0.0/0' }];
    expect(decide({ rules: range, packet: inbound(8000, '192.0.2.1') }).action).toBe('allow');
    expect(decide({ rules: range, packet: inbound(8100, '192.0.2.1') }).action).toBe('allow');
    expect(decide({ rules: range, packet: inbound(8101, '192.0.2.1') }).action).toBe('deny');
  });

  it('keeps tcp, udp and icmp apart, and lets any match all three', () => {
    const udpOnly: Rule[] = [{ id: 'r1', action: 'allow', direction: 'inbound', protocol: 'udp', ports: '53', cidr: '0.0.0.0/0' }];
    expect(decide({ rules: udpOnly, packet: inbound(53, '192.0.2.1', 'tcp') }).action).toBe('deny');
    expect(decide({ rules: udpOnly, packet: inbound(53, '192.0.2.1', 'udp') }).action).toBe('allow');
    const everything: Rule[] = [{ id: 'r1', action: 'allow', direction: 'inbound', protocol: 'any', ports: 'any', cidr: '0.0.0.0/0' }];
    expect(decide({ rules: everything, packet: inbound(0, '192.0.2.1', 'icmp') }).action).toBe('allow');
  });

  it('ignores a rule whose range or ports are broken', () => {
    const broken: Rule[] = [
      { id: 'r1', action: 'allow', direction: 'inbound', protocol: 'tcp', ports: '443', cidr: 'oops' },
      { id: 'r2', action: 'allow', direction: 'inbound', protocol: 'tcp', ports: '4x3', cidr: '0.0.0.0/0' },
    ];
    expect(decide({ rules: broken, packet: inbound(443, '192.0.2.1') })).toEqual({ action: 'deny', ruleId: null });
  });
});

describe('sendPacket', () => {
  it('allows the reply of an allowed request with no rule when stateful', () => {
    const exchange = sendPacket({ rules: PRESETS.stateful.rules, packet: inbound(443, '192.0.2.50'), stateful: true });
    expect(exchange.request).toEqual({ action: 'allow', ruleId: 'r2' });
    expect(exchange.reply).toMatchObject({ tracked: true, decision: { action: 'allow', ruleId: null } });
  });

  it('checks the reply on its own when stateless, and the reply goes to the high port', () => {
    const exchange = sendPacket({ rules: PRESETS.stateless.rules, packet: inbound(443, '192.0.2.50'), stateful: false });
    expect(exchange.reply?.packet).toMatchObject({ direction: 'outbound', port: EPHEMERAL_PORT });
    expect(exchange.reply).toMatchObject({ tracked: false, decision: { action: 'allow', ruleId: 'r5' } });
  });

  it('drops the reply when the stateless list has no rule for it', () => {
    const withoutReplyRule = PRESETS.stateless.rules.filter((rule) => rule.id !== 'r5');
    const exchange = sendPacket({ rules: withoutReplyRule, packet: inbound(443, '192.0.2.50'), stateful: false });
    expect(exchange.request.action).toBe('allow');
    expect(exchange.reply?.decision).toEqual({ action: 'deny', ruleId: null });
  });

  it('sends no reply for a denied request', () => {
    const exchange = sendPacket({ rules: PRESETS.stateful.rules, packet: inbound(443, '198.51.100.9'), stateful: true });
    expect(exchange).toEqual({ request: { action: 'deny', ruleId: 'r1' }, reply: null });
  });

  it('answers an outbound call with an inbound packet to the high port', () => {
    const call: Packet = { direction: 'outbound', protocol: 'tcp', port: 443, address: addressOf('203.0.113.9') };
    expect(replyTo(call)).toMatchObject({ direction: 'inbound', port: EPHEMERAL_PORT });
    const stateless = sendPacket({ rules: PRESETS.stateless.rules, packet: call, stateful: false });
    expect(stateless.reply?.decision.ruleId).toBe('r6');
  });
});

describe('buildPacket', () => {
  it('builds a packet from the form text', () => {
    const built = buildPacket({ direction: 'inbound', protocol: 'tcp', port: '443', address: '192.0.2.50' });
    expect(built).toEqual({ ok: true, value: inbound(443, '192.0.2.50') });
  });

  it('ignores the port for icmp and rejects a range or any for tcp', () => {
    expect(buildPacket({ direction: 'inbound', protocol: 'icmp', port: 'junk', address: '192.0.2.50' })).toMatchObject({ ok: true, value: { port: 0 } });
  });

  it.each(['8000-8100', 'any'])('rejects %s as a packet port', (port) => {
    expect(buildPacket({ direction: 'inbound', protocol: 'tcp', port, address: '192.0.2.50' }).ok).toBe(false);
  });

  it('reports a bad address', () => {
    expect(buildPacket({ direction: 'inbound', protocol: 'tcp', port: '443', address: '192.0.2' }).ok).toBe(false);
  });
});

describe('explainExchange', () => {
  it('names the rule number that decided', () => {
    const { rules } = PRESETS.stateful;
    const exchange = sendPacket({ rules, packet: inbound(443, '198.51.100.9'), stateful: true });
    expect(explainExchange({ rules, exchange }).request).toContain('Rule 1 denies');
  });

  it('says the default deny decided when nothing matched', () => {
    const { rules } = PRESETS.stateful;
    const exchange = sendPacket({ rules, packet: inbound(8080, '192.0.2.50'), stateful: true });
    expect(explainExchange({ rules, exchange }).request).toContain('default deny');
  });

  it('says a tracked reply needs no rule, and a stateless one names its rule', () => {
    const stateful = PRESETS.stateful.rules;
    const tracked = sendPacket({ rules: stateful, packet: inbound(443, '192.0.2.50'), stateful: true });
    expect(explainExchange({ rules: stateful, exchange: tracked }).reply).toContain('no rule');
    const stateless = PRESETS.stateless.rules;
    const own = sendPacket({ rules: stateless, packet: inbound(443, '192.0.2.50'), stateful: false });
    expect(explainExchange({ rules: stateless, exchange: own }).reply).toContain('rule 5 allows');
  });

  it('tells the reader what to add when a stateless reply is dropped', () => {
    const rules = PRESETS.stateless.rules.filter((rule) => rule.id !== 'r5');
    const exchange = sendPacket({ rules, packet: inbound(443, '192.0.2.50'), stateful: false });
    expect(explainExchange({ rules, exchange }).reply).toContain('Add an outbound allow rule');
  });
});

describe('validateRule', () => {
  const base: Rule = { id: 'r1', action: 'allow', direction: 'inbound', protocol: 'tcp', ports: '443', cidr: '0.0.0.0/0' };

  it('reports each broken field on its own', () => {
    expect(validateRule(base)).toEqual({ ports: null, cidr: null });
    expect(validateRule({ ...base, ports: '99999' }).ports?.code).toBe('ports-range');
    expect(validateRule({ ...base, cidr: '10.0.0.0' }).cidr?.code).toBe('prefix-missing');
  });

  it('skips the port check for icmp and any', () => {
    expect(validateRule({ ...base, protocol: 'icmp', ports: 'junk' }).ports).toBeNull();
    expect(validateRule({ ...base, protocol: 'any', ports: 'junk' }).ports).toBeNull();
  });
});

describe('moveRule and newRule', () => {
  const rules = PRESETS.stateful.rules;

  it('moves a rule down and up by one place', () => {
    expect(moveRule({ rules, id: 'r1', offset: 1 }).map((rule) => rule.id)).toEqual(['r2', 'r1', 'r3', 'r4']);
    expect(moveRule({ rules, id: 'r4', offset: -1 }).map((rule) => rule.id)).toEqual(['r1', 'r2', 'r4', 'r3']);
  });

  it('stops at either end and leaves the list alone for an unknown id', () => {
    expect(moveRule({ rules, id: 'r1', offset: -1 })).toEqual(rules);
    expect(moveRule({ rules, id: 'r4', offset: 1 })).toEqual(rules);
    expect(moveRule({ rules, id: 'nope', offset: 1 })).toEqual(rules);
  });

  it('gives a new rule an id no other rule has', () => {
    const added = newRule({ rules });
    expect(rules.map((rule) => rule.id)).not.toContain(added.id);
    expect(newRule({ rules: [] }).id).toBe('r1');
  });
});

describe('rowOutcomes', () => {
  it('marks the deciding rule, the rules read before it, and the rules never reached', () => {
    const { rules } = PRESETS.stateful;
    const exchange = sendPacket({ rules, packet: inbound(443, '192.0.2.50'), stateful: true });
    expect(rowOutcomes({ rules, exchange })).toEqual([
      { role: null, checked: true },
      { role: 'request', checked: true },
      { role: null, checked: false },
      { role: null, checked: false },
    ]);
  });

  it('reads the whole list when only the default deny matches', () => {
    const { rules } = PRESETS.stateful;
    const exchange = sendPacket({ rules, packet: inbound(8080, '192.0.2.50'), stateful: true });
    expect(rowOutcomes({ rules, exchange }).every((row) => row.checked && row.role === null)).toBe(true);
  });

  it('marks the request rule and the reply rule on a stateless list', () => {
    const { rules } = PRESETS.stateless;
    const exchange = sendPacket({ rules, packet: inbound(443, '192.0.2.50'), stateful: false });
    const outcomes = rowOutcomes({ rules, exchange });
    expect(outcomes[1].role).toBe('request');
    expect(outcomes[4].role).toBe('reply');
    expect(outcomes[5].checked).toBe(false);
  });
});

describe('describePacket', () => {
  it('reads like the form', () => {
    expect(describePacket(inbound(443, '192.0.2.50'))).toBe('Inbound TCP port 443 from 192.0.2.50');
    expect(describePacket({ ...inbound(0, '192.0.2.50', 'icmp'), direction: 'outbound' })).toBe('Outbound ICMP to 192.0.2.50');
  });
});
