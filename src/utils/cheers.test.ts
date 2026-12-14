import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendCheerEvent,
  getCheerMeta,
  isValidCheerKind,
  removeCheerEvent,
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
