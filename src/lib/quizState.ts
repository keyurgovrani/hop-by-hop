import _filter from 'lodash/filter';
import _size from 'lodash/size';

export type Answers = Record<string, number>;

export interface QuizScore {
  answered: number;
  correct: number;
  total: number;
}

export function parseAnswers(raw: string | null): Answers {
  try {
    const parsed = JSON.parse(raw ?? '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function scoreQuiz({
  questions,
  answers,
}: {
  questions: readonly { id: string; answer: number }[];
  answers: Answers;
}): QuizScore {
  const answered = _filter(questions, (question) => question.id in answers);
  return {
    answered: _size(answered),
    correct: _size(_filter(answered, (question) => answers[question.id] === question.answer)),
    total: _size(questions),
  };
}

export interface InlinePart {
  text: string;
  code: boolean;
}

// Splits "Use `dig` here" into plain and code parts so quiz text can show inline code.
export function splitInlineCode(text: string): InlinePart[] {
  return text
    .split(/`([^`]+)`/)
    .map((part, index) => ({ text: part, code: index % 2 === 1 }))
    .filter((part) => part.text !== '');
}
