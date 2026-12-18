import _findIndex from 'lodash/findIndex';
import _map from 'lodash/map';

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
  x: number;
}

export interface PlacedMessage {
  /** Path for the arrow. A message to the same actor draws a small loop. */
  path: string;
  labelX: number;
  labelY: number;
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

const COLUMN_WIDTH = 190;
const HEADER_HEIGHT = 40;
const ROW_HEIGHT = 52;
const TOP_GAP = 36;
const LOOP_WIDTH = 36;

export function layoutSequence({
  actors,
  messages,
}: {
  actors: readonly ActorInput[];
  messages: readonly MessageInput[];
}): SequenceLayout {
  const placedActors = _map(actors, (actor, index) => ({
    ...actor,
    x: COLUMN_WIDTH / 2 + index * COLUMN_WIDTH,
  }));
  const actorX = (id: string) => {
    const index = _findIndex(actors, { id });
    if (index < 0) throw new Error(`Sequence message uses unknown actor "${id}"`);
    return placedActors[index].x;
  };

  const placedMessages = _map(messages, (message, index) => {
    const y = HEADER_HEIGHT + TOP_GAP + index * ROW_HEIGHT;
    const startX = actorX(message.from);
    const endX = actorX(message.to);
    if (startX === endX) {
      return {
        path: `M${startX} ${y - 10}H${startX + LOOP_WIDTH}V${y + 10}H${startX}`,
        labelX: startX + LOOP_WIDTH + 8,
        labelY: y + 4,
        labelAnchor: 'start' as const,
        y,
      };
    }
    return {
      path: `M${startX} ${y}H${endX}`,
      labelX: (startX + endX) / 2,
      labelY: y - 8,
      labelAnchor: 'middle' as const,
      y,
    };
  });

  return {
    width: placedActors.length * COLUMN_WIDTH,
    height: HEADER_HEIGHT + TOP_GAP + messages.length * ROW_HEIGHT,
    headerHeight: HEADER_HEIGHT,
    actorWidth: COLUMN_WIDTH - 40,
    actors: placedActors,
    messages: placedMessages,
  };
}
