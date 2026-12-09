// Loads public/credits.json (fonts and audio sources with licences) for the settings credits screen.
// The file is precached with the rest of the app, so it works in airplane mode.
import { t } from './i18n';

interface CreditEntry {
  name: string;
  use?: string;
  license: string;
  source: string;
}

interface CreditsFile {
  fonts?: CreditEntry[];
  audio?: CreditEntry[];
}

/** Returns one display line per source. An empty list if the file cannot be read; the credits screen still works. */
export async function loadCreditLines(): Promise<string[]> {
  try {
    const res = await fetch('./credits.json');
    if (!res.ok) return [];
    const data = (await res.json()) as CreditsFile;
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
