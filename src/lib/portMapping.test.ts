import _map from 'lodash/map';
import { describe, expect, it } from 'vitest';
import { ANY_PORT, NODE_PORT, parsePort, parsePortFields, traceDocker, traceService } from './portMapping';

describe('parsePort', () => {
  it.each([
    ['80', ANY_PORT, 80],
    [' 8080 ', ANY_PORT, 8080],
    ['1', ANY_PORT, 1],
    ['65535', ANY_PORT, 65535],
    ['30000', NODE_PORT, 30000],
    ['32767', NODE_PORT, 32767],
  ])('reads %j', (text, limits, value) => {
    expect(parsePort({ text, ...limits })).toEqual({ ok: true, value });
  });

  it.each([
    ['', ANY_PORT, 'empty'],
    ['   ', ANY_PORT, 'empty'],
    ['80a', ANY_PORT, 'not-a-number'],
    ['8 0', ANY_PORT, 'not-a-number'],
    ['-1', ANY_PORT, 'not-a-number'],
    ['80.5', ANY_PORT, 'not-a-number'],
    ['0', ANY_PORT, 'out-of-range'],
    ['65536', ANY_PORT, 'out-of-range'],
    ['29999', NODE_PORT, 'out-of-range'],
    ['32768', NODE_PORT, 'out-of-range'],
    ['80', NODE_PORT, 'out-of-range'],
  ])('refuses %j for %j', (text, limits, problem) => {
    expect(parsePort({ text, ...limits })).toEqual({ ok: false, problem });
  });
});

describe('parsePortFields', () => {
  it('checks each field against its own limits', () => {
    const parsed = parsePortFields({ texts: { nodePort: '80', port: '80' }, limits: { nodePort: NODE_PORT, port: ANY_PORT } });
    expect(parsed.nodePort).toEqual({ ok: false, problem: 'out-of-range' });
    expect(parsed.port).toEqual({ ok: true, value: 80 });
  });
});

describe('traceDocker', () => {
  it('follows host port to container port to the app, one number per step', () => {
    const trace = traceDocker({ hostPort: 8080, containerPort: 80, appPort: 80 });
    expect(_map(trace.hops, ({ usesName, number }) => [usesName, number])).toEqual([
      ['host port', 8080],
      ['container port', 80],
      ['app port', 80],
    ]);
    expect(trace.reaches).toBe(true);
  });

  it('fails at the app when the container port is not the port the app listens on', () => {
    const trace = traceDocker({ hostPort: 8080, containerPort: 3000, appPort: 80 });
    expect(trace.reaches).toBe(false);
    expect(trace.hops.at(-1)?.says).toContain('port 3000');
    expect(trace.hops.at(-1)?.says).toContain('port 80');
  });

  it('does not care what the host port is', () => {
    expect(traceDocker({ hostPort: 1, containerPort: 80, appPort: 80 }).reaches).toBe(true);
    expect(traceDocker({ hostPort: 65535, containerPort: 80, appPort: 80 }).reaches).toBe(true);
  });
});

describe('traceService', () => {
  it('follows nodePort, then port, then targetPort, then the app', () => {
    const trace = traceService({ nodePort: 30080, port: 80, targetPort: 8080, appPort: 8080 });
    expect(_map(trace.hops, ({ usesName, number }) => [usesName, number])).toEqual([
      ['nodePort', 30080],
      ['port', 80],
      ['targetPort', 8080],
      ['app port', 8080],
    ]);
    expect(trace.reaches).toBe(true);
  });

  it('fails when targetPort is not the port the app listens on, whatever port is', () => {
    expect(traceService({ nodePort: 30080, port: 8080, targetPort: 80, appPort: 8080 }).reaches).toBe(false);
    expect(traceService({ nodePort: 30080, port: 80, targetPort: 8080, appPort: 8080 }).reaches).toBe(true);
  });
});
