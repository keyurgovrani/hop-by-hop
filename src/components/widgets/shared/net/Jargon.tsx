import _keys from 'lodash/keys';
import _map from 'lodash/map';
import { Tip } from '../Tip';

// Short words in the lessons that a newcomer may not know. A label that holds one gets a tooltip.
const TERMS: Record<string, string> = {
  CDN: 'Content delivery network. Servers near readers that cache responses.',
  DNS: 'Domain Name System. It turns a name into an IP address.',
  HTTP: 'Hypertext Transfer Protocol. The rules web requests follow.',
  IP: 'Internet Protocol. It carries packets between networks.',
  NAT: 'Network address translation. It swaps private addresses for a public one.',
  TCP: 'Transmission Control Protocol. It delivers data in order.',
  TLS: 'Transport Layer Security. The encryption behind https.',
  WAF: 'Web application firewall. It blocks requests that look like attacks.',
};

const TERM_PATTERN = new RegExp(`\\b(${_keys(TERMS).join('|')})\\b`);

// Wraps each known acronym in a short label with a CSS tooltip. Use it on labels, not on paragraphs.
export function Jargon({ text }: { text: string }) {
  return <>{_map(text.split(TERM_PATTERN), (part, index) => (index % 2 === 1 ? <Tip key={index} tip={TERMS[part]}>{part}</Tip> : part))}</>;
}
