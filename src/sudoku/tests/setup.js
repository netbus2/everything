/**
 * Pin the interface language for the suite. Several tests assert the English
 * wording of hints and labels, and the host running them may have any system
 * language; the app itself resolves the locale from the browser at startup.
 */
import { setLocale } from '../src/i18n/index.js';

setLocale('en');