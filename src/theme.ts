import '@fontsource-variable/grenze-gotisch';
import '@fontsource-variable/alegreya';
import './kit/arcade.css';
import './styles.css';
import { initTheme, mountHubBar } from './kit/kit';

/** One look, no picker. */
export function mountTheme(target: HTMLElement): void {
  initTheme('dice', 'dungeon', ['dungeon']);
  mountHubBar(target, { gameId: 'dice', title: 'Dice', themes: [{ id: 'dungeon', label: 'Dungeon' }] });
}
