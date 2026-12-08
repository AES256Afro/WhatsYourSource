import { describe, expect, it } from 'vitest';
import { answerLanguageLine, languageName } from '@/lib/pipeline/language';
import { buildRequest } from '@/lib/pipeline/prompts';
import { DEFAULT_SETTINGS, mergeSettings } from '@/lib/storage/settings';

describe('S1-U1: answer language', () => {
  it('names the browser language and adds nothing for English', () => {
    expect(languageName('de-AT')).toBe('German');
    expect(languageName('pt-BR')).toBe('Portuguese');
    expect(languageName('en-GB')).toBeNull();
    expect(answerLanguageLine('browser', 'en-US')).toBeUndefined();
    expect(answerLanguageLine('browser', 'fr')).toContain('in French');
    expect(answerLanguageLine('content', 'en-US')).toContain('language of the content');
  });

  it('goes at the end of the request and keeps the JSON enums in English', () => {
    const line = answerLanguageLine('browser', 'es')!;
    const req = buildRequest({ kind: 'text', text: 'La Tierra es plana.', pageUrl: 'https://a.example/', pageTitle: 'A' }, { language: line });
    const last = req.parts.at(-1)!;
    expect('text' in last && last.text).toBe(line);
    expect(line).toMatch(/"kind", "status" and "confidence"/);
  });

  it('defaults to the browser language, and settings saved before it existed get the default', () => {
    expect(DEFAULT_SETTINGS.answerLanguage).toBe('browser');
    const { answerLanguage: _, ...older } = DEFAULT_SETTINGS;
    expect(mergeSettings(DEFAULT_SETTINGS, older).answerLanguage).toBe('browser');
    expect(mergeSettings(DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS, answerLanguage: 'klingon' }).answerLanguage).toBe('browser');
  });
});
