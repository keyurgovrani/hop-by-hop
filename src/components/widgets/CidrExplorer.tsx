import { useState } from 'react';
import _chunk from 'lodash/chunk';
import _flatMap from 'lodash/flatMap';
import _map from 'lodash/map';
import _split from 'lodash/split';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { WidgetPanel } from '@components/WidgetPanel';
import {
  evaluateAllowlist,
  firstDifferingBit,
  formatIpv4,
  locateAddress,
  parseCidr,
  parseIpv4,
  toBits,
  type Cidr,
} from '@lib/net/cidr';
import type { Parsed } from '@lib/net/result';
import { CidrListEditor } from './shared/net/CidrListEditor';
import { NetMotion, Reveal } from './shared/net/motion';
import { ACTIVE_TAB } from './shared/net/styles';
import { Tip } from './shared/net/Tip';

type Mode = 'single' | 'allowlist';

/** `inside` is null while the test cannot run yet, such as an empty or broken input. */
interface Verdict {
  inside: boolean | null;
  text: string;
}

const COUNT_FORMAT = new Intl.NumberFormat('en-US');
const SAMPLE_ALLOWLIST = ['203.0.113.0/24', '198.51.100.64/26', '192.0.2.10/32'];

function judgeRange({ range, address }: { range: Cidr; address: number }): Verdict {
  const label = `${formatIpv4(range.first)}/${range.prefix}`;
  const differing = firstDifferingBit({ cidr: range, address });
  return locateAddress({ cidr: range, address }) === 'inside'
    ? { inside: true, text: `${formatIpv4(address)} is in ${label}. Its first ${range.prefix} bits match the network part.` }
    : { inside: false, text: `${formatIpv4(address)} is not in ${label}. Bit ${differing} differs from the network part.` };
}

function judgeAllowlist({ entries, address }: { entries: string[]; address: number }): Verdict {
  const matched = _flatMap(evaluateAllowlist({ entries, address }), (row, index) => (row.matches ? [index + 1] : []));
  if (matched.length === 0) return { inside: false, text: `No entry contains ${formatIpv4(address)}, so the allowlist rejects it.` };
  const which = matched.length === 1 ? `Entry ${matched[0]} contains it.` : `Entries ${matched.join(' and ')} contain it.`;
  return { inside: true, text: `${formatIpv4(address)} is allowed. ${which}` };
}

interface TestInput {
  mode: Mode;
  range: Parsed<Cidr>;
  address: Parsed<number>;
  entries: string[];
  testError: string | null;
}

function judgeTest({ mode, range, address, entries, testError }: TestInput): Verdict {
  if (!address.ok) return { inside: null, text: testError ?? 'Type an address to test it.' };
  if (mode === 'allowlist') return judgeAllowlist({ entries, address: address.value });
  if (!range.ok) return { inside: null, text: 'Fix the range to run the test.' };
  return judgeRange({ range: range.value, address: address.value });
}

interface BitRowProps {
  label: string;
  bits: string;
  prefix: number;
  /** The range's own bits. A network bit that differs from them is drawn as a mismatch. */
  against?: string;
}

// 32 bit cells in four octets. A network bit is filled and a host bit has a dashed outline,
// so the split reads without colour. A mismatch turns the filled cell red.
function BitRow({ label, bits, prefix, against }: BitRowProps) {
  const octets = _chunk(_split(bits, ''), 8);
  return (
    <div>
      <p className="mb-1 text-sm text-muted-foreground">{label}</p>
      <div
        className="flex min-w-0 flex-wrap gap-x-3 gap-y-1"
        role="img"
        aria-label={`${label}: ${_map(octets, (octet) => octet.join('')).join(' ')}. The first ${prefix} bits are the network part.`}
      >
        {_map(octets, (octet, octetIndex) => (
          <div key={octetIndex} className="flex gap-px">
            {_map(octet, (bit, bitIndex) => {
              const position = octetIndex * 8 + bitIndex;
              const isNetwork = position < prefix;
              const mismatch = isNetwork && against !== undefined && against[position] !== bit;
              return (
                <span
                  key={bitIndex}
                  aria-hidden="true"
                  className={cn(
                    'grid size-[1.15rem] place-items-center rounded-sm border font-mono text-xs transition-colors @md:size-[1.3rem] @md:text-sm',
                    isNetwork ? 'border-primary bg-primary text-primary-foreground' : 'border-dashed border-input text-muted-foreground',
                    mismatch && 'border-destructive bg-destructive',
                  )}
                >
                  {bit}
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function RangeDetails({ cidr, testBits }: { cidr: Cidr; testBits: string | null }) {
  const rangeBits = toBits(cidr.first);
  const facts = [
    { term: 'First address', value: formatIpv4(cidr.first) },
    { term: 'Last address', value: formatIpv4(cidr.last) },
    { term: 'Subnet mask', value: formatIpv4(cidr.mask), tip: 'The mask has a 1 for every network bit and a 0 for every host bit.' },
    { term: 'Addresses', value: COUNT_FORMAT.format(cidr.count) },
  ];
  return (
    <div className="mt-4 grid gap-4">
      <dl className="grid grid-cols-2 gap-3 @xl:grid-cols-4">
        {_map(facts, ({ term, value, tip }) => (
          <div key={term} className="min-w-0 rounded-sm border bg-background px-3 py-2">
            <dt className="text-sm text-muted-foreground">{tip ? <Tip tip={tip}>{term}</Tip> : term}</dt>
            <dd className="font-mono text-base font-semibold break-all">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-3 rounded-sm border bg-background p-3">
        <BitRow label="Range" bits={rangeBits} prefix={cidr.prefix} />
        {testBits && <BitRow label="Address" bits={testBits} prefix={cidr.prefix} against={rangeBits} />}
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="size-3.5 shrink-0 rounded-sm border border-primary bg-primary" />
            Network part, {cidr.prefix} bits. Every address in the range shares it.
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="size-3.5 shrink-0 rounded-sm border border-dashed border-input" />
            Host part, {32 - cidr.prefix} bits. These bits are free to change.
          </span>
        </p>
      </div>
    </div>
  );
}

export default function CidrExplorer() {
  const [mode, setMode] = useState<Mode>('single');
  const [rangeText, setRangeText] = useState('10.0.0.0/16');
  const [entries, setEntries] = useState<string[]>(SAMPLE_ALLOWLIST);
  const [testText, setTestText] = useState('10.0.4.20');

  const range = parseCidr(rangeText);
  const address = parseIpv4(testText);
  const testError = !address.ok && testText.trim() !== '' ? address.error.message : null;

  const verdict = judgeTest({ mode, range, address, entries, testError });

  const verdictBox = (
    <div aria-live="polite" role="status" className="mt-3 min-h-14">
      <Reveal
        as="p"
        changeKey={String(verdict.inside)}
        className={cn(
          'rounded-sm border-l-4 bg-background px-3 py-2 leading-snug',
          verdict.inside === true && 'border-primary',
          verdict.inside === false && 'border-destructive',
          verdict.inside === null && 'border-input text-muted-foreground',
        )}
      >
        {verdict.inside !== null && <strong>{verdict.inside ? 'Inside. ' : 'Outside. '}</strong>}
        {verdict.text}
      </Reveal>
    </div>
  );

  const testField = (id: string) => (
    <div>
      <Label htmlFor={id} className="mb-1.5">
        Test address
      </Label>
      <Input
        id={id}
        value={testText}
        onChange={(event) => setTestText(event.target.value)}
        aria-invalid={testError !== null}
        aria-describedby={testError ? `${id}-error` : undefined}
        spellCheck={false}
        autoComplete="off"
        placeholder="10.0.4.20"
        className="font-mono"
      />
      {testError && (
        <p id={`${id}-error`} className="mt-1 text-sm text-destructive">
          {testError}
        </p>
      )}
    </div>
  );

  return (
    <WidgetPanel title="CIDR explorer" description="Type a range to see which addresses it holds. Then test an address against it.">
      <NetMotion>
        <Tabs value={mode} onValueChange={(next) => setMode(next as Mode)}>
          <TabsList className="border">
            <TabsTrigger value="single" className={ACTIVE_TAB}>
              One range
            </TabsTrigger>
            <TabsTrigger value="allowlist" className={ACTIVE_TAB}>
              Allowlist
            </TabsTrigger>
          </TabsList>
          <TabsContent value="single">
            <div className="grid gap-3 @lg:grid-cols-2">
              <div>
                <Label htmlFor="cidr-range" className="mb-1.5">
                  <span>
                    <Tip tip="Classless Inter-Domain Routing. An address, a slash and a prefix length.">CIDR</Tip> range
                  </span>
                </Label>
                <Input
                  id="cidr-range"
                  value={rangeText}
                  onChange={(event) => setRangeText(event.target.value)}
                  aria-invalid={!range.ok}
                  aria-describedby="cidr-range-note"
                  spellCheck={false}
                  autoComplete="off"
                  placeholder="10.0.0.0/16"
                  className="font-mono"
                />
                <p id="cidr-range-note" className={cn('mt-1 text-sm', range.ok ? 'text-muted-foreground' : 'text-destructive')}>
                  {range.ok
                    ? range.value.hostBitsSet
                      ? `The host bits are not zero, so the range starts at ${formatIpv4(range.value.first)}.`
                      : 'The prefix length says how many bits are the network part.'
                    : range.error.message}
                </p>
              </div>
              {testField('cidr-test-single')}
            </div>
            {range.ok && <RangeDetails cidr={range.value} testBits={address.ok ? toBits(address.value) : null} />}
            {verdictBox}
          </TabsContent>
          <TabsContent value="allowlist">
            <div className="grid gap-4 @lg:grid-cols-2">
              <div>
                <p className="mb-1.5 text-sm leading-none font-medium">Allowed ranges</p>
                <CidrListEditor
                  entries={entries}
                  onChange={setEntries}
                  itemLabel="Range"
                  matches={address.ok ? _map(evaluateAllowlist({ entries, address: address.value }), 'matches') : undefined}
                />
              </div>
              {testField('cidr-test-list')}
            </div>
            {verdictBox}
          </TabsContent>
        </Tabs>
      </NetMotion>
    </WidgetPanel>
  );
}
