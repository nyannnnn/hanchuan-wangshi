// Credits for the settings 鸣谢 screen: fonts and audio (public/credits.json) plus third-party art (data/credits.json).
// Both are precached with the rest of the app, so they work in airplane mode.
import credits from '../../data/credits.json';
import type { CreditEntry, CreditsFile } from '../types';
import { t } from './i18n';

interface FileEntry {
  name: string;
  use?: string;
  license: string;
  source: string;
}

interface PublicCredits {
  fonts?: FileEntry[];
  audio?: FileEntry[];
}

/** Returns one display line per source. An empty list if the file cannot be read; the credits screen still works. */
export async function loadCreditLines(): Promise<string[]> {
  try {
    const res = await fetch('./credits.json');
    if (!res.ok) return [];
    const data = (await res.json()) as PublicCredits;
    const lines: string[] = [];
    for (const [heading, list] of [[t('settings.creditsFonts'), data.fonts], [t('settings.creditsAudio'), data.audio]] as const) {
      if (!list?.length) continue;
      lines.push(heading);
      for (const e of list) lines.push(t('settings.creditLine', { name: e.name, license: e.license }), `  ${e.source}`);
    }
    return lines;
  } catch {
    return [];
  }
}

export interface AuthorGroup {
  author: string;
  license: string;
  licenseUrl: string;
  entries: CreditEntry[];
}

/** Third-party art entries (data/credits.json) grouped by author and licence, authors in file order. */
export function assetCreditGroups(file: CreditsFile = credits as CreditsFile): AuthorGroup[] {
  const groups = new Map<string, AuthorGroup>();
  for (const e of file.assets) {
    const key = `${e.author}|${e.license}`;
    const g = groups.get(key) ?? { author: e.author, license: e.license, licenseUrl: e.licenseUrl ?? '', entries: [] };
    g.entries.push(e);
    groups.set(key, g);
  }
  return [...groups.values()];
}
