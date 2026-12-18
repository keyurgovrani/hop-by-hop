import _filter from 'lodash/filter';
import _find from 'lodash/find';
import _findIndex from 'lodash/findIndex';
import _forEach from 'lodash/forEach';
import _last from 'lodash/last';
import _map from 'lodash/map';
import _some from 'lodash/some';
import _uniq from 'lodash/uniq';
import { describe, expect, it } from 'vitest';
import { buildRollout, REPLICAS, type PodState, type RolloutStep, type Strategy, type Version } from './rollout';

const STRATEGIES: Strategy[] = ['rolling', 'blue-green', 'canary'];

const count = ({ step, version, state }: { step: RolloutStep; version: Version; state: PodState }) =>
  _filter(step.pods, { version, state }).length;

const stepsOf = (strategy: Strategy) => buildRollout({ strategy });

describe.each(STRATEGIES)('%s rollout', (strategy) => {
  const steps = stepsOf(strategy);

  it('starts on v1 alone and ends on v2 alone, with every request on that version', () => {
    const first = steps[0];
    const final = _last(steps)!;
    expect(first.traffic).toEqual({ v1: 100, v2: 0 });
    expect(count({ step: first, version: 'v1', state: 'ready' })).toBe(REPLICAS);
    expect(_some(first.pods, { version: 'v2' })).toBe(false);
    expect(final.traffic).toEqual({ v1: 0, v2: 100 });
    expect(count({ step: final, version: 'v2', state: 'ready' })).toBe(REPLICAS);
    expect(_some(final.pods, { version: 'v1' })).toBe(false);
  });

  it('splits every request between the versions, never more and never less', () => {
    _forEach(steps, (step) => expect(step.traffic.v1 + step.traffic.v2).toBe(100));
  });

  it('sends requests only to a version that has a ready pod', () => {
    _forEach(steps, (step) => {
      if (step.traffic.v1 > 0) expect(count({ step, version: 'v1', state: 'ready' })).toBeGreaterThan(0);
      if (step.traffic.v2 > 0) expect(count({ step, version: 'v2', state: 'ready' })).toBeGreaterThan(0);
    });
  });

  it('keeps pod ids unique inside a step and moves a pod only forward through its states', () => {
    const order: Record<PodState, number> = { starting: 0, ready: 1, terminating: 2 };
    _forEach(steps, (step, index) => {
      const ids = _map(step.pods, 'id');
      expect(_uniq(ids)).toEqual(ids);
      if (index === 0) return;
      _forEach(steps[index - 1].pods, (before) => {
        const after = _find(step.pods, { id: before.id });
        if (after) expect(order[after.state]).toBeGreaterThanOrEqual(order[before.state]);
      });
    });
  });

  it('explains each step and what rolling back would do', () => {
    _forEach(steps, (step) => {
      expect(step.what.length).toBeGreaterThan(0);
      expect(step.rollback.length).toBeGreaterThan(0);
    });
    expect(steps[0].rollback).toMatch(/nothing to roll back/i);
  });
});

describe('rolling rollout', () => {
  const steps = stepsOf('rolling');

  it('never has fewer than the full count of ready pods, so capacity does not drop', () => {
    _forEach(steps, (step) => {
      const ready = count({ step, version: 'v1', state: 'ready' }) + count({ step, version: 'v2', state: 'ready' });
      expect(ready).toBeGreaterThanOrEqual(REPLICAS);
    });
  });

  it('never runs more than one pod above the full count, so maxSurge 1 holds', () => {
    _forEach(steps, (step) => expect(step.pods.length).toBeLessThanOrEqual(REPLICAS + 1));
  });

  it('shifts the share toward v2 one ready pod at a time, and a stopping pod takes none', () => {
    expect(_map(steps, ({ traffic }) => traffic.v2)).toEqual([0, 0, 25, 25, 50, 50, 75, 75, 100, 100]);
  });
});

describe('blue-green rollout', () => {
  const steps = stepsOf('blue-green');
  const flip = _findIndex(steps, (step) => step.traffic.v2 > 0);

  it('moves all requests to green in a single step', () => {
    expect(steps[flip - 1].traffic).toEqual({ v1: 100, v2: 0 });
    expect(steps[flip].traffic).toEqual({ v1: 0, v2: 100 });
  });

  it('has the whole green version ready before the switch', () => {
    expect(count({ step: steps[flip], version: 'v2', state: 'ready' })).toBe(REPLICAS);
  });

  it('keeps blue running at the switch, so rolling back is instant', () => {
    expect(count({ step: steps[flip], version: 'v1', state: 'ready' })).toBe(REPLICAS);
    expect(steps[flip].rollback).toMatch(/at once/i);
  });

  it('gives green no requests while it starts and while it is tested', () => {
    _forEach(steps.slice(0, flip), (step) => expect(step.traffic.v2).toBe(0));
  });

  it('warns that rolling back is slow once blue is deleted', () => {
    expect(_last(steps)!.rollback).toMatch(/minutes/i);
  });
});

describe('canary rollout', () => {
  const steps = stepsOf('canary');
  const firstTraffic = _findIndex(steps, (step) => step.traffic.v2 > 0);

  it('starts with one v2 pod that gets no requests', () => {
    expect(count({ step: steps[1], version: 'v2', state: 'starting' })).toBe(1);
    expect(steps[1].traffic.v2).toBe(0);
  });

  it('gives the canary a small share while all v1 pods stay ready', () => {
    expect(steps[firstTraffic].traffic.v2).toBeLessThanOrEqual(10);
    expect(count({ step: steps[firstTraffic], version: 'v1', state: 'ready' })).toBe(REPLICAS);
  });

  it('raises the share in stages and only reaches 100% on the promotion step', () => {
    const shares = _map(steps, ({ traffic }) => traffic.v2);
    expect(shares).toEqual([0, 0, 10, 10, 50, 100, 100]);
  });

  it('keeps every v1 pod ready until v2 has all the traffic, so rolling back is instant', () => {
    const promotion = _findIndex(steps, (step) => step.traffic.v2 === 100);
    _forEach(steps.slice(0, promotion + 1), (step) => expect(count({ step, version: 'v1', state: 'ready' })).toBe(REPLICAS));
  });
});
