import { cleanExtractedText, detectLanguage } from "@gir/core";
import type { ParsedDocument } from "@gir/core";
import { parseEpub } from "./epub.js";
import { parsePdf } from "./pdf.js";
import { decodeTextBuffer, parseTxt, titleFromFilename } from "./text.js";

export const MAX_IMPORT_BYTES = 25 * 1024 * 1024;
export const MAX_TEXT_BYTES = 5 * 1024 * 1024;

function isPdf(buffer: Buffer): boolean {
  return buffer.subarray(0, 5).toString("latin1") === "%PDF-";
}

function isZip(buffer: Buffer): boolean {
  return buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b && (buffer[2] === 0x03 || buffer[2] === 0x05);
}

function looksBinary(buffer: Buffer): boolean {
  const sample = buffer.subarray(0, 4096);
  let zeros = 0;
  for (const byte of sample) if (byte === 0) zeros += 1;
  return zeros / Math.max(1, sample.length) > 0.01;
}

export async function parseUpload(input: {
  buffer: Buffer;
  filename: string;
  mimeType?: string;
}): Promise<ParsedDocument> {
  if (input.buffer.length === 0) throw new Error("File is empty.");
  if (input.buffer.length > MAX_IMPORT_BYTES) throw new Error("File exceeds the 25 MB import limit.");

  const extension = input.filename.toLowerCase().split(".").pop() ?? "";
  if (isPdf(input.buffer) || extension === "pdf" || input.mimeType === "application/pdf") {
    const parsed = await parsePdf(input.buffer);
    return { ...parsed, title: parsed.title === "PDF document" ? titleFromFilename(input.filename) : parsed.title };
  }

  if (isZip(input.buffer) && (extension === "epub" || input.mimeType === "application/epub+zip")) {
    return parseEpub(input.buffer);
  }

  if (input.mimeType && !/^text\/|json|xml/i.test(input.mimeType) && extension !== "txt" && extension !== "md") {
    throw new Error("Unsupported file type. Use PDF, EPUB, TXT or paste text.");
  }
  if (looksBinary(input.buffer)) {
    throw new Error("Unsupported binary file. Use PDF, EPUB, TXT or paste text.");
  }
  return parseTxt(input.buffer, input.filename);
}

/** Used by tests and by the URL importer, which already has a string body. */
export function parsePlainString(text: string, title: string): ParsedDocument {
  const cleaned = cleanExtractedText(text);
  if (cleaned.length < 20) throw new Error("Text is too short to import.");
  return {
    title: cleanExtractedText(title).slice(0, 300) || "Imported text",
    language: detectLanguage(cleaned.slice(0, 5000)),
    chapters: [{ title: title || "Imported text", text: cleaned }],
    sourceKind: "txt",
  };
}

export { decodeTextBuffer };
