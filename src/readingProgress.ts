export const readingProgressKey = "zhixu:reading-progress";

export interface ReadingProgress {
  noteId: string;
  title: string;
  scrollTop: number;
  scrollableHeight: number;
  percent: number;
  heading: string;
  anchorText: string;
  anchorTag: string;
  anchorOffset: number;
  anchorOrdinal: number;
  updatedAt: number;
}

export function readReadingProgress() {
  try {
    const value = JSON.parse(window.localStorage.getItem(readingProgressKey) || "null") as Partial<ReadingProgress> | null;
    if (!value?.noteId) return null;
    return {
      noteId: String(value.noteId),
      title: String(value.title || ""),
      scrollTop: Math.max(0, Number(value.scrollTop) || 0),
      scrollableHeight: Math.max(0, Number(value.scrollableHeight) || 0),
      percent: Math.max(0, Math.min(100, Number(value.percent) || 0)),
      heading: String(value.heading || ""),
      anchorText: String(value.anchorText || ""),
      anchorTag: String(value.anchorTag || ""),
      anchorOffset: Math.max(0, Number(value.anchorOffset) || 0),
      anchorOrdinal: Math.max(0, Number(value.anchorOrdinal) || 0),
      updatedAt: Number(value.updatedAt) || 0,
    } satisfies ReadingProgress;
  } catch {
    return null;
  }
}

export function writeReadingProgress(progress: ReadingProgress) {
  window.localStorage.setItem(readingProgressKey, JSON.stringify(progress));
  window.localStorage.setItem("zhixu:last-reading", progress.noteId);
}
