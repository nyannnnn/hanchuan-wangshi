// Asset manifest types (assets/manifest.json).

export type AssetType =
  | 'unit'
  | 'boss'
  | 'portrait_card'
  | 'portrait_story'
  | 'bg_story'
  | 'bg_battle'
  | 'building'
  | 'icon'
  | 'vfx'
  | 'ui_frame';

export type AssetStatus = 'placeholder' | 'generated' | 'cleaned' | 'final';

/** One entry of assets/manifest.json. Schema is documented in the manifest's "_schema" field. */
export interface AssetEntry {
  id: string;
  type: AssetType;
  /** Path relative to assets/, for example "units/unit_dingMen_a.png". */
  path: string;
  /** Size of ONE frame in px. */
  width: number;
  height: number;
  /** Number of frames laid out left to right in the PNG (1 = single image). */
  frames: number;
  status: AssetStatus;
  /** Key into the prompt table (story-character prompts live in the story bible, not here). */
  promptKey: string;
  /** Licence and origin of third-party art (CC0 imports). */
  license?: string;
  source?: string;
}

export interface AssetManifest {
  version: number;
  assets: AssetEntry[];
  /** Sounds and music (task H5). See AudioEntry in ./audio. */
  audio?: import('./audio').AudioEntry[];
}
