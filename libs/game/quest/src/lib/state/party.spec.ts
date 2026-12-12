import { ClassId, totalXpForLevel } from '@jouster/game/engine';
import { MAPS, mapHasEncounters } from '../data/maps';
import { ENCOUNTER_RATE_SCALE, ENCOUNTER_TABLES, MONSTERS, RANDOM_ENCOUNTER_SCALE } from '../data/monsters';
import { applyFieldRegen, createMember, grantXp, memberStats, monstersToCombatants } from './party';

function walk(classId: ClassId, steps: number, encounterMap: boolean): { hp: number; mp: number } {
  const m = createMember('h', 'Hero', classId, 5);
  const s = memberStats(m);
  m.hp = 1;
  m.mp = 0;
  for (let i = 1; i <= steps; i++) {
    applyFieldRegen(m, i, encounterMap);
  }
  expect(m.hp).toBeLessThanOrEqual(s.hp);
  expect(m.mp).toBeLessThanOrEqual(s.mp);
  return { hp: m.hp - 1, mp: m.mp };
}

describe('field regen (plan 15.9 / 15.10)', () => {
  it.each<[ClassId, number, number]>([
    ['warrior', 2, 0],
    ['wizard', 2, 0],
    ['rogue', 2, 0],
    ['ranger', 2, 0],
    ['necromancer', 2, 0],
    ['cleric', 4, 4],
  ])('%s gains +%i HP and +%i MP over 48 overworld steps', (classId, hp, mp) => {
    expect(walk(classId, 48, true)).toEqual({ hp, mp });
  });

  it('gives nothing in towns', () => {
    expect(walk('cleric', 48, false)).toEqual({ hp: 0, mp: 0 });
  });

  it('never exceeds max and leaves KO-d members at 0', () => {
    const m = createMember('h', 'Hero', 'cleric', 3);
    const s = memberStats(m);
    for (let i = 1; i <= 240; i++) {
      applyFieldRegen(m, i, true);
    }
    expect(m.hp).toBe(s.hp);
    expect(m.mp).toBe(s.mp);
    m.hp = 0;
    m.mp = 0;
    for (let i = 1; i <= 240; i++) {
      applyFieldRegen(m, i, true);
    }
    expect(m.hp).toBe(0);
    expect(m.mp).toBe(0);
  });

  it('treats towns as safe and wilds, caves and dens as encounter maps', () => {
    expect(mapHasEncounters(MAPS.get('aldmere') ?? fail())).toBe(false);
    expect(mapHasEncounters(MAPS.get('brookhollow') ?? fail())).toBe(false);
    expect(mapHasEncounters(MAPS.get('overworld') ?? fail())).toBe(true);
    expect(mapHasEncounters(MAPS.get('goblinCave') ?? fail())).toBe(true);
  });
});

describe('random encounters', () => {
  it('come about a third as often as the listed table rates', () => {
    expect(ENCOUNTER_RATE_SCALE).toBeCloseTo(1 / 3);
    // Greenwood is listed at 1/18 per step.
    expect(ENCOUNTER_TABLES.get('greenwood')?.rate).toBeCloseTo(1 / 54);
  });

  it('makes random-encounter monsters a little tougher, leaving DEF and AGI alone', () => {
    const wolf = MONSTERS.get('wolf');
    if (!wolf) {
      throw new Error('missing wolf');
    }
    const [plain] = monstersToCombatants([wolf]);
    const [tough] = monstersToCombatants([wolf], 1, RANDOM_ENCOUNTER_SCALE);
    expect(plain.hp).toBe(wolf.stats.hp);
    expect(plain.atk).toBe(wolf.stats.atk);
    expect(tough.hp).toBe(Math.round(wolf.stats.hp * RANDOM_ENCOUNTER_SCALE.hp));
    expect(tough.maxHp).toBe(tough.hp);
    expect(tough.atk).toBe(Math.round(wolf.stats.atk * RANDOM_ENCOUNTER_SCALE.power));
    expect(tough.hp).toBeGreaterThan(plain.hp);
    expect(tough.atk).toBeGreaterThan(plain.atk);
    expect(tough.def).toBe(plain.def);
    expect(tough.agi).toBe(plain.agi);
  });
});

describe('grantXp', () => {
  it('adds the HP and MP gained on level-up to current HP and MP', () => {
    const m = createMember('h', 'Hero', 'cleric', 3);
    const before = memberStats(m);
    m.hp = before.hp - 7;
    m.mp = before.mp - 4;
    const up = grantXp(m, totalXpForLevel(5) - m.xp);
    const after = memberStats(m);
    expect(up?.level).toBe(5);
    expect(after.hp).toBeGreaterThan(before.hp);
    expect(after.mp).toBeGreaterThan(before.mp);
    expect(m.hp).toBe(after.hp - 7);
    expect(m.mp).toBe(after.mp - 4);
  });

  it('leaves HP/MP alone when no level is gained', () => {
    const n = createMember('n', 'Nim', 'rogue', 3);
    n.hp = 5;
    expect(grantXp(n, 1)).toBeNull();
    expect(n.hp).toBe(5);
  });
});
