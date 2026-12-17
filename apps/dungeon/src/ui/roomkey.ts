import type { DungeonState, Room } from '../types.js';
import { findMonster, monsterXP, roomTreasure } from '@platform2e/monsters';
import { btn, sendToTracker, type TrackerTransfer } from '@platform2e/ui';
import { MONSTERS } from '../content.js';
import { setState } from '../state.js';
import { describeRoomLines } from '../generator.js';

/** Saved rooms contain the rolled count and a singular or plural display name. */
export function roomTransfer(seed: number, room: Room, number: number) {
  const match = /^(\d+) (.+)$/.exec(room.monster ?? '');
  if (!match) return;
  const count = Number(match[1]);
  const def = MONSTERS.find(m => m.name === match[2] || m.plural === match[2]);
  if (!def || count < 1 || count > 100) return;
  const name = def.name === 'Giant Ant' ? 'Giant Ant (Warrior)'
    : def.name === 'Giant Spider' ? 'Giant Spider (Large)' : def.name;
  const template = findMonster(name);
  if (!template) return;
  const transfer: TrackerTransfer = {
    version: 1, kind: 'room', roomId: JSON.stringify([seed, room.id, room.monster, room.treasure]),
    number, monster: name, count, treasure: room.treasure ?? '',
  };
  return { transfer, xp: monsterXP(template) * count };
}

export function renderRoomKey(state: DungeonState): void {
  const list = document.getElementById('room-key-list') as HTMLDivElement;
  list.innerHTML = '';

  if (state.rooms.length === 0) {
    const empty = document.createElement('div');
    empty.style.cssText = 'color:#999;font-size:11px;padding:4px';
    empty.textContent = 'No rooms yet.';
    list.appendChild(empty);
  }

  state.rooms.forEach((room, index) => {
    const entry = document.createElement('div');
    entry.className = 'room-key-entry' + (state.selectedRoomId === room.id ? ' highlighted' : '');
    entry.dataset.roomId = room.id;

    entry.addEventListener('click', (e) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'TEXTAREA' || tag === 'BUTTON') return;
      setState(s => ({ ...s, selectedRoomId: s.selectedRoomId === room.id ? null : room.id }));
    });

    const headerEl = document.createElement('div');
    headerEl.className = 'room-key-entry-header';
    headerEl.textContent = `Room ${index + 1}`;
    entry.appendChild(headerEl);

    for (const line of describeRoomLines(room)) {
      const bodyEl = document.createElement('div');
      bodyEl.className = 'room-key-entry-body';
      bodyEl.textContent = line;
      entry.appendChild(bodyEl);
    }

    if (room.notes) {
      const notesEl = document.createElement('div');
      notesEl.className = 'room-key-entry-notes';
      notesEl.textContent = room.notes;
      entry.appendChild(notesEl);
    }

    const editBtn = document.createElement('button');
    editBtn.className = 'small secondary';
    editBtn.style.marginTop = '4px';
    editBtn.textContent = room.notes ? 'Edit notes' : 'Add notes';
    editBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleNotesEditor(entry, room.id, room.notes);
    });
    entry.appendChild(editBtn);
    const encounter = roomTransfer(state.seed, room, index + 1);
    if (encounter) {
      const send = btn('Send to tracker', 'small', () => sendToTracker(encounter.transfer));
      send.style.marginLeft = '4px';
      send.title = `${encounter.xp} monster XP`;
      if (room.treasure) {
        try { send.title += `, ${roomTreasure(room.treasure).xp} room treasure XP`; }
        catch { send.disabled = true; send.title = 'Invalid room treasure'; }
      }
      entry.appendChild(send);
    }

    list.appendChild(entry);
  });
}

function toggleNotesEditor(entry: HTMLDivElement, roomId: string, currentNotes: string): void {
  const existing = entry.querySelector('.room-key-notes-editor') as HTMLTextAreaElement | null;
  if (existing) {
    existing.remove();
    entry.querySelector('.notes-save-btn')?.remove();
    return;
  }

  const textarea = document.createElement('textarea');
  textarea.className = 'room-key-notes-editor';
  textarea.value = currentNotes;
  textarea.placeholder = 'Add notes for this room…';
  entry.appendChild(textarea);

  const saveBtn = document.createElement('button');
  saveBtn.className = 'small notes-save-btn';
  saveBtn.style.marginTop = '4px';
  saveBtn.textContent = 'Save';
  saveBtn.addEventListener('click', () => {
    const notes = textarea.value.trim();
    setState(s => ({
      ...s,
      rooms: s.rooms.map(r => r.id === roomId ? { ...r, notes } : r),
    }));
  });
  entry.appendChild(saveBtn);
  textarea.focus();
}
