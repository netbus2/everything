import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import en from '../src/i18n/en.js';
import zhCN from '../src/i18n/zh-CN.js';
import {
  LANGUAGE_IDS,
  LOCALES,
  getLocale,
  listJoin,
  resolveLocale,
  setLocale,
  systemLocale,
  t,
} from '../src/i18n/index.js';
import { DEFAULT_SETTINGS, normalizeSettings } from '../src/game/settings.js';
import { DIFFICULTIES } from '../src/engine/generator.js';
import { UNITS } from '../src/engine/grid.js';
import { TECHNIQUES } from '../src/engine/techniques.js';
import { generate } from '../src/engine/generator.js';
import { createGame, setValue } from '../src/game/state.js';
import { nextHint } from '../src/game/hints.js';

afterEach(() => {
  setLocale('en');
  vi.unstubAllGlobals();
});

describe('dictionaries', () => {
  it('ship the same keys in every locale', () => {
    expect(Object.keys(zhCN).sort()).toEqual(Object.keys(en).sort());
  });

  it('define no key twice: an object literal silently keeps only the last', () => {
    // Read the source rather than the imported object, where a duplicate has
    // already collapsed and the parity check above would never see it.
    for (const file of ['en.js', 'zh-CN.js']) {
      const source = readFileSync(new URL(`../src/i18n/${file}`, import.meta.url), 'utf8');
      const keys = [...source.matchAll(/^  '([^']+)':/gm)].map((m) => m[1]);
      const seen = new Set();
      const duplicates = keys.filter((k) => (seen.has(k) ? true : (seen.add(k), false)));
      expect(duplicates, file).toEqual([]);
    }
  });

  it('keep the same placeholders in every locale', () => {
    // A translation may repeat a placeholder; the set of names must match.
    const placeholders = (s) => [...new Set(s.match(/\{(\w+)\}/g) ?? [])].sort();
    for (const key of Object.keys(en)) {
      expect(placeholders(zhCN[key]), key).toEqual(placeholders(en[key]));
    }
  });

  it('offer every settings language as a locale or as system', () => {
    for (const id of LANGUAGE_IDS) {
      expect(id === 'system' || LOCALES[id], id).toBeTruthy();
    }
  });
});

describe('t', () => {
  it('fills placeholders', () => {
    expect(t('keypad.enter', { digit: 5, left: 3 })).toBe('Enter 5 (3 left)');
    setLocale('zh-CN');
    expect(t('keypad.enter', { digit: 5, left: 3 })).toBe('填入 5（还剩 3 个）');
  });

  it('leaves a placeholder without a value alone rather than saying undefined', () => {
    expect(t('keypad.enter', { digit: 5 })).toBe('Enter 5 ({left} left)');
  });

  it('falls back to the key itself when no dictionary has it', () => {
    expect(t('no.such.key')).toBe('no.such.key');
  });
});

describe('locale resolution', () => {
  it('honours an explicit supported choice', () => {
    expect(resolveLocale('zh-CN')).toBe('zh-CN');
    expect(resolveLocale('en')).toBe('en');
  });

  it('follows the browser for system and unknown values', () => {
    vi.stubGlobal('navigator', { languages: ['zh-CN', 'zh', 'en'], language: 'zh-CN' });
    expect(systemLocale()).toBe('zh-CN');
    expect(resolveLocale('system')).toBe('zh-CN');
    expect(resolveLocale('klingon')).toBe('zh-CN');
  });

  it('matches a base language and any Chinese variant', () => {
    vi.stubGlobal('navigator', { languages: ['fr-FR'], language: 'fr-FR' });
    expect(systemLocale()).toBe('en');
    vi.stubGlobal('navigator', { languages: ['zh-TW'], language: 'zh-TW' });
    expect(systemLocale()).toBe('zh-CN');
    vi.stubGlobal('navigator', { languages: ['en-GB'], language: 'en-GB' });
    expect(systemLocale()).toBe('en');
  });

  it('defaults to English with no navigator at all (the worker)', () => {
    vi.stubGlobal('navigator', undefined);
    expect(systemLocale()).toBe('en');
  });

  it('setLocale refuses an unknown locale', () => {
    setLocale('xx');
    expect(getLocale()).toBe('en');
  });
});

describe('settings', () => {
  it('defaults to following the system language', () => {
    expect(DEFAULT_SETTINGS.language).toBe('system');
  });

  it('keeps a known language and rejects an unknown one', () => {
    expect(normalizeSettings({ language: 'zh-CN' }).language).toBe('zh-CN');
    expect(normalizeSettings({ language: 'fr' }).language).toBe('system');
    expect(normalizeSettings({ language: 42 }).language).toBe('system');
  });
});

describe('engine strings follow the locale', () => {
  it('names difficulties, units and techniques in Chinese', () => {
    setLocale('zh-CN');
    expect(DIFFICULTIES.medium.label).toBe('中等');
    expect(DIFFICULTIES.expert.blurb).toContain('X-Wing');
    expect(UNITS[0].label).toBe('第 1 行');
    expect(UNITS[9].label).toBe('第 1 列');
    expect(UNITS[18].label).toBe('第 1 宫');
    expect(TECHNIQUES.hiddenSingle.label).toBe('摒除解');
  });

  it('writes hints in Chinese and still names the cell', () => {
    setLocale('zh-CN');
    const { puzzle, solution } = generate({ difficulty: 'easy', seed: 'i18n-tests' });
    const game = createGame({ puzzle, solution, difficulty: 'easy' });
    const hint = nextHint(game);
    expect(hint.kind).toBe('step');
    expect(hint.message).toMatch(/[\u4e00-\u9fff]/);
    expect(hint.message).toMatch(/r\dc\d/);
    expect(hint.step.label).toMatch(/[\u4e00-\u9fff]/);
  });

  it('reports a mistake in Chinese', () => {
    setLocale('zh-CN');
    const { puzzle, solution } = generate({ difficulty: 'easy', seed: 'i18n-tests' });
    const game = createGame({ puzzle, solution, difficulty: 'easy' });
    const empty = [...game.values].findIndex((v) => v === 0);
    const wrongDigit = (solution[empty] % 9) + 1;
    setValue(game, empty, wrongDigit);
    const hint = nextHint(game);
    expect(hint.kind).toBe('mistake');
    expect(hint.message).toContain('不可能是');
  });

  it('lists cells with the locale’s conjunction', () => {
    expect(listJoin(['r1c1', 'r2c2', 'r3c3'])).toBe('r1c1, r2c2 and r3c3');
    setLocale('zh-CN');
    expect(listJoin(['r1c1', 'r2c2', 'r3c3'])).toBe('r1c1、r2c2 和 r3c3');
    expect(listJoin([4])).toBe('4');
    expect(listJoin([])).toBe('');
  });
});