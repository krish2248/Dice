import './kit/arcade.css';
import './styles.css';
import { mountHubBar, initTheme } from './kit/kit';
initTheme('dice', 'neon');
mountHubBar(document.getElementById('app')!, { gameId: 'dice', title: 'Dice' });
