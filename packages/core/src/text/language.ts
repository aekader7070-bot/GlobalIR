import type { Lang } from "../types.js";

const ARABIC_RANGE =
  /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/gu;
const LETTER = /\p{L}/gu;

const FRENCH_STOPWORDS = new Set([
  "le", "la", "les", "un", "une", "des", "du", "de", "et", "est", "sont", "dans",
  "pour", "avec", "sur", "pas", "que", "qui", "ce", "cette", "ces", "au", "aux",
  "par", "plus", "mais", "ou", "où", "comme", "nous", "vous", "ils", "elles", "je",
  "tu", "il", "elle", "être", "avoir", "fait", "faire", "son", "sa", "ses", "leur",
  "leurs", "été", "était", "aussi", "tout", "tous", "toute", "sans", "sous", "entre",
  "d'un", "d'une", "l'on", "qu'il", "qu'elle", "n'est", "c'est", "à", "très", "peut",
]);

const ENGLISH_STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "of", "to", "in", "is", "are", "was", "were", "be",
  "been", "being", "for", "with", "on", "at", "by", "from", "as", "that", "this",
  "these", "those", "it", "its", "not", "but", "have", "has", "had", "do", "does",
  "did", "will", "would", "can", "could", "should", "may", "might", "must", "there",
  "their", "they", "we", "you", "he", "she", "his", "her", "our", "your", "about",
  "into", "than", "then", "when", "where", "which", "who", "how", "why", "all",
]);

function countMatches(input: string, pattern: RegExp): number {
  let count = 0;
  for (const _ of input.matchAll(pattern)) count += 1;
  return count;
}

function tokens(input: string): string[] {
  return input
    .toLocaleLowerCase()
    .replace(/[’']/g, "'")
    .split(/[^\p{L}'-]+/u)
    .filter(Boolean);
}

/**
 * Detects the dominant language of a sentence.
 *
 * Arabic is decided by script share. French vs English uses function words plus
 * French-specific diacritics; ties and very short Latin fragments default to English.
 * The result is always a suggestion: the UI allows a per-sentence manual override.
 */
export function detectLanguage(input: string): Lang {
  const letters = countMatches(input, LETTER);
  if (letters === 0) return "en";

  const arabic = countMatches(input, ARABIC_RANGE);
  if (arabic / letters >= 0.25) return "ar";

  const words = tokens(input);
  if (words.length === 0) return "en";

  let french = 0;
  let english = 0;
  for (const word of words) {
    if (FRENCH_STOPWORDS.has(word)) french += 1;
    if (ENGLISH_STOPWORDS.has(word)) english += 1;
  }

  if (/[àâçéèêëîïôùûüÿœæ]/i.test(input)) french += 2;
  if (/(?:qu'|c'|n'|l'|d'|j'|s'|m'|t')/i.test(input)) french += 1;

  if (french === english) return "en";
  return french > english ? "fr" : "en";
}

export interface LanguageShare {
  ar: number;
  fr: number;
  en: number;
}

/** Simple content shares used by the reader to show mixed-language documents. */
export function languageShare(sentences: ReadonlyArray<{ lang: Lang; wordCount: number }>): LanguageShare {
  const total = sentences.reduce((sum, sentence) => sum + Math.max(1, sentence.wordCount), 0);
  const share: LanguageShare = { ar: 0, fr: 0, en: 0 };
  if (total === 0) return share;
  for (const sentence of sentences) {
    share[sentence.lang] += Math.max(1, sentence.wordCount) / total;
  }
  return share;
}
