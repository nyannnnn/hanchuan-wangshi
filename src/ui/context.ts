// What every panel gets: the game, the shell and the few cross-screen actions.
import type { Game } from './game';
import type { Shell } from './shell';

export interface Ui {
  game: Game;
  shell: Shell;
  /** Hub building sheet (upgrade, manager). */
  openBusiness(businessId: string): void;
  /** Hub build sheet for an empty slot. */
  openBuild(): void;
  /** Turf node sheet. */
  openNode(nodeId: string): void;
  /** Redraw the active screen now. */
  refresh(): void;
  /** Hub-only juice after a purchase. */
  celebrate(businessId: string): void;
  goTab(id: 'hub' | 'brothers' | 'turf' | 'jianghu' | 'settings'): void;
}
