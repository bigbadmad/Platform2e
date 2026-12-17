import { describe, it, expect } from 'vitest';
import { findMonster, roomTreasure } from '@platform2e/monsters';
import { SeededRng } from '@platform2e/dice';
import { MONSTERS as SPAWN_TABLE, describeTreasure, treasureTable } from '../content.js';
import { roomTransfer } from '../ui/roomkey.js';
import { createInitialState, generateStart } from '../generator.js';

// Spawn entries the shared monster library has no stat block for yet. Add the stat block to
// packages/monsters and remove the name here, so a dungeon room can be sent to the tracker.
const NOT_IN_LIBRARY = ['Giant Ant', 'Giant Spider'];

describe('dungeon monsters and the shared monster library', () => {
  it('previews every generated monster and preserves the rolled count', () => {
    const room = generateStart(createInitialState({ size: 'medium', level: 3 }, 1)).rooms[0];
    for (const m of SPAWN_TABLE) {
      for (const [count, name] of [[1, m.name], [2, m.plural]] as const) {
        const result = roomTransfer(1, { ...room, monster: `${count} ${name}` }, 1)!;
        expect(result.transfer.count).toBe(count);
        expect(findMonster(result.transfer.monster)).toBeDefined();
        expect(result.xp).toBeGreaterThan(0);
      }
    }
  });

  it('values all dungeon treasure formats, including each gem in a group', () => {
    const rng = new SeededRng(27);
    for (const { value } of treasureTable(3)) {
      const description = describeTreasure(value, 3, rng);
      const reward = roomTreasure(description);
      expect(reward.xp).toBeGreaterThanOrEqual(0);
      if (value === 'gems') expect(reward.gems.length).toBe(Number(description[0]));
      else if (value === 'jewellery') expect(reward.jewelry).toEqual([description]);
      else if (value === 'gold') expect(reward.gp).toBe(parseInt(description));
      else if (value === 'copper_silver') expect(reward.cp).toBe(parseInt(description));
      else expect(reward.magicItems).toEqual([description]);
    }
    expect(roomTreasure('3 rubys (50 gp each)').xp).toBe(150);
  });

  it('every spawn entry has a stat block, except the known gaps', () => {
    const missing = SPAWN_TABLE.filter((m) => !findMonster(m.name)).map((m) => m.name).sort();
    expect(missing).toEqual(NOT_IN_LIBRARY);
  });
});
