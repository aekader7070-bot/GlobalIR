import { cleanExtractedText, detectLanguage } from "@gir/core";
import type { ParsedDocument } from "@gir/core";

interface PdfTextItem {
  str: string;
  transform: number[];
  width: number;
  height: number;
  hasEOL: boolean;
}

interface PdfTextContent {
  items: Array<PdfTextItem | { type: string }>;
}

function isTextItem(item: PdfTextItem | { type: string }): item is PdfTextItem {
  return typeof (item as PdfTextItem).str === "string";
}

const ARABIC = /[\u0600-\u06FF\u0750-\u077F]/u;

function joinLine(items: PdfTextItem[]): string {
  if (items.length === 0) return "";
  const arabicCount = items.reduce(
    (sum, item) => sum + (item.str.match(/[\u0600-\u06FF\u0750-\u077F]/gu)?.length ?? 0),
    0,
  );
  const letterCount = items.reduce((sum, item) => sum + (item.str.match(/\p{L}/gu)?.length ?? 0), 0);
  const isArabicLine = letterCount > 0 && arabicCount / letterCount > 0.2;

  // pdf.js preserves content-stream order, which is usually logical order for Arabic.
  // Latin lines are more reliably reconstructed left-to-right from coordinates.
  const ordered = isArabicLine
    ? items
    : [...items].sort((a, b) => (a.transform[4] ?? 0) - (b.transform[4] ?? 0));

  let line = "";
  let previous: PdfTextItem | undefined;
  for (const item of ordered) {
    const text = item.str;
    if (text.length === 0) continue;
    if (previous) {
      const prevEnd = (previous.transform[4] ?? 0) + previous.width;
      const gap = (item.transform[4] ?? 0) - prevEnd;
      const size = Math.max(1, Math.abs(item.height || previous.height || 10));
      const endsSpace = /\s$/u.test(previous.str);
      const startsSpace = /^\s/u.test(text);
      const bothArabic = ARABIC.test(previous.str.slice(-1)) && ARABIC.test(text.slice(0, 1));
      const needsSpace =
        !endsSpace &&
        !startsSpace &&
        (gap > (bothArabic ? 1.2 : 0.22) * size || previous.hasEOL === false && gap > 0.8 * size);
      if (needsSpace) line += " ";
    }
    line += text;
    previous = item;
  }

  return line
    .replace(/\s+/gu, " ")
    .replace(/\s+([،؛؟.,!])/gu, "$1")
    .trim();
}

export async function parsePdf(buffer: Buffer): Promise<ParsedDocument> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    disableFontFace: true,
    useWorkerFetch: false,
  });
  const pdf = await loadingTask.promise;
  if (pdf.numPages > 1500) throw new Error("PDF has too many pages.");

  const pages: string[] = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = (await page.getTextContent()) as PdfTextContent;
    const items = content.items.filter(isTextItem);
    const lines: string[] = [];
    let current: PdfTextItem[] = [];
    let lastY: number | null = null;

    for (const item of items) {
      const y = item.transform[5] ?? 0;
      if (lastY !== null && Math.abs(y - lastY) > 2.5) {
        lines.push(joinLine(current));
        current = [];
      }
      current.push(item);
      lastY = y;
    }
    if (current.length > 0) lines.push(joinLine(current));

    const pageText = cleanExtractedText(lines.filter(Boolean).join("\n"));
    if (pageText) pages.push(pageText);
    page.cleanup();
  }

  pdf.cleanup();
  if (pages.length === 0) throw new Error("No selectable text found in PDF. Scanned PDFs need OCR, which is not supported yet.");

  const joined = pages.join("\n\n");
  return {
    title: "PDF document",
    language: detectLanguage(joined.slice(0, 5000)),
    chapters: pages.map((text, index) => ({ title: `Page ${index + 1}`, text })),
    sourceKind: "pdf",
  };
}
