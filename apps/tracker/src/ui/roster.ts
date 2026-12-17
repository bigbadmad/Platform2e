import { receiveTrackerTransfers, type TrackerTransfer } from '@platform2e/ui';
import { applyRoster, parties, partyOf, previewRoster, storeParty, type RosterChoice } from '../roster.ts';
import { getState } from '../state.ts';
import { btn, el, fmtSign } from './components.ts';
import { exportEncounter } from './saves.ts';

export function listenForRosters(): void {
  receiveTrackerTransfers((raw, done) => {
    try { showPreview(JSON.parse(raw), done); }
    catch { done(); alert('Could not read this roster. Your encounter is unchanged.'); }
  });
}

function showPreview(data: TrackerTransfer, done: () => void): void {
  const roster = previewRoster(data);
  const { room, combatants } = roster;
  const current = getState();
  const players = current.combatants.filter(c => c.type === 'player').length;
  const active = current.phase !== 'setup';
  const dialog = el('dialog', { cls: 'roster-preview', attrs: { 'aria-labelledby': 'roster-title' } });
  dialog.append(el('h2', { text: room ? `Room ${room.number} · Encounter preview` : 'Party preview', attrs: { id: 'roster-title' } }));
  const list = el('ul');
  for (const c of combatants) {
    const stats = [c.name];
    if (c.maxHp !== null) stats.push(`HP ${c.currentHp}/${c.maxHp}`);
    if (c.ac !== undefined) stats.push(`AC ${c.ac}`);
    stats.push(...c.modifiers.map(m => `${m.label || m.kind} ${fmtSign(m.value)}`));
    if (c.hasted) stats.push('Hasted');
    if (c.slowed) stats.push('Slowed');
    if (c.manualXP !== undefined) stats.push(`${c.manualXP} XP`);
    list.append(el('li', { text: stats.join(' · ') }));
  }
  dialog.append(list);
  if (room?.treasure) dialog.append(el('p', { text: `Room treasure · ${room.treasure}` }));
  const actions = el('div', { cls: 'setup-toolbar' });
  actions.append(btn('Cancel', 'btn btn-secondary', () => dialog.close()));
  function offer(text: string, choice: RosterChoice) {
    actions.append(btn(text, 'btn btn-primary', () => {
      if (getState() !== current) {
        alert('The encounter changed. Review the latest state before continuing.');
        dialog.close();
        return;
      }
      applyRoster(roster, choice);
      dialog.close();
    }));
  }
  if (room && current.awardedRooms?.includes(room.id)) {
    dialog.append(el('p', { text: 'This room has already been awarded this session.' }));
  } else {
    if (active || current.combatants.length) {
      dialog.append(el('p', { text: `Current ${current.phase} · ${players} player${players === 1 ? '' : 's'}, ${current.combatants.length - players} monsters. Session totals will be kept.` }));
      if (active) dialog.append(el('p', { text: 'Returning to setup ends this encounter and discards unsaved loot and turn progress.' }));
      actions.append(btn('Export current', 'btn btn-secondary', exportEncounter));
    }
    if (!active && !(room && current.room)) offer('Add to setup', 'add');
    if (players && (active || (room && current.combatants.length > players))) {
      offer(room ? 'Keep players, replace monsters' : 'Keep players and add to party', 'keep-players');
    }
    if (!room && !active && players) offer('Replace players', 'replace-players');
    if (active || (room && current.combatants.length)) offer('Replace encounter', 'replace');
  }
  dialog.append(actions);
  dialog.addEventListener('close', () => { dialog.remove(); done(); }, { once: true });
  document.body.append(dialog);
  dialog.showModal();
}

export function partyPanel(): HTMLElement {
  const panel = el('details', { cls: 'party-panel' });
  panel.append(el('summary', { text: 'Saved parties' }));
  const controls = el('div', { cls: 'setup-toolbar' });
  const name = el('input', { attrs: { placeholder: 'Party name', 'aria-label': 'Party name', maxlength: '80' } });
  const saved = el('select', { attrs: { 'aria-label': 'Saved party' } });
  const message = el('p', { attrs: { role: 'status' } });
  function refresh() {
    saved.replaceChildren();
    for (const [key, party] of parties()) {
      saved.append(el('option', { text: `${key} (${party.players.length})`, attrs: { value: key } }));
    }
    saved.disabled = !saved.options.length;
    load.disabled = remove.disabled = saved.disabled;
  }
  const load = btn('Preview party', 'btn btn-secondary', () => {
    try { showPreview(parties().get(saved.value)!, () => {}); }
    catch { message.textContent = 'Could not read this party.'; }
  });
  const remove = btn('Delete', 'btn btn-ghost', () => {
    if (!confirm(`Delete the saved party “${saved.value}”?`)) return;
    try { storeParty(saved.value, null); refresh(); message.textContent = 'Party deleted.'; }
    catch { message.textContent = 'Could not delete this party.'; }
  });
  const save = btn('Save players', 'btn btn-secondary', () => {
    const key = name.value.trim();
    const party = partyOf(getState().combatants);
    if (!key || !party.players.length) {
      message.textContent = 'Enter a party name and add at least one player.';
      return;
    }
    try {
      if (parties().has(key) && !confirm(`Replace the saved party “${key}”?`)) return;
      storeParty(key, party);
      refresh();
      saved.value = key;
      message.textContent = 'Party saved in this browser.';
    } catch { message.textContent = 'Could not save this party. Check browser storage.'; }
  });
  controls.append(name, save, saved, load, remove);
  panel.append(controls, message);
  panel.addEventListener('toggle', () => {
    if (panel.open) {
      try { refresh(); } catch { message.textContent = 'Saved parties are unavailable.'; }
    }
  });
  return panel;
}
