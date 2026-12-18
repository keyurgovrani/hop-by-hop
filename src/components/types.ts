// Data shapes for the lesson components. Lessons pass these as props from MDX.

export type { FlowDirection } from '@lib/flowLayout';

/** A box in a Flow diagram. A box is a place where something runs. */
export interface FlowNode {
  id: string;
  label: string;
  /** Second line in smaller muted text, such as an address or a port. */
  detail?: string;
  /** Draws the box in the page's line colour. Use it on the hop the lesson is about. */
  highlight?: boolean;
}

/** An arrow. It points the way the request travels. */
export interface FlowEdge {
  from: string;
  to: string;
  label?: string;
}

/** A dashed border around nodes, for a VPC, subnet, namespace or cluster. */
export interface FlowBoundary {
  id: string;
  label: string;
  /** Node ids inside the boundary. A boundary may hold another boundary's nodes. */
  nodes: string[];
}

export interface FlowProps {
  /** Accessible name. Also the first words of the screen reader description. */
  title: string;
  caption: string;
  /** List nodes in the order the request travels. */
  nodes: FlowNode[];
  edges: FlowEdge[];
  boundaries?: FlowBoundary[];
  /** Ranks run left to right for `row` (default) and top to bottom for `column`. */
  direction?: 'row' | 'column';
}

export interface SequenceActor {
  id: string;
  label: string;
}

/** One arrow between two actors. The sequence steps through these in order. */
export interface SequenceMessage {
  from: string;
  to: string;
  /** Short text on the arrow. */
  label: string;
  /** One or two sentences shown under the diagram while this message is the current step. */
  note: string;
}

export interface SequenceProps {
  title: string;
  caption: string;
  actors: SequenceActor[];
  messages: SequenceMessage[];
}

export interface QuizQuestion {
  /** Stable id. The saved answer is stored under it, so do not rename it after publishing. */
  id: string;
  /** Plain text. `backticks` render as inline code. */
  question: string;
  options: string[];
  /** Index into `options` of the correct one. */
  answer: number;
  /** Shown after the reader checks the answer. */
  explanation: string;
}

export interface QuizProps {
  questions: QuizQuestion[];
  /** Heading text. Defaults to "Check yourself". */
  title?: string;
}

export interface FigureProps {
  /** Accessible name for the drawing. */
  title: string;
  caption: string;
}

export interface FrontendTermsProps {
  /** What the reader already knows, such as "CORS" or "a dev proxy". */
  to: string;
}

export interface TermProps {
  /** Glossary id. Renders the glossary term when the tag has no children. */
  id: string;
}

export interface TermsProps {
  ids: string[];
}
