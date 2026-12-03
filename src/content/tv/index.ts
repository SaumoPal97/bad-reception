// Content-script entry for YouTube: starts the shell in TV mode.
import { chromePlatform } from '../../platform';
import { browserPage } from '../shared/page';
import { startContentScript } from '../shared/start';

startContentScript('tv', chromePlatform(), browserPage());
