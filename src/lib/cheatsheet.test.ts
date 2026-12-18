import { describe, expect, it } from 'vitest';
import { lessonHasCommand, matchesQuery, splitInlineCode, toolOf } from './cheatsheet';

describe('toolOf', () => {
  it('returns the first word and skips sudo', () => {
    expect(toolOf('kubectl get pods -n shop')).toBe('kubectl');
    expect(toolOf('sudo tcpdump -i any -nn host 203.0.113.50')).toBe('tcpdump');
  });
});

describe('matchesQuery', () => {
  const haystack = 'Which pods are behind this Service? kubectl get endpointslices -n shop';
  it('needs every word, in any order, ignoring case', () => {
    expect(matchesQuery({ haystack, query: 'KUBECTL pods' })).toBe(true);
    expect(matchesQuery({ haystack, query: 'docker pods' })).toBe(false);
  });
  it('matches everything for an empty query', () => {
    expect(matchesQuery({ haystack, query: '  ' })).toBe(true);
  });
});

describe('lessonHasCommand', () => {
  const lessonText = ['```sh', 'docker ps -a --filter name=shop', '', '   curl -si https://a.example \\', '     -H "x: y"', '```'].join('\n');
  it('matches a whole line, not the start of a longer one', () => {
    expect(lessonHasCommand({ command: 'docker ps -a --filter name=shop', lessonText })).toBe(true);
    expect(lessonHasCommand({ command: 'docker ps', lessonText })).toBe(false);
  });
  it('ignores indentation across a multi-line command', () => {
    expect(lessonHasCommand({ command: 'curl -si https://a.example \\\n  -H "x: y"', lessonText })).toBe(true);
  });
  it('rejects a changed flag', () => {
    expect(lessonHasCommand({ command: 'docker ps -a --filter name=other', lessonText })).toBe(false);
  });
});

describe('splitInlineCode', () => {
  it('marks the text between backticks as code', () => {
    expect(splitInlineCode('`s:` is the subject')).toEqual([
      { text: 's:', code: true },
      { text: ' is the subject', code: false },
    ]);
  });
});
