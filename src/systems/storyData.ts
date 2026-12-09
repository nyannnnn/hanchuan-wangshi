// Chapter registry: data/story/chNN.json files are picked up automatically (adding a chapter needs no code).
import type { ChapterFile } from '../types';
import sample from '../../data/story/sample.json';

const files = import.meta.glob('/data/story/ch[0-9][0-9].json', { eager: true, import: 'default' }) as Record<string, ChapterFile>;

/** All real chapters, sorted by id. */
export const chapters: ChapterFile[] = Object.values(files).sort((a, b) => a.id.localeCompare(b.id));

/** The generic sample script used by `?debug=story` and the tests. Never gated, never part of the story. */
export const sampleChapter = sample as ChapterFile;

export function findChapter(id: string): ChapterFile | undefined {
  return id === sampleChapter.id ? sampleChapter : chapters.find((c) => c.id === id);
}
