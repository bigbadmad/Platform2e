// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { createInitialState, generateStart, generateAll } from '../generator.js';
import { getState, setState, subscribe } from '../state.js';
import { drawDungeon, initMap, renderMap, setRevealMode } from '../ui/map.js';
import { playerView, revealAll, revealEntrance, toggleArea, toggleSecretFound, reachableAreas, isSecretDoor } from '../reveal.js';
import { advance, opposite, rectCells } from '../geometry.js';
import type { Corridor, DungeonState } from '../types.js';

const CELL = 12; // map.ts draws one grid cell this many px wide

function full(seed: number, level = 3): DungeonState {
  return generateAll(generateStart(createInitialState({ size: 'medium', level }, seed)));
}

function playerSvg(state: DungeonState): SVGGElement {
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  drawDungeon(g, state, { player: playerView(state) });
  return g;
}

function dmSvg(state: DungeonState): SVGGElement {
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  drawDungeon(g, state, {});
  return g;
}

/** The wall path, as drawn: the last <path> with a stroke and no fill. */
function wallPath(g: SVGGElement): string {
  const walls = [...g.querySelectorAll('path')].filter(p => p.getAttribute('fill') === 'none' && p.getAttribute('stroke-width') === '2');
  return walls.map(p => p.getAttribute('d') ?? '').join('');
}

/** The wall segment along one edge of one cell, in the same notation map.ts uses. */
function edge(x: number, y: number, dir: 'north' | 'south' | 'east' | 'west'): string {
  const px = x * CELL;
  const py = y * CELL;
  switch (dir) {
    case 'north': return `M${px} ${py}h${CELL}`;
    case 'south': return `M${px} ${py + CELL}h${CELL}`;
    case 'west':  return `M${px} ${py}v${CELL}`;
    case 'east':  return `M${px + CELL} ${py}v${CELL}`;
  }
}

/** Wall segments across the face where `corridor` leaves the area it starts from. */
function entryFaceEdges(corridor: Corridor): string[] {
  const back = opposite(corridor.direction);
  return rectCells(corridor.rect)
    .filter(c => {
      const r = corridor.rect;
      switch (corridor.direction) {
        case 'north': return c.y === r.y + r.h - 1;
        case 'south': return c.y === r.y;
        case 'east':  return c.x === r.x;
        case 'west':  return c.x === r.x + r.w - 1;
      }
    })
    .map(c => {
      const inside = advance(c, back, 1);
      return edge(inside.x, inside.y, corridor.direction);
    });
}

/** A seed with a secret door whose far side is only reachable through it. */
function secretCase(): { state: DungeonState; door: Corridor } {
  for (let seed = 1; seed < 400; seed++) {
    const s = full(seed);
    const door = s.corridors.find(isSecretDoor);
    if (!door) continue;
    if (!reachableAreas(s).has(door.id)) return { state: s, door };
  }
  throw new Error('no suitable seed');
}

describe('keyboard reveal controls', () => {
  it('cycles with one tab stop and preserves focus and pressed state after each redraw', () => {
    const { state, door } = secretCase();
    document.body.innerHTML = '<svg id="dungeon-map"><g id="map-elements"></g></svg>';
    initMap();
    setState(() => state);
    const unsubscribe = subscribe(() => renderMap(getState()));
    const key = (value: string) => document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true }),
    );
    const tabStop = () => {
      const stops = document.querySelectorAll<SVGElement>('[tabindex="0"]');
      expect(stops).toHaveLength(1);
      return stops[0];
    };
    try {
      renderMap(state);
      setRevealMode(true);
      tabStop().focus();
      expect(document.activeElement?.getAttribute('aria-label')).toBe('Passage 1');
      key('ArrowLeft');
      expect(tabStop().getAttribute('aria-label')).toMatch(/^Secret door/);
      key('ArrowRight');
      expect(document.activeElement).toBe(tabStop());

      const svg = document.querySelector('svg')!;
      svg.dispatchEvent(new MouseEvent('mousedown'));
      svg.dispatchEvent(new MouseEvent('mousemove', { clientX: 20 }));
      svg.dispatchEvent(new MouseEvent('mouseup'));
      tabStop().dispatchEvent(new MouseEvent('click', { detail: 1 }));
      expect(tabStop().getAttribute('aria-pressed')).toBe('false');

      for (const label of ['Passage 1', 'Room 1', 'Secret door at passage ' + (state.corridors.indexOf(door) + 1)]) {
        const target = document.querySelector<SVGElement>(`[aria-label="${label}"]`)!;
        target.focus();
        expect(target.getAttribute('role')).toBe('button');
        expect(key('Enter')).toBe(false);
        expect(document.activeElement).toBe(tabStop());
        expect(tabStop().getAttribute('aria-label')).toBe(label);
        expect(tabStop().getAttribute('aria-pressed')).toBe('true');
        expect(key(' ')).toBe(false);
        expect(document.activeElement).toBe(tabStop());
        expect(tabStop().getAttribute('aria-pressed')).toBe('false');
      }
      setRevealMode(false);
      expect(svg.querySelector('[data-reveal]')).toBeNull();
    } finally {
      unsubscribe();
      setRevealMode(false);
      document.body.replaceChildren();
    }
  });

  it('keeps keyboard controls out of both exports', () => {
    const state = revealAll(full(1));
    for (const map of [playerSvg(state), dmSvg(state)]) {
      expect(map.querySelector('[tabindex], [aria-pressed], [data-reveal]')).toBeNull();
    }
  });
});

describe('the player map drawing', () => {
  it('draws nothing but the frame when nothing is revealed', () => {
    const g = playerSvg(full(7));
    expect(g.querySelectorAll('text').length).toBe(0);
    expect(wallPath(g)).toBe('');
  });

  it('never carries room numbers, content glyphs, ids or generation markers', () => {
    // A deep dungeon, so the rooms hold monsters, treasure and traps there is to leak.
    const s = revealAll(full(11, 6));
    const markup = new XMLSerializer().serializeToString(playerSvg(s));
    expect(markup).not.toContain('data-room-id');
    expect(markup).not.toContain('data-corridor-id');
    expect(markup).not.toContain('polygon'); // the open-passage diamonds
    expect(markup).not.toContain('#d97706');
    expect(markup).not.toContain('#7a2e1d'); // the content glyph colour
    for (const room of s.rooms) {
      for (const text of [room.monster, room.treasure, room.special, room.notes]) {
        if (text) expect(markup).not.toContain(text);
      }
    }
    // The only text a player map may hold is the entrance marker and door glyphs (S found secret, × stuck).
    for (const t of playerSvg(s).querySelectorAll('text')) expect(['E', 'S', '×']).toContain(t.textContent);
  });

  it('does not tint rooms by zone', () => {
    const g = playerSvg(revealAll(full(11, 6)));
    expect(new XMLSerializer().serializeToString(g)).not.toContain('hsl(');
  });

  it('shows the entrance marker only once the entrance is revealed', () => {
    const s = full(7);
    const marker = (st: DungeonState) => [...playerSvg(st).querySelectorAll('text')].some(t => t.textContent === 'E');
    expect(marker(s)).toBe(false);
    expect(marker(revealEntrance(s))).toBe(true);
  });

  it('draws an unfound secret door as wall, with no S, and an S once found', () => {
    const { state, door } = secretCase();
    const hasS = (st: DungeonState) => [...playerSvg(st).querySelectorAll('text')].some(t => t.textContent === 'S');

    const hidden = revealAll(state);
    expect(hasS(hidden)).toBe(false);
    for (const seg of entryFaceEdges(door)) expect(wallPath(playerSvg(hidden))).toContain(seg);

    let found = hidden;
    for (const c of state.corridors.filter(isSecretDoor)) found = toggleSecretFound(found, c.id);
    expect(hasS(found)).toBe(true);
    for (const seg of entryFaceEdges(door)) expect(wallPath(playerSvg(found))).not.toContain(seg);
  });

  it('leaves a doorway open where a revealed room has a passage that is not revealed yet', () => {
    for (let seed = 1; seed < 60; seed++) {
      const s = full(seed);
      const room = s.rooms.find(r => r.exits.some(e => e.corridorId && s.corridors.find(c => c.id === e.corridorId)?.fromId === r.id));
      if (!room) continue;
      const exit = room.exits.find(e => e.corridorId && s.corridors.find(c => c.id === e.corridorId)?.fromId === room.id)!;
      const corridor = s.corridors.find(c => c.id === exit.corridorId)!;
      if (isSecretDoor(corridor)) continue;

      const shown = toggleArea(revealEntrance(s), room.id);
      const walls = wallPath(playerSvg(shown));
      const faces = entryFaceEdges(corridor);
      expect(faces.length).toBeGreaterThan(0);
      for (const seg of faces) expect(walls).not.toContain(seg);
      return;
    }
    throw new Error('no room with a plain exit found');
  });

  it('makes no difference to the DM drawing', () => {
    const s = full(9);
    const before = new XMLSerializer().serializeToString(dmSvg(s));
    const after = new XMLSerializer().serializeToString(dmSvg(revealAll(s)));
    expect(after).toBe(before);
  });

  it('draws the DM map with room numbers and contents', () => {
    const texts = [...dmSvg(full(11, 6)).querySelectorAll('text')].map(t => t.textContent);
    expect(texts).toContain('1');
  });
});

