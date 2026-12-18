import _mapValues from 'lodash/mapValues';

export interface PortLimits {
  min: number;
  max: number;
}

export type PortProblem = 'empty' | 'not-a-number' | 'out-of-range';

export type PortParse = { ok: true; value: number } | { ok: false; problem: PortProblem };

export const ANY_PORT: PortLimits = { min: 1, max: 65535 };
// The kube-apiserver default for --service-node-port-range.
export const NODE_PORT: PortLimits = { min: 30000, max: 32767 };

export function parsePort({ text, min, max }: { text: string } & PortLimits): PortParse {
  const trimmed = text.trim();
  if (trimmed === '') return { ok: false, problem: 'empty' };
  if (!/^\d+$/.test(trimmed)) return { ok: false, problem: 'not-a-number' };
  const value = Number(trimmed);
  return value >= min && value <= max ? { ok: true, value } : { ok: false, problem: 'out-of-range' };
}

export function parsePortFields<Key extends string>({ texts, limits }: { texts: Record<Key, string>; limits: Record<Key, PortLimits> }): Record<Key, PortParse> {
  return _mapValues(texts, (text, key) => parsePort({ text: text as string, ...limits[key as Key] })) as Record<Key, PortParse>;
}

export interface PortHop {
  id: string;
  /** Where the request is at this step. */
  place: string;
  says: string;
  /** Which port setting this step uses, and its value. */
  usesName: string;
  number: number;
}

export interface Trace {
  hops: PortHop[];
  /** False when the last step finds nothing listening on the port it was sent to. */
  reaches: boolean;
}

const appHop = ({ arrivesAt, appPort, container }: { arrivesAt: number; appPort: number; container: string }): PortHop => ({
  id: 'app',
  place: `The app in the ${container}`,
  says:
    arrivesAt === appPort
      ? `The app listens on port ${appPort}, so it answers.`
      : `The request arrives at port ${arrivesAt}, but the app listens on port ${appPort}. Nothing is listening where it was sent, so the request fails.`,
  usesName: 'app port',
  number: appPort,
});

export function traceDocker({ hostPort, containerPort, appPort }: { hostPort: number; containerPort: number; appPort: number }): Trace {
  return {
    hops: [
      { id: 'host', place: 'Your machine', says: `curl http://localhost:${hostPort} connects to port ${hostPort} on your machine.`, usesName: 'host port', number: hostPort },
      { id: 'docker', place: 'Docker', says: `Docker forwards the connection into the container, to port ${containerPort}.`, usesName: 'container port', number: containerPort },
      appHop({ arrivesAt: containerPort, appPort, container: 'container' }),
    ],
    reaches: containerPort === appPort,
  };
}

// An outside request enters on nodePort. The Service's own port is the entry point for callers inside
// the cluster, and both lead to the same pods, so the trace shows it as the Service step.
export function traceService({ nodePort, port, targetPort, appPort }: { nodePort: number; port: number; targetPort: number; appPort: number }): Trace {
  return {
    hops: [
      { id: 'node', place: 'A node', says: `curl http://<node-ip>:${nodePort} connects to port ${nodePort} on any node.`, usesName: 'nodePort', number: nodePort },
      { id: 'service', place: 'The Service', says: `The node hands the request to the Service. A pod inside the cluster would have called the Service at port ${port}.`, usesName: 'port', number: port },
      { id: 'pod', place: 'A pod behind the Service', says: `The Service picks one pod and sends the request to port ${targetPort} on it.`, usesName: 'targetPort', number: targetPort },
      appHop({ arrivesAt: targetPort, appPort, container: 'pod' }),
    ],
    reaches: targetPort === appPort,
  };
}
