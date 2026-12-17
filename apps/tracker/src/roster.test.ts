// @vitest-environment jsdom
import { beforeEach, expect, it } from 'vitest';
import type { TrackerTransfer } from '@platform2e/ui';
import { applyRoster, parties, partyOf, previewRoster, storeParty, type Party } from './roster.ts';
import { applyDamage, beginInitiativePhase, continueLoot, getState, importState, resetEncounter, saveAndContinueLoot } from './state.ts';
import { toPublicView } from './sync/publicView.ts';

const party: Party = { version: 1, kind: 'party', players: [{
  name: 'Brynn', maxHp: 18, currentHp: 13, hasted: true,
  modifiers: [{ kind: 'dex_reaction', value: -2, label: 'DEX' }, { kind: 'other', label: 'Shield', value: 1 }],
}] };
const room: TrackerTransfer = {
  version: 1, kind: 'room', number: 2, roomId: 'room-2', count: 2, monster: 'Skeleton', treasure: '2 rubies (50 gp each)',
};

beforeEach(() => { localStorage.clear(); resetEncounter(); });

it('round trips a named party through local storage without monsters, dice or reused IDs', () => {
  applyRoster(previewRoster(party), 'add');
  applyRoster(previewRoster(room), 'add');
  beginInitiativePhase();
  const first = getState().combatants[0];
  storeParty('Friday', partyOf(getState().combatants));
  const restored = previewRoster(parties().get('Friday')!);
  expect(restored.combatants).toHaveLength(1);
  expect(restored.combatants[0].id).not.toEqual(first.id);
  expect(partyOf(restored.combatants)).toEqual(party);
  storeParty('Friday', null);
  expect(parties().size).toBe(0);
});

it('previews without changing play, then moves to setup with the same party and rolled HP', () => {
  applyRoster(previewRoster(party), 'add');
  beginInitiativePhase();
  const before = getState();
  const preview = previewRoster(room);
  expect(getState()).toBe(before);
  expect(() => applyRoster(preview, 'add')).toThrow();
  applyRoster(preview, 'keep-players');
  expect(getState().phase).toBe('setup');
  expect(getState().combatants.slice(1)).toEqual(preview.combatants);
  expect(getState().combatants[0].id).toBe(before.combatants[0].id);
  expect(JSON.stringify(toPublicView(getState()))).not.toContain('rubies');
  applyRoster(previewRoster(party), 'replace');
  expect(getState().room).toBeUndefined();
  expect(getState().combatants).toHaveLength(1);
});

it('rejects malformed previews before changing the saved roster', () => {
  const before = getState();
  expect(() => previewRoster({ ...party, version: 2 } as unknown as Party)).toThrow();
  expect(() => previewRoster({ ...room, count: -1 })).toThrow();
  expect(() => previewRoster({ ...party, players: [{ ...party.players[0], maxHp: -1 }] })).toThrow();
  expect(getState()).toBe(before);
});

it('banks room awards once across reloads, skips and subsequent encounters', () => {
  function defeat(roomId: string) {
    const preview = previewRoster({ ...room, roomId, treasure: '100 gp' });
    applyRoster(preview, 'keep-players');
    beginInitiativePhase();
    for (const m of preview.combatants) applyDamage(m.id, m.maxHp!);
  }
  applyRoster(previewRoster(party), 'add');
  defeat('first');
  const award = getState().pendingLoot!;
  expect(award.gp).toBeGreaterThanOrEqual(100);
  saveAndContinueLoot();
  importState(JSON.parse(localStorage.getItem('adnd-tracker')!));
  expect(() => defeat('first')).toThrow(/already awarded/);
  defeat('second');
  continueLoot();
  expect(getState().sessionLoot.xp).toBe(award.xp);
  defeat('second');
  const second = getState().pendingLoot!;
  saveAndContinueLoot();
  expect(getState().sessionLoot.xp).toBe(award.xp + second.xp);
  expect(getState().sessionLoot.gp).toBe(award.gp + second.gp);
});
