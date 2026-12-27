import test from 'node:test';
import assert from 'node:assert/strict';
import { CARD_CATALOG } from './cards';
import {
  RELIC_EFFECT_ICON_MAP,
  SPELL_EFFECT_ICON_MAP,
  TALENT_EFFECT_ICON_MAP,
  getCardEffectIconMeta
} from './effectIcons';

test('every card talent, spellEffect, and relicEffect resolves to a complete universal icon entry', () => {
  for (const card of CARD_CATALOG) {
    if (card.talent) {
      assert.ok(TALENT_EFFECT_ICON_MAP[card.talent], `Missing talent icon for ${card.talent} (${card.id})`);
    }
    if (card.spellEffect) {
      assert.ok(SPELL_EFFECT_ICON_MAP[card.spellEffect], `Missing spell icon for ${card.spellEffect} (${card.id})`);
    }
    if (card.relicEffect) {
      assert.ok(RELIC_EFFECT_ICON_MAP[card.relicEffect], `Missing relic icon for ${card.relicEffect} (${card.id})`);
    }
    const meta = getCardEffectIconMeta(card);
    if (card.talent || card.spellEffect || card.relicEffect) {
      assert.ok(meta, `getCardEffectIconMeta returned null for ${card.id}`);
      assert.ok(meta.shortLabel.length > 0);
      assert.ok(meta.categoryLabel.length > 0);
      assert.ok(meta.color.length > 0);
    }
  }
});
