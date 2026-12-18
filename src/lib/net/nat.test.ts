import { describe, expect, it } from 'vitest';
import { CHANGING_ADDRESSES, PODS, STATIC_ADDRESS, callPartner, explainCall, gatewayAddress, translate } from './nat';

describe('gatewayAddress', () => {
  it('keeps one address for a static gateway, whatever happens to it', () => {
    expect([0, 1, 5].map((restarts) => gatewayAddress({ mode: 'static', restarts }))).toEqual([STATIC_ADDRESS, STATIC_ADDRESS, STATIC_ADDRESS]);
  });

  it('hands a changing gateway a new address on every restart, and wraps round', () => {
    const seen = [0, 1, 2, 3].map((restarts) => gatewayAddress({ mode: 'changing', restarts }));
    expect(seen).toEqual([...CHANGING_ADDRESSES, CHANGING_ADDRESSES[0]]);
    expect(seen).not.toContain(STATIC_ADDRESS);
  });
});

describe('translate', () => {
  const translations = translate({ pods: PODS, publicAddress: '203.0.113.10' });

  it('puts every pod behind one public address', () => {
    expect(translations.map((translation) => translation.after.ip)).toEqual(['203.0.113.10', '203.0.113.10', '203.0.113.10']);
  });

  it('gives each connection its own public port, so replies find the right pod', () => {
    expect(new Set(translations.map((translation) => translation.after.port)).size).toBe(PODS.length);
  });

  it('keeps the private source as it was before translation', () => {
    expect(translations[0].before).toEqual({ ip: PODS[0].ip, port: PODS[0].port });
  });
});

describe('callPartner', () => {
  const calls = (publicAddress: string, allowlist: string[]) => callPartner({ translations: translate({ pods: PODS, publicAddress }), allowlist });

  it('accepts a call whose public address is on the allowlist', () => {
    const [first] = calls('203.0.113.10', ['198.51.100.0/24', '203.0.113.10/32']);
    expect(first.outcome).toEqual({ accepted: true, entry: '203.0.113.10/32' });
  });

  it('accepts all three pods together, because they share one address', () => {
    expect(calls('203.0.113.10', ['203.0.113.10/32']).every((call) => call.outcome.accepted)).toBe(true);
  });

  it('rejects an address that is not listed', () => {
    const [first] = calls('203.0.113.41', ['203.0.113.10/32']);
    expect(first.outcome).toEqual({ accepted: false, reason: 'not-listed' });
  });

  it('accepts a changing address once a wide enough range is listed', () => {
    expect(calls('203.0.113.87', ['203.0.113.0/24'])[0].outcome.accepted).toBe(true);
  });

  it('rejects everything when no entry is a valid range, and skips broken entries', () => {
    expect(calls('203.0.113.10', [])[0].outcome).toEqual({ accepted: false, reason: 'empty-list' });
    expect(calls('203.0.113.10', ['', 'junk'])[0].outcome).toEqual({ accepted: false, reason: 'empty-list' });
    expect(calls('203.0.113.10', ['junk', '203.0.113.10/32'])[0].outcome.accepted).toBe(true);
  });
});

describe('explainCall', () => {
  it('names the address and the range that matched', () => {
    expect(explainCall({ outcome: { accepted: true, entry: '203.0.113.10/32' }, address: '203.0.113.10' })).toContain('203.0.113.10/32');
  });

  it('names the address that is missing', () => {
    expect(explainCall({ outcome: { accepted: false, reason: 'not-listed' }, address: '203.0.113.41' })).toContain('203.0.113.41');
  });
});
