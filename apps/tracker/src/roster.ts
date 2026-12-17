import type { TrackerTransfer, PartyMember } from '@platform2e/ui';
import { findMonster, rollHD, monsterXP } from '@platform2e/monsters';
import type { AppState, Combatant } from './types.ts';
import { loadEncounter, emptySession } from './encounter.ts';
import { getState, importState, nextSetup } from './state.ts';

export type Party = Extract<TrackerTransfer, { kind: 'party' }>;
export interface Roster {
  combatants: Combatant[];
  room?: AppState['room'];
}

export function partyOf(combatants: Combatant[]): Party {
  const players = combatants.filter(c => c.type === 'player').map(c => ({
    name: c.name, maxHp: c.maxHp, currentHp: c.currentHp, hasted: c.hasted, slowed: c.slowed,
    modifiers: c.modifiers.map(({ kind, value, label }) => ({ kind, value, label })),
  }));
  return { version: 1, kind: 'party', players };
}

function combatant(p: PartyMember, type: Combatant['type']): Combatant {
  if (!p.name.trim() || !Array.isArray(p.modifiers)) throw new Error('Invalid roster member.');
  if ((p.maxHp === null) !== (p.currentHp === null) || (p.maxHp !== null && p.currentHp !== null && p.currentHp > p.maxHp)) {
    throw new Error('Invalid hit points.');
  }
  return {
    id: crypto.randomUUID(), name: p.name, type, maxHp: p.maxHp, currentHp: p.currentHp,
    modifiers: p.modifiers.map(({ kind, label, value }) => ({ id: crypto.randomUUID(), kind, label, value })),
    hasted: p.hasted, slowed: p.slowed, action: '', isActive: true, isSurprised: false,
    d10Roll: null, totalInitiative: null, prevInitiative: null, targetId: null, atRange: false, isHorsDeCombat: false,
  };
}

/** Validate the entire preview before touching the working encounter. Roll HP only once. */
export function previewRoster(data: TrackerTransfer): Roster {
  if (data.version !== 1) throw new Error('Unsupported roster version.');
  let combatants: Combatant[];
  let room: AppState['room'];
  if (data.kind === 'party' && Array.isArray(data.players) && data.players.length) {
    combatants = data.players.map(p => combatant(p, 'player'));
  } else if (data.kind === 'room' && Number.isSafeInteger(data.count) && data.count > 0 && data.count <= 100) {
    const template = findMonster(data.monster);
    if (!template) throw new Error('Unknown monster.');
    combatants = Array.from({ length: data.count }, (_, i) => {
      const hp = rollHD(template.hd);
      const name = data.count === 1 ? template.name : `${template.name} ${i + 1}`;
      const base = combatant({ name, currentHp: hp, maxHp: hp, modifiers: template.speed === undefined ? []
        : [{ kind: 'weapon_speed', label: 'Atk Speed', value: template.speed }] }, 'monster');
      return {
        ...base, ac: template.ac, thac0: template.thac0, attacks: template.attacks,
        damage: template.damage, manualXP: monsterXP(template),
      };
    });
    room = { id: data.roomId, number: data.number, treasure: data.treasure, monsterIds: combatants.map(c => c.id) };
  } else throw new Error('Invalid roster.');
  const checked = loadEncounter({
    version: 1, phase: 'setup', combatants, room, currentSegment: 1, roundNumber: 1,
    inSurprisePhase: false, sessionLoot: emptySession(), pendingLoot: null,
  });
  return { combatants: checked.combatants, room };
}

export type RosterChoice = 'add' | 'keep-players' | 'replace' | 'replace-players';

export function applyRoster(roster: Roster, choice: RosterChoice): void {
  const state = getState();
  const { room, combatants } = roster;
  if (room && state.awardedRooms?.includes(room.id)) throw new Error('This room was already awarded this session.');
  if (choice === 'add' || choice === 'replace-players') {
    if (state.phase !== 'setup' || (room && state.room)) throw new Error('Finish the current encounter first.');
    const retained = choice === 'add' ? state.combatants : state.combatants
      .filter(c => c.type === 'monster').map(c => ({ ...c, targetId: null }));
    importState({ ...state, room: room ?? state.room, combatants: [...retained, ...combatants] });
  } else {
    const retained = choice === 'keep-players' ? state.combatants.filter(c => c.type === 'player') : [];
    const setup = nextSetup(retained);
    importState({ ...setup, room, combatants: [...setup.combatants, ...combatants] });
  }
}

const PARTY_KEY = 'adnd-tracker-parties';
export function parties(): Map<string, Party> {
  const data = JSON.parse(localStorage.getItem(PARTY_KEY) ?? '[]');
  if (!Array.isArray(data)) throw new Error('Invalid party library.');
  return new Map(data);
}

export function storeParty(name: string, party: Party | null): void {
  const library = parties();
  if (party) {
    previewRoster(party);
    library.set(name, party);
  } else library.delete(name);
  localStorage.setItem(PARTY_KEY, JSON.stringify([...library]));
}
