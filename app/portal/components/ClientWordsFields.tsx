'use client';

import type { ChangeEvent } from 'react';

import { CLIENT_WORDS_LIMIT, CLIENT_WORDS_QUESTIONS, type ClientWords, type ClientWordsKey } from '@/lib/discovery/client-words';

export default function ClientWordsFields({ values, onChange, disabled }: {
  values?: ClientWords;
  onChange?: (key: ClientWordsKey, value: string) => void;
  disabled?: boolean;
}) {
  return (
    <details style={{ margin: '16px 0' }}>
      <summary>Tell us in your own words (optional)</summary>
      <p>Start with what matters most. A recent example helps. Skip any question that doesn't apply.</p>
      <p>Please don't include passwords, financial account numbers, or private records about other people.</p>
      <fieldset disabled={disabled} style={{ display: 'grid', gap: 12, minWidth: 0 }}>
        <legend>What you want us to understand</legend>
        {CLIENT_WORDS_QUESTIONS.map(([key, question]) => (
          <label key={key} style={{ display: 'grid', gap: 4, minWidth: 0 }}>
            {question}
            <textarea className="ep-input" name={'clientWords_' + key} rows={3}
              maxLength={CLIENT_WORDS_LIMIT} style={{ width: '100%', boxSizing: 'border-box' }}
              {...(onChange ? { value: values?.[key] ?? '', onChange: (e: ChangeEvent<HTMLTextAreaElement>) => onChange(key, e.target.value) } : {})} />
          </label>
        ))}
      </fieldset>
    </details>
  );
}
