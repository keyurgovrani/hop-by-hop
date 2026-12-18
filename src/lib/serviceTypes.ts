import { stringify } from 'yaml';

export type ServiceType = 'ClusterIP' | 'NodePort' | 'LoadBalancer';
export type ClientId = 'outside' | 'pod';

export interface ServiceSpec {
  name: string;
  /** The port the Service listens on. */
  port: number;
  /** The port the pods listen on. */
  targetPort: number;
  /** The port every node opens. Only NodePort and LoadBalancer use it. */
  nodePort: number;
}

export interface Hop {
  label: string;
  address: string;
}

export interface ClientReach {
  reachable: boolean;
  /** What the client types. Empty when it cannot reach the pods. */
  calls: string;
  hops: Hop[];
  /** Why the client cannot reach the pods. Empty when it can. */
  blockedBecause: string;
}

// Each type contains the one before it: LoadBalancer builds on NodePort, which builds on ClusterIP.
export const EXPOSES: Record<ServiceType, { nodePort: boolean; loadBalancer: boolean }> = {
  ClusterIP: { nodePort: false, loadBalancer: false },
  NodePort: { nodePort: true, loadBalancer: false },
  LoadBalancer: { nodePort: true, loadBalancer: true },
};

// Documentation and private ranges only. Nodes have addresses the outside client can route to.
export const TOPOLOGY = {
  outsideClient: { label: 'Browser', ip: '198.51.100.7' },
  clientPod: { name: 'shop-web', ip: '10.244.2.9' },
  loadBalancerIp: '203.0.113.10',
  clusterIp: '10.96.0.20',
  nodes: [
    { name: 'node-a', ip: '192.0.2.11' },
    { name: 'node-b', ip: '192.0.2.12' },
    { name: 'node-c', ip: '192.0.2.13' },
  ],
  pods: [
    { name: 'shop-api-1', ip: '10.244.1.5', node: 'node-a' },
    { name: 'shop-api-2', ip: '10.244.3.8', node: 'node-b' },
    { name: 'shop-api-3', ip: '10.244.4.2', node: 'node-c' },
  ],
} as const;

export const SHOP_API: ServiceSpec = { name: 'shop-api', port: 80, targetPort: 8080, nodePort: 30080 };

export function describeReach({ type, service }: { type: ServiceType; service: ServiceSpec }): Record<ClientId, ClientReach> {
  const { nodePort, loadBalancer } = EXPOSES[type];
  const [firstNode] = TOPOLOGY.nodes;
  const [firstPod] = TOPOLOGY.pods;
  const serviceHop = { label: 'Service', address: `${TOPOLOGY.clusterIp}:${service.port}` };
  const podHop = { label: 'Pod', address: `${firstPod.ip}:${service.targetPort}` };
  const nodeHop = { label: 'Node port', address: `${firstNode.ip}:${service.nodePort}` };
  const balancerHop = { label: 'Load balancer', address: `${TOPOLOGY.loadBalancerIp}:${service.port}` };

  // kube-proxy turns nodeIP:nodePort straight into podIP:targetPort, so the ClusterIP never appears on this route.
  const outsideServiceHop = { label: 'Service', address: service.name };
  const outsideHops = [...(loadBalancer ? [balancerHop] : []), ...(nodePort ? [nodeHop] : []), outsideServiceHop, podHop];
  const outsideCalls = loadBalancer ? balancerHop.address : nodeHop.address;

  return {
    outside: nodePort
      ? { reachable: true, calls: outsideCalls, hops: outsideHops, blockedBecause: '' }
      : {
          reachable: false,
          calls: '',
          hops: [],
          blockedBecause: `${TOPOLOGY.clusterIp} only exists inside the cluster. Nothing outside has a route to it, and no node opens a port.`,
        },
    pod: { reachable: true, calls: serviceHop.address, hops: [serviceHop, podHop], blockedBecause: '' },
  };
}

export function buildServiceManifest({ type, service }: { type: ServiceType; service: ServiceSpec }): string {
  const ports = { port: service.port, targetPort: service.targetPort, ...(EXPOSES[type].nodePort ? { nodePort: service.nodePort } : {}) };
  return stringify(
    {
      apiVersion: 'v1',
      kind: 'Service',
      metadata: { name: service.name },
      spec: { type, selector: { app: service.name }, ports: [ports] },
    },
    { lineWidth: 0 },
  );
}
