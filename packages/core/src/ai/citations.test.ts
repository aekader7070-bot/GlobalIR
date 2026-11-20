import { describe, expect, it } from "vitest";
import type { Chapter } from "../types.js";
import { buildPassages, CitationError, parseSummaryResponse } from "./citations.js";

const chapter: Chapter = {
  id: "doc:ch0",
  index: 0,
  title: "Test",
  text: "",
  charCount: 0,
  wordCount: 0,
  sentences: [
    { id: "doc:ch0:s0", index: 0, text: "First sentence.", lang: "en", charStart: 0, charEnd: 15, wordCount: 2 },
    { id: "doc:ch0:s1", index: 1, text: "Second sentence.", lang: "en", charStart: 16, charEnd: 32, wordCount: 2 },
    { id: "doc:ch0:s2", index: 2, text: "Third sentence.", lang: "en", charStart: 33, charEnd: 48, wordCount: 2 },
  ],
};

describe("buildPassages", () => {
  it("groups sentences and keeps valid sentence ids", () => {
    const passages = buildPassages([chapter], { maxSentences: 2 });
    expect(passages).toHaveLength(2);
    expect(passages[0]?.sentenceIds).toEqual(["doc:ch0:s0", "doc:ch0:s1"]);
    expect(passages[1]?.sentenceIds).toEqual(["doc:ch0:s2"]);
  });
});

describe("parseSummaryResponse", () => {
  const valid = new Set(["doc:ch0:s0", "doc:ch0:s1"]);

  it("accepts a cited fact and an interpretation", () => {
    const parsed = parseSummaryResponse(
      JSON.stringify({
        overview: "Overview",
        claims: [
          { text: "A fact", kind: "fact", citationIds: ["doc:ch0:s0", "bogus"] },
          { text: "An inference", kind: "interpretation", citationIds: ["doc:ch0:s1"] },
        ],
      }),
      valid,
    );
    expect(parsed.claims[0]?.citationIds).toEqual(["doc:ch0:s0"]);
    expect(parsed.claims[1]?.kind).toBe("interpretation");
  });

  it("rejects a factual claim whose citations are all invalid", () => {
    expect(() =>
      parseSummaryResponse(
        JSON.stringify({ overview: "O", claims: [{ text: "Fact", kind: "fact", citationIds: ["nope"] }] }),
        valid,
      ),
    ).toThrow(CitationError);
  });

  it("strips a JSON code fence", () => {
    const parsed = parseSummaryResponse(
      "```json\n" + JSON.stringify({ overview: "O", claims: [{ text: "T", kind: "interpretation" }] }) + "\n```",
      valid,
    );
    expect(parsed.overview).toBe("O");
  });

  it("rejects non-JSON and empty output", () => {
    expect(() => parseSummaryResponse("hello", valid)).toThrow(CitationError);
    expect(() => parseSummaryResponse("{}", valid)).toThrow(CitationError);
  });
});
