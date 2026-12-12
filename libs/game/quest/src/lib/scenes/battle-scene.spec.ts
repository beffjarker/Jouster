import { Battle, SceneStack, createRng, totalXpForLevel } from '@jouster/game/engine';
import { Art } from '../art/art';
import { memoryStorage, newGameState } from '../state/game-state';
import { InputDriver } from '../testing/input-driver';
import { BattleEnd, BattleScene } from './battle-scene';
import { GameContext } from './context';
import { applyRestore, canRestore } from './menu-scenes';
import { createMember, memberStats } from '../state/party';
import { MONSTERS, RANDOM_ENCOUNTER_SCALE } from '../data/monsters';

interface BattleInternals {
  phase: string;
  battle: Battle;
  spots: Map<string, { x: number; y: number; size: number }>;
  motions: Map<string, { kind: string }>;
  floaters: Array<{ text: string }>;
  gone: Set<string>;
}

function setup(
  extraMembers = 0,
  art: Partial<Art> = { characterAction: () => undefined },
): { scene: BattleScene; internals: BattleInternals; driver: InputDriver; onEnd: jest.Mock } {
  const ctx: GameContext = {
    stack: new SceneStack(),
    audio: {
      play: jest.fn(),
      toggleMute: jest.fn(),
      muted: false,
      dispose: jest.fn(),
      getChannelVolume: jest.fn(() => 1),
      setChannelVolume: jest.fn(),
    } as never,
    art: art as Art,
    rng: createRng(3),
    storage: memoryStorage(),
    state: newGameState('TEST', 'warrior'),
  };
  for (let i = 0; i < extraMembers; i++) {
    ctx.state?.party.push(createMember(`ally${i}`, `Ally${i}`, 'cleric', 1));
  }
  const onEnd = jest.fn<void, [BattleEnd]>();
  const scene = new BattleScene(ctx, { monsterIds: ['slime'], backdrop: 'field', onEnd });
  ctx.stack.push(scene);
  const driver = new InputDriver((dt, input) => ctx.stack.update(dt, input));
  return { scene, internals: scene as unknown as BattleInternals, driver, onEnd };
}

describe('BattleScene enemy toughness', () => {
  const enemiesOf = (monsterIds: string[], boss: boolean): Battle['enemies'] => {
    const ctx: GameContext = {
      stack: new SceneStack(),
      audio: {
        play: jest.fn(),
        toggleMute: jest.fn(),
        muted: false,
        dispose: jest.fn(),
        getChannelVolume: jest.fn(() => 1),
        setChannelVolume: jest.fn(),
      } as never,
      art: { characterAction: () => undefined } as unknown as Art,
      rng: createRng(3),
      storage: memoryStorage(),
      state: newGameState('TEST', 'warrior'),
    };
    const scene = new BattleScene(ctx, { monsterIds, boss, backdrop: 'field', onEnd: jest.fn() });
    return (scene as unknown as BattleInternals).battle.enemies;
  };

  it('toughens random-encounter monsters', () => {
    const wolf = MONSTERS.get('wolf');
    const [e] = enemiesOf(['wolf'], false);
    expect(e.maxHp).toBe(Math.round((wolf?.stats.hp ?? 0) * RANDOM_ENCOUNTER_SCALE.hp));
    expect(e.atk).toBe(Math.round((wolf?.stats.atk ?? 0) * RANDOM_ENCOUNTER_SCALE.power));
  });

  it('leaves boss and mini-boss fights, escorts included, unchanged', () => {
    const wolf = MONSTERS.get('wolf');
    const alpha = MONSTERS.get('alphaWolf');
    const [boss, escort] = enemiesOf(['alphaWolf', 'wolf'], true);
    expect(boss.atk).toBe(alpha?.stats.atk);
    expect(escort.maxHp).toBe(wolf?.stats.hp);
    expect(escort.atk).toBe(wolf?.stats.atk);
  });
});

describe('BattleScene', () => {
  it("asks each party member for an action on their own turn and plays it out before the next one's", () => {
    const { internals, driver } = setup(1);
    const enemy = internals.battle.enemies[0];
    enemy.hp = enemy.maxHp = 999;
    internals.battle.party.forEach((c) => (c.hp = c.maxHp = 999));
    const prompted: string[] = [];
    let actionsBefore = 0;
    for (let i = 0; i < 400 && prompted.length < 4; i++) {
      driver.run(1);
      if (internals.phase === 'command') {
        const actor = internals.battle.currentActor;
        expect(actor?.side).toBe('party');
        const acted = internals.battle.party.reduce((n, c) => n + c.actionsTaken, 0);
        // Every earlier prompt's action has already been resolved by the time the next prompt shows.
        expect(acted).toBe(actionsBefore);
        prompted.push(actor?.id ?? '');
        driver.run(10);
        driver.tap('confirm');
        driver.tap('confirm');
        expect(internals.phase).toBe('events');
        actionsBefore++;
        expect(internals.battle.party.reduce((n, c) => n + c.actionsTaken, 0)).toBe(actionsBefore);
      }
    }
    expect(prompted.length).toBe(4);
    expect(new Set(prompted.slice(0, 2)).size).toBe(2);
    expect(new Set(prompted.slice(2, 4)).size).toBe(2);
  });
  it('waits for the player to choose an action every round, even with a single enemy', () => {
    const { internals, driver } = setup();
    const enemy = internals.battle.enemies[0];
    const hero = internals.battle.party[0];
    enemy.hp = enemy.maxHp = 999;
    hero.hp = hero.maxHp = 999;

    driver.run(2);
    expect(internals.phase).toBe('command');
    driver.run(10);
    expect(internals.phase).toBe('command');
    expect(enemy.hp).toBe(999);

    driver.tap('confirm');
    expect(internals.phase).toBe('target');
    driver.tap('confirm');
    expect(internals.phase).toBe('events');

    driver.run(5);
    expect(internals.phase).toBe('command');
    const hpAfterRound = enemy.hp;
    expect(hpAfterRound).toBeLessThan(999);
    driver.run(10);
    expect(internals.phase).toBe('command');
    expect(enemy.hp).toBe(hpAfterRound);
  });

  it('ignores a confirm pressed right as the command menu reappears', () => {
    const { internals, driver } = setup();
    const enemy = internals.battle.enemies[0];
    enemy.hp = enemy.maxHp = 999;
    internals.battle.party[0].hp = 999;
    driver.run(2);
    driver.tap('confirm');
    driver.tap('confirm');
    // Mash confirm through the round playback; the extra presses must not choose the next action.
    for (let i = 0; i < 40 && internals.phase !== 'command'; i++) {
      driver.tap('confirm');
    }
    expect(internals.phase).toBe('command');
    driver.run(1);
    expect(internals.phase).toBe('command');
  });

  it('keeps the result screen open until the player presses OK', () => {
    const { internals, driver, onEnd } = setup();
    internals.battle.enemies[0].hp = 1;
    driver.run(2);
    driver.tap('confirm');
    driver.tap('confirm');
    driver.run(30);
    expect(internals.phase).toBe('end');
    expect(onEnd).not.toHaveBeenCalled();

    for (let i = 0; i < 5 && onEnd.mock.calls.length === 0; i++) {
      driver.tap('confirm');
      driver.run(0.3);
    }
    expect(onEnd).toHaveBeenCalledWith('victory');
  });

  it('shows the raised max HP/MP and the gained HP/MP on the results screen after a level-up', () => {
    const { scene, internals, driver } = setup();
    const member = (scene as unknown as { members: Array<{ hp: number; mp: number; xp: number }> }).members[0];
    member.xp = totalXpForLevel(2) - 1;
    const hero = internals.battle.party[0];
    const oldMax = hero.maxHp;
    hero.hp -= 5;
    internals.battle.enemies[0].hp = 1;
    driver.run(2);
    driver.tap('confirm');
    driver.tap('confirm');
    driver.run(30);
    expect(internals.phase).toBe('end');
    const shown = (scene as unknown as { shown: Map<string, { hp: number; mp: number }> }).shown.get(hero.id);
    expect(hero.maxHp).toBeGreaterThan(oldMax);
    expect(hero.hp).toBe(member.hp);
    expect(shown).toEqual({ hp: member.hp, mp: member.mp });
  });

  it('places the party on the left and enemies on the right', () => {
    const { internals } = setup();
    const hero = internals.spots.get(internals.battle.party[0].id);
    const enemy = internals.spots.get(internals.battle.enemies[0].id);
    expect(hero && enemy && hero.x + hero.size < enemy.x).toBe(true);
  });

  it('animates the attacker, floats damage and dissolves a defeated enemy', () => {
    const { internals, driver } = setup();
    const enemy = internals.battle.enemies[0];
    const hero = internals.battle.party[0];
    enemy.hp = 1;
    driver.run(2);
    driver.tap('confirm');
    driver.tap('confirm');
    expect(internals.motions.get(hero.id)?.kind).toBe('lunge');
    driver.run(0.4);
    expect(internals.floaters.length).toBeGreaterThan(0);
    driver.run(1.5);
    expect(internals.gone.has(enemy.id)).toBe(true);
  });

  it('steps up to the target for melee skills like Backstab but casts spells from afar', () => {
    const { internals, driver } = setup();
    const t = internals as unknown as BattleInternals & {
      shots: unknown[];
      playAct(fx: { type: 'act'; actorId: string; act: string; targetId?: string; melee?: boolean }): void;
    };
    driver.run(2);
    const hero = internals.battle.party[0];
    const enemy = internals.battle.enemies[0];
    t.playAct({ type: 'act', actorId: hero.id, act: 'skill', targetId: enemy.id, melee: true });
    expect(internals.motions.get(hero.id)?.kind).toBe('lunge');
    expect(t.shots.length).toBe(0);
    t.playAct({ type: 'act', actorId: hero.id, act: 'cast', targetId: enemy.id });
    expect(internals.motions.get(hero.id)?.kind).toBe('hop');
    expect(t.shots.length).toBe(1);
  });

  it('plays LPC attack and cast poses in place of the hop, and drops them when they finish', () => {
    const characterAction = jest.fn((look: string | { classId: string }, action: string) =>
      typeof look !== 'string' && look.classId === 'warrior' && action === 'attack' ? ({} as never) : undefined,
    );
    const { internals, driver } = setup(0, { characterAction });
    const t = internals as unknown as BattleInternals & {
      poses: Map<string, { action: string; dur: number }>;
      playAct(fx: { type: 'act'; actorId: string; act: string; targetId?: string; melee?: boolean; effect?: string }): void;
      animate(dt: number): void;
    };
    driver.run(2);
    const hero = internals.battle.party[0];
    const enemy = internals.battle.enemies[0];
    t.playAct({ type: 'act', actorId: hero.id, act: 'attack', targetId: enemy.id, melee: true, effect: 'damage' });
    expect(t.poses.get(hero.id)).toEqual(expect.objectContaining({ action: 'attack', dur: 0.6 }));
    expect(internals.motions.get(hero.id)?.kind).toBe('lunge');
    t.animate(0.61);
    expect(t.poses.has(hero.id)).toBe(false);

    // A warrior has no cast pose, so a spell keeps the hop.
    t.playAct({ type: 'act', actorId: hero.id, act: 'cast', targetId: enemy.id });
    expect(t.poses.has(hero.id)).toBe(false);
    expect(internals.motions.get(hero.id)?.kind).toBe('hop');

    // Defending, items and enemy turns never pose.
    t.playAct({ type: 'act', actorId: hero.id, act: 'defend' });
    t.playAct({ type: 'act', actorId: enemy.id, act: 'attack', targetId: hero.id, melee: true });
    expect(t.poses.size).toBe(0);
    // The hero poses in the gear they wear (plan §39): a new Warrior's outfit is the Bronze Sword alone.
    expect(characterAction).toHaveBeenCalledWith({ classId: 'warrior', weapon: 'bronzeSword' }, 'attack', 0);
  });

  it('casts with a pose and skips the hop when the caster has one', () => {
    const { internals, driver } = setup(0, { characterAction: () => ({}) as never });
    const t = internals as unknown as BattleInternals & {
      poses: Map<string, { action: string; dur: number }>;
      playAct(fx: { type: 'act'; actorId: string; act: string; targetId?: string; effect?: string }): void;
    };
    driver.run(2);
    const hero = internals.battle.party[0];
    const enemy = internals.battle.enemies[0];
    internals.motions.clear();
    t.playAct({ type: 'act', actorId: hero.id, act: 'cast', targetId: enemy.id, effect: 'damage' });
    expect(t.poses.get(hero.id)).toEqual(expect.objectContaining({ action: 'cast', dur: 0.6 }));
    expect(internals.motions.has(hero.id)).toBe(false);
    // Buffing an ally is not an attack.
    t.poses.clear();
    t.playAct({ type: 'act', actorId: hero.id, act: 'skill', targetId: hero.id, effect: 'buff' });
    expect(t.poses.has(hero.id)).toBe(false);
  });

  it('greys out full-HP allies for heals and will not use a heal on them', () => {
    const { internals, driver } = setup();
    const t = internals as unknown as BattleInternals & {
      targets: unknown[];
      beginTarget(targets: unknown[], restore?: 'hp' | 'mp'): void;
      log: string[];
    };
    const hero = internals.battle.party[0];
    hero.hp = hero.maxHp;
    driver.run(2);
    t.beginTarget([hero], 'hp');
    expect(internals.phase).toBe('command');
    expect(t.log.join(' ')).toMatch(/full HP/);

    hero.hp = hero.maxHp - 1;
    t.beginTarget([hero], 'hp');
    expect(internals.phase).toBe('target');
    hero.hp = hero.maxHp;
    driver.tap('confirm');
    expect(internals.phase).toBe('target');
  });

  it('can close the result screen with cancel (Esc)', () => {
    const { internals, driver, onEnd } = setup();
    internals.battle.enemies[0].hp = 1;
    driver.run(2);
    driver.tap('confirm');
    driver.tap('confirm');
    driver.run(30);
    for (let i = 0; i < 5 && onEnd.mock.calls.length === 0; i++) {
      driver.tap('cancel');
      driver.run(0.3);
    }
    expect(onEnd).toHaveBeenCalledWith('victory');
  });
});

describe('field restores', () => {
  it('never heals above max and greys out members a restore cannot help', () => {
    const state = newGameState('TEST', 'cleric');
    const m = state.party[0];
    const max = memberStats(m);
    m.hp = max.hp;
    expect(canRestore(m, 'healHp')).toBe(false);
    expect(applyRestore(m, 'healHp', 50)).toBeNull();
    m.hp = max.hp - 3;
    expect(canRestore(m, 'healHp')).toBe(true);
    expect(applyRestore(m, 'healHp', 50)).toContain('3 HP');
    expect(m.hp).toBe(max.hp);
    m.mp = 0;
    applyRestore(m, 'healMp', 999);
    expect(m.mp).toBe(max.mp);
    expect(canRestore(m, 'revive')).toBe(false);
    m.hp = 0;
    expect(canRestore(m, 'healHp')).toBe(false);
    expect(canRestore(m, 'revive')).toBe(true);
  });
});