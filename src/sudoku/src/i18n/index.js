/**
 * Tiny i18n runtime. Deliberately DOM-free: the puzzle generator runs these
 * same engine modules in a worker, where `document` does not exist. Only
 * `navigator` is touched, guarded, and only to guess the system language.
 *
 * The locale is module state, set once from the player's settings at startup
 * and again whenever they change language. Everything that shows words reads
 * them through t() at render time, so a switch re-renders rather than reloads.
 */

import en from './en.js';
import zhCN from './zh-CN.js';

export const LOCALES = { en, 'zh-CN': zhCN };

/** Choices offered in Settings, in order. 'system' follows the browser. */
export const LANGUAGE_IDS = ['system', 'en', 'zh-CN'];

/** Language names stay in their own language, whatever the interface says. */
export const LANGUAGE_NAMES = { en: 'English', 'zh-CN': '简体中文' };

/** Best supported match for the browser's languages, or English. */
export function systemLocale() {
  const langs =
    typeof navigator !== 'undefined' ? (navigator.languages ?? [navigator.language]) : [];
  for (const lang of langs) {
    if (!lang) continue;
    if (LOCALES[lang]) return lang;
    const base = String(lang).split('-')[0];
    // Any Chinese variant gets the Simplified dictionary until more ship.
    if (base === 'zh') return 'zh-CN';
    if (LOCALES[base]) return base;
  }
  return 'en';
}

/** The locale a settings value resolves to. Unknown values follow the system. */
export const resolveLocale = (pref) =>
  pref && pref !== 'system' && LOCALES[pref] ? pref : systemLocale();

let current = systemLocale();

export function setLocale(locale) {
  current = LOCALES[locale] ? locale : 'en';
}

export const getLocale = () => current;

/**
 * Translate `key`, filling {placeholders} from `vars`. A key missing from the
 * active locale falls back to English, then to the key itself, so a gap shows
 * as English rather than breaking the sentence around it.
 */
export function t(key, vars) {
  const template = LOCALES[current]?.[key] ?? en[key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name) =>
    Object.hasOwn(vars, name) ? String(vars[name]) : match,
  );
}

/** Join items the way the locale lists things: "a, b and c" / "a、b 和 c". */
export function listJoin(items) {
  if (items.length <= 1) return String(items[0] ?? '');
  return items.slice(0, -1).join(t('list.sep')) + t('list.last') + items.at(-1);
}