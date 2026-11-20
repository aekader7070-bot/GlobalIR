import { cleanExtractedText, detectLanguage } from "@gir/core";
import type { ParsedDocument } from "@gir/core";
import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";

export function parseArticleHtml(html: string, sourceUrl: string): ParsedDocument {
  const { document } = parseHTML(html, { location: new URL(sourceUrl) as unknown as Location });
  const article = new Readability(document).parse();
  if (!article) throw new Error("Could not find readable article content on this page.");

  const { document: contentDocument } = parseHTML(article.content ?? "");
  const blocks: string[] = [];
  contentDocument
    .querySelectorAll("h1, h2, h3, h4, p, li, blockquote, pre")
    .forEach((node: Element) => {
      const text = node.textContent?.replace(/\s+/g, " ").trim() ?? "";
      if (text.length > 0) blocks.push(text);
    });

  let body = blocks.join("\n\n");
  if (body.length < 40) body = article.textContent ?? "";
  const text = cleanExtractedText(body);
  if (text.length < 100) throw new Error("Article text is too short to import.");

  const title = cleanExtractedText(article.title ?? "Web article").slice(0, 300);
  return {
    title,
    ...(article.byline ? { author: cleanExtractedText(article.byline).slice(0, 200) } : {}),
    language: detectLanguage(text.slice(0, 5000)),
    chapters: [{ title, text }],
    sourceKind: "url",
  };
}
