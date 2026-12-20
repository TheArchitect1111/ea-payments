/** Stable internal keys; the same prompts are used in proposal-facing intake paths. */
export const CLIENT_WORDS_LIMIT = 2000;

export const CLIENT_WORDS_QUESTIONS = [
  ['priority', 'In your own words, what do you want to change and why now?'],
  ['currentProcess', 'Walk us through the last time this happened. Where did things get stuck?'],
  ['impact', 'Who feels the impact, and what happens if nothing changes?'],
  ['baseline', 'How do you track it today? If you give an estimate, tell us it is an estimate.'],
  ['attempts', 'What have you already tried? What worked or did not work?'],
  ['constraints', 'What do we need to work around, keep, or avoid?'],
  ['successMeasure', 'What would tell you the work was successful?'],
  ['anythingElse', 'What else should we know before recommending anything?'],
] as const;

export type ClientWordsKey = typeof CLIENT_WORDS_QUESTIONS[number][0];
export type ClientWords = Partial<Record<ClientWordsKey, string>>;

/** Omit unanswered prompts without modifying the wording of a supplied answer. */
export function collectClientWords(read: (key: ClientWordsKey) => unknown): ClientWords {
  const answers: ClientWords = {};
  for (const [key] of CLIENT_WORDS_QUESTIONS) {
    const answer = read(key);
    if (typeof answer === 'string' && answer.trim()) answers[key] = answer;
  }
  return answers;
}
