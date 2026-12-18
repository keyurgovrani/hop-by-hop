import { useId, useState } from 'react';
import { motion } from 'motion/react';
import _map from 'lodash/map';
import { Badge } from '@/components/ui/badge';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { WidgetPanel } from '@components/WidgetPanel';
import { buildServiceManifest, describeReach, EXPOSES, SHOP_API, TOPOLOGY, type ClientReach, type ServiceType } from '@lib/serviceTypes';
import { ManifestView } from './shared/k8s/ManifestView';
import { useAnswerTransition } from './shared/k8s/useAnswerTransition';

const TYPES: ServiceType[] = ['ClusterIP', 'NodePort', 'LoadBalancer'];

const TYPE_SUMMARY: Record<ServiceType, string> = {
  ClusterIP: 'A virtual address that works only inside the cluster. It is the default.',
  NodePort: 'Opens the same port on every node. Anyone who can reach a node can use it.',
  LoadBalancer: 'Asks the cloud for a load balancer in front of the nodes. It includes everything NodePort does.',
};

// Row tops for the three nodes and the three pods that run on them.
const ROW_TOPS = [60, 150, 240];
const ROW_HEIGHT = 64;
const ROW_MIDDLE = ROW_HEIGHT / 2;
const BUS_X = 300;
const BROWSER_Y = 165;

interface BoxProps {
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  lines?: string[];
  accent?: boolean;
  /** A node the chosen type does not use is drawn with a dashed border. */
  idle?: boolean;
}

function Box({ x, y, width, height, label, lines = [], accent, idle }: BoxProps) {
  const centre = x + width / 2;
  return (
    <g>
      <rect className={cn('hbh-box', accent && 'hbh-box--accent')} x={x} y={y} width={width} height={height} rx={4} strokeDasharray={idle ? '4 3' : undefined} />
      <text className="hbh-node-label" x={centre} y={y + 20} textAnchor="middle">
        {label}
      </text>
      {_map(lines, (line, index) => (
        <text key={line} className="hbh-node-detail" x={centre} y={y + 37 + index * 15} textAnchor="middle">
          {line}
        </text>
      ))}
    </g>
  );
}

function Diagram({ type }: { type: ServiceType }) {
  const arrowId = `${useId().replace(/:/g, '')}-arrow`;
  const transition = useAnswerTransition();
  const { nodePort, loadBalancer } = EXPOSES[type];
  const marker = `url(#${arrowId})`;
  // A path the selected type adds draws itself in. The rest of the picture stays put.
  const entry = (active: boolean) => ({ initial: false as const, animate: { pathLength: active ? 1 : 0, opacity: active ? 1 : 0 }, transition });

  return (
    <div className="hbh-figure-scroll">
      <svg className="hbh-svg" viewBox="0 0 760 330" width={760} height={330} style={{ '--natural': '760px' } as React.CSSProperties} aria-hidden="true">
        <defs>
          <marker id={arrowId} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="10" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
            <path className="hbh-arrowhead" d="M0 1L9 5L0 9z" />
          </marker>
        </defs>

        <rect className="hbh-boundary" x={310} y={8} width={440} height={314} rx={4} />
        <text className="hbh-boundary-label" x={322} y={28}>
          Cluster
        </text>

        <Box x={10} y={135} width={120} height={60} label={TOPOLOGY.outsideClient.label} lines={[TOPOLOGY.outsideClient.ip, 'outside the cluster']} />
        <motion.g initial={false} animate={{ opacity: loadBalancer ? 1 : 0 }} transition={transition}>
          <Box x={165} y={135} width={120} height={60} label="Load balancer" lines={[TOPOLOGY.loadBalancerIp, `port ${SHOP_API.port}`]} />
        </motion.g>

        <motion.g initial={false} animate={{ opacity: nodePort ? 0 : 1 }} transition={transition}>
          <path className="hbh-lifeline" d={`M130 ${BROWSER_Y}H235`} />
          <path className="hbh-edge" d={`M240 ${BROWSER_Y - 8}l12 16M252 ${BROWSER_Y - 8}l-12 16`} />
          <text className="hbh-node-detail" x={185} y={BROWSER_Y - 10} textAnchor="middle">
            no route in
          </text>
        </motion.g>

        <motion.path className="hbh-edge hbh-edge--accent" markerEnd={marker} d={`M130 ${BROWSER_Y}H165`} {...entry(loadBalancer)} />
        <motion.path className="hbh-edge hbh-edge--accent" markerEnd={marker} d={`M285 ${BROWSER_Y}H${BUS_X}`} {...entry(loadBalancer)} />
        <motion.path className="hbh-edge hbh-edge--accent" d={`M130 ${BROWSER_Y}H${BUS_X}`} {...entry(nodePort && !loadBalancer)} />

        {_map(TOPOLOGY.nodes, (node, index) => (
          <g key={node.name}>
            <motion.path
              className="hbh-edge hbh-edge--accent"
              markerEnd={marker}
              d={`M${BUS_X} ${BROWSER_Y}L330 ${ROW_TOPS[index] + ROW_MIDDLE}`}
              {...entry(nodePort)}
            />
            <Box x={330} y={ROW_TOPS[index]} width={110} height={ROW_HEIGHT} label={node.name} lines={nodePort ? [node.ip, `port ${SHOP_API.nodePort}`] : [node.ip]} idle={!nodePort} />
            <motion.path
              className="hbh-edge"
              markerEnd={marker}
              d={`M440 ${ROW_TOPS[index] + ROW_MIDDLE}L476 ${182 + (index - 1) * 12}`}
              {...entry(nodePort)}
            />
          </g>
        ))}

        <Box x={465} y={34} width={120} height={62} label={TOPOLOGY.clientPod.name} lines={['client pod', TOPOLOGY.clientPod.ip]} />
        <path className="hbh-edge" markerEnd={marker} d="M526 96V150" />
        <Box x={476} y={150} width={100} height={ROW_HEIGHT} label="Service" lines={[SHOP_API.name, `${TOPOLOGY.clusterIp}:${SHOP_API.port}`]} accent />

        {_map(TOPOLOGY.pods, (pod, index) => (
          <g key={pod.name}>
            <path className="hbh-edge" markerEnd={marker} d={`M576 ${182 + (index - 1) * 12}L620 ${ROW_TOPS[index] + ROW_MIDDLE}`} />
            <Box x={620} y={ROW_TOPS[index]} width={120} height={ROW_HEIGHT} label={pod.name} lines={[`${pod.ip}:${SHOP_API.targetPort}`, `on ${pod.node}`]} />
          </g>
        ))}
      </svg>
    </div>
  );
}

function ClientColumn({ title, reach }: { title: string; reach: ClientReach }) {
  return (
    <div className={cn('border-l-4 py-1 pl-3', reach.reachable ? 'border-primary' : 'border-border')}>
      <p className="flex flex-wrap items-center gap-2 font-semibold">
        {title}
        <Badge variant={reach.reachable ? 'default' : 'outline'}>{reach.reachable ? 'Can reach the pods' : 'Cannot reach the pods'}</Badge>
      </p>
      {reach.reachable ? (
        <>
          <p className="mt-2">
            Calls <code className="font-mono text-[0.9em]">{reach.calls}</code>
          </p>
          <ol className="mt-2 list-decimal space-y-0.5 pl-5">
            {_map(reach.hops, (hop) => (
              <li key={hop.label}>
                {hop.label} <code className="font-mono text-[0.9em]">{hop.address}</code>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <p className="mt-2 text-muted-foreground">{reach.blockedBecause}</p>
      )}
    </div>
  );
}

export default function ServiceTypes() {
  const [type, setType] = useState<ServiceType>('ClusterIP');
  const reach = describeReach({ type, service: SHOP_API });
  const outsideSentence = reach.outside.reachable ? `The browser calls ${reach.outside.calls}.` : 'The browser cannot reach the pods.';

  return (
    <WidgetPanel title="Service types" description="Pick a type. The diagram shows how each client gets to the three pods behind the Service.">
      <ToggleGroup
        type="single"
        variant="outline"
        value={type}
        onValueChange={(next) => next && setType(next as ServiceType)}
        aria-label="Service type"
        className="flex-wrap"
      >
        {_map(TYPES, (option) => (
          <ToggleGroupItem key={option} value={option} className="data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">
            {option}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <p className="mt-2 text-muted-foreground">{TYPE_SUMMARY[type]}</p>

      <div className="mt-4">
        <Diagram type={type} />
      </div>

      <p role="status" aria-live="polite" className="mt-2 border-l-4 border-primary bg-background px-4 py-3 leading-snug">
        <strong>{type}.</strong> {outsideSentence} A pod inside the cluster calls {reach.pod.calls}.
      </p>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <ClientColumn title="Browser outside the cluster" reach={reach.outside} />
        <ClientColumn title="Pod inside the cluster" reach={reach.pod} />
      </div>

      <ManifestView className="mt-4" fileName="shop-api-service.yaml" yaml={buildServiceManifest({ type, service: SHOP_API })} />
    </WidgetPanel>
  );
}
