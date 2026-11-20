import { describe, expect, it } from "vitest";
import { cleanExtractedText, normalizeArabicForMatch } from "./normalize.js";
import { detectLanguage, languageShare } from "./language.js";
import { countWords, segmentText, splitSentences } from "./segment.js";

describe("cleanExtractedText", () => {
  it("converts Arabic presentation forms into base letters", () => {
    // U+FEFB is the isolated lam-alef ligature; NFKC maps it to U+0644 U+0627.
    const cleaned = cleanExtractedText("\uFEFB");
    expect(cleaned).toBe("\u0644\u0627");
  });

  it("removes bidi controls, zero-width characters and tatweel", () => {
    const cleaned = cleanExtractedText("مر\u200Fحب\u0640ا\u200B بك");
    expect(cleaned).toBe("مرحبا بك");
    expect(cleaned).not.toMatch(/[\u200B-\u200F\u0640]/);
  });

  it("keeps paragraph breaks but joins hyphenated line wraps", () => {
    const cleaned = cleanExtractedText("inter-\nnational\n\n\nnext   paragraph");
    expect(cleaned).toBe("international\n\nnext paragraph");
  });
});

describe("normalizeArabicForMatch", () => {
  it("unifies alef, yeh, teh marbuta and removes diacritics", () => {
    expect(normalizeArabicForMatch("أَكْتُبُ إِلَى مَدْرَسَةٍ")).toBe("اكتب الي مدرسه");
  });
});

describe("splitSentences", () => {
  it("handles English abbreviations and decimals", () => {
    const sentences = splitSentences("Dr. Smith paid 3.14 dollars. He left at 5 p.m. today!");
    expect(sentences.map((s) => s.text)).toEqual([
      "Dr. Smith paid 3.14 dollars.",
      "He left at 5 p.m. today!",
    ]);
  });

  it("handles Arabic question marks and ellipses", () => {
    const sentences = splitSentences("هل هذا صحيح؟ نعم… سأتحقق. شكرًا.");
    expect(sentences.map((s) => s.text)).toEqual(["هل هذا صحيح؟", "نعم…", "سأتحقق.", "شكرًا."]);
  });

  it("handles French guillemets and initials", () => {
    const sentences = splitSentences("M. Martin est arrivé. « Bonjour ! » a-t-il dit. J. Dupont rit.");
    expect(sentences.map((s) => s.text)).toEqual([
      "M. Martin est arrivé.",
      "« Bonjour ! » a-t-il dit.",
      "J. Dupont rit.",
    ]);
  });

  it("does not split inside a URL or email", () => {
    const sentences = splitSentences("Voir https://example.com/a.b?x=1 et ecrire a.b@example.com. Merci.");
    expect(sentences).toHaveLength(2);
    expect(sentences[0]?.text).toContain("https://example.com/a.b?x=1");
  });
});

describe("segmentText", () => {
  it("detects per-sentence language in mixed text and keeps offsets", () => {
    const text = "هذا نص عربي. This is English. Ceci est français.";
    const sentences = segmentText(text, { idPrefix: "ch1" });
    expect(sentences.map((s) => s.lang)).toEqual(["ar", "en", "fr"]);
    expect(sentences[0]?.id).toBe("ch1:s0");
    for (const sentence of sentences) {
      expect(text.slice(sentence.charStart, sentence.charEnd)).toBe(sentence.text);
    }
  });

  it("counts Arabic words without punctuation", () => {
    expect(countWords("مرحبا، بالعالم!")).toBe(2);
  });
});

describe("detectLanguage", () => {
  it("recognizes French without accents", () => {
    expect(detectLanguage("Le document est dans la bibliotheque pour vous")).toBe("fr");
  });
  it("recognizes English", () => {
    expect(detectLanguage("The document is in the library for you")).toBe("en");
  });
  it("recognizes Arabic", () => {
    expect(detectLanguage("المستند في المكتبة من أجلك")).toBe("ar");
  });
  it("computes shares", () => {
    const share = languageShare([
      { lang: "ar", wordCount: 3 },
      { lang: "en", wordCount: 1 },
    ]);
    expect(share.ar).toBe(0.75);
    expect(share.en).toBe(0.25);
  });
});
