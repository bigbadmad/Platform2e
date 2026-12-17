import type { MonsterTemplate } from './types.js';

// -- XP calculation (DMG Table 31 — Experience Points for Monsters) -----------

/** Parse an HD string into a base number and whether it has a positive bonus. */
function parseHD(hd: string): { num: number; bonus: boolean } {
  const s = hd.trim().toLowerCase();
  if (s.includes('hp')) {                     // fixed HP (e.g. "45 hp")
    const m = s.match(/(\d+)/);
    return { num: Math.round((m ? parseInt(m[1], 10) : 10) / 4.5), bonus: false };
  }
  if (s.includes('/')) return { num: 0, bonus: false };     // fractional (1/2, 1/4)
  const open = s.match(/^(\d+)\+$/);                        // open-ended "11+"
  if (open) return { num: parseInt(open[1], 10), bonus: true };
  const full = s.match(/^(\d+)([+-])(\d+)$/);
  if (full) return { num: parseInt(full[1], 10), bonus: full[2] === '+' };
  const plain = parseInt(s, 10);
  return { num: isNaN(plain) ? 1 : plain, bonus: false };
}

/** 2e DMG Table 31 XP lookup. */
function xpTable(num: number, bonus: boolean): { base: number; sa: number } {
  if (num < 1)              return { base: 7,     sa: 1 };
  if (num === 1 && !bonus)  return { base: 15,    sa: 3 };
  if (num === 1)            return { base: 35,    sa: 4 };
  if (num === 2 && !bonus)  return { base: 65,    sa: 8 };
  if (num === 2)            return { base: 120,   sa: 12 };
  if (num === 3 && !bonus)  return { base: 175,   sa: 14 };
  if (num === 3)            return { base: 270,   sa: 20 };
  if (num === 4 && !bonus)  return { base: 420,   sa: 30 };
  if (num === 4)            return { base: 650,   sa: 40 };
  if (num === 5 && !bonus)  return { base: 975,   sa: 50 };
  if (num === 5)            return { base: 1400,  sa: 75 };
  if (num === 6 && !bonus)  return { base: 2000,  sa: 100 };
  if (num === 6)            return { base: 2500,  sa: 175 };
  if (num === 7 && !bonus)  return { base: 3000,  sa: 250 };
  if (num === 7)            return { base: 3500,  sa: 275 };
  if (num === 8 && !bonus)  return { base: 4000,  sa: 300 };
  if (num === 8)            return { base: 5000,  sa: 400 };
  if (num <= 9 && !bonus)   return { base: 6000,  sa: 500 };
  if (num <= 10)            return { base: 7500,  sa: 600 };
  if (num <= 12)            return { base: 9000,  sa: 700 };
  if (num <= 16)            return { base: 11000, sa: 900 };
  if (num <= 20)            return { base: 13000, sa: 1100 };
  return                          { base: 15000,  sa: 1250 };
}

/** Special abilities that each add one SA bonus. */
const SA_PATTERNS = [
  /breath weapon/i, /energy drain/i, /level drain/i, /paralys/i,
  /\bpoison\b/i, /regenerat/i, /spell.abilit/i, /spell-like/i,
  /gaze/i, /petrif/i, /swallow/i, /constrict/i, /disease/i,
  /stench/i, /fear aura/i, /charm/i, /blood drain/i, /str drain/i,
  /mind blast/i, /\bweb\b/i, /wail/i, /eye ray/i,
];

function countSA(notes?: string): number {
  if (!notes) return 0;
  return SA_PATTERNS.filter((p) => p.test(notes)).length;
}

export function monsterXP(template: MonsterTemplate): number {
  const { num, bonus } = parseHD(template.hd);
  const { base, sa } = xpTable(num, bonus);
  return base + sa * countSA(template.notes);
}

// -- Treasure XP (GP-equivalent value → XP, per AD&D 2e optional treasure rules) --

/** Extract a gp value from descriptions like "Amber (100 gp)" or "Gold ring (1,200 gp)". */
function extractGP(desc: string): number {
  const m = desc.match(/\(([\d,]+)\s*gp\)/i);
  return m ? parseInt(m[1].replace(/,/g, ''), 10) : 0;
}

/** Convert coin totals to a GP equivalent (1 gp = 1 XP baseline). */
function coinsToGP(cp: number, sp: number, ep: number, gp: number, pp: number): number {
  return Math.floor(cp / 100 + sp / 10 + ep / 2 + gp + pp * 5);
}

function parsePlus(s: string): number {
  const m = s.match(/\+(\d)/);
  return m ? parseInt(m[1], 10) : 1;
}

/**
 * Estimate a magic item's GP/XP value from its name, using 2e DMG Table 60 values.
 * These are intentionally approximate — the DM can adjust.
 */
function magicItemGP(name: string): number {
  const s = name.toLowerCase();
  // Potions
  if (s.startsWith('potion of extra-healing'))  return 400;
  if (s.startsWith('potion of healing'))         return 200;
  if (s.startsWith('potion of super-heroism'))   return 750;
  if (s.startsWith('potion'))                    return 300;
  // Scrolls
  if (s.includes('protection'))                  return 750;
  if (s.startsWith('scroll'))                    return 500;
  // Rings
  if (s.includes('three wishes') || s.includes('multiple wishes')) return 45000;
  if (s.startsWith('ring of protection'))        return parsePlus(s) * 2000 + 1000;
  if (s.startsWith('ring'))                      return 5000;
  // Rods
  if (s.startsWith('rod'))                       return 15000;
  // Staves
  if (s.includes('staff of the magi'))           return 25000;
  if (s.includes('staff of power'))              return 20000;
  if (s.startsWith('staff'))                     return 12000;
  // Wands
  if (s.startsWith('wand'))                      return 4500;
  // Swords & blades
  if (/\b(sword|blade)\b/.test(s)) {
    const plus = parsePlus(s);
    let v = plus * 2000 + 2000;
    if (s.includes('vorpal'))       v += 12000;
    if (s.includes('holy avenger')) v = 30000;
    if (s.includes('dancing'))      v += 6000;
    if (s.includes('life stealing') || s.includes('sharpness')) v += 3000;
    return v;
  }
  // Misc weapons
  if (/\b(axe|hammer|mace|dagger|spear|arrow|bolt|trident|flail|morning star)\b/.test(s)) {
    return parsePlus(s) * 1000 + 1000;
  }
  // Armour
  if (/\b(mail|armour|armor|plate)\b/.test(s)) {
    if (s.includes('etherealness')) return 10000;
    return parsePlus(s) * 2500 + 1000;
  }
  if (s.startsWith('shield'))                    return parsePlus(s) * 1000 + 500;
  // Named misc magic (high-value items)
  if (s.includes('deck of many things'))         return 25000;
  if (s.includes('sphere of annihilation'))      return 25000;
  if (s.includes('orb of dragonkind'))           return 45000;
  if (s.includes('tome of') || s.includes('manual of')) return 20000;
  if (s.includes('helm of brilliance'))          return 12500;
  if (s.includes('robe of the archmagi'))        return 22000;
  if (s.includes('ioun stone'))                  return 4000;
  if (s.includes('carpet of flying'))            return 6000;
  if (s.includes('portable hole'))               return 5000;
  if (s.includes('bag of holding'))              return 3500;
  if (s.includes('girdle of'))                   return 6000;
  if (s.includes('cloak of displacement'))       return 5000;
  if (s.includes('cube of force'))               return 6000;
  if (s.includes('gauntlets of ogre'))           return 5000;
  // Misc magic average
  return 2000;
}

/** Sum all treasure XP for a set of loot items. */
export function calculateTreasureXP(
  cp: number, sp: number, ep: number, gp: number, pp: number,
  gems: string[], jewelry: string[], magicItems: string[],
): number {
  const coinXP  = coinsToGP(cp, sp, ep, gp, pp);
  const gemXP   = gems.reduce((s, g) => s + extractGP(g), 0);
  const jewXP   = jewelry.reduce((s, j) => s + extractGP(j), 0);
  const magicXP = magicItems.reduce((s, i) => s + magicItemGP(i), 0);
  return coinXP + gemXP + jewXP + magicXP;
}

/** Read the treasure descriptions used by saved dungeon room keys. */
export function roomTreasure(description: string) {
  const gems: string[] = [], jewelry: string[] = [], magicItems: string[] = [];
  let cp = 0, sp = 0, gp = 0;
  const coins = /^(\d+) cp and (\d+) sp$/.exec(description);
  const gold = /^(\d+) gp$/.exec(description);
  const stones = /^([1-4]) (.+) \((\d+) gp each\)$/.exec(description);
  if (coins) {
    cp = Number(coins[1]);
    sp = Number(coins[2]);
  } else if (gold) gp = Number(gold[1]);
  else if (stones) {
    const name = stones[1] === '1' ? stones[2] : stones[2].replace(/s$/, '');
    for (let i = 0; i < Number(stones[1]); i++) gems.push(`${name} (${stones[3]} gp)`);
  } else if (/\(\d+ gp\)$/.test(description)) jewelry.push(description);
  else if (description) magicItems.push(description);
  const xp = calculateTreasureXP(cp, sp, 0, gp, 0, gems, jewelry, magicItems);
  if (![cp, sp, gp, xp].every(Number.isSafeInteger)) throw new Error('Invalid room treasure');
  return { cp, sp, ep: 0, gp, pp: 0, gems, jewelry, magicItems, xp };
}
