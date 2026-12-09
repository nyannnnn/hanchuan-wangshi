// Audio: music and SFX manager built on Howler (task H5). Public API; import from '../audio'.
//
//   installAudio(() => state.settings)   once at boot (installs the UI sfx handler, volumes, unlock, pause when hidden)
//   playSfx('hit_heavy')                 one-shot sound effect (battle and UI names; see SFX_IDS)
//   music('battle')                      override the music until music(null) / releaseMusic(). Story scripts use this.
//   playMusicOnce('victory_sting')       plays a one-shot track, then returns to the home track
//   setHomeMusic('hub_era2')             the track the hub plays when nothing overrides it
//
// Sounds are listed in assets/manifest.json ("audio"). Music and SFX volumes come from state.settings.
export { applyVolumes, currentMusic, installAudio, music, playLog, playMusicOnce, playSfx, releaseMusic, setHomeMusic } from './manager';
export { MUSIC_IDS, SFX_IDS, type MusicId, type SfxId } from '../types';
