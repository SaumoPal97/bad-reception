import { chromePlatform } from '../platform';
import { startWorker } from './worker';

startWorker(chromePlatform());
