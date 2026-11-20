const BIDI_CONTROLS = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const ZERO_WIDTH = /[\u200B-\u200D\uFEFF]/g;
const TATWEEL = /\u0640+/g;
const HORIZONTAL_SPACE = /[^\S\n]+/g;

/**
 * Cleans text extracted from PDF/EPUB/HTML without destroying meaning.
 *
 * - NFKC turns Arabic presentation forms (U+FB50..U+FEFF) into base letters, which is
 *   the single most common cause of "disconnected" Arabic PDF text.
 * - Bidi control characters are removed because stored text must be logical order.
 * - Tatweel is removed for TTS; it is decoration, not a phoneme.
 * - Line breaks inside a paragraph become spaces; blank lines are preserved.
 */
export function cleanExtractedText(input: string): string {
  let text = input.replace(/\r\n?/g, "\n").normalize("NFKC");

  text = text.replace(BIDI_CONTROLS, "").replace(ZERO_WIDTH, "").replace(TATWEEL, "");

  // Join words split by a hyphen at a line end (Latin only).
  text = text.replace(/(\p{Script=Latin})-\n(\p{Script=Latin})/gu, "$1$2");

  // Normalize all non-newline whitespace, including NBSP and thin spaces.
  text = text.replace(/\u00A0/g, " ").replace(HORIZONTAL_SPACE, " ");

  // Trim each line, drop trailing spaces, and collapse 3+ blank lines to one.
  text = text
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return text;
}

/**
 * Aggressive normalization used only for search/matching/fingerprints.
 * Never display or synthesize this form.
 */
export function normalizeArabicForMatch(input: string): string {
  return input
    .normalize("NFKC")
    .replace(/[\u0622\u0623\u0625\u0671]/g, "\u0627")
    .replace(/\u0649/g, "\u064A")
    .replace(/\u0629/g, "\u0647")
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(TATWEEL, "")
    .replace(BIDI_CONTROLS, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const ARABIC_LETTER = /[\u0621-\u064A\u066E-\u06D3\u06FA-\u06FF\u0750-\u077F\u08A0-\u08FF]/u;
const LATIN_LETTER = /\p{Script=Latin}/u;

export function isArabicText(input: string): boolean {
  return ARABIC_LETTER.test(input);
}

export function isLatinText(input: string): boolean {
  return LATIN_LETTER.test(input);
}

/** Removes Arabic diacritics for display modes that request "plain" text. */
export function stripArabicDiacritics(input: string): string {
  return input.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, "");
}
