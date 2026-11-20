import type { Lang, Sentence } from "../types.js";
import { detectLanguage } from "./language.js";

export interface SegmentOptions {
  /** Stable prefix so sentence IDs survive storage and can be cited. */
  idPrefix: string;
  langOverride?: Lang;
}

const ABBREVIATIONS = new Set([
  "mr", "mrs", "ms", "dr", "prof", "sr", "jr", "st", "vs", "etc", "inc", "ltd",
  "co", "corp", "dept", "fig", "figs", "no", "vol", "pp", "p", "ch", "sec", "art",
  "al", "approx", "est", "min", "max", "cf", "ibid", "op", "cit", "ed", "eds",
  "m", "mme", "mlle", "mm", "me", "av", "bd", "tel", "tél", "cf", "env", "réf",
  "ref", "p.ex", "ex", "env", "num", "n°", "janv", "févr", "avr", "juill", "sept",
  "oct", "nov", "déc", "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep",
  "sept", "oct", "nov", "dec", "u.s", "u.k", "e.u", "a.m", "p.m", "i.e", "e.g",
]);

const TERMINATORS = new Set([".", "!", "?", "؟", "…"]);
const CLOSERS = new Set(['"', "'", "”", "’", "»", ")", "]", "}", "﴾", "﴿"]);
// These cannot open a sentence, so they may be separated from the terminator by a
// space (French typography). Ambiguous ASCII quotes are only closed when adjacent.
const SPACED_CLOSERS = new Set(["”", "’", "»", ")", "]", "}", "﴾", "﴿"]);

function isDigit(char: string | undefined): boolean {
  return char !== undefined && char >= "0" && char <= "9";
}

function isSpace(char: string | undefined): boolean {
  return char === undefined || /\s/u.test(char);
}

function tokenBefore(text: string, index: number): string {
  let start = index;
  while (start > 0 && /[\p{L}.\p{M}'’-]/u.test(text[start - 1] ?? "")) start -= 1;
  return text.slice(start, index).toLocaleLowerCase();
}

/**
 * Sentence segmentation for Arabic, French, English and mixed text.
 *
 * It is deliberately conservative: it protects decimals, common abbreviations and
 * ellipses, and only splits when whitespace or end-of-text follows the terminator.
 * Highlight sync depends on these boundaries, so a missed split is better than a
 * false one that cuts a word in half.
 */
export function splitSentences(text: string): Array<{ text: string; start: number; end: number }> {
  const result: Array<{ text: string; start: number; end: number }> = [];
  let start = 0;
  let index = 0;

  const push = (end: number): void => {
    const raw = text.slice(start, end);
    const trimmed = raw.trim();
    if (trimmed.length === 0) {
      start = end;
      return;
    }
    const leading = raw.length - raw.trimStart().length;
    const trailing = raw.length - raw.trimEnd().length;
    result.push({ text: trimmed, start: start + leading, end: end - trailing });
    start = end;
  };

  while (index < text.length) {
    const char = text[index] ?? "";
    if (!TERMINATORS.has(char)) {
      index += 1;
      continue;
    }

    // Consume a run of terminators ("?!", "...", "؟!").
    let runEnd = index + 1;
    while (runEnd < text.length && TERMINATORS.has(text[runEnd] ?? "")) runEnd += 1;

    if (char === "." && runEnd === index + 1) {
      const next = text[index + 1];
      const previous = text[index - 1];
      if (isDigit(previous) && isDigit(next)) {
        index += 1;
        continue;
      }
      const token = tokenBefore(text, index);
      if (token.length === 0) {
        index += 1;
        continue;
      }
      if (ABBREVIATIONS.has(token) || ABBREVIATIONS.has(token.replace(/\./g, ""))) {
        index += 1;
        continue;
      }
      // Initials: "J. Smith", "A. Martin". A one-letter token is never a sentence.
      if (token.length === 1) {
        index += 1;
        continue;
      }
    }

    // Include closing quotes/brackets in the sentence, including French style
    // spacing such as "Bonjour ! »".
    let end = runEnd;
    while (end < text.length && CLOSERS.has(text[end] ?? "")) end += 1;

    let probe = end;
    while (probe < text.length && isSpace(text[probe])) probe += 1;
    let spacedCloser = false;
    while (probe < text.length && SPACED_CLOSERS.has(text[probe] ?? "")) {
      spacedCloser = true;
      probe += 1;
      while (probe < text.length && isSpace(text[probe])) probe += 1;
    }
    if (spacedCloser) end = probe;

    const boundary = isSpace(text[runEnd]) || spacedCloser;
    if (!boundary) {
      index = Math.max(end, index + 1);
      continue;
    }

    // A lowercase continuation is usually mid-sentence dialogue or a URL, not a new
    // sentence. This matters for French: « Bonjour ! » a-t-il dit.
    const nextChar = text[end];
    if (nextChar !== undefined && /\p{Ll}/u.test(nextChar)) {
      index = Math.max(end, index + 1);
      continue;
    }

    push(end);
    index = end;
  }

  if (start < text.length) push(text.length);

  // Merge fragments too small to be a sentence on their own.
  const merged: Array<{ text: string; start: number; end: number }> = [];
  for (const sentence of result) {
    const previous = merged[merged.length - 1];
    if (previous && sentence.text.length < 3) {
      previous.text = text.slice(previous.start, sentence.end).trim();
      previous.end = sentence.end;
    } else {
      merged.push({ ...sentence });
    }
  }
  return merged;
}

export function countWords(text: string): number {
  const matches = text.match(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu);
  return matches ? matches.length : 0;
}

export function segmentText(text: string, options: SegmentOptions): Sentence[] {
  const parts = splitSentences(text);
  return parts.map((part, index) => {
    const lang = options.langOverride ?? detectLanguage(part.text);
    return {
      id: `${options.idPrefix}:s${index}`,
      index,
      text: part.text,
      lang,
      charStart: part.start,
      charEnd: part.end,
      wordCount: countWords(part.text),
      ...(options.langOverride ? { langOverride: true } : {}),
    };
  });
}

/** Splits plain text into chapters on Markdown-ish headings or blank-line blocks. */
export function splitPlainTextChapters(text: string): Array<{ title: string; text: string }> {
  const lines = text.split("\n");
  const chapters: Array<{ title: string; text: string }> = [];
  let title = "";
  let buffer: string[] = [];

  const flush = (): void => {
    const body = buffer.join("\n").trim();
    if (body.length > 0) {
      chapters.push({ title: title || `Chapter ${chapters.length + 1}`, text: body });
    }
    buffer = [];
  };

  for (const line of lines) {
    const heading = /^\s{0,3}(?:#{1,3}\s+(.+)|(.{1,80}))\s*$/.exec(line);
    const isMarkdownHeading = /^\s{0,3}#{1,3}\s+/.test(line);
    if (isMarkdownHeading && heading?.[1]) {
      flush();
      title = heading[1].trim();
      continue;
    }
    buffer.push(line);
  }
  flush();

  if (chapters.length === 0) {
    return [{ title: "Document", text: text.trim() }];
  }
  return chapters;
}
