import { cleanExtractedText, detectLanguage, splitPlainTextChapters } from "@gir/core";
import type { ParsedDocument } from "@gir/core";

/** Decodes legacy Arabic (Windows-1256) and Latin-1 files when UTF-8 is invalid. */
export function decodeTextBuffer(buffer: Buffer): string {
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(3));
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    try {
      return new TextDecoder("windows-1256").decode(buffer);
    } catch {
      return new TextDecoder("latin1").decode(buffer);
    }
  }
}

export function titleFromFilename(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? filename;
  return base.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() || "Document";
}

export function parseTxt(buffer: Buffer, filename: string): ParsedDocument {
  const decoded = decodeTextBuffer(buffer);
  if (decoded.includes("\u0000")) {
    throw new Error("File does not look like text.");
  }
  const text = cleanExtractedText(decoded);
  if (text.length < 20) throw new Error("Text is too short to import.");
  const chapters = splitPlainTextChapters(text).map((chapter) => ({
    title: cleanExtractedText(chapter.title).slice(0, 200) || "Document",
    text: cleanExtractedText(chapter.text),
  }));
  return {
    title: titleFromFilename(filename),
    language: detectLanguage(text.slice(0, 5000)),
    chapters,
    sourceKind: "txt",
  };
}

export function parsePastedText(text: string): ParsedDocument {
  const cleaned = cleanExtractedText(text);
  if (cleaned.length < 20) throw new Error("Text is too short to import.");
  return {
    title: cleaned.split("\n")[0]?.slice(0, 80) || "Pasted text",
    language: detectLanguage(cleaned.slice(0, 5000)),
    chapters: splitPlainTextChapters(cleaned).map((chapter) => ({
      title: chapter.title.slice(0, 200) || "Text",
      text: cleanExtractedText(chapter.text),
    })),
    sourceKind: "paste",
  };
}
