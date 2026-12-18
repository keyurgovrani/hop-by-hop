import _flatMap from 'lodash/flatMap';
import _map from 'lodash/map';
import _range from 'lodash/range';

export type Strategy = 'rolling' | 'blue-green' | 'canary';
export type Version = 'v1' | 'v2';
export type PodState = 'ready' | 'starting' | 'terminating';

export interface RolloutPod {
  /** Stays the same across steps, so a pod keeps its place on screen until it is removed. */
  id: string;
  version: Version;
  state: PodState;
}

export interface Traffic {
  v1: number;
  v2: number;
}

export interface RolloutStep {
  pods: RolloutPod[];
  /** Percent of requests that go to each version. Always adds up to 100. */
  traffic: Traffic;
  what: string;
  /** What undoing the rollout would do from this step. */
  rollback: string;
}

export const REPLICAS = 4;

export const STRATEGY_SUMMARY: Record<Strategy, string> = {
  rolling: 'Replace the old pods one at a time. Kubernetes does this by default.',
  'blue-green': 'Run the whole new version next to the old one, then switch all traffic at once.',
  canary: 'Send a small share of traffic to the new version first, then widen it.',
};

interface Counts {
  v1Ready: number;
  v1Terminating?: number;
  v2Ready: number;
  v2Starting?: number;
}

interface StepSpec extends Counts {
  /** Set when a router decides the split. Left out when every ready pod takes an equal share. */
  traffic?: Traffic;
  what: string;
  rollback: string;
}

// Ready pods take the lowest numbers, so a pod that starts or stops keeps its own id.
const podsOf = ({ version, ready, others, otherState }: { version: Version; ready: number; others: number; otherState: PodState }): RolloutPod[] =>
  _map(_range(ready + others), (index) => ({
    id: `${version}-${index + 1}`,
    version,
    state: index < ready ? ('ready' as const) : otherState,
  }));

// Every ready pod takes an equal share of requests, and pods that are starting or stopping take none.
const sharedTraffic = ({ v1Ready, v2Ready }: Counts): Traffic => {
  const v2 = Math.round((100 * v2Ready) / (v1Ready + v2Ready));
  return { v1: 100 - v2, v2 };
};

const toStep = (spec: StepSpec): RolloutStep => ({
  pods: [
    ...podsOf({ version: 'v1', ready: spec.v1Ready, others: spec.v1Terminating ?? 0, otherState: 'terminating' }),
    ...podsOf({ version: 'v2', ready: spec.v2Ready, others: spec.v2Starting ?? 0, otherState: 'starting' }),
  ],
  traffic: spec.traffic ?? sharedTraffic(spec),
  what: spec.what,
  rollback: spec.rollback,
});

// maxSurge 1 and maxUnavailable 0: a new pod must be ready before an old pod stops, so at least
// REPLICAS pods are ready at every step.
const rollingSpecs = (): StepSpec[] => {
  const undo = 'Rolling back is another rollout, this time to v1. It replaces the pods one at a time.';
  const swaps = _flatMap(_range(REPLICAS), (done): StepSpec[] => {
    const left = REPLICAS - done;
    return [
      {
        v1Ready: left,
        v2Ready: done,
        v2Starting: 1,
        what: `Kubernetes starts v2 pod ${done + 1} next to the old pods. It gets no requests until it is ready.`,
        rollback: done === 0 ? 'Rolling back now removes the new pod. Users see no change.' : undo,
      },
      {
        v1Ready: left - 1,
        v1Terminating: 1,
        v2Ready: done + 1,
        what: `v2 pod ${done + 1} is ready and takes its share of requests. One v1 pod starts shutting down.`,
        rollback: undo,
      },
    ];
  });
  return [
    { v1Ready: REPLICAS, v2Ready: 0, what: `${REPLICAS} v1 pods answer every request. Press Step to start the rollout.`, rollback: 'Nothing to roll back. Only v1 is running.' },
    ...swaps,
    {
      v1Ready: 0,
      v2Ready: REPLICAS,
      what: `The last v1 pod is gone. ${REPLICAS} v2 pods answer every request.`,
      rollback: 'Rolling back is another rollout, this time to v1. It takes as long as this one did.',
    },
  ];
};

const blueGreenSpecs = (): StepSpec[] => [
  { v1Ready: REPLICAS, v2Ready: 0, what: `Blue is live: ${REPLICAS} v1 pods answer every request.`, rollback: 'Nothing to roll back. Only blue is running.' },
  {
    v1Ready: REPLICAS,
    v2Ready: 0,
    v2Starting: REPLICAS,
    what: `Green starts: ${REPLICAS} v2 pods come up next to blue. They get no requests.`,
    rollback: 'Delete green. Users never saw it.',
  },
  {
    v1Ready: REPLICAS,
    v2Ready: REPLICAS,
    traffic: { v1: 100, v2: 0 },
    what: 'Green is ready, and the team can test it. The Service still selects blue, so users see v1.',
    rollback: 'Delete green. Nothing changed for users.',
  },
  {
    v1Ready: REPLICAS,
    v2Ready: REPLICAS,
    traffic: { v1: 0, v2: 100 },
    what: 'The Service selector changes from version v1 to version v2. All requests move to green at once.',
    rollback: 'Point the selector back at blue. All requests return at once, because blue is still running.',
  },
  {
    v1Ready: 0,
    v2Ready: REPLICAS,
    what: 'Blue is deleted. Green answers every request.',
    rollback: 'Blue is gone. Rolling back starts new v1 pods and switches back once they are ready. That takes minutes, not seconds.',
  },
];

const canarySpecs = (): StepSpec[] => [
  { v1Ready: REPLICAS, v2Ready: 0, what: `${REPLICAS} v1 pods answer every request.`, rollback: 'Nothing to roll back. Only v1 is running.' },
  {
    v1Ready: REPLICAS,
    v2Ready: 0,
    v2Starting: 1,
    what: 'One v2 pod starts next to the v1 pods. It gets no requests yet.',
    rollback: 'Delete the canary pod. Users never saw it.',
  },
  {
    v1Ready: REPLICAS,
    v2Ready: 1,
    traffic: { v1: 90, v2: 10 },
    what: 'A router sends 10% of requests to the canary pod. The router sets the share, not the pod count. Watch errors and latency here.',
    rollback: 'Set the router to 0% for v2 and delete the canary pod. About 1 in 10 users saw v2 until then.',
  },
  {
    v1Ready: REPLICAS,
    v2Ready: 1,
    v2Starting: REPLICAS - 1,
    traffic: { v1: 90, v2: 10 },
    what: `The canary looks healthy, so v2 grows to ${REPLICAS} pods. The router keeps the share at 10% until they are ready.`,
    rollback: 'Set the router to 0% for v2 and delete the v2 pods. Requests are back on v1 at once.',
  },
  {
    v1Ready: REPLICAS,
    v2Ready: REPLICAS,
    traffic: { v1: 50, v2: 50 },
    what: `All ${REPLICAS} v2 pods are ready. The router raises v2 to half of the requests.`,
    rollback: 'Set the router back to 0% for v2. Requests return to v1 at once, because all v1 pods are still running.',
  },
  {
    v1Ready: REPLICAS,
    v2Ready: REPLICAS,
    traffic: { v1: 0, v2: 100 },
    what: 'All requests go to v2. The v1 pods keep running in case something goes wrong.',
    rollback: 'Set the router back to v1. Requests return at once, because the v1 pods are still running.',
  },
  {
    v1Ready: 0,
    v2Ready: REPLICAS,
    what: 'The v1 pods are deleted. v2 answers every request.',
    rollback: 'The v1 pods are gone. Rolling back starts new v1 pods and moves the router back once they are ready.',
  },
];

const SPECS: Record<Strategy, () => StepSpec[]> = {
  rolling: rollingSpecs,
  'blue-green': blueGreenSpecs,
  canary: canarySpecs,
};

export function buildRollout({ strategy }: { strategy: Strategy }): RolloutStep[] {
  return _map(SPECS[strategy](), toStep);
}
