// Content-script entry for x.com, twitter.com and instagram.com: starts the shell in phone mode,
// then asks once for the tab to move into a phone-sized window (device-frame Requirement 13).
import { chromePlatform } from '../../platform';
import { browserPage, browserWindowFacts } from '../shared/page';
import { askForPhoneWindow } from '../shared/phone-window';
import { startContentScript } from '../shared/start';

const platform = chromePlatform();
startContentScript('phone', platform, browserPage());
void askForPhoneWindow(platform, 'phone', browserWindowFacts());
