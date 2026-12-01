'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button, FieldError } from '@atalaya/ui';

interface Question {
  id: string;
  question: string;
  options: string[];
}

/** Cuestionario público: envía las respuestas; el servidor corrige. */
export function Quiz({
  token,
  questions,
  passing,
}: {
  token: string;
  questions: Question[];
  passing: number;
}) {
  const t = useTranslations('ops.public');
  const tc = useTranslations('common');
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<{ passed: boolean; score: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (result?.passed) {
    return (
      <div
        role="status"
        className="space-y-3 rounded-md border border-success/40 bg-success/10 p-4"
      >
        <p className="font-medium">{t('passed', { score: result.score })}</p>
        <a href={`/t/${token}/certificate`} className="text-primary hover:underline">
          {t('certificate')}
        </a>
      </div>
    );
  }
  return (
    <form
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        if (questions.some((q) => answers[q.id] === undefined)) return setError(t('answerAll'));
        setPending(true);
        setError(null);
        const res = await fetch(`/t/${token}/submit`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ answers }),
        });
        setPending(false);
        if (!res.ok) return setError(tc('error'));
        setResult((await res.json()) as { passed: boolean; score: number });
      }}
    >
      {questions.map((q, i) => (
        <fieldset key={q.id} className="space-y-2">
          <legend className="font-medium">
            {i + 1}. {q.question}
          </legend>
          {q.options.map((o, idx) => (
            <label key={idx} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name={q.id}
                checked={answers[q.id] === idx}
                onChange={() => setAnswers((s) => ({ ...s, [q.id]: idx }))}
              />
              {o}
            </label>
          ))}
        </fieldset>
      ))}
      {result && !result.passed ? (
        <p role="status" className="text-sm text-danger">
          {t('failed', { score: result.score, passing })}
        </p>
      ) : null}
      <FieldError>{error}</FieldError>
      <Button type="submit" disabled={pending}>
        {t('submit')}
      </Button>
    </form>
  );
}
