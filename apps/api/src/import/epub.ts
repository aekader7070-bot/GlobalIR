import { cleanExtractedText, detectLanguage } from "@gir/core";
import type { ParsedDocument } from "@gir/core";
import { XMLParser } from "fast-xml-parser";
import JSZip from "jszip";
import { parseHTML } from "linkedom";

const MAX_ENTRIES = 3000;
const MAX_TOTAL_BYTES = 60 * 1024 * 1024;

function first<T>(value: T | T[] | undefined): T | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function dirName(path: string): string {
  const index = path.lastIndexOf("/");
  return index >= 0 ? path.slice(0, index + 1) : "";
}

function resolvePath(baseDir: string, href: string): string {
  const decoded = decodeURIComponent(href.split("#")[0] ?? href);
  const combined = decoded.startsWith("/") ? decoded.slice(1) : `${baseDir}${decoded}`;
  const parts: string[] = [];
  for (const part of combined.split("/")) {
    if (part === "..") parts.pop();
    else if (part !== "." && part !== "") parts.push(part);
  }
  return parts.join("/");
}

function htmlToChapters(html: string): { title: string; text: string } {
  const { document } = parseHTML(html);
  for (const selector of ["script", "style", "nav", "svg", "noscript"]) {
    document.querySelectorAll(selector).forEach((node: Element) => node.remove());
  }
  const heading = document.querySelector("h1, h2, h3, title")?.textContent?.trim() ?? "";
  const blocks: string[] = [];
  document.querySelectorAll("h1, h2, h3, h4, p, li, blockquote, pre, td").forEach((node: Element) => {
    const text = node.textContent?.replace(/\s+/g, " ").trim() ?? "";
    if (text.length > 0) blocks.push(text);
  });
  let text = blocks.join("\n\n");
  if (text.length < 40) text = document.body?.textContent ?? "";
  return { title: heading.slice(0, 200), text: cleanExtractedText(text) };
}

export async function parseEpub(buffer: Buffer): Promise<ParsedDocument> {
  const zip = await JSZip.loadAsync(buffer);
  const entries = Object.keys(zip.files);
  if (entries.length > MAX_ENTRIES) throw new Error("EPUB has too many entries.");

  let extracted = 0;
  const read = async (path: string): Promise<string> => {
    const file = zip.file(path);
    if (!file) throw new Error(`EPUB is missing ${path}.`);
    const text = await file.async("string");
    extracted += Buffer.byteLength(text, "utf8");
    if (extracted > MAX_TOTAL_BYTES) throw new Error("EPUB expands beyond the size limit.");
    return text;
  };

  const containerXml = await read("META-INF/container.xml");
  const xml = new XMLParser({ removeNSPrefix: true, ignoreAttributes: false, attributeNamePrefix: "@_" });
  const container = xml.parse(containerXml) as {
    container?: { rootfiles?: { rootfile?: { "@_full-path"?: string } | Array<{ "@_full-path"?: string }> } };
  };
  const rootfile = first(container.container?.rootfiles?.rootfile);
  const opfPath = rootfile?.["@_full-path"];
  if (!opfPath) throw new Error("EPUB has no package document.");

  const opfXml = await read(opfPath);
  const opf = xml.parse(opfXml) as {
    package?: {
      metadata?: Record<string, unknown>;
      manifest?: { item?: Array<Record<string, unknown>> | Record<string, unknown> };
      spine?: { itemref?: Array<Record<string, unknown>> | Record<string, unknown> };
    };
  };
  const metadata = opf.package?.metadata ?? {};
  const titleValue =
    first(metadata.title as string | string[] | undefined) ??
    first(metadata["dc:title"] as string | string[] | undefined);
  const title = String(titleValue ?? "EPUB document");
  const authorRaw =
    first(metadata.creator as string | string[] | undefined) ??
    first(metadata["dc:creator"] as string | string[] | undefined);
  const author = authorRaw ? String(authorRaw) : undefined;

  const manifestItems = opf.package?.manifest?.item;
  const items = Array.isArray(manifestItems) ? manifestItems : manifestItems ? [manifestItems] : [];
  const byId = new Map<string, { href: string; mediaType: string }>();
  for (const item of items) {
    const id = String(item["@_id"] ?? "");
    const href = String(item["@_href"] ?? "");
    const mediaType = String(item["@_media-type"] ?? "");
    if (id && href) byId.set(id, { href, mediaType });
  }

  const spineRaw = opf.package?.spine?.itemref;
  const spine = Array.isArray(spineRaw) ? spineRaw : spineRaw ? [spineRaw] : [];
  const baseDir = dirName(opfPath);
  const chapters: Array<{ title: string; text: string }> = [];

  for (const ref of spine) {
    const id = String(ref["@_idref"] ?? "");
    const item = byId.get(id);
    if (!item) continue;
    if (!/xhtml|html|xml/i.test(item.mediaType) && !/\.x?html?$/i.test(item.href)) continue;
    const path = resolvePath(baseDir, item.href);
    let html: string;
    try {
      html = await read(path);
    } catch {
      continue;
    }
    const chapter = htmlToChapters(html);
    if (chapter.text.length < 20) continue;
    chapters.push({
      title: chapter.title || `Chapter ${chapters.length + 1}`,
      text: chapter.text,
    });
  }

  if (chapters.length === 0) throw new Error("EPUB contains no readable chapters.");
  const joined = chapters.map((chapter) => chapter.text).join("\n\n");
  return {
    title: String(title).slice(0, 300),
    ...(author ? { author: String(author).slice(0, 200) } : {}),
    language: detectLanguage(joined.slice(0, 5000)),
    chapters,
    sourceKind: "epub",
  };
}
