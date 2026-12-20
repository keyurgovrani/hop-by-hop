import { useEffect, useId, useState } from 'react';
import _isNil from 'lodash/isNil';
import _map from 'lodash/map';
import _omit from 'lodash/omit';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { WidgetPanel } from '@components/WidgetPanel';
import { parseAnswers, scoreQuiz, splitInlineCode, type Answers } from '@lib/quizState';
import type { QuizProps } from './types';

function InlineText({ text }: { text: string }) {
  return (
    <>
      {_map(splitInlineCode(text), (part, index) =>
        part.code ? (
          <code key={index} className="rounded-[4px] bg-code px-1 py-0.5 font-mono text-[0.9em]">
            {part.text}
          </code>
        ) : (
          part.text
        ),
      )}
    </>
  );
}

export default function Quiz({ questions, title = 'Check yourself' }: QuizProps) {
  const groupId = useId();
  // Checked answers are saved. A pick the reader has not checked yet is not.
  const [answers, setAnswers] = useState<Answers>({});
  const [picks, setPicks] = useState<Answers>({});
  const storageKey = typeof window === 'undefined' ? '' : `hbh:quiz:${window.location.pathname}`;

  useEffect(() => {
    try {
      setAnswers(parseAnswers(window.localStorage.getItem(storageKey)));
    } catch {
      // Storage is blocked. The quiz still works for this visit.
    }
  }, [storageKey]);

  const saveAnswers = (next: Answers) => {
    setAnswers(next);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Same as above: keep going without saving.
    }
  };

  const score = scoreQuiz({ questions, answers });

  return (
    <WidgetPanel title={title} headingLevel="h2">
      {_map(questions, (question, questionIndex) => {
        const checked = question.id in answers;
        const picked = checked ? answers[question.id] : picks[question.id];
        const isCorrect = checked && answers[question.id] === question.answer;
        return (
          <div key={question.id} className="border-t py-4 first:border-t-0 first:pt-0">
            <fieldset className="min-w-0">
              <legend className="mb-2 font-serif font-semibold">
                {questionIndex + 1}. <InlineText text={question.question} />
              </legend>
              <RadioGroup
                value={_isNil(picked) ? '' : String(picked)}
                disabled={checked}
                onValueChange={(value) => setPicks({ ...picks, [question.id]: Number(value) })}
                aria-label={question.question}
                className="gap-1"
              >
                {_map(question.options, (option, optionIndex) => (
                  <Label
                    key={optionIndex}
                    htmlFor={`${groupId}-${question.id}-${optionIndex}`}
                    className="min-w-0 items-start gap-3 rounded-sm border border-transparent p-2 text-base leading-snug font-normal has-[[data-state=checked]]:border-border has-[[data-state=checked]]:bg-background"
                  >
                    <RadioGroupItem id={`${groupId}-${question.id}-${optionIndex}`} value={String(optionIndex)} className="mt-0.5" />
                    <span className="min-w-0 wrap-anywhere">
                      <InlineText text={option} />
                    </span>
                  </Label>
                ))}
              </RadioGroup>
              {checked ? (
                <div role="status" className="mt-3 flex flex-col items-start gap-3">
                  <p className="leading-snug">
                    <Badge variant={isCorrect ? 'default' : 'destructive'} className="mr-2 align-middle">
                      {isCorrect ? 'Correct' : 'Not quite'}
                    </Badge>
                    {!isCorrect && (
                      <>
                        The answer is <InlineText text={question.options[question.answer]} />.{' '}
                      </>
                    )}
                    <InlineText text={question.explanation} />
                  </p>
                  <Button variant="outline" size="sm" onClick={() => saveAnswers(_omit(answers, question.id))}>
                    Try again
                  </Button>
                </div>
              ) : (
                <Button
                  size="sm"
                  className="mt-3"
                  disabled={_isNil(picks[question.id])}
                  onClick={() => saveAnswers({ ...answers, [question.id]: picks[question.id] })}
                >
                  Check answer
                </Button>
              )}
            </fieldset>
          </div>
        );
      })}
      <p role="status" className="border-t pt-4 text-muted-foreground">
        {score.answered === 0
          ? `${score.total} questions. Your answers stay on this device.`
          : `${score.correct} of ${score.answered} answered correctly. ${score.total - score.answered} to go.`}
      </p>
    </WidgetPanel>
  );
}
