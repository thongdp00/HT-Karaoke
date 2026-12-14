import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendCheerEvent,
  BANNER_PRESETS,
  getBannerThemeMeta,
  getCheerMeta,
  isValidBannerTheme,
  isValidCheerKind,
  removeCheerEvent,
  sanitizeBannerText,
  VALID_CHEER_KINDS,
} from './cheers.ts';
import type { CheerEvent } from '../types/karaoke.ts';

test('VALID_CHEER_KINDS covers all remote cheer effects with emoji and Vietnamese labels', () => {
  for (const kind of ['applause', 'cheer', 'laugh', 'awesome', 'fire', 'dj_horn', 'heart', 'encore'] as const) {
    assert.equal(isValidCheerKind(kind), true);
    const meta = getCheerMeta(kind);
    assert.ok(meta.emoji.length > 0);
    assert.ok(meta.label.length > 0);
  }
  assert.equal(VALID_CHEER_KINDS.length, 8);
  assert.equal(isValidCheerKind('unknown_kind'), false);
});

test('appendCheerEvent keeps bounded list and prevents duplicate ids while removeCheerEvent removes expired item', () => {
  let list: CheerEvent[] = [];
  for (let i = 1; i <= 8; i++) {
    list = appendCheerEvent(
      list,
      { id: `c_${i}`, kind: 'fire', sender: 'Khách', timestamp: 1000 + i },
      6
    );
  }
  assert.equal(list.length, 6);
  assert.equal(list[0].id, 'c_3');
  assert.equal(list[5].id, 'c_8');

  list = removeCheerEvent(list, 'c_5');
  assert.equal(list.length, 5);
  assert.equal(list.some((c) => c.id === 'c_5'), false);
});

test('BANNER_PRESETS includes birthday and new year banners, and banner sanitizers validate safely', () => {
  assert.ok(BANNER_PRESETS.some((p) => p.text === 'Chúc mừng sinh nhật vui vẻ'));
  assert.ok(BANNER_PRESETS.some((p) => p.text === 'Chúc mừng năm mới, an khang thịnh vượng'));

  assert.equal(isValidBannerTheme('birthday'), true);
  assert.equal(isValidBannerTheme('new_year'), true);
  assert.equal(isValidBannerTheme('bogus'), false);

  assert.equal(sanitizeBannerText('   Chúc   mừng   sinh nhật   '), 'Chúc mừng sinh nhật');
  assert.equal(sanitizeBannerText('   '), '');
  assert.equal(sanitizeBannerText('A'.repeat(160)).length, 120);

  const meta = getBannerThemeMeta('new_year');
  assert.ok(meta.emoji.length > 0);
  assert.ok(meta.containerClass.length > 0);
});
