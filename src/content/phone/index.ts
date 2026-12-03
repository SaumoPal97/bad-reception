// Content-script entry for x.com, twitter.com and instagram.com: starts the shell in phone mode.
import { chromePlatform } from '../../platform';
import { browserPage } from '../shared/page';
import { startContentScript } from '../shared/start';

startContentScript('phone', chromePlatform(), browserPage());
