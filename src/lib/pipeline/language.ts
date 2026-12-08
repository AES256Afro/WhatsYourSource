/** Which language answers are written in (Settings → Behaviour → Answer language). */
export const ANSWER_LANGUAGES = ['browser', 'content'] as const;
export type AnswerLanguage = (typeof ANSWER_LANGUAGES)[number];

const KEEP = 'Keep the JSON keys, the fixed values of "kind", "status" and "confidence", URLs and quotations exactly as they are.';

/** The English name of a browser language tag ("de-AT" → "German"), or null for English or an unknown tag. */
export function languageName(tag: string | undefined): string | null {
  const base = (tag ?? '').split('-')[0]?.toLowerCase();
  if (!base || base === 'en') return null;
  try {
    const name = new Intl.DisplayNames(['en'], { type: 'language' }).of(base);
    return name && name.toLowerCase() !== base ? name : null;
  } catch {
    return null;
  }
}

/**
 * The line that tells the model which language to answer in, or undefined when nothing needs saying:
 * the prompts are English, so an English browser gets English answers without an extra instruction.
 */
export function answerLanguageLine(choice: AnswerLanguage, browserTag: string | undefined = globalThis.navigator?.language): string | undefined {
  if (choice === 'content')
    return `Write the narrative and every free-text field of the JSON in the language of the content the user asked about (for a question typed into the panel, the language of the question). ${KEEP}`;
  const name = languageName(browserTag);
  return name ? `Write the narrative and every free-text field of the JSON in ${name}, the language of the user's browser. ${KEEP}` : undefined;
}
