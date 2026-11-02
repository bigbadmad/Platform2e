import { describe, it, expect } from 'vitest';
import { createInitialState, generateStart, generateAll } from '../generator.js';
import {
  playerView,
  reachableAreas,
  toggleArea,
  toggleSecretFound,
  revealAll,
  revealEntrance,
  hideAll,
  revealedOf,
  isSecretDoor,
} from '../reveal.js';
import { validateState } from '../validate.js';
import type { DungeonState } from '../types.js';

function full(seed: number): DungeonState {
  return generateAll(generateStart(createInitialState({ size: 'medium', level: 3 }, seed)));
}

/** A finished dungeon with a secret door that has something behind it that only it leads to. */
function withSecretBehindDoor(): DungeonState {
  for (let seed = 1; seed < 400; seed++) {
    const s = full(seed);
    if (!s.corridors.some(isSecretDoor)) continue;
    if (reachableAreas(s).size < s.rooms.length + s.corridors.length) return s;
  }
  throw new Error('no seed with a secret door that gates part of the map');
}

const everyId = (s: DungeonState) => [...s.rooms.map(r => r.id), ...s.corridors.map(c => c.id)];

describe('reveal state', () => {
  it('starts with nothing revealed, so the player map is empty', () => {
    const s = full(3);
    expect(revealedOf(s)).toEqual({ areas: [], secretsFound: [] });
    expect(playerView(s).visible.size).toBe(0);
  });

  it('toggles an area on and off without touching the original state', () => {
    const s = full(3);
    const id = s.rooms[0].id;
    const on = toggleArea(s, id);
    expect(revealedOf(on).areas).toEqual([id]);
    expect(s.revealed).toBeUndefined();
    expect(revealedOf(toggleArea(on, id)).areas).toEqual([]);
  });

  it('shows the entrance passage', () => {
    const s = revealEntrance(full(3));
    const entrance = s.corridors.find(c => c.fromId === 'entrance')!;
    expect([...playerView(s).visible]).toEqual([entrance.id]);
    expect(revealEntrance(s)).toBe(s);
  });

  it('hides everything again, including found secrets', () => {
    const s = withSecretBehindDoor();
    const secret = s.corridors.find(isSecretDoor)!;
    const shown = toggleSecretFound(revealAll(s), secret.id);
    const cleared = hideAll(shown);
    expect(playerView(cleared).visible.size).toBe(0);
    expect(revealedOf(cleared).secretsFound).toEqual([]);
  });

  it('only lets a found flag be set on a real secret door', () => {
    const s = full(3);
    const plain = s.corridors.find(c => !isSecretDoor(c))!;
    expect(toggleSecretFound(s, plain.id)).toBe(s);
    expect(toggleSecretFound(s, 'nonsense')).toBe(s);
  });

  it('ignores ids that are not in the dungeon', () => {
    const s = toggleArea(full(3), 'room_999');
    expect(playerView(s).visible.size).toBe(0);
  });
});

describe('secret doors and the player view', () => {
  it('keeps everything behind an unfound secret door off the map, even when revealed', () => {
    const s = revealAll(withSecretBehindDoor());
    const view = playerView(s);
    const reachable = reachableAreas(s);
    expect(view.visible.size).toBe(reachable.size);
    expect(view.visible.size).toBeLessThan(everyId(s).length);
    expect(view.blocked).toBe(everyId(s).length - reachable.size);
    for (const id of everyId(s)) expect(view.visible.has(id)).toBe(reachable.has(id));
  });

  it('brings that part of the map in once the door is found', () => {
    const s = withSecretBehindDoor();
    let shown = revealAll(s);
    for (const c of s.corridors.filter(isSecretDoor)) shown = toggleSecretFound(shown, c.id);
    const view = playerView(shown);
    expect(view.visible.size).toBe(everyId(s).length);
    expect(view.blocked).toBe(0);
    expect(view.hiddenSecrets.size).toBe(0);
  });

  it('puts the door back to hidden if the DM unmarks it', () => {
    const s = withSecretBehindDoor();
    const door = s.corridors.find(isSecretDoor)!;
    const found = toggleSecretFound(revealAll(s), door.id);
    const unmarked = toggleSecretFound(found, door.id);
    expect(playerView(unmarked).hiddenSecrets.has(door.id)).toBe(true);
  });

  it('keeps areas visible only when they were revealed', () => {
    const s = full(5);
    const room = s.rooms[0];
    const view = playerView(toggleArea(revealEntrance(s), room.id));
    expect(view.visible.has(room.id)).toBe(true);
    expect(view.visible.size).toBeLessThanOrEqual(2);
  });
});

describe('saved reveal state', () => {
  it('is accepted when valid and when absent', () => {
    const s = revealAll(full(4));
    expect(validateState(JSON.parse(JSON.stringify(s)))).toBeNull();
    expect(validateState(JSON.parse(JSON.stringify(full(4))))).toBeNull();
  });

  it('is rejected when malformed', () => {
    const bad = (revealed: unknown) => validateState({ ...JSON.parse(JSON.stringify(full(4))), revealed });
    expect(bad('yes')).toMatch(/revealed/);
    expect(bad({ areas: 'room_1', secretsFound: [] })).toMatch(/revealed/);
    expect(bad({ areas: [], secretsFound: [3] })).toMatch(/revealed/);
    expect(bad({ areas: [] })).toMatch(/revealed/);
  });
});
