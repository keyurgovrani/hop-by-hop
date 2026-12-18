import _findIndex from 'lodash/findIndex';
import _map from 'lodash/map';
import _max from 'lodash/max';
import _sum from 'lodash/sum';
import { textWidth } from './textWidth';

export interface ActorInput {
  id: string;
  label: string;
}

export interface MessageInput {
  from: string;
  to: string;
  label: string;
}

export interface PlacedActor {
  id: string;
  label: string;
  /** The label split to fit inside the actor box. */
  lines: string[];
  x: number;
}

export interface PlacedMessage {
  /** Path for the arrow. A message to the same actor draws a small loop. */
  path: string;
  labelX: number;
  /** Baseline of the first label line. Later lines follow at LABEL_LINE_HEIGHT. */
  labelY: number;
  labelLines: string[];
  labelAnchor: 'start' | 'middle';
  y: number;
}

export interface SequenceLayout {
  width: number;
  height: number;
  headerHeight: number;
  actorWidth: number;
  actors: PlacedActor[];
  messages: PlacedMessage[];
}

export const LABEL_LINE_HEIGHT = 15;
export const ACTOR_LINE_HEIGHT = 18;
const COLUMN_WIDTH = 190;
const HEADER_HEIGHT = 40;
const ROW_HEIGHT = 52;
const TOP_GAP = 36;
const LOOP_WIDTH = 36;
const ACTOR_LABEL_SIZE = 14;
const MESSAGE_LABEL_SIZE = 13;
const LABEL_SIDE_ROOM = 24;
const LOOP_LABEL_MAX = 210;

// Greedy word wrap by drawn width. A word wider than the limit keeps its own line.
export function wrapToWidth({ text, maxWidth, size }: { text: string; maxWidth: number; size: number }): string[] {
  return text.split(/\s+/).reduce<string[]>((lines, word) => {
    const last = lines[lines.length - 1];
    if (last !== undefined && textWidth({ text: `${last} ${word}`, size }) <= maxWidth) {
      return [...lines.slice(0, -1), `${last} ${word}`];
    }
    return [...lines, word];
  }, []);
}

export function layoutSequence({
  actors,
  messages,
}: {
  actors: readonly ActorInput[];
  messages: readonly MessageInput[];
}): SequenceLayout {
  const indexOf = (id: string) => {
    const index = _findIndex(actors, { id });
    if (index < 0) throw new Error(`Sequence message uses unknown actor "${id}"`);
    return index;
  };
  // A column grows only when one word of a message label is wider than the arrow it sits on.
  const columnWidth = Math.max(
    COLUMN_WIDTH,
    ...messages.map((message) => {
      const span = Math.abs(indexOf(message.from) - indexOf(message.to));
      if (span === 0) return 0;
      const longestWord = _max(message.label.split(/\s+/).map((word) => textWidth({ text: word, size: MESSAGE_LABEL_SIZE }))) ?? 0;
      return (longestWord + LABEL_SIDE_ROOM) / span;
    }),
  );
  const actorWidth = columnWidth - 40;
  const actorLines = _map(actors, (actor) => wrapToWidth({ text: actor.label, maxWidth: actorWidth - 16, size: ACTOR_LABEL_SIZE }));
  const headerHeight = HEADER_HEIGHT + (Math.max(...actorLines.map((lines) => lines.length), 1) - 1) * ACTOR_LINE_HEIGHT;
  const placedActors = _map(actors, (actor, index) => ({
    ...actor,
    lines: actorLines[index],
    x: columnWidth / 2 + index * columnWidth,
  }));

  const labelLines = _map(messages, (message) => {
    const span = Math.abs(indexOf(message.from) - indexOf(message.to));
    const maxWidth = span === 0 ? LOOP_LABEL_MAX : span * columnWidth - LABEL_SIDE_ROOM;
    return wrapToWidth({ text: message.label, maxWidth, size: MESSAGE_LABEL_SIZE });
  });
  const rowHeights = _map(labelLines, (lines) => ROW_HEIGHT + (lines.length - 1) * LABEL_LINE_HEIGHT);
  const rowTops = _map(rowHeights, (_height, index) => headerHeight + TOP_GAP + _sum(rowHeights.slice(0, index)));

  const placedMessages = _map(messages, (message, index) => {
    const y = rowTops[index] + (labelLines[index].length - 1) * LABEL_LINE_HEIGHT;
    const startX = placedActors[indexOf(message.from)].x;
    const endX = placedActors[indexOf(message.to)].x;
    if (startX === endX) {
      return {
        path: `M${startX} ${y - 10}H${startX + LOOP_WIDTH}V${y + 10}H${startX}`,
        labelX: startX + LOOP_WIDTH + 8,
        labelY: y + 4 - ((labelLines[index].length - 1) * LABEL_LINE_HEIGHT) / 2,
        labelLines: labelLines[index],
        labelAnchor: 'start' as const,
        y,
      };
    }
    return {
      path: `M${startX} ${y}H${endX}`,
      labelX: (startX + endX) / 2,
      labelY: y - 8 - (labelLines[index].length - 1) * LABEL_LINE_HEIGHT,
      labelLines: labelLines[index],
      labelAnchor: 'middle' as const,
      y,
    };
  });

  // A loop label runs to the right of its actor and can pass the last column.
  const loopRight = _map(placedMessages, (message) =>
    message.labelAnchor === 'start'
      ? message.labelX + (_max(message.labelLines.map((line) => textWidth({ text: line, size: MESSAGE_LABEL_SIZE }))) ?? 0) + LABEL_SIDE_ROOM / 2
      : 0,
  );

  return {
    width: Math.ceil(Math.max(placedActors.length * columnWidth, ...loopRight)),
    height: headerHeight + TOP_GAP + _sum(rowHeights),
    headerHeight,
    actorWidth,
    actors: placedActors,
    messages: placedMessages,
  };
}
