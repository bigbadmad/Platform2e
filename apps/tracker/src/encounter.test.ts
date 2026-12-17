// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { encodeEncounter, loadEncounter } from './encounter.ts';
import { toPublicView } from './sync/publicView.ts';
import type { Combatant } from './types.ts';

const key = 'adnd-tracker';
const player: Combatant = {
  id: 'p1', type: 'player', name: 'Bryn', action: '', isActive: true, isSurprised: false,
  currentHp: null, maxHp: null, modifiers: [], d10Roll: 5, totalInitiative: 5,
  prevInitiative: null, targetId: null, isHorsDeCombat: false, atRange: false,
};
const encounter = { phase: 'combat', roundNumber: 3, combatants: [player] };

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = '<main id="app"></main>';
  vi.resetModules();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('rejects an invalid file without replacing the screen, save or published encounter', async () => {
  const state = await import('./state.ts');
  const { renderSetup } = await import('./ui/setup.ts');
  const screen = renderSetup();
  const input = screen.querySelector<HTMLInputElement>('.import-file-input')!;
  const file = new File(['{"phase":"bogus","combatants":[]}'], 'bad.json');
  Object.defineProperty(input, 'files', { value: [file] });
  const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
  state.importState(encounter);
  const saved = localStorage.getItem(key);
  const current = state.getState();
  const view = toPublicView(current);
  const render = vi.fn();
  const publish = vi.fn();
  state.registerRenderer(render);
  state.registerPublisher(publish);
  input.dispatchEvent(new Event('change'));
  await vi.waitFor(() => expect(alert).toHaveBeenCalled());
  expect(state.getState()).toBe(current);
  expect(localStorage.getItem(key)).toBe(saved);
  expect(toPublicView(state.getState())).toEqual(view);
  expect(render).not.toHaveBeenCalled();
  expect(publish).not.toHaveBeenCalled();
});

it('migrates the same unversioned data on startup and import, then round trips version 1', async () => {
  const old = { ...encounter, combatants: [{ ...player, atRange: undefined, prevInitiative: undefined,
    modifiers: [{ id: 'h', kind: 'haste', label: 'Haste', value: -2 }] }] };
  localStorage.setItem(key, JSON.stringify(old));
  const state = await import('./state.ts');
  const loaded = state.getState();
  expect(loaded.combatants[0]).toMatchObject({ hasted: true, modifiers: [], atRange: false, prevInitiative: null });
  expect(loaded.encounterId).toBeTruthy();
  state.importState(JSON.parse(JSON.stringify(old)));
  expect(state.getState()).toEqual({ ...loaded, encounterId: expect.any(String) });
  const encoded = JSON.parse(encodeEncounter(loaded));
  expect(encoded.version).toBe(1);
  expect(loadEncounter(encoded)).toEqual(loaded);
});

it('rejects a rolled die without a total but accepts the skipped-turn sentinel', () => {
  const invalid = { phase: 'initiative', combatants: [{ ...player, totalInitiative: null }] };
  expect(() => loadEncounter(invalid)).toThrow('totalInitiative');
  const skipped = { ...player, isHorsDeCombat: true, d10Roll: null, totalInitiative: 99 };
  expect(loadEncounter({ ...encounter, combatants: [skipped] }).combatants).toEqual([skipped]);
});

it('validates manual XP only until a library monster supplies its own XP', async () => {
  const { renderSetup } = await import('./ui/setup.ts');
  const { getState } = await import('./state.ts');
  const screen = renderSetup();
  document.body.append(screen);
  const name = screen.querySelector<HTMLInputElement>('#name-monster')!;
  const xp = screen.querySelector<HTMLInputElement>('#xp-monster')!;
  const add = screen.querySelector<HTMLButtonElement>('.add-form-monster > .btn-primary')!;
  name.value = 'Custom foe';
  xp.value = '-1';
  add.click();
  expect(getState().combatants).toHaveLength(0);
  screen.querySelector<HTMLButtonElement>('.btn-library')!.click();
  document.querySelector<HTMLButtonElement>('.btn-lib-select')!.click();
  const selected = name.value;
  add.click();
  expect(getState().combatants).toMatchObject([{ name: selected, manualXP: expect.any(Number) }]);
  expect(getState().combatants[0].manualXP).toBeGreaterThanOrEqual(0);
});

it.each([
  { version: 2 }, { version: 1 }, { phase: 'loot' }, { roundNumber: -1 }, { currentSegment: 0 },
  { combatants: [null] }, { combatants: [player, player] }, { combatants: [{ ...player, d10Roll: 11 }] },
  { combatants: [{ ...player, modifiers: [{ id: 'm', kind: 'other', label: '', value: '3' }] }] },
  { segmentDone: { done: false } }, { sessionLoot: { xp: 0 } },
])('rejects invalid encounter data %j', patch => {
  expect(() => loadEncounter({ ...encounter, ...patch })).toThrow();
});

it('restores the previous valid save after corruption and persists the choice across reloads', async () => {
  const state = await import('./state.ts');
  state.importState(encounter);
  state.setState({ roundNumber: 4 });
  localStorage.setItem(key, '{broken');
  vi.resetModules();
  const { startWithRecovery } = await import('./ui/saves.ts');
  const start = vi.fn();
  startWithRecovery(document.querySelector('main')!, start);
  expect(start).not.toHaveBeenCalled();
  expect(localStorage.getItem(key)).toBe('{broken');
  expect((await import('./state.ts')).getRecovery()?.raw).toBe('{broken');
  document.querySelector<HTMLButtonElement>('.btn-primary')!.click();
  expect(start).toHaveBeenCalledOnce();
  vi.resetModules();
  const reloaded = await import('./state.ts');
  expect(reloaded.getRecovery()).toBeNull();
  expect(reloaded.getState()).toMatchObject(encounter);
});

it('keeps recovery pending across reloads and offers only reset for an invalid backup', async () => {
  const invalid = '{"phase":"bogus","combatants":[]}';
  localStorage.setItem(key, invalid);
  localStorage.setItem(key + '-backup', invalid);
  expect((await import('./state.ts')).getRecovery()).toEqual({ raw: invalid, backup: null });
  vi.resetModules();
  const state = await import('./state.ts');
  expect(state.resolveRecovery('backup')).toBe(false);
  expect(localStorage.getItem(key)).toBe(invalid);
  expect(state.resolveRecovery('reset')).toBe(true);
  vi.resetModules();
  expect((await import('./state.ts')).getRecovery()).toBeNull();
  expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({ phase: 'setup', combatants: [] });
});

it('keeps play available during blocked reads and protects the unseen save when access returns', async () => {
  const existing = JSON.stringify(encounter);
  localStorage.setItem(key, existing);
  const blocked = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => { throw new DOMException('', 'SecurityError'); });
  const state = await import('./state.ts');
  const { mountSaveWarning } = await import('./ui/saves.ts');
  mountSaveWarning(document.querySelector('main')!);
  expect(document.querySelector('aside')!.hidden).toBe(false);
  state.addCombatant(player);
  state.beginInitiativePhase();
  blocked.mockRestore();
  expect(state.lockInitiative().ok).toBe(true);
  expect(localStorage.getItem(key)).toBe(existing);
  expect(document.querySelector('aside')!.hidden).toBe(false);
});

it('exports live JSON in every phase during quota failures and clears the warning after a silent save', async () => {
  const state = await import('./state.ts');
  const { mountSaveWarning } = await import('./ui/saves.ts');
  mountSaveWarning(document.querySelector('main')!);
  state.addCombatant(player);
  const writes = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('', 'QuotaExceededError');
  });
  const blobs: Blob[] = [];
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL(blob: Blob) { blobs.push(blob); return 'blob:test'; }
    static revokeObjectURL = vi.fn();
  });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  const warning = document.querySelector('aside')!;
  state.updateCombatantSilent('p1', { action: 'Bow' });
  for (const phase of ['setup', 'initiative', 'combat', 'loot']) {
    if (phase === 'initiative') state.beginInitiativePhase();
    if (phase === 'combat') state.lockInitiative();
    if (phase === 'loot') {
      state.addCombatant({ ...player, id: 'm', type: 'monster', maxHp: 1, currentHp: 1, manualXP: 10, lairTreasure: 'A' });
      state.applyDamage('m', 2);
      const { renderLoot } = await import('./ui/loot.ts');
      renderLoot().querySelector<HTMLButtonElement>('.lair-type-wrap button')!.click();
      expect(state.getState().pendingLairLoot?.A).toBeDefined();
    }
    expect(warning.hidden).toBe(false);
    warning.querySelector('button')!.click();
    const reader = new FileReader();
    const read = new Promise(resolve => { reader.onload = resolve; });
    reader.readAsText(blobs.pop()!);
    await read;
    const exported = JSON.parse(String(reader.result));
    expect(loadEncounter(exported)).toEqual(state.getState());
    expect(exported.phase).toBe(phase);
    if (phase === 'loot') {
      state.resetEncounter();
      state.importState(structuredClone(exported));
      const { renderLoot } = await import('./ui/loot.ts');
      expect(renderLoot().querySelector('.lair-result')?.textContent).toContain('Reroll');
      expect(state.getState().pendingLairLoot).toEqual(exported.pendingLairLoot);
      exported.pendingLoot.xpBreakdown[0].subtotal = 'wrong';
      expect(() => loadEncounter(exported)).toThrow();
    }
  }
  writes.mockRestore();
  state.updateCombatantSilent('p1', { action: 'Rest' });
  expect(warning.hidden).toBe(true);
  expect(localStorage.getItem(key)).toContain('Rest');
});

it('restores lair rolls on reload, replaces rerolls and awards only the latest treasure once', async () => {
  const state = await import('./state.ts');
  const loot = await import('./data/loot.ts');
  const individual = loot.generateLoot([{ name: 'Custom foe', manualXP: 10, lairTreasure: 'A' }]);
  state.importState({ ...encounter, phase: 'loot', pendingLoot: individual });
  const roll = { ...loot.generateLoot([]), gp: 42, magicItems: ['Moonstone ring'], xp: 55, treasureXP: 55 };
  vi.spyOn(loot, 'rollLairLoot').mockReturnValueOnce({ ...roll, gp: 1 }).mockReturnValueOnce(roll);
  const screen = (await import('./ui/loot.ts')).renderLoot();
  screen.querySelector<HTMLButtonElement>('.lair-type-wrap button')!.click();
  screen.querySelector<HTMLButtonElement>('.lair-result button')!.click();
  const saved = JSON.parse(localStorage.getItem(key)!);
  expect(saved.pendingLairLoot).toEqual({ A: roll });
  expect(() => loadEncounter({ ...saved, pendingLairLoot: { B: roll } })).toThrow();
  expect(() => loadEncounter({ ...saved, pendingLairLoot: { A: { ...roll, gems: [5] } } })).toThrow();
  vi.resetModules();
  const restored = await import('./state.ts');
  const loaded = (await import('./ui/loot.ts')).renderLoot();
  expect(loaded.querySelector('.lair-result')?.textContent).toContain('Moonstone ring');
  expect(loaded.querySelector('.lair-result')?.textContent).toContain('55 xp');
  const save = loaded.querySelector<HTMLButtonElement>('.btn-loot-continue')!;
  save.click();
  save.click();
  expect(restored.getState().sessionLoot).toMatchObject({ gp: 42, magicItems: ['Moonstone ring'], xp: 65 });
  expect(restored.getState().pendingLairLoot).toBeUndefined();
});
