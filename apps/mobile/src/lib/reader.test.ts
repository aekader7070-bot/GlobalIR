import { describe, expect, it } from "vitest";
import { activeSentenceId, activeWord, formatTime, nearestSentenceAtTime, sentenceStart } from "./reader";
import type { Alignment } from "../api";

const alignment: Alignment = {
  version: 1,
  mode: "word",
  sentences: {
    a: { start: 0, end: 2 },
    b: { start: 2, end: 4.5 },
    c: { start: 4.5, end: 7 },
  },
  words: [
    { sentenceId: "a", text: "one", start: 0, end: 0.5 },
    { sentenceId: "a", text: "two", start: 0.5, end: 1 },
    { sentenceId: "b", text: "three", start: 2.1, end: 2.6 },
  ],
};

describe("reader timing", () => {
  it("formats time", () => {
    expect(formatTime(0)).toBe("0:00");
    expect(formatTime(65.9)).toBe("1:05");
    expect(formatTime(Number.NaN)).toBe("0:00");
  });

  it("finds the active sentence and word", () => {
    expect(activeSentenceId(alignment, 0.2)).toBe("a");
    expect(activeSentenceId(alignment, 2.2)).toBe("b");
    expect(activeSentenceId(alignment, 6.9)).toBe("c");
    expect(activeWord(alignment, 0.7)).toContain("two");
    expect(activeWord(alignment, 1.4)).toBeNull();
  });

  it("seeks and finds the nearest sentence", () => {
    expect(sentenceStart(alignment, "b")).toBe(2);
    expect(nearestSentenceAtTime(alignment, 4.8)).toBe("c");
    expect(nearestSentenceAtTime(alignment, 0)).toBe("a");
  });
});
