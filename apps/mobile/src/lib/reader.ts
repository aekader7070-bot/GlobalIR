import type { Alignment, Chapter, Sentence } from "../api";

export function formatTime(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return "0:00";
  const seconds = Math.floor(totalSeconds % 60);
  const minutes = Math.floor(totalSeconds / 60);
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function activeSentenceId(alignment: Alignment | null, currentTime: number): string | null {
  if (!alignment) return null;
  let active: string | null = null;
  for (const [id, timing] of Object.entries(alignment.sentences)) {
    if (currentTime >= timing.start && currentTime < timing.end + 0.08) {
      active = id;
      break;
    }
    if (currentTime >= timing.end) active = id;
  }
  return active;
}

export function activeWord(alignment: Alignment | null, currentTime: number): string | null {
  if (!alignment || alignment.words.length === 0) return null;
  let low = 0;
  let high = alignment.words.length - 1;
  let found: string | null = null;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    const word = alignment.words[middle];
    if (!word) break;
    if (currentTime < word.start) high = middle - 1;
    else if (currentTime > word.end) low = middle + 1;
    else {
      found = `${word.sentenceId}|${word.text}|${middle}`;
      break;
    }
  }
  return found;
}

export function sentenceStart(alignment: Alignment | null, sentenceId: string | undefined): number {
  if (!alignment || !sentenceId) return 0;
  return alignment.sentences[sentenceId]?.start ?? 0;
}

export function nearestSentenceAtTime(alignment: Alignment | null, seconds: number): string | null {
  if (!alignment) return null;
  const entries = Object.entries(alignment.sentences).sort((a, b) => a[1].start - b[1].start);
  let candidate: string | null = null;
  for (const [id, timing] of entries) {
    if (timing.start <= seconds + 0.05) candidate = id;
    else break;
  }
  return candidate;
}

export function chapterWordCount(chapter: Chapter): number {
  return chapter.sentences.reduce((sum, sentence) => sum + sentence.wordCount, 0);
}

export function languageBadge(sentence: Sentence): string {
  return sentence.lang.toUpperCase();
}

export function sentenceOverrideLabel(lang: string): string {
  if (lang === "ar") return "العربية";
  if (lang === "fr") return "Français";
  return "English";
}
