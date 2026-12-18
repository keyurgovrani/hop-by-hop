import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import _find from 'lodash/find';
import _map from 'lodash/map';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { WidgetPanel } from '@components/WidgetPanel';
import { layersFor, packetAt, rowOf, type LayerModel, type PacketPart, type StackLayer } from '@lib/net/layers';
import { Jargon } from './shared/net/Jargon';
import { NetMotion, useTransition } from './shared/net/motion';
import { SELECTED_ITEM } from './shared/net/styles';

const rangeText = (numbers: readonly number[]) => (numbers.length === 1 ? `Layer ${numbers[0]}` : `Layers ${numbers[numbers.length - 1]} to ${numbers[0]}`);

// Lives outside the tab panel so it stays mounted. Headers then slide in and out as the reader picks another layer.
function PacketStrip({ layer, packet }: { layer: StackLayer; packet: PacketPart[] }) {
  const transition = useTransition();
  return (
    <div className="rounded-sm border bg-background p-4">
      <p className="mb-1.5 text-sm text-muted-foreground">
        The data leaves this layer as a {layer.unit.toLowerCase()}. The header this layer adds is filled in.
      </p>
      <ul className="flex list-none flex-wrap gap-1.5" aria-label="Packet parts, outermost first">
        <AnimatePresence initial={false}>
          {_map(packet, (part) => (
            <motion.li
              key={part.name}
              layout
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={transition()}
              className={cn(
                'rounded-sm border px-2.5 py-1 text-sm',
                part.added ? 'border-primary bg-primary font-semibold text-primary-foreground' : 'border-dashed border-input text-muted-foreground',
              )}
            >
              <Jargon text={part.name} />
              {part.added && <span className="sr-only"> (added by this layer)</span>}
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}

function Detail({ layer }: { layer: StackLayer }) {
  return (
    <div className="grid gap-4">
      <div>
        <h4 className="text-base font-bold">
          {layer.label} <span className="font-normal text-muted-foreground">{rangeText(layer.numbers)}</span>
        </h4>
        <p className="mt-1 leading-snug">{layer.job}</p>
      </div>

      <dl className="grid gap-3">
        <div>
          <dt className="text-sm text-muted-foreground">What it adds</dt>
          <dd className="leading-snug">{layer.header}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">What it addresses by</dt>
          <dd className="leading-snug">{layer.addressedBy}</dd>
        </div>
      </dl>

      <div>
        <h5 className="mb-1.5 text-sm text-muted-foreground">Devices that work here</h5>
        {layer.devices.length === 0 ? (
          <p className="text-muted-foreground">No device works only at this layer.</p>
        ) : (
          <ul className="grid list-none gap-1.5 @md:grid-cols-2">
            {_map(layer.devices, (device) => (
              <li key={device.name} className="rounded-sm border bg-background px-2.5 py-1.5 leading-snug">
                <span className="font-semibold">
                  <Jargon text={device.name} />
                </span>
                <br />
                <span className="text-sm text-muted-foreground">{device.note}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <h5 className="mb-1.5 text-sm text-muted-foreground">Tools that show this layer</h5>
        <ul className="flex list-none flex-wrap gap-1.5">
          {_map(layer.tools, (tool) => (
            <li key={tool} className="rounded-sm bg-background px-2 py-0.5 font-mono text-sm">
              {tool}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export default function LayerStack() {
  const transition = useTransition();
  const [model, setModel] = useState<LayerModel>('osi');
  // Kept as an OSI number so the same layer stays selected when the names switch.
  const [selected, setSelected] = useState(4);

  const layers = layersFor({ model });
  const row = rowOf({ layers, number: selected });

  return (
    <WidgetPanel title="Network layers" description="Pick a layer to see the header it adds, what it addresses by, and the devices and tools that work there.">
      <NetMotion>
        <ToggleGroup type="single" variant="outline" value={model} onValueChange={(next) => next && setModel(next as LayerModel)} aria-label="Layer names">
          <ToggleGroupItem value="osi" className={SELECTED_ITEM}>
            OSI names
          </ToggleGroupItem>
          <ToggleGroupItem value="tcpip" className={SELECTED_ITEM}>
            TCP/IP names
          </ToggleGroupItem>
        </ToggleGroup>

        <Tabs
          orientation="vertical"
          value={row.key}
          onValueChange={(key) => setSelected(_find(layers, { key })?.numbers[0] ?? selected)}
          className="mt-4 flex-col gap-4 @2xl:flex-row"
        >
          <TabsList aria-label="Layers, top of the stack first" className="h-fit w-full shrink-0 flex-col items-stretch gap-1 border p-1 @2xl:w-60">
            {_map(layers, (layer) => (
              <TabsTrigger key={layer.key} value={layer.key} className="h-auto min-h-10 flex-none justify-start gap-2.5 px-3 py-1.5 text-left">
                {row.key === layer.key && (
                  <motion.span layoutId="layer-marker" transition={transition()} aria-hidden="true" className="absolute inset-y-1 left-0 w-1 rounded-full bg-primary" />
                )}
                <span className="w-9 shrink-0 font-mono text-xs text-muted-foreground tabular-nums">{layer.numbers.length === 1 ? layer.numbers[0] : `${layer.numbers[layer.numbers.length - 1]}-${layer.numbers[0]}`}</span>
                <span className="min-w-0 flex-1">{layer.label}</span>
                <span className="text-xs font-normal text-muted-foreground">{layer.unit}</span>
              </TabsTrigger>
            ))}
          </TabsList>
          <div className="grid min-w-0 flex-1 content-start gap-3">
            <PacketStrip layer={row} packet={packetAt({ layers, number: selected })} />
            <TabsContent value={row.key} className="rounded-sm border bg-background p-4">
              <Detail layer={row} />
            </TabsContent>
          </div>
        </Tabs>
        <p role="status" aria-live="polite" className="sr-only">
          {row.label} selected. {row.header}
        </p>
      </NetMotion>
    </WidgetPanel>
  );
}
