import _compact from 'lodash/compact';
import _dropWhile from 'lodash/dropWhile';
import _every from 'lodash/every';
import _filter from 'lodash/filter';
import _includes from 'lodash/includes';
import _map from 'lodash/map';
import _some from 'lodash/some';
import _toLower from 'lodash/toLower';

// The tool a command runs is its first word, skipping a leading `sudo`.
export function toolOf(command: string): string {
  const [tool = ''] = _dropWhile(command.trim().split(/\s+/), (word) => word === 'sudo');
  return tool;
}

// Every typed word must appear in the entry's question, command or tool name.
export function matchesQuery({ haystack, query }: { haystack: string; query: string }): boolean {
  const lowered = _toLower(haystack);
  return _every(_compact(_toLower(query).split(/\s+/)), (word) => _includes(lowered, word));
}

// How many of a group's entries match the query. The jump list shows this instead of the group total.
export function countMatches({ haystacks, query }: { haystacks: readonly string[]; query: string }): number {
  return _filter(haystacks, (haystack) => matchesQuery({ haystack, query })).length;
}

// True when the command's lines appear back to back in the lesson. Leading
// whitespace is ignored, because lessons indent code inside lists.
export function lessonHasCommand({ command, lessonText }: { command: string; lessonText: string }): boolean {
  const trimLines = (text: string) => _map(text.split('\n'), (line) => line.trim());
  const lessonLines = trimLines(lessonText);
  const commandLines = trimLines(command);
  return _some(lessonLines, (_line, start) =>
    _every(commandLines, (commandLine, offset) => lessonLines[start + offset] === commandLine),
  );
}

// Splits `text with `code`` into plain and code pieces, so the page can render <code>.
export function splitInlineCode(text: string): { text: string; code: boolean }[] {
  const pieces = _map(text.split('`'), (piece, index) => ({ text: piece, code: index % 2 === 1 }));
  return _filter(pieces, (piece) => piece.text !== '');
}

