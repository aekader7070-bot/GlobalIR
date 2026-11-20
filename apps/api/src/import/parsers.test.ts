import { describe, expect, it } from "vitest";
import PDFDocument from "pdfkit";
import JSZip from "jszip";
import { parseEpub } from "./epub.js";
import { parseArticleHtml } from "./html.js";
import { parsePdf } from "./pdf.js";
import { decodeTextBuffer, parseTxt } from "./text.js";

function makePdf(text: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const document = new PDFDocument({ margin: 40 });
    const chunks: Buffer[] = [];
    document.on("data", (chunk: Buffer) => chunks.push(chunk));
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
    document.fontSize(14).text(text, 40, 40, { width: 500 });
    document.addPage();
    document.fontSize(14).text("Second page of the test document.", 40, 40, { width: 500 });
    document.end();
  });
}

async function makeEpub(): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    "META-INF/container.xml",
    `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
  );
  zip.file(
    "OEBPS/content.opf",
    `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="2.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>كتاب تجريبي</dc:title><dc:creator>كاتب</dc:creator></metadata><manifest><item id="c1" href="chapter1.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="chapter2.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>`,
  );
  zip.file(
    "OEBPS/chapter1.xhtml",
    `<html xmlns="http://www.w3.org/1999/xhtml"><head><title>الفصل الأول</title></head><body><h1>الفصل الأول</h1><p>هذا نص عربي طويل بما يكفي ليتم استخراجه من الكتاب. الجملة الثانية هنا.</p></body></html>`,
  );
  zip.file(
    "OEBPS/chapter2.xhtml",
    `<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapitre deux</title></head><body><h1>Chapitre deux</h1><p>Ceci est un texte français suffisamment long pour être conservé dans le livre.</p></body></html>`,
  );
  return zip.generateAsync({ type: "nodebuffer" });
}

describe("PDF import", () => {
  it("extracts selectable text page by page", async () => {
    const buffer = await makePdf("Hello PDF. This is selectable text.");
    const parsed = await parsePdf(buffer);
    expect(parsed.chapters.length).toBe(2);
    expect(parsed.chapters[0]?.text).toContain("Hello PDF");
    expect(parsed.chapters[1]?.text).toContain("Second page");
    expect(parsed.sourceKind).toBe("pdf");
  });
});

describe("EPUB import", () => {
  it("reads metadata and spine order, including Arabic", async () => {
    const buffer = await makeEpub();
    const parsed = await parseEpub(buffer);
    expect(parsed.title).toBe("كتاب تجريبي");
    expect(parsed.author).toBe("كاتب");
    expect(parsed.chapters).toHaveLength(2);
    expect(parsed.chapters[0]?.text).toContain("هذا نص عربي");
    expect(parsed.chapters[1]?.text).toContain("texte français");
    expect(parsed.language).toBe("ar");
  });
});

describe("article import", () => {
  it("uses readability and keeps paragraph breaks", () => {
    const paragraphs = Array.from(
      { length: 6 },
      (_, index) =>
        `<p>Paragraph ${index + 1}. This article explains a topic in enough detail for readability to accept it as the main content of the page.</p>`,
    ).join("");
    const html = `<html><head><title>Test article</title></head><body><nav>menu</nav><article><h1>Test article</h1>${paragraphs}</article></body></html>`;
    const parsed = parseArticleHtml(html, "https://example.com/a");
    expect(parsed.title).toBe("Test article");
    expect(parsed.chapters[0]?.text).toContain("Paragraph 1");
    expect(parsed.chapters[0]?.text).toContain("Paragraph 6");
    expect(parsed.chapters[0]?.text).not.toContain("menu");
  });
});

describe("TXT import", () => {
  it("decodes UTF-8 and splits markdown headings", () => {
    const parsed = parseTxt(Buffer.from("# First\n\nHello world, this is text.\n\n# Second\n\nMore text here."), "book.txt");
    expect(parsed.title).toBe("book");
    expect(parsed.chapters).toHaveLength(2);
    expect(parsed.chapters[0]?.title).toBe("First");
  });

  it("falls back to Windows-1256 for legacy Arabic text", () => {
    // "مرحبا" encoded in Windows-1256.
    const buffer = Buffer.from([0xe3, 0xd1, 0xcd, 0xc8, 0xc7, 0x20, 0xc8, 0xc7, 0xe1, 0xda, 0xc7, 0xe1, 0xe3]);
    expect(decodeTextBuffer(buffer)).toBe("مرحبا بالعالم");
  });
});
