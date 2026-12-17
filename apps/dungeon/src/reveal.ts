import type { Corridor, DungeonState, Revealed, Room } from './types.js';
import { buildLinks, linkKey } from './geometry.js';

// What the players can see. The DM marks rooms and passages as revealed and secret
// doors as found; the player map then shows only those areas, and only the ones the
// party could actually have reached. Everything here is pure so it can be tested
// without a DOM.

const EMPTY: Revealed = { areas: [], secretsFound: [] };

export function revealedOf(state: Pick<DungeonState, 'revealed'>): Revealed {
  return state.revealed ?? EMPTY;
}

export function isSecretDoor(c: Corridor): boolean {
  return c.doorType === 'stone_secret';
}

/** Passages whose secret door the players have not found. */
export function unfoundSecrets(state: Pick<DungeonState, 'corridors' | 'revealed'>): Set<string> {
  const found = new Set(revealedOf(state).secretsFound);
  return new Set(state.corridors.filter(c => isSecretDoor(c) && !found.has(c.id)).map(c => c.id));
}

/**
 * Pairs of areas that are open to each other as far as the players can tell: the same
 * as the DM's links, except across a secret door they have not found, which is a wall.
 */
export function openLinks(state: Pick<DungeonState, 'rooms' | 'corridors' | 'revealed'>): Set<string> {
  const links = buildLinks(state.rooms, state.corridors);
  const hidden = unfoundSecrets(state);
  for (const c of state.corridors) if (hidden.has(c.id)) links.delete(linkKey(c.fromId, c.id));
  return links;
}

/** Areas the party can get to from the entrance without passing an unfound secret door. */
export function reachableAreas(state: Pick<DungeonState, 'rooms' | 'corridors' | 'revealed'>): Set<string> {
  const entrance = state.corridors.find(c => c.fromId === 'entrance');
  const seen = new Set<string>();
  if (!entrance) return seen;

  const next = new Map<string, string[]>();
  for (const pair of openLinks(state)) {
    const [a, b] = pair.split('|');
    (next.get(a) ?? next.set(a, []).get(a)!).push(b);
    (next.get(b) ?? next.set(b, []).get(b)!).push(a);
  }

  const queue = [entrance.id];
  seen.add(entrance.id);
  while (queue.length > 0) {
    const id = queue.pop()!;
    for (const n of next.get(id) ?? []) {
      if (!seen.has(n)) { seen.add(n); queue.push(n); }
    }
  }
  seen.delete('entrance'); // the way in from outside the map is not an area
  return seen;
}

export interface PlayerView {
  /** Ids of the rooms and passages that appear on the player map. */
  visible: ReadonlySet<string>;
  rooms: Room[];
  corridors: Corridor[];
  /** Passages whose secret door must be drawn as plain wall. */
  hiddenSecrets: ReadonlySet<string>;
  /** Revealed areas the party cannot reach yet because a secret door is in the way. */
  blocked: number;
}

export function playerView(state: DungeonState): PlayerView {
  const revealed = new Set(revealedOf(state).areas);
  const reachable = reachableAreas(state);
  const shown = (id: string) => revealed.has(id) && reachable.has(id);
  const rooms = state.rooms.filter(r => shown(r.id));
  const corridors = state.corridors.filter(c => shown(c.id));
  const visible = new Set([...rooms.map(r => r.id), ...corridors.map(c => c.id)]);
  const exists = new Set([...state.rooms.map(r => r.id), ...state.corridors.map(c => c.id)]);
  const blocked = [...revealed].filter(id => exists.has(id) && !reachable.has(id)).length;
  return { visible, rooms, corridors, hiddenSecrets: unfoundSecrets(state), blocked };
}

// ── Changes ─────────────────────────────────────────────────────────────────

function toggled(list: readonly string[], id: string): string[] {
  return list.includes(id) ? list.filter(x => x !== id) : [...list, id];
}

export function toggleArea(state: DungeonState, id: string): DungeonState {
  const r = revealedOf(state);
  return { ...state, revealed: { ...r, areas: toggled(r.areas, id) } };
}

export function toggleSecretFound(state: DungeonState, corridorId: string): DungeonState {
  const c = state.corridors.find(k => k.id === corridorId);
  if (!c || !isSecretDoor(c)) return state;
  const r = revealedOf(state);
  return { ...state, revealed: { ...r, secretsFound: toggled(r.secretsFound, corridorId) } };
}

/** Shows the first passage, so the players can see where they came in. */
export function revealEntrance(state: DungeonState): DungeonState {
  const entrance = state.corridors.find(c => c.fromId === 'entrance');
  if (!entrance) return state;
  const r = revealedOf(state);
  return r.areas.includes(entrance.id) ? state : { ...state, revealed: { ...r, areas: [...r.areas, entrance.id] } };
}

/** Shows every room and passage. Secret doors stay hidden until they are found. */
export function revealAll(state: DungeonState): DungeonState {
  const r = revealedOf(state);
  return { ...state, revealed: { ...r, areas: [...state.rooms.map(x => x.id), ...state.corridors.map(x => x.id)] } };
}

export function hideAll(state: DungeonState): DungeonState {
  return { ...state, revealed: { areas: [], secretsFound: [] } };
}
