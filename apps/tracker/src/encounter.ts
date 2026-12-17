import { roomTreasure } from '@platform2e/monsters';
import { migrateCombatant } from './combat.ts';
import type { AppState, Combatant, SessionLoot } from './types.ts';

const VERSION = 1;

export function emptySession(): SessionLoot {
  return { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0, gems: [], jewelry: [], magicItems: [], xp: 0 };
}

export function encodeEncounter(state: AppState): string {
  return JSON.stringify({ ...state, version: VERSION });
}

function check(ok: unknown, field: string): asserts ok {
  if (!ok) throw new Error(`Invalid encounter field: ${field}.`);
}

function record(value: unknown): asserts value is Record<string, unknown> {
  check(value !== null && typeof value === 'object' && !Array.isArray(value), 'object');
}

function integer(value: unknown, min = Number.MIN_SAFE_INTEGER): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min;
}

function id(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function strings(value: unknown): boolean {
  return Array.isArray(value) && value.every(item => typeof item === 'string');
}

function combatant(value: unknown, legacy: boolean, initiative: boolean): Combatant {
  record(value);
  const defaults = legacy ? { prevInitiative: null, isHorsDeCombat: false, atRange: false, targetId: null } : {};
  const c: Record<string, unknown> = { ...defaults, ...value };
  check(id(c.id) && typeof c.name === 'string' && typeof c.action === 'string', 'combatant');
  check(c.type === 'player' || c.type === 'monster', 'combatant type');
  check(c.maxHp === null || integer(c.maxHp, 1), 'maxHp');
  check(c.currentHp === null || integer(c.currentHp), 'currentHp');
  check(c.targetId === null || id(c.targetId), 'targetId');
  check(c.d10Roll === null || (integer(c.d10Roll, 1) && c.d10Roll <= 10), 'd10Roll');
  for (const key of ['totalInitiative', 'prevInitiative']) {
    check(c[key] === null || integer(c[key], 1), key);
  }
  // A skipped turn can have a 99 sentinel without a die, but every roll needs a segment.
  check(c.d10Roll === null || c.totalInitiative !== null, 'totalInitiative');
  for (const key of ['isActive', 'isSurprised', 'isHorsDeCombat', 'atRange']) {
    check(typeof c[key] === 'boolean', key);
  }
  for (const key of ['hasted', 'slowed']) check(c[key] === undefined || typeof c[key] === 'boolean', key);
  for (const key of ['ac', 'thac0']) check(c[key] === undefined || integer(c[key]), key);
  check(c.manualXP === undefined || integer(c.manualXP, 0), 'manualXP');
  for (const key of ['attacks', 'damage', 'individualTreasure', 'lairTreasure']) {
    check(c[key] === undefined || typeof c[key] === 'string', key);
  }
  check(Array.isArray(c.modifiers), 'modifiers');
  const kinds = ['weapon_speed', 'spell_casting', 'dex_reaction', 'other'];
  if (legacy) kinds.push('haste', 'slow');
  for (const m of c.modifiers) {
    record(m);
    check(id(m.id) && typeof m.label === 'string' && integer(m.value), 'modifier');
    check(typeof m.kind === 'string' && kinds.includes(m.kind), 'modifier kind');
  }
  return migrateCombatant(c as unknown as Combatant, initiative);
}

function validateLoot(value: unknown, pending: boolean): void {
  record(value);
  for (const key of ['cp', 'sp', 'ep', 'gp', 'pp', 'xp']) check(integer(value[key], 0), key);
  for (const key of ['gems', 'jewelry', 'magicItems']) check(strings(value[key]), key);
  if (!pending) return;
  check(typeof value.encounterSummary === 'string' && strings(value.lairTypes), 'pendingLoot');
  check(integer(value.monsterXP, 0) && integer(value.treasureXP, 0), 'XP');
  check(Array.isArray(value.xpBreakdown), 'xpBreakdown');
  for (const entry of value.xpBreakdown) {
    record(entry);
    check(typeof entry.name === 'string' && integer(entry.count, 1)
      && integer(entry.xpEach, 0) && integer(entry.subtotal, 0), 'XP entry');
  }
}

/** Unversioned files predate session totals, encounter IDs and several combatant fields. */
export function loadEncounter(value: unknown): AppState {
  record(value);
  const legacy = value.version === undefined;
  if (!legacy && value.version !== VERSION) throw new Error('Unsupported encounter version.');
  const defaults = legacy ? {
    roundNumber: 1, currentSegment: 1, inSurprisePhase: false, pendingLoot: null, sessionLoot: emptySession(),
  } : {};
  const s: Record<string, unknown> = { ...defaults, ...value };
  const { phase, segmentDone } = s;
  check(phase === 'setup' || phase === 'initiative' || phase === 'combat' || phase === 'loot', 'phase');
  check(typeof s.inSurprisePhase === 'boolean', 'inSurprisePhase');
  check(integer(s.roundNumber, 0) && (s.roundNumber === 0) === s.inSurprisePhase, 'roundNumber');
  check(integer(s.currentSegment, 1), 'currentSegment');
  check(Array.isArray(s.combatants), 'combatants');
  const combatants = s.combatants.map(c => combatant(c, legacy, phase === 'initiative'));
  check(new Set(combatants.map(c => c.id)).size === combatants.length, 'duplicate combatant ID');
  validateLoot(s.sessionLoot, false);
  if (s.awardedRooms !== undefined) check(strings(s.awardedRooms), 'awardedRooms');
  if (s.room !== undefined) {
    record(s.room);
    check(id(s.room.id) && integer(s.room.number, 1) && typeof s.room.treasure === 'string'
      && strings(s.room.monsterIds), 'room');
    roomTreasure(s.room.treasure);
  }
  if (s.pendingLoot !== null) validateLoot(s.pendingLoot, true);
  check((phase === 'loot') === (s.pendingLoot !== null), 'pendingLoot');
  if (s.pendingLairLoot !== undefined) {
    record(s.pendingLairLoot);
    record(s.pendingLoot);
    const types = s.pendingLoot.lairTypes;
    for (const [type, roll] of Object.entries(s.pendingLairLoot)) {
      check(Array.isArray(types) && types.includes(type), 'lair type');
      validateLoot(roll, true);
    }
  }
  if (segmentDone !== undefined) {
    record(segmentDone);
    check(id(segmentDone.encounterId) && integer(segmentDone.round, 0) && integer(segmentDone.segment, 1)
      && strings(segmentDone.done) && strings(segmentDone.remote), 'segmentDone');
  }
  if (legacy && phase !== 'setup' && s.encounterId === undefined) s.encounterId = crypto.randomUUID();
  check((phase === 'setup' && s.encounterId === undefined) || id(s.encounterId), 'encounterId');
  delete s.version;
  return { ...s, combatants } as unknown as AppState;
}
