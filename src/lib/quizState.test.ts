import { describe, expect, it } from 'vitest';
import { parseAnswers, scoreQuiz, splitInlineCode } from './quizState';

const questions = [
  { id: 'a', answer: 1 },
  { id: 'b', answer: 0 },
  { id: 'c', answer: 2 },
];

describe('parseAnswers', () => {
  it('survives missing, broken and wrong-shaped storage', () => {
    expect(parseAnswers(null)).toEqual({});
    expect(parseAnswers('{oops')).toEqual({});
    expect(parseAnswers('[1,2]')).toEqual({});
    expect(parseAnswers('{"a":1}')).toEqual({ a: 1 });
  });
});

describe('scoreQuiz', () => {
  it('counts answered and correct questions', () => {
    expect(scoreQuiz({ questions, answers: { a: 1, b: 2 } })).toEqual({ answered: 2, correct: 1, total: 3 });
  });

  it('ignores stored answers for questions that no longer exist', () => {
    expect(scoreQuiz({ questions, answers: { gone: 0 } })).toEqual({ answered: 0, correct: 0, total: 3 });
  });
});

describe('splitInlineCode', () => {
  it('marks backticked parts as code', () => {
    expect(splitInlineCode('Run `dig` first')).toEqual([
      { text: 'Run ', code: false },
      { text: 'dig', code: true },
      { text: ' first', code: false },
    ]);
  });

  it('returns plain text unchanged', () => {
    expect(splitInlineCode('no code')).toEqual([{ text: 'no code', code: false }]);
  });
});
