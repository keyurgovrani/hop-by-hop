import _forEach from 'lodash/forEach';
import _map from 'lodash/map';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { buildServiceManifest, describeReach, SHOP_API, TOPOLOGY, type ServiceType } from './serviceTypes';

const TYPES: ServiceType[] = ['ClusterIP', 'NodePort', 'LoadBalancer'];

describe('describeReach', () => {
  it('keeps a ClusterIP Service unreachable from outside and reachable from a pod', () => {
    const reach = describeReach({ type: 'ClusterIP', service: SHOP_API });
    expect(reach.outside.reachable).toBe(false);
    expect(reach.outside.hops).toEqual([]);
    expect(reach.outside.blockedBecause).toContain(TOPOLOGY.clusterIp);
    expect(reach.pod.calls).toBe('10.96.0.20:80');
  });

  it('lets the outside reach a NodePort Service through a node address and the node port', () => {
    const { outside } = describeReach({ type: 'NodePort', service: SHOP_API });
    expect(outside.reachable).toBe(true);
    expect(outside.calls).toBe('192.0.2.11:30080');
    expect(_map(outside.hops, 'label')).toEqual(['Node port', 'Service', 'Pod']);
    expect(outside.hops.at(-1)?.address).toBe('10.244.1.5:8080');
  });

  it('sends a LoadBalancer through the balancer, then the node port, then the Service', () => {
    const { outside } = describeReach({ type: 'LoadBalancer', service: SHOP_API });
    expect(outside.calls).toBe('203.0.113.10:80');
    expect(_map(outside.hops, 'label')).toEqual(['Load balancer', 'Node port', 'Service', 'Pod']);
  });

  it('gives a pod inside the cluster the same ClusterIP route for every type', () => {
    const routes = _map(TYPES, (type) => describeReach({ type, service: SHOP_API }).pod);
    _forEach(routes, (route) => {
      expect(route.reachable).toBe(true);
      expect(_map(route.hops, 'label')).toEqual(['Service', 'Pod']);
    });
  });

  it('follows the Service ports the reader changes', () => {
    const { outside } = describeReach({ type: 'NodePort', service: { ...SHOP_API, port: 8000, targetPort: 9000, nodePort: 31000 } });
    expect(outside.calls).toBe('192.0.2.11:31000');
    expect(_map(outside.hops, 'address')).toEqual(['192.0.2.11:31000', '10.96.0.20:8000', '10.244.1.5:9000']);
  });
});

describe('buildServiceManifest', () => {
  it.each(TYPES)('writes a v1 Service of type %s', (type) => {
    const manifest = parse(buildServiceManifest({ type, service: SHOP_API }));
    expect(manifest.apiVersion).toBe('v1');
    expect(manifest.kind).toBe('Service');
    expect(manifest.spec.type).toBe(type);
    expect(manifest.spec.selector).toEqual({ app: 'shop-api' });
    expect(manifest.spec.ports[0]).toMatchObject({ port: 80, targetPort: 8080 });
  });

  it('leaves nodePort out of a ClusterIP Service, because the API server rejects it there', () => {
    const manifest = parse(buildServiceManifest({ type: 'ClusterIP', service: SHOP_API }));
    expect(manifest.spec.ports[0]).not.toHaveProperty('nodePort');
  });

  it.each(['NodePort', 'LoadBalancer'] as const)('writes the node port for %s', (type) => {
    const manifest = parse(buildServiceManifest({ type, service: SHOP_API }));
    expect(manifest.spec.ports[0].nodePort).toBe(30080);
  });
});
