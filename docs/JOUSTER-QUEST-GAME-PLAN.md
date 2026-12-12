# Jouster Quest — Game Plan

> **Status:** Act I vertical slice, play-test revision 2 and revision 3 are implemented and in play-testing
> (see [Implementation status](#12-implementation-status-act-i-slice),
> [Revision 2](#13-revision-2-play-test-feedback) and
> [Revision 3](#14-revision-3-exploration-pacing-widescreen-and-battle-presentation)). Mouse and touch controls
> are implemented (see [16.9](#169-mouse-and-touch-controls-implemented)). Acts II, III and the Finale are
> implemented (see [17](#17-act-ii-the-southlands-implemented), [19](#19-act-iii-the-frost-peaks-implemented) and
> [21](#21-finale-the-ember-mountains-implemented)). Phase 8 polish is in progress: music, smooth walking, tile
> fixes, one art style, a smoke test, poison, LPC battle poses and animated slimes and bats are implemented (§22–§30),
> and the Necromancer has replaced the Paladin (§31; see [17.8 Next](#178-next) for what is still open).
> An inventory with monster gear drops, item rarity, random stat bonuses, selling at shops and a simulator loot
> mode is implemented ([33](#33-inventory-loot-and-item-rarity-implemented)). Since then: the Thornwick ruins and
> companion pacing (§34), weather anchored to the ground (§35), grind dungeons with respawning wardens in every act
> (§36, PR #225), bosses that attack on sight (§37, PR #227), regional weather (§38, PR #228) and party members
> drawn in the gear they wear (§39, PR #229), a shop comparison against the worn gear (§40, PR #233) and three
> save slots (§41).
> **Genre:** Top-down 2D fantasy RPG, inspired by NES *Dragon Warrior* and *The Legend of Zelda*
> **Platform:** Browser (HTML5 Canvas), hosted in the `jouster-ui` Angular app at `/jouster-quest`

---

## 1. Vision

A small single-player, top-down RPG with 32-bit-era pixel art (GBA / late-SNES look). The player explores a
large overworld hidden under a fog of war, visits friendly towns, and fights turn-based battles against monsters
and dragons, shown side-on with the party and enemies animated. Outside towns, each step has a small chance of a
random encounter. At the start, the player picks a character class and adventures alone until the first boss
falls; after that, companions can be won over through side quests, for a party of up to three, all controlled by
the player. The companions on offer are rolled randomly for each new game and never share the hero's class. The
game fills a 16:9 widescreen canvas.

---

## 2. Tech Approach

| Concern | Decision |
| --- | --- |
| Language | TypeScript (strict, no `any`) |
| Rendering | HTML5 Canvas 2D; no game engine dependency |
| Resolution | **Widescreen 16:9** (revision 3): logical 384×216 layout rendered at 2× pixel density (768×432 backing canvas), integer-scaled with `image-rendering: pixelated`. Revision 2 used 256×240 (512×480). **Revision 5 (16.6, implemented):** 960×540 native canvas (480×270 logical), 30×17 tiles of 32×32 art drawn 1:1 |
| Tile size | 16×16 logical grid; tiles, characters and monsters are drawn with 32×32 pixels of detail |
| Maps | Towns and dungeons are character grids in TypeScript; the overworld is generated from a fixed seed with hand-placed landmarks (Tiled was dropped, see 12) |
| Save data | One save in `localStorage` (versioned JSON schema, currently version 3, older versions migrated) |
| Audio | Web Audio API: chiptune-style SFX and optional music loops |

### Nx structure

```text
libs/
  game/engine/        # @jouster/game/engine — framework-agnostic: loop, input, renderer, tilemap, scenes, battle rules
  game/quest/         # @jouster/game/quest — content (classes, monsters, items, maps), art, scenes, save data
apps/
  jouster-ui/
    src/app/pages/jouster-quest/   # Angular route `/jouster-quest` that hosts the <canvas> and boots the game
```

- The libs are Nx projects `game-engine` and `game-quest`.
- `game-engine` must not import Angular, which keeps the logic testable in plain Jest.
- All balance numbers live in `game-quest` data files so tuning doesn't need engine code changes.

---

## 3. Core Systems

| System | Responsibilities |
| --- | --- |
| **Game loop** | Fixed-timestep update (60 Hz) and `requestAnimationFrame` render |
| **Scene manager** | Stack of scenes with fades: Title, ClassSelect, NameEntry, World (overworld, towns, dungeons), Battle, field Menu, Shop, Dialogue, World Map, GameOver |
| **Input** | Arrows/WASD move; Z/Enter/Space confirm; X/Esc cancel and open the field menu; M world map; N sound on/off; I opens Items, E opens Equip (15.4). Read only while the canvas has focus. Gamepad and touch are deferred |
| **Tilemap** | Ground tiles with collision, encounter terrain, warps and NPC spawns |
| **Fog of war** | Hidden overworld and dungeon tiles revealed within a radius of the party; explored tiles saved per map (14.1) |
| **World map** | `M` overlay of the current map's explored tiles, discovered places and quest hints (14.1) |
| **Quests** | Main quest plus one side quest per companion, shown in the field menu's quest log (14.2) |
| **Movement** | 4-direction, grid-locked, smooth movement between tiles, walk cycle (8 LPC frames, 2 classic; §23) |
| **Camera** | Follows the player and clamps to map bounds |
| **Dialogue** | Typewriter text box, portraits (optional), yes/no prompts, sets and reads story flags |
| **Encounters** | Step counter in danger tiles; per-region rate (listed at ~1/12-1/18 per step, then multiplied by `ENCOUNTER_RATE_SCALE` = ⅓, so about 1/36-1/54); towns are safe. Random-encounter monsters get `RANDOM_ENCOUNTER_SCALE` (+15% HP, +10% ATK/MAG) to make up for meeting them less often; boss, mini-boss and warden fights (and their escorts) are unscaled. Each area has a level (Greenwood 2, Forest 4, Hills 5, Cave 6, Den 6); when the highest party level is more than 3 above it, the rate drops to ¼ and halves for each further level (floor 1/32 of the base) |
| **Battle** | Turn-based combat (section 5) |
| **Inventory/Equipment** | Weapon, armor, shield and accessory slots with an EQUIP menu (15.4); consumables; key items; gold |
| **Progression** | XP curve, level-ups, per-class stat growth, spells learned by level |
| **Save/Load** | Save at the inn or chapel; three save slots picked on the title screen (§41); schema version for migrations |
| **Audio** | SFX (step, hit, spell, level-up) and per-scene music loops (§22); `N` mutes both |

---

## 4. Character Classes & Party

### 4.1 Design principles

1. **Any class can be the starting hero and still win the game.** The hero travels alone only until companions
   unlock, so any class, including the Cleric or Wizard, must be able to clear the Prologue and Act I (the Goblin
   King and each companion's recruit mini-boss) alone. Some classes may find it harder, but none should be stuck.
   **After that, the player is expected to form a party (revision 6, 4.4c):** once companions can join, the game
   assumes the player recruits them; a hero who stays alone may well be unable to finish. Balance from Act II on is
   tuned and tested for parties, and "winning" with a class means winning with that class as the hero of a party.
2. **Every class has a real melee attack.** The basic **Attack** command always uses a melee weapon, never just a
   token hit for 1 damage.
3. **Different, not stronger.** Classes differ in *how* they win (burst damage, staying power, speed), not in
   *whether* they win.
4. **Same stat budget.** Each class starts with the same total stat points (section 4.3). Growth per level is
   equal too.

### 4.2 Class overview

| Class | Role | Melee weapon (basic Attack) | Signature abilities | How it wins as the starting hero (alone, before the unlock) |
| --- | --- | --- | --- | --- |
| **Warrior** | Tank / damage | Sword or axe | *Power Strike* (×1.5 dmg, 25% miss), *Taunt* | High damage and defense |
| **Wizard** | Attack magic | Staff (+2 MAG when equipped) | Fire, Ice, Bolt, later Meteor; *Arcane Strike* (staff hit + MAG/2) | Hits weaknesses; spells kill groups fast |
| **Necromancer** (§31; replaced the Paladin) | Dark magic / drain | Scythe (×1.25 vs undead) | *Drain Life* (heals for half the damage), *Curse* (−30% ATK), *Blight* (all foes, may poison); passive *Soul Harvest* (+2 MP per kill) | Drains HP back from every foe; Curse blunts bosses |
| **Cleric** | Holy fighter / support | Mace or flail (×1.5 vs undead) | *Holy Strike*, Heal, Protect, Revive; passive *Blessed* | Outlasts enemies (see 4.4) |
| **Rogue** | Speed / utility | Daggers (attacks twice at ×0.6 each) | *Steal*, *Backstab* (big crit chance on first turn) | Acts first; frequent crits |
| **Ranger** | Skirmisher | Hunting knife (melee); bow for skills | *Volley* (bow, hits all), *Aimed Shot* | Damages groups, high AGI |

### 4.3 Level 1 stats (equal budget)

Stats: **HP** (hit points), **MP** (magic points), **ATK** (physical attack), **DEF** (defense), **AGI** (speed,
turn order and evasion), **MAG** (spell power and healing).

The budget is **36 points**, counted as `HP/4 + MP/4 + ATK + DEF + AGI + MAG`.

| Class | HP | MP | ATK | DEF | AGI | MAG | Budget |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Warrior | 32 | 0 | 12 | 10 | 6 | 0 | 36 |
| Wizard | 20 | 16 | 6 | 4 | 6 | 11 | 36 |
| Necromancer (§31) | 22 | 14 | 8 | 5 | 5 | 9 | 36 |
| Cleric | 24 | 16 | 8 | 7 | 5 | 6 | 36 |
| Rogue | 24 | 0 | 11 | 6 | 13 | 0 | 36 |
| Ranger | 24 | 4 | 10 | 6 | 10 | 3 | 36 |

- **Level-up growth:** every class gains the same budget (+6 points per level, weighted the same way), shaped by
  the class's growth curve.
- **No dead stats:** classes with 0 MP get stronger skills that cost no MP and have a cooldown instead (for
  example *Power Strike* and *Backstab*).
- **Lowest melee floor:** at level 1 with the starting weapon, every class's basic Attack deals at least
  **6 damage** to a DEF 4 enemy. The Wizard is the weakest at about 6–8, and the Warrior the strongest at about
  14–18.
- **Starting weapons (ATK bonus):** Sword +6, Mace +4, Sword and shield +4 (shield +2 DEF), Daggers +3,
  Hunting knife +4, Staff +3.

### 4.4 The Cleric as the starting hero (reference case)

The Cleric is the hardest class to start with, so it sets the minimum viable power for the solo stretch before
companions unlock.

- **Mace:** basic Attack with ATK 8 + mace 4. Kills a Slime (10 HP) in 1–2 hits and a Goblin (21 HP, DEF 6) in 3 hits.
  Deals ×1.5 damage against undead, which makes the Wraith-heavy Mirewood Marsh a strong area for the Cleric.
- ***Holy Strike*** (2 MP): melee damage of `ATK + MAG` with the Holy element. It's the Cleric's main damage
  option when facing tough enemies.
- **Heal** (3 MP): restores `MAG×2 + rand(8..12)`, roughly a third to a half of max HP at level 1.
- ***Blessed*** (passive): regains 1 MP every 4 steps on the overworld and 1 HP per turn in battle. This lets
  a Cleric keep fighting without resting at the inn after every few fights. **Being slowed to 1 MP every 12
  steps (15.9).**
- **Protect** (2 MP): +50% DEF for 3 turns. Strong against bosses.
- **Expected difference:** fights last about 1.5–2× longer than for a Warrior. The Cleric uses more MP but fewer
  potions.

### 4.4b The Wizard as the starting hero (second reference case)

The Wizard is the frailest class: lowest HP and DEF, no healing, and no MP regeneration on the road. It sets the
floor for **staying power**, where the Cleric sets the floor for damage.

- **Staff:** Attack with ATK 6 + staff 3 still kills a Slime in 2 rounds and a Goblin in ≤4, so the Wizard never
  runs dry of damage. *Arcane Strike* (1 MP) adds MAG/2 to a staff blow.
- **Fire / Ice** (3 MP) hit single foes and their weaknesses; **Bolt** (6 MP) hits every enemy. Spells clear most
  random fights in 1.5–2 rounds, faster than a Warrior.
- **Growth (revision 4):** +5 HP and +5 MP per level (was +4 HP / +6 MP; same budget). The simulator showed the
  solo Wizard dying in Act II with 40–60 unspent MP: two Act II enemies (ATK 19–20) took half of a level-10
  Wizard's 56 HP per round, faster than Herbs could restore. Moving one point of growth from MP to HP fixes this
  without making bosses trivial (+4 HP / +6 MP: Marsh Witch 71%; +6 HP / +4 MP: Goblin King 95%, overshooting).
- **Simulator policy (revision 4):** the auto-player now judges danger by the combined damage of all enemies,
  uses Potions, and lets a caster with no Heal drink a Tonic once it can no longer cast. The chained-fight check
  also tops HP up to 60% with Heal or items between fights, as a careful player would.
- **Scope (revision 6):** solo targets cover only the pre-unlock path: Greenwood, Forest, Hills, the Goblin
  Cave, the Goblin King and the four recruit mini-bosses. The growth change above is still justified by that path
  alone: with +4 HP / +6 MP the solo Wizard beat the Alpha Wolf and its packmate only 71% at level 7 and 43% at
  level 6.
- **Measured (solo, 400 fights per row; "L−1" = one level under):**

| Stage | Level / gear | Wizard win | Avg rounds | L−1 win | Warrior win |
| --- | --- | --- | --- | --- | --- |
| Greenwood, Forest, Hills, Goblin Cave | 3–6 / starting–tier 2 | 100% | 1.3–1.5 | 100% | 100% |
| Goblin King | 6 / tier 2 | 91% | 5.5 | 76% | 98% |
| Mini-bosses (4 fights) | 7 / tier 2 | 83–100% | 3.6–4.5 | 61–100% | 100% |

- **Fights in a row without an inn** (average of 60 runs, capped at 25): the Wizard manages Greenwood 14,
  Forest 14, Hills 18, Goblin Cave 17. Every other class reaches the cap in every pre-unlock area.

### 4.4c After the unlock: a party is expected (revision 6)

Once the Goblin King falls and the first recruit quest is done, the player is expected to travel with
companions. Act II and III are balanced for a party: up to 3 enemies per random encounter (the solo cap of 2 no
longer applies), bosses scaled by party size (`BOSS_HP_SCALE`), and the simulator checks every pair and every
trio instead of a lone hero. A hero who stays alone gets no balance guarantee and may not be able to finish.

- **Smallest party tested:** the hero at the expected level plus one companion **one level behind**, both in the
  act's shop gear, for all 15 class pairs (and the 20 three-class parties for bosses).
- **Measured (revision 6; 400 fights per row, min–max over every pair or trio):**

| Content | Party / levels | Win rate |
| --- | --- | --- |
| Desert, Marsh, Shrine (≤ 3 enemies) | any pair, 10 + 9, tier 3 | 100% |
| Sand Wyrm, Marsh Witch + Lizardman | any pair, 11 + 10, tier 3 | 99–100% |
| Shrine bosses | any trio, all level 10 | 100% |
| Snowfield, Pines, Roost (≤ 3 enemies) | any pair, 13 + 12, tier 4 | 100% |
| Wyvern Matriarch + Wyvern | any pair, 14 + 13, tier 4 | 100% |
| Wyvern Matriarch + Wyvern | any trio, all level 13 | 100% |
| Lone hero (report only) | Act II bosses at 12 / Matriarch at 15 | 74–100% / 97–100% |

- **Finding:** since Act II and III were tuned for a lone hero, a party now wins essentially every fight, and
  even a hero who never recruits still wins. This contradicts "a party is expected". **Suggested tuning (not yet
  applied; to confirm in play-testing):**
  1. **Raise Act II/III boss strength for parties first.** A trial with bosses at ×1.6 HP and ×1.2 ATK/MAG and
     area monsters at ×1.3 HP and ×1.15 ATK/MAG gave pairs 6–100% (average 88%) and trios 64–100% (average 98%)
     against the shrine bosses, and pairs 83–100% against the Matriarch, while a lone hero dropped to 0–100%
     (average 40%) against the shrine bosses. Area fights stayed at 100% for parties, so area monsters are not where
     the challenge lives; their buff mainly makes solo play costly.
  2. **The Sand Wyrm is a composition check.** In that trial, parties with no Warrior, Paladin or Cleric (Rogue +
     Ranger 6%, Wizard + Rogue 43%, Wizard + Ranger 48%, Wizard + Rogue + Ranger 64%) were the only ones that
     struggled. Either accept it (the Wyrm rewards a front-liner or healer), or tune the Wyrm's single-target burst
     rather than its HP so frail parties are not walled.
  3. **Measure attrition, not single fights, in areas.** Single-fight win rates stay at 100% for any party; the
     real area challenge is how many fights a party can chain before the inn. A party streak check (like 4.4b's)
     should set the Act II/III area targets.
  4. **Keep pre-unlock solo as is.** Every class clears the Goblin King solo at level 6 at 72–98% (revision 6,
     before §31 replaced the Paladin: Paladin 72%,
     Cleric 81%, Wizard 91%, Rogue 95%, Ranger 97%, Warrior 98%). Optionally raise the Paladin's damage a little
     (13.9 rounds against the King, the slowest) instead of weakening the King, so the target band (65–80%) is
     not pushed below for the slow classes.

### 4.5 Help for solo play (before the first companion)

- While the hero is alone, random encounters have **at most 2 enemies**. Since no one can join before the Goblin
  King, this covers the whole Prologue and Act I.
- The **Goblin King** boss scales with the size of the party (×0.75 HP when alone).
- Starting kit for every class: 3 Herbs and 50 gold. Classes without spells (Warrior, Rogue) get 2 more Herbs;
  the Necromancer gets 1 more. The Wizard, the frailest solo hero, gets 2 more Herbs **and 2 Tonics** (§31).
- Running away is slightly easier when alone (+10%).
- The **Old Mine** near Aldmere (§36) has three respawning wardens at levels 3, 4 and 5. They are a ladder of grind
  fights for a solo hero before the Goblin King. Each later act has its own grind dungeon for the party (36.2).

### 4.6 Balance targets (checked by the simulator)

| Check | Target |
| --- | --- |
| Turns to kill a Slime (level 1, starting weapon) | ≤ 2 for every class |
| Turns to kill a Goblin (level 2, starting weapon) | ≤ 4 for every class |
| Solo win rate against Greenwood encounters at the expected level (level 3) | ≥ 90% for every class |
| Solo win rate against the Goblin King at the expected level (level 6, shop gear) | ≥ 60% for every class |
| Gap between the best and worst class's average fight length | ≤ 2× |
| Full-party (3 members) win rate against Act bosses at the expected level | 70–90% |
| Any hero + any one companion of a different class at level 5 against the Goblin King | ≥ 70% (revision 3: kept as a regression check only; in play the boss is fought solo) |
| Any hero + any two companions (all classes different) at level 5 against the Goblin King | ≥ 70% (regression check only, as above) |
| Solo hero at level 6 with shop gear against the Goblin King, every class (revision 3: the real path) | ≥ 60%, aim 65–80% |
| Solo hero at level 7 with tier-2 gear against each side-quest mini-boss fight, every class (revision 3) | ≥ 60% |
| Solo hero of every class against each Old Mine warden at its rung (levels 3 / 4 / 5, §36) | ≥ 70% |
| Level-6 hero + a newly joined companion (join level 3) in Forest/Hills (16.1) | ≥ 90% wins; ally reaches level 4 in ≤ 15 fights on average |
| Solo Wizard at every pre-unlock checkpoint: Greenwood, Forest, Hills, Goblin Cave, Goblin King, mini-bosses (4.4b, revision 6) | ≥ 70% at the expected level, ≥ 50% one level under, avg rounds ≤ 1.5× the Warrior's |
| Solo hero of every class, fights in a row without an inn in each pre-unlock area (4.4b, revision 6) | ≥ 10 in Greenwood, ≥ 4 in Forest, Hills and the Goblin Cave |
| Any pair (hero at the expected level, companion one level behind) in Act II / III areas, up to 3 enemies (4.4c) | ≥ 90% |
| Any pair against each Act II shrine boss (levels 11 + 10) and the Matriarch (14 + 13) (4.4c) | ≥ 70% |
| Any three-class party against each Act II / III boss (level 10 / 13) | ≥ 70% |
| Any pair against each Act II–IV grind-dungeon warden at its rung; any three-class party one level under (36.2) | ≥ 70% |
| Any pair at the top rung clearing a whole Act II–IV grind dungeon back to back, half the act kit (36.2) | ≥ 50% |
| A lone hero after the unlock (4.4c) | No target; reported only (`BALANCE_REPORT=1`) |

If a class misses a target, tune its numbers in `game-quest` data files (growth curve, weapon stats, skill costs)
instead of changing the engine.

### 4.7 Party

- **Class select:** at the start, the player chooses a class and enters a name.
- **Party:** the player recruits companions through the story. Maximum party size is 3, and the player controls
  every member.
- **Recruiting is locked until the first boss** (revision 3): the hero travels alone through the Prologue and
  Act I. Companions can be met and talked to before then, but each one joins only after the Goblin King is
  defeated **and** their personal side quest is finished (see 14.2).
- **Random allies:** each new game rolls a companion for every companion spot in the world: a random name and a
  random class. No companion has the same class as the hero, and no two companions share a class. The roll is
  stored in the save, so the roster stays the same for that playthrough.
- **Tavern:** in the capital, the player can swap recruited companions in and out of the active party.
- **Companion levels (16.1, done):** a companion's first join is at half the hero's level (rounded down,
  minimum 1), never at the hero's level. Only party members gain XP; benched companions keep exactly the level and
  XP they left with (`companionProgress`).
- Party members follow the leader on the overworld in a snake-style trail.

---

## 5. Battle System

- **Transition:** a screen flash or wipe leads to the battle scene: backdrop by region, 1–4 enemies, and party
  status windows.
- **Presentation (revision 3):** side-view layout with the party on the left and enemies on the right, every
  action animated (see 14.4).
- **Commands:** Attack · Ability (spells and skills) · Item · Defend · Run
- **Attack** is available to every class and always uses the equipped melee weapon. It costs no MP and has no
  cooldown, so no class is left without a damage option when it runs out of MP.
- **Turn order:** sort by `AGI + random(0..AGI/4)` each round. Each combatant acts when their turn comes up:
  a party member is asked for a command on their own turn and the action plays out straight away, so the
  player can react to what just happened (see 18.6).
- **Waiting for the player (play-test 1 fix):** the battle stops and waits for a command whenever a living
  party member's turn comes up; it never chooses for them. When the battle ends, the result text (XP, gold,
  level-ups, drops) stays on screen until the player presses OK (Z/Enter) or Esc.
- **Damage formula (starting point):**

  ```text
  physical = max(1, floor(ATK * rand(0.85, 1.15) - DEF / 2))
  magical  = max(1, floor(spellPower * rand(0.9, 1.1) * elementMultiplier))
  crit     = 1/32 base chance (Rogue 1/8), x1.5 damage, ignores DEF
  ```

- **Elements:** Fire, Ice, Lightning, Holy, Dark; each monster has weaknesses and resistances (×1.5 / ×0.5).
- **Status effects:** Poison (built in §28), Sleep, Silence, Defend (½ damage for one turn).
- **Enemy AI:** weighted action tables per monster, plus simple rules (for example, heal when HP < 30%).
- **Run:** success chance based on party AGI vs. enemy AGI; not allowed in boss fights.
- **Rewards:** XP split among surviving members, gold, and a chance of an item drop.
- **Defeat:** the party wakes at the last church or inn with half its gold, as in *Dragon Warrior*.

---

## 6. World & Story

### Premise

The ancient dragon **Vyrmorth** (draft name: Vharzul) wakes beneath the Ember Mountains and burns the border village of Thornwick. The
King of **Aldmere** calls on a lone hero to find the three **Dragon Seals** and forge **Dragonbane**, the only
weapon that can end the dragon's reign.

### Acts

| Act | Region | Enemies | Key events |
| --- | --- | --- | --- |
| **Prologue** | Aldmere Castle & Thornwick | Tutorial slimes | Class select; the King's quest; Thornwick in ashes |
| **Act I** | Greenwood | Slime, Wolf, Goblin, Giant Bat, Skeleton | Hero travels alone; clear the Goblin Cave; boss: **Goblin King**. Afterwards, the four companions appear and their side quests open (Alpha Wolf, Giant Toad, Bone Captain, Goblin Jailer) |
| **Act II** | Sunscar Desert & Mirewood Marsh | Scorpion, Sand Worm, Lizardman, Wraith | Two Dragon Seals from shrines; bosses: **Sand Wyrm**, **Marsh Witch** |
| **Act III** | Frost Peaks | Ice Troll, Wyvern, Yeti, Frost Mage | Third seal; forge Dragonbane; boss: **Wyvern Matriarch** |
| **Finale** | Ember Mountains (volcano lair) | Fire Drake, Magma Golem, Dragon Cultist | Two-phase final boss: **Vyrmorth** |

### Content scope (target; built)

- 5 towns, all built: Aldmere, Brookhollow, Sandhollow, Frostgate and Emberwatch, plus the walkable ruins of Thornwick (?34)
- 4 region maps (Greenwood Vale, the Southlands, the Frost Peaks, the Ember Mountains) covering the 5 story regions
- 5 dungeons (Goblin Cave, Wolf Den, Sun Shrine, Mire Shrine, Wyvern Roost) and 1 final lair (Vyrmorth's Lair)
- About 25 monster types and 5 bosses (built: 26 monster entries, including 4 mini-bosses, 4 act bosses and the
  two forms of Vyrmorth)
- About 40 items or equipment pieces and about 15 spells

### Town services

Inn (heal and save) · Weapon and armor shop · Item shop · Church (revive, cure) · Tavern (party swap; capital only) ·
NPCs with hints and side quests

---

## 7. Art & Audio Direction

- **Look:** 32-bit-era 2D (GBA / late SNES): richer palette with light and shadow tones, dark outlines around
  characters and monsters, finer texture on ground tiles, and gradient-filled menu windows.
- **Sprites:** 32×32-pixel overworld characters (4 directions × 2 frames); 32×32-pixel monsters shown 2–4× in
  battle; tiles have 32×32 pixels of detail on a 16×16 logical grid. The bitmap font stays chunky for readability.
- **Tools:** all art is currently drawn in code (`Art` class); Aseprite or LibreSprite if hand-made sprites are added.
- **Assets:** the first release uses only original procedural pixel art. **Liberated Pixel Cup (LPC)** 32×32
  sheets (CC-BY-SA 3.0, decided 2026-11-13) are the primary replacement through the `Art` class, with Kenney CC0
  as a secondary source and the procedural art as the fallback; every added file must be credited in
  `CREDITS.md`. CraftPix is deferred; see 16.2 for the licensing notes.
- **Audio:** procedural chiptune SFX with Web Audio; optional looping tracks per region and battle.

---

## 8. Phased Roadmap

| Phase | Goal | Deliverables | Status |
| --- | --- | --- | --- |
| **1. Foundation** | Engine skeleton | Nx libs, `/jouster-quest` route, canvas scaling, game loop, input, one test map with collision | Done |
| **2. Overworld** | Exploration | Map loader, grid movement, camera, warps, a town, NPC dialogue | Done |
| **3. Characters** | Class select | Class data, title screen, class-select screen, stats model | Done |
| **4. Battle** | Core combat | Encounter rolls, battle scene, turn system, enemy AI, XP and level-ups, defeat handling | Done |
| **5. Party & Economy** | RPG depth | Recruiting, party menu, inventory, equipment, shops, inns, save/load | Done: weapon, armor, shield and accessory slots, an EQUIP menu, an armorer and `I`/`E` shortcuts (15.4) |
| **6. Act I slice** | Playable vertical slice | Prologue and Act I content through the Goblin King, plus revisions 2 and 3 | Done; in play-testing (PR #184) |
| **7. Acts II–Finale** | Full story | Remaining regions, dungeons, bosses, ending | Act II (§17), Act III (§19) and the finale (§21) are done |
| **8. Polish** | Feel & quality | Transitions, SFX/music, balancing pass, accessibility, battle poses and spell effects, mobile touch controls (stretch) | Partly done (fades, SFX, music loops (§22), battle animations, touch controls (16.9), smooth walking (§23), seamless tiles and joined bridges (§24, §25), one art style (§26), a Cypress smoke test (§27), poison and cures (§28), LPC attack and cast poses (§29), animated slimes and bats (§30), LPC trees and cave mouths (§32), the Thornwick ruins (§34), ground-anchored weather (§35), the Old Mine grind dungeon (§36), grind dungeons for Acts II–IV (36.2), bosses that attack on sight (§37), regional weather (§38), gear shown on party members (§39), shop comparison against worn gear (§40), three save slots (§41)). Open: giant toad art, post-unlock balance (4.4c) |

**Milestone gate:** Phase 6 (Act I slice) must be fun and stable before Phase 7 starts.

---

## 9. Testing Strategy

- **Unit (Jest, `libs/game/engine`, `libs/game/quest`):** damage formula, turn order, encounter-rate RNG
  (with a seeded RNG), XP curve and level-ups, inventory and equipment, save-schema migration, fog bitsets,
  content validation (every monster, item, boss and quest pin referenced by a map exists and is in bounds).
- **Balance (Jest, `libs/game/quest`):** a seeded battle simulator runs each class alone (pre-unlock content
  only) and with companions
  through the encounters in section 4.6, including every side-quest mini-boss, then fails if any target is
  missed. It also checks that every class's level 1 stats add up to 36 points and that every class has a melee
  basic Attack.
- **Scenes (Jest, headless):** a scripted input driver plays the title flow, world movement, fog reveal, `M` map,
  companion quest flow, battles (command waits, animations, result screen) and menus without a DOM.
- **Page (Jest, `apps/jouster-ui`):** the `/jouster-quest` component boots the game on a 16:9 canvas.
- **E2E (Cypress, `apps/jouster-ui-e2e`, §27):** a smoke spec plays a new game (title → class → name → intro
  → world → field menu), and continues a seeded save, rests at the Aldmere inn (which saves), reloads and
  continues again. Battles stay in the seeded Jest tests, since the page has no fixed seed.
- **Coverage target:** ≥80% on engine logic.
- Use a seeded RNG everywhere so battle and encounter outcomes are reproducible in tests.

---

## 10. Risks & Mitigations

| Risk | Mitigation |
| --- | --- |
| Art production time | Start with CC0 placeholders; finalize the palette early |
| Scope creep | Ship the Act I vertical slice first; keep Acts II+ in the backlog |
| Balance issues | All stats in data files; equal stat budget; simulator tests that each class meets the targets in 4.6; debug overlay |
| A class is too weak to start the game with | The Cleric is the reference case (4.4); solo help (4.5); simulator fails the build if pre-unlock solo win rates miss targets. After the unlock a party is expected (4.4c) |
| A party makes Act II/III trivial | Simulator checks every pair and trio (4.4c); stronger post-unlock bosses are the suggested fix |
| Input and focus conflicts with the Angular app | Handle keys only while the canvas has focus; pause when the tab is hidden |
| Performance on low-end devices | Pre-render static map layers to offscreen canvases |

---

## 11. Decisions (formerly open questions)

1. **Hosting:** a route in `jouster-ui` (`/jouster-quest`), public, listed in the nav.
2. **Assets:** CC0 or other freely licensed assets for the first release. The Act I slice ships with original
   procedural pixel art drawn in code (no third-party files), so there is nothing to attribute yet. The `Art` class
   is the single swap point for CC0 sprite sheets later; any added sheet must be listed in a `CREDITS.md`.
3. **Mobile:** touch controls are out of scope for the first release (keyboard only).
4. **Companions:** each companion has a **fixed class** for the whole playthrough, but *which* companions exist is
   **rolled randomly per new game** (never the hero's class, no duplicate classes; see 4.7). The world is
   **open**: companions can be met in any order, but (revision 3) none can join before the first boss, and each
   needs their side quest finished. With a full party, a new companion can be swapped in; the one who leaves goes
   back to their home spot and keeps their level.
5. **Fog of war:** the overworld and dungeons start hidden and are revealed around the party; `M` opens a full
   map showing only explored areas (see 14.1). Towns are always fully visible.
6. **Screen:** 16:9 widescreen (384×216 logical, 768×432 canvas); 960×540 since revision 5 (16.6).
7. **Class balance:** the player can start with any class, including the Cleric, and still win (possibly with
   more effort). The hero fights alone only until companions unlock; after that the player is expected to form a
   party (revision 6, 4.4c). Every class has a real melee Attack (section 4).
8. **Battle input:** each round waits for every party member's command, and the result screen waits for OK/Enter
   or Esc (section 5).
9. **Graphics:** 32-bit-era look (section 13.3).
10. **World size:** much larger overworld, 96×72 tiles (section 13.2).
11. **Difficulty:** early enemies slightly harder and about 38% more XP per level; boss difficulty kept
    (section 13.4).
12. **Companion pacing:** no recruiting before the first boss; companions can be met and talked to earlier, and
    each joins after a side quest (section 14.2).
13. **Battle layout:** side view with the **party on the left and enemies on the right**, every action animated
    (section 14.4).

---

## 12. Implementation status (Act I slice)

| Area | Implemented |
| --- | --- |
| Engine | Seeded RNG, fixed-step loop, keyboard input, scene stack with fades, renderer + 5×7 pixel font, tilemap, Web Audio SFX |
| Rules | Battle (turn order, attack/ability/item/defend/run, elements, status, crits), XP curve, encounters with grace steps |
| Classes | Warrior, Necromancer (replaced the Paladin in §31), Cleric, Wizard, Rogue, Ranger — equal stat budget, every class has a melee Attack |
| World | Greenwood Vale overworld (96×72, seeded), Aldmere (castle, inn, chapel, shops, tavern), Brookhollow, Thornwick ruins, Goblin Cave, Wolf Den, southern lakeshore; fog of war and `M` world map |
| Companions | Four spots (Aldmere tavern, Thornwick ruins, Brookhollow, Goblin Cave) with a random name and class per new game; each joins after the Goblin King and their side quest |
| Story | King's quest → Goblin King boss → companion side quests → epilogue teasing **Vyrmorth**; the world stays open afterwards |
| Economy | Gold, item shop, weapon shop with trade-in (to be replaced by selling, §33), inn (heal + save), chapel (revive + save) |
| Saves | Versioned JSON in `localStorage` with validation; version 3 with migration from versions 1 and 2 |
| Battle | Side view (party left, enemies right) with animations; waits for every member's command each round and for OK on the result screen |
| Tests | Engine unit tests, content validation, seeded balance simulator, headless scene-flow tests, Angular page spec |

**Play-test fixes**

- Battles no longer resolve rounds without asking: each living member chooses an action every round, and the
  result screen waits for OK/Enter or Esc.
- Casting a heal from the field menu now spends the caster's MP (Sera's MP bar didn't drop before).

**Deviations from the plan**

- The dragon is named **Vyrmorth** (the plan's draft name was Vharzul).
- Maps are authored as character grids in TypeScript instead of Tiled JSON (small maps, no extra tooling).
- Field menu opens with X/Esc (not Space); Space is an extra confirm key. `M` opens the world map, `N` toggles sound.
- Keyboard input is only read while the game canvas has focus.
- Full parties may beat the trio balance targets slightly; solo and duo targets are enforced by the simulator.
- Armor/shield/accessory slots (built in 15.4); status-curing at the chapel is built in §28. Music loops are built in §22.

---

## 13. Revision 2 (play-test feedback)

Feedback from the first play-test of the Act I slice. Boss difficulty felt right and stays unchanged.

### 13.1 Random allies

| Rule | Detail |
| --- | --- |
| Companion spots | Four fixed home spots: Aldmere tavern, Thornwick ruins, Brookhollow village, Goblin Cave (after the Goblin King) |
| Roll | On **New Game**, each spot gets a random class and a random name from that class's name pool |
| Class limits | Never the hero's class; no two companions share a class (5 eligible classes for 4 spots) |
| Dialogue | Each spot has a location line (why they are there) plus a class line (what they offer) |
| Persistence | The roster is stored in the save (`companions` field), so it is stable within a playthrough |
| Randomness | Uses the game's seeded RNG, so tests can force a roster |

Balance impact: any class can now be a companion before the boss, so the simulator checks every hero class with
every other class as a single companion, and every valid trio (section 4.6).

### 13.2 Bigger world

| Item | Before | After |
| --- | --- | --- |
| Overworld size | 40×30 tiles | **96×72 tiles** (about 5.8× the area) |
| Authoring | Hand-written character grid | Generated from a **fixed seed** at load time (same world for every player), with hand-placed landmarks, a river with bridges, forests, hills, lakes and mountain ranges |
| Landmarks | Aldmere, Thornwick, Goblin Cave | Aldmere, Thornwick ruins, Goblin Cave, **Brookhollow** (new village with an inn, an item shop and a companion spot) |
| Connectivity | Manual | Roads link every landmark; a test checks every landmark is reachable from Aldmere |

Regions keep their encounter tables by terrain (grass, forest, hills, cave). Saves from revision 1 use the old map
coordinates, so the save version is bumped and old saves are not offered on the title screen.

### 13.3 32-bit graphics

- **Pixel density:** the backing canvas becomes 512×480 and the renderer applies a 2× transform. Layout, UI and
  game logic keep the 256×240 logical coordinates; art is drawn at twice the detail.
- **Characters and monsters:** drawn on the existing 16-unit shapes, then upscaled with a smoothing pixel-art
  filter (EPX / Scale2x) for clean curves and diagonals. Each sprite then gets automatic top-light and
  bottom-shadow shading and a 1-pixel dark outline.
- **Tiles:** ground textures (grass, road, sand, cave floor) use full-resolution noise with 3–4 shades. Objects on
  tiles (trees, hills, mountains, houses) go through the same smoothing, shading and outline as sprites.
- **Tile variants:** every impassable landscape tile has 3 looks, picked per map position by a deterministic
  hash (`tileVariant`), so they are scattered randomly but never change between frames, reloads or saves.
  Mountain: snowy peak, twin peaks, bare crag. Tree/forest: broadleaf, pine, fruit tree. Wall: same brick
  bond and colours on every variant (plain, darker brick + crack, darker brick + moss fleck) so walls join
  seamlessly. Cave rock: plain, boulder, crystal vein. Water: plain, lily pad, rock (cave water: stalagmite). The game RNG is not used, so battle and encounter rolls are unchanged.
- **UI:** windows get a dark-blue vertical gradient fill; text stays the chunky bitmap font for readability.
- **Monster looks:** common monsters have several cosmetic looks (palette swaps, and for slimes also tall and
  flat body shapes): slime 6 (blue, green, red, purple, gold, teal), bat, wolf, goblin and skeleton 3 each.
  Bosses keep one look. The look is picked per battle slot by a hash, not the game RNG, and never changes stats.
- **Descriptions:** the highlighted item or field spell shows a short description box in the field menu; in
  battle the ITEM and ABILITY lists show it at the top of the screen so enemies stay visible. Shops already
  showed item descriptions.
- Everything is still original, procedurally drawn pixel art (no third-party files).

### 13.4 Difficulty and progression

| Change | Before | After |
| --- | --- | --- |
| XP to next level | `floor(8 × L^1.5)` | `floor(11 × L^1.5)` (about 38% more XP per level) |
| Slime (HP / ATK) | 8 / 7 | 10 / 8 |
| Giant Bat | 10 / 8 | 12 / 9 |
| Wolf (was Grey Wolf; renamed in 15.8) | 14 / 10 | 16 / 11 |
| Goblin | 18 / 11 | 21 / 12 |
| Skeleton | 20 / 12 | 23 / 13 |
| Goblin King | — | **unchanged** |
| XP and gold rewards | — | unchanged (levelling takes more fights) |

The section 4.6 simulator targets still apply. If a class misses one, tune class or weapon data rather than undoing
the enemy changes.

### 13.5 Work breakdown

1. Plan update (this section).
2. Difficulty: XP curve, enemy stats, balance tests updated for random companions.
3. Random allies: companion spots and name pools, roster roll on New Game, save version 2, dialogue, tests.
4. Bigger world: seeded overworld generator, Brookhollow map, warps, reachability tests.
5. 32-bit graphics: renderer pixel ratio, EPX upscale + shading + outlines, hi-res tiles, gradient windows.
6. Verify: unit, balance and scene tests, lint, production build, browser screenshots; push to the open PR.

---

## 14. Revision 3 (exploration, pacing, widescreen and battle presentation)

Feedback from the second play-test. Boss difficulty still felt right. Because the hero now fights the Goblin King
alone, the solo boss target in 4.6 becomes the one that matters; the boss is only retuned if the simulator shows a
class below it.

### 14.1 Fog of war and world map

| Rule | Detail |
| --- | --- |
| Where | Overworld and dungeons (Goblin Cave, later caves/towers). Towns and castles are always fully visible |
| Start | Every tile is hidden (drawn as dark fog) except the area around the starting point |
| Sight radius | Outdoors (overworld and towns): **8 tiles in clear weather**, minus the weather severity (14.1.1). Caves: fixed **3 tiles**, **+1** when a lit wall torch is in sight within 3 tiles. Circle shape |
| Reveal | Each step marks every tile within the radius as explored. Explored tiles stay visible permanently |
| Look | Unexplored tiles are solid fog with a soft 1-tile dithered edge; explored tiles outside the current radius are drawn slightly dimmed so the "live" area reads clearly |
| Line of sight | Not in the first pass (a plain radius). Possible later: mountains/forest block sight, hills extend it |
| Encounters/NPCs | Monsters and NPCs inside fog are not drawn |
| Save | One bitset per map (1 bit per tile; 96×72 = 864 bytes), stored base64 in the save. Save version → 3; older saves start with only the area around the party revealed instead of being discarded |

#### 14.1.1 Weather and seasons

Weather and seasons apply outdoors only; caves have no weather. Both are derived from the step counter plus a
per-journey seed (hash of the hero name and companion roster), so they need no extra save fields and never use the
battle RNG. Weather does not affect encounters or battles. Clouds, fog banks and precipitation will be anchored
to the world rather than the screen (15.1). Each region rolls from its own climate's table (§38); the table below
is the temperate year of Greenwood Vale and its towns.

| Season | Steps (repeats every 1200) | Look | Possible weather (temperate) |
| --- | --- | --- | --- |
| Spring | 0–299 | No tint | clear, cloudy, rain, storm, fog |
| Summer | 300–599 | Warm tint | clear, cloudy, rain, storm |
| Autumn | 600–899 | Orange tint | clear, cloudy, rain, storm, fog |
| Winter | 900–1199 | White wash | clear, cloudy, snow, fog, blizzard |

| Weather | Severity | Sight radius | Effect |
| --- | --- | --- | --- |
| Clear (sunny) | 0 | 8 | — |
| Cloudy | 1 | 7 | Dimmed light, drifting cloud shadows |
| Rain / Snow | 2 | 6 | Falling streaks / flakes |
| Storm | 3 | 5 | Heavy rain with lightning flashes |
| Fog | 4 | 4 | Drifting fog bands |
| Blizzard | 5 | 3 | Dense, wind-driven snow |
| Sandstorm (desert only, §38) | 4 | 4 | Ochre haze, racing dust banks, blown grains |
| Ashfall (volcanic only, §38) | 3 | 5 | Smoky tint, grey flakes drifting down |

- Weather is rolled every 40 steps from the climate's weighted table for the season; every journey opens with clear
  skies.
- A banner announces each change ("Summer has come.", "It starts to rain."). The field HUD and the `M` map
  legend show `SEASON - WEATHER` (or `UNDERGROUND` in caves).
- Changes fade rather than pop: over 3 seconds (`SKY_FADE_SECONDS`) the old weather and season tint fade out while
  the new ones fade in. Rain and snow thicken drop by drop, and the dimmed ring past the party's sight fades
  between the old and new radius.
- The Goblin Cave has wall torches (solid, animated tiles); the Wolf Den is unlit.
- Clouds and fog banks are lumpy, rounded pixel shapes (overlapping circles with a dithered, soft edge), varied
  in size, speed and opacity. Rain drops vary in length, speed and shade, sway with the wind and splash on the
  ground; snow falls in depth layers with per-flake sway (blizzards add gust streaks); lightning is a jagged,
  branching bolt with a screen flash.

**World map (`M` key)**

- Opens a full-screen overview of the **current map** (on the overworld, the whole 96×72 world) scaled to fit the
  widescreen (about 2 logical px per tile, 4 real px at 2× density), framed like a parchment.
- Only explored tiles are drawn, in simplified terrain colours; unexplored tiles show parchment/fog.
- Markers: blinking party position, icons for discovered towns/caves with their names, and a pin for the active
  side-quest target if its area has been explored.
- `M`, `X` or `Esc` closes it. Not available during battles, dialogue or menus. Shown in the controls list on
  the page.
- Also reachable as **Map** in the field menu.

### 14.2 Companion pacing and side quests

- **Before the Goblin King:** no one can join. Companions still stand at their home spots, talk, and hint at what
  troubles them ("I'd follow a proven hero — and I've a debt to settle first.").
- **After the Goblin King:** each companion offers a **side quest**; completing it makes them join (or wait at the
  tavern if the party is full). Quests are tied to the **spot**, not the class, so they work with any random roll.
- Recruits are spread out so they don't all arrive at once: each quest sends the player to a different region,
  and the cave companion's quest is the longest.
- **Known gap (to be reworked in 15.6):** the Alpha Wolf and Giant Toad can currently be beaten before their quest
  exists; the companion then skips straight to "quest complete" when first asked.

| Spot | Side quest (as built) | Reward besides the companion |
| --- | --- | --- |
| Aldmere tavern | **The Wolf Den:** slay the Alpha Wolf (with a wolf) in its den in the far eastern hills, past Thornwick | 60 G |
| Brookhollow | **The Lake Beast:** drive off the Giant Toad on the west shore of the southern lake | 30 G, Herb ×4 |
| Thornwick ruins | **Restless Bones:** rest at an inn, then defeat the Bone Captain (with a skeleton) in the ruins that night | 40 G, Tonic ×2 |
| Goblin Cave | **The Cell Key:** the companion is locked in a cell; take the key from the Goblin Jailer (with a goblin) in the cave's east chamber | 80 G |

- New mini-bosses are tuned to be beatable **solo** at the expected level (level 6–8), roughly 60–70% of the
  Goblin King's strength, and get simulator checks.
- A simple **Quest log** in the field menu lists active quests with one-line hints.
- Save adds `quests: Record<questId, 'locked' | 'offered' | 'active' | 'done'>`.

### 14.3 Widescreen

- Logical screen becomes **384×216 (16:9)**; backing canvas **768×432** at 2× density. The page frame and CSS
  aspect ratio change to 16:9.
- World view shows 24×13.5 tiles (was 16×15), so the camera reveals more sideways — this also makes the fog
  radius feel natural.
- All screens are re-laid out from `SCREEN_W`/`SCREEN_H` constants: title, class select, name entry, field menu,
  shops, dialogue box (wider, 3 lines), battle. No hard-coded 256/240 values remain (a test greps for them).

### 14.4 Battle presentation

**Layout (side view, 16-/32-bit RPG style)**

- Region backdrop across the top two-thirds (grassland, forest, hills, cave; gradient sky plus ground strip).
- **Party on the left**, facing right, in a slight diagonal, using the 32×32 character art with battle poses.
- **Enemies on the right**, facing left, at their sprite size (bosses larger).
- Bottom strip: party status (name, HP/MP bars) on the left under the party, command window on the right; the message line sits
  above it.
- The member choosing a command steps forward one half-tile and has a cursor over their head.

**Animations (each action plays before its result text)**

| Action | Animation |
| --- | --- |
| Party melee | Hero steps toward the target, weapon swing pose, slash sprite on the target, target flashes white and shakes, damage number floats up, hero steps back. Single-target physical skills (Power Strike, Arcane Strike, Holy Strike, Backstab) and Steal use the same step-in; Rangers shoot instead |
| Ranged (Ranger) | Draw pose, arrow projectile flies to the target, hit flash and number |
| Spell | Cast pose with a glow; element effect on the target(s): fire burst, ice shards, lightning bolt, holy light, dark swirl |
| Heal / buff | Sparkles rising over the target, green number for healing; shield glint for Defend/Protect |
| Item | Item icon pops over the user, then the effect |
| Enemy attack | Enemy lunges toward the target, target flashes, shakes and shows the number; crits flash the screen |
| Status | Small icon over the affected unit (poison bubble, sleep "Z", silence mark) |
| Defeat | Enemy flashes and dissolves; a fallen party member drops to a KO pose (greyed) |
| Run | Party turns and runs off to the left; on failure they stumble back |
| Victory | Party victory pose, then the result window (still waits for OK, as in revision 1) |

- **Timing:** each action about 0.6–0.9 s. Holding confirm doubles speed; a "Battle speed" option (normal/fast)
  is stored in the save. Inputs never get skipped: command selection still waits for each member every round.
- **Implementation:** the battle rules already produce an ordered event list per round. A new animation
  **timeline** in the battle scene turns each event into tweens (position, flash, shake, particles, floating
  numbers) and plays them in order; game logic is unchanged and stays deterministic. Sprites gain poses
  (idle, ready, attack, cast, hurt, KO, victory), built from the same procedural art.
- **Tests:** a fake clock steps the timeline; tests assert every event plays exactly once, HP displays update
  only after the hit, and the scene returns to command input afterwards.

### 14.5 Work breakdown (all done in the first pass, except where 14.6 says otherwise)

1. Plan update (this section).
2. Widescreen: constants, canvas/CSS, re-layout of all scenes, page spec; screenshot every screen.
3. Fog of war: explored bitsets, reveal on step, fog rendering, save v3 migration, tests.
4. World map overlay on `M` plus field-menu entry, markers, controls text.
5. Companion pacing: recruit lock until the boss, quest state, quest log, four side quests (new small cave,
   lakeshore area, night event at Thornwick, lower cells in the Goblin Cave), mini-bosses, simulator checks.
6. Battle presentation: side-view layout, battle poses, animation timeline, effects, speed option, tests.
7. Verify: unit, balance and scene tests, lint, production build, browser screenshots; push to the open PR.

**Assumptions to confirm in play-testing:** sight radius (now set by weather, 14.1.1), explored-but-out-of-sight tiles dimmed
rather than re-fogged, towns never fogged, one side quest per companion.

### 14.6 Implementation notes (first pass)

- **Fog:** radius 8 outdoors in clear weather minus weather severity (14.1.1); 3 in caves, +1 near a wall torch;
  towns are never fogged. Explored
  tiles are stored per map as packed 32-bit words (`explored: Record<mapId, number[]>`) in save v3; v1/v2 saves
  migrate with only the area around the party revealed.
- **Keys:** `M` opens/closes the world map (also **Map** in the field menu); `N` toggles sound. The map panel
  lists discovered places and the current quest hints.
- **Side-quest bosses:** Alpha Wolf (Wolf Den, east of Aldmere), Giant Toad (southern lakeshore), Bone Captain
  (Thornwick ruins, appears only after resting at an inn while that quest is active) and the Goblin Jailer, who
  holds the cell key in the Goblin Cave. The simulator requires every class to win each of these fights solo at
  level 7 with tier-2 gear at least 60% of the time.
- **Battle:** side view with the party on the left and enemies on the right. First pass animations: lunge or hop
  for attacks and casts, arrows for ranged attacks, hit shake, floating damage/heal numbers, sparkles and bursts,
  fade-out for defeated enemies, slide-in at the start and a victory bob. Holding confirm plays events 2.5× faster.
  Not done yet: separate battle pose sprites, per-element spell effects, status icons and a saved "Battle speed"
  option.

### 14.7 Polish done after the first pass

These shipped on PR #184 after the first revision 3 pass, in response to play-testing:

- **Tile variants (13.3):** every impassable landscape tile has 3 hashed looks; walls share one brick bond so
  buildings read as one piece.
- **Weather and seasons (14.1.1):** outdoor sight radius 8 in sunshine, minus weather severity; caves fixed at 3,
  +1 near wall torches. Shaped clouds and fog banks, varied rain, snow and lightning.
- **Out-levelled areas (section 3, Encounters):** encounters become rare once the party is more than 3 levels above
  an area.
- **Monster looks (13.3):** cosmetic colour and shape variants for common monsters (slime ×6, others ×3).
- **Descriptions (13.3):** item and spell descriptions in the field menu and battle lists.

---

## 15. Revision 4 (play-test feedback — implemented)

Feedback from the fourth play-test. All items below are built; see 15.12 for where the build differs from the plan.

### 15.1 Weather stays with the land

**Problem:** the weather overlay is drawn in screen space (`drawWeather(r, kind, time)`), so when the party walks
the clouds, fog banks, rain and snow move with the camera and look glued to the player.

**Plan:**

- Pass the camera position (in logical px) to `drawWeather`. Cloud shadows and fog banks are placed in **world
  space** (`worldX - cameraX`) and wrap over a world-sized span, so walking past a cloud makes it slide off-screen
  the opposite way while it keeps its own slow wind drift.
- Rain and snow are also offset by the camera (wrapped to the screen), so the particle field stays fixed to the
  ground and only falls and drifts with the wind. Splashes are anchored to world tiles.
- Lightning flashes and the season tint stay full-screen (they are light, not objects).
- Map changes reset nothing visible; the same weather continues because it is derived from steps.
- **Test:** a unit test draws two frames with the same time and a camera moved by one tile and checks the cloud
  draw positions moved by exactly −1 tile (a recording `Renderer` double).

### 15.2 Gold drops are a chance, not a certainty

**Problem:** every win pays every monster's full gold (`rewards()` sums `e.gold`), so gold is effectively 100%.

**Plan:**

- Monsters get a `goldChance` (0–1) and gold is rolled per monster on victory with the battle RNG.
  Defaults: common monsters **55%** (45% was tried first but failed the economy check), mini-bosses and bosses **100%**.
- When gold drops, the amount varies **75–125%** of the monster's `gold` value (rounded, at least 1).
- The result window leaves gold out entirely when nothing dropped; the Rogue's Steal still adds its gold as now.
- Expected gold per ordinary fight falls to roughly half. The balance simulator gains an **economy check**: a
  solo hero who fights the expected number of battles can still afford the tier-2 weapon before level 7
  (section 14.6); if not, raise `goldChance` slightly rather than prices.

### 15.3 Smite must beat Holy Strike

**Problem:** Holy Strike (2 MP) is `ATK + MAG` physical damage, while Smite (3 MP) is `7 + MAG` magic damage.
With a mace, Holy Strike out-damages Smite at every level (e.g. Cleric L4 with an Iron Mace: about 25 vs 16), so
the dearer spell is worse.

**Rule:** a higher-MP attack of the same class must do clearly more damage on average than a cheaper one.

**Plan (starting values; the simulator tunes the final numbers):**

| Ability | MP | Now | Planned |
| --- | --- | --- | --- |
| Holy Strike | 2 | ATK + 1.0 × MAG, minus DEF/2, holy | ATK + 0.5 × MAG, ×1.1, minus DEF/2, holy |
| Smite | 3 | 7 + 1.0 × MAG, ignores DEF, holy | 12 + 2.0 × MAG, ignores DEF, holy (still ×weakness vs undead) |

- Expected Cleric results vs a goblin: L4 with an Iron Mace, Attack ≈ 16, Holy Strike ≈ 22, Smite ≈ 30;
  L20, Holy Strike ≈ 50, Smite ≈ 62.
- Holy Strike stays clearly better than a plain Attack, so the solo Cleric (4.4) keeps its early-game tool;
  the Paladin's Holy Strike loses about 2 damage at level 1.
- **Tests:** a new balance test averages 500 seeded hits of each ability for the Cleric at every level 4–20
  with the best mace on sale and requires Smite ≥ 1.2 × Holy Strike and Holy Strike > Attack. Existing solo targets
  in 4.6 must still pass; if the solo Cleric misses one, raise Holy Strike's multiplier, not Smite.
- Add the same "higher cost = more damage" check for Fire/Ice vs Arcane Strike and Bolt.

### 15.4 Equipment: armor slots and how to equip

**Today:** only weapons exist. A weapon is equipped by **buying it** in the weapon shop: it goes on the party
member whose class uses it, and the old one is traded in. There is no equip command and no `I` key; the field
menu opens with `X`/`Esc` and has STATUS, ITEM, MAGIC, QUESTS, MAP and CLOSE.

**Plan (finishes the deferred part of phase 5):**

| Slot | Examples | Stat |
| --- | --- | --- |
| Weapon | (existing, by class family) | ATK (staves also MAG) |
| Armor | Cloth Robe, Leather Armor, Chain Mail, Plate | DEF (heavier armor class-restricted) |
| Shield | Buckler, Kite Shield | DEF (Warrior only since §31; the Paladin also used them) |
| Accessory | Ring of Vigor (+HP), Swift Boots (+AGI), Sage Charm (+MAG) | One stat |

- Bought gear goes into the **inventory**, not straight onto a member. Weapons keep their trade-in offer at the
  shop ("Equip now? YES / NO"). *Planned change (§33): equipping at the shop puts the replaced piece in the bag
  instead of selling it, and shops get a SELL option.*
- **Field menu:** new **EQUIP** entry: choose member → choose slot → choose an item from the inventory that this
  class can use. The list shows the stat change (e.g. `DEF 9 → 12`) before confirming. Unequipping returns the item
  to the inventory.
- **Keyboard shortcuts (new):**

| Key | Action |
| --- | --- |
| `X` / `Esc` | Field menu (unchanged) |
| `I` | Open the field menu straight on **ITEM** |
| `E` | Open the field menu straight on **EQUIP** |
| `M` | World map (unchanged) |
| `N` | Sound on/off (unchanged) |

  Shortcuts work only on the world screen (not in battle, dialogue or shops). The page's controls list and the
  STATUS screen ("E: EQUIP") show them.
- Shops sell armor, shields and accessories by town tier; the item shop's description box shows the stat and which
  classes can use it.
- **Save:** worn gear is stored as optional `armorId` / `shieldId` / `accessoryId` fields on each member (the
  weapon keeps `weaponId`). Because the new fields are optional, v3 saves load unchanged with empty slots, so the
  save version stays 3; unknown gear ids make a save invalid. *(Implemented this way instead of a v4
  `equipment` object.)*
- **Where to buy:** Aldmere's armorer stall in the east plaza (talk across the counter) sells all ten pieces;
  a companion who leaves the party returns bought gear (and a non-starting weapon) to the bag.
- **Balance:** enemy damage was tuned without armor, so armor DEF is kept modest (tier 1 +2, tier 2 +4) and the
  simulator re-runs all 4.6 targets with "best affordable gear" at each checkpoint.

### 15.5 Healing never exceeds maximum HP

**Audit (current code):** battle Heal, battle items, field Heal/items (`applyRestore`), Cleric regen, level-ups and
the inn all clamp to max HP, and the shown amount is the clamped amount. No over-heal path was found by code
review.

**Plan (make it guaranteed and remove waste):**

- One shared `restoreHp(target, amount)` helper (engine) used by every heal path, returning the actual amount;
  same for MP.
- In battle, a heal or healing item aimed at a full-HP ally is **greyed out** in the target list (as the field
  menu already says "It would have no effect."), so MP and items are not wasted on 0 HP.
- Battle combatants read max HP from `memberStats` including future armor/accessory bonuses, so +HP gear cannot
  leave HP above max after it is removed (unequipping clamps HP/MP).
- **Tests:** a property-style test runs every heal ability and item on members at random HP, including full HP,
  and asserts `hp ≤ maxHp` and that the reported amount equals the HP actually gained.

### 15.6 Companion side quests rework

**What happens today:**

- The Alpha Wolf (Wolf Den) and the Giant Toad (lakeshore) can be fought **at any time**, even before the
  Goblin King or before their quest is offered. Beating one sets its flag and shows only its victory line; nothing
  links it to the companion.
- Later, after the Goblin King, talking to that companion goes straight to **"Quest complete"** with the reward,
  so the player never hears the request and the thanks have no context.
- The Bone Captain only appears while the Thornwick quest is active (after resting at an inn), and the Goblin
  Jailer only after the Goblin King, so those two cannot be done early.

**Plan:**

1. **Mini-bosses are dormant until their quest is active.** The Alpha Wolf and Giant Toad are not on the map
   before the quest is offered; their spots show signs instead (tracks and a mauled cart at the den, a ruined
   fishing net at the shore) with a short description. This matches the Bone Captain and Jailer.
2. **Quest stages are explicit:** `locked` (before the Goblin King) → `available` (companion has something to
   ask) → `active` (accepted) → `ready` (mini-boss beaten) → `done` (turned in). The player can **accept or
   decline** the request (YES/NO), and the quest log shows each stage.
3. **On victory** over a quest mini-boss, a message names the companion ("Return to Bren in Aldmere.") and the map
   pin moves to the companion.
4. **Turning in** plays the thanks, gives the reward and then asks to join (as now).
5. **Old saves:** a save where a mini-boss was beaten early keeps the flag; that quest goes straight to `ready`,
   and the companion says a bridging line ("You already slew the alpha? Then I owe you twice.") before the reward,
   so nothing is lost.
6. Optional later idea (not in this pass): each quest gives a small story reward tied to the companion's class
   (e.g. a ring for a Wizard), so the quests feel personal even with random rolls.

- **Tests:** scene tests check that the wolf/toad are absent before the quest, appear once accepted, that winning
  moves the quest to `ready`, and that turning in rewards once; a save-migration test covers early kills.

### 15.7 Building signs in towns

**Problem:** town buildings look alike, so the player has to walk in and talk to find the inn or a shop.

**Plan:** each service building gets a hanging sign above its door, drawn as a pixel-art icon (no text, so it
reads at any scale and needs no translation):

| Building | Towns | Sign icon |
| --- | --- | --- |
| Inn | Aldmere, Brookhollow | Bed |
| Tavern / bar | Aldmere | Mug of ale |
| Item shop | Aldmere, Brookhollow | Potion bottle |
| Weapon shop | Aldmere | Crossed swords |
| Armor shop (with 15.4) | Aldmere, later towns | Shield |
| Chapel | Aldmere | Holy symbol |
| Castle | Aldmere | Crown banner |

- **Data:** signs are listed per town map as `signs: [{ x, y, kind }]` placed on the wall tile above each door, so
  new towns only add entries. They block movement like the wall they hang on.
- **Art:** 32×32 tile drawn by the same procedural sprite code: a wooden board on an iron bracket with the icon;
  a slight sway (1px, slow) when weather is windy or stormy (14.1.1). Signs never use the random wall variants.
- **Interaction:** facing a sign and pressing confirm shows its name ("ALDMERE INN - rest and recover"). Optional
  later: the world map (`M`) shows the same icons for discovered towns' services.
- **Tests:** a map-data test checks every inn/shop/chapel/tavern NPC has a matching sign within a few tiles and
  that every sign sits on a wall tile; a sprite test checks each sign kind renders.

### 15.8 Generic names for monsters with look variants

**Problem:** "Grey Wolf" can appear brown or black because of the cosmetic looks (13.3), so its name contradicts
what is on screen.

**Decision:** keep the look variants and give every varied monster a **generic name** with no colour, material or
other look-specific words. Monsters without variants (bosses and mini-bosses) keep their unique names.

| Monster | Variants | Name now | Planned name |
| --- | --- | --- | --- |
| Slime | 6 colours, 3 shapes | Slime | Slime (unchanged) |
| Giant Bat | 3 palettes | Giant Bat | Giant Bat (size, not colour; unchanged) |
| Wolf | 3 palettes | Grey Wolf | **Wolf** |
| Goblin | 3 palettes | Goblin | Goblin (unchanged) |
| Skeleton | 3 palettes | Skeleton | Skeleton (unchanged) |
| Goblin King, Alpha Wolf, Giant Toad, Bone Captain, Goblin Jailer | none | (unique) | unchanged |

- **Rule for new monsters:** a monster that gets look variants must have a name that fits all of them; a monster
  that needs a colour in its name (e.g. a future "Red Dragon") gets **no** colour variants, only its own palette.
- Only the display name changes; the monster id (`wolf`), stats, drops and saves are unaffected. Battle text
  ("A Wolf appears!", "Wolf A") and the bestiary-style hints use the new name.
- **Test:** a data test fails if any monster with more than one look has a colour word (grey, gray, red, blue,
  green, black, white, brown, gold, purple, teal) in its name.

### 15.9 Slower Cleric MP regeneration

**Problem:** *Blessed* gives the Cleric +1 MP every 4 steps, on every map including towns. Encounters come about
every 16 steps, so the Cleric regains ~4 MP between fights — more than a full Heal (3 MP). Healing is effectively
free, and MP almost never runs low.

**Plan:**

| Setting | Now | Planned |
| --- | --- | --- |
| Field MP regen | +1 MP every 4 steps | **+1 MP every 12 steps** |
| Where it applies | Every map, including towns | Only on maps with encounters (overworld, caves, dens); not in towns, so pacing in town does not refill MP |
| Battle HP regen | +1 HP per round | Unchanged |
| Class/passive text | "+1 MP every 4 steps" | "+1 MP every 12 steps outside towns" |

- Between average fights this is ~1.3 MP: about one Heal every two to three fights, so the Cleric still needs
  inns and Tonics less often than other classes, but must plan MP.
- The interval stays a data value (`fieldMpStepInterval`) so the simulator can tune it between 10 and 16.
- **Balance check:** the simulator's solo-Cleric runs (4.4, 4.6) model field regen by steps between fights; the
  solo win-rate targets must still pass. If they fail, first make Holy Strike slightly stronger (15.3), not regen.
- **Tests:** a world-scene test walks 24 steps on the overworld (+2 MP) and 24 steps in a town (+0 MP), and
  checks MP never goes above max.

### 15.10 Slow HP regeneration while walking (all classes)

**Goal:** every living party member slowly recovers HP while walking, so a long trek is a little kinder without
replacing inns, Herbs or Heal. The Cleric recovers fastest, the Paladin in between.

| Class | Field HP regen | Approx. per average gap between fights (~16 steps) |
| --- | --- | --- |
| Warrior, Wizard, Rogue, Ranger (and the Necromancer, §31) | **+1 HP every 24 steps** | ~0.7 HP |
| Paladin (retired in §31) | **+1 HP every 16 steps** | ~1 HP |
| Cleric | **+1 HP every 10 steps** | ~1.6 HP |

- Same rules as Cleric MP regen (15.9): only on maps with encounters (not in towns), not for KO'd members, never
  above max HP, and uses the shared `restoreHp` helper (15.5).
- Data: a class-level `fieldHpStepInterval` (default 24) overridden by the Paladin and Cleric, so the simulator can
  tune it. Paladin and Cleric passive/class descriptions mention their faster regen.
- Battle HP regen (Cleric +1 HP per round) is unchanged; no class gains battle regen from this.
- **Balance check:** the simulator includes field HP regen between fights; solo win rates must not exceed their
  targets by much (no class should stop needing inns). If they do, lengthen the intervals.
- **Tests:** walking 48 overworld steps gives +2 HP for a Warrior, +3 for a Paladin and +4 for a Cleric (+MP per
  15.9); 48 town steps give +0; HP never exceeds max and KO'd members stay at 0.

### 15.11 Work breakdown

1. Plan update (this section) — done first, before any code.
2. World-anchored weather (15.1) and its renderer test.
3. Gold chance and amount variance, result text, economy check (15.2).
4. Holy Strike / Smite retune and the "cost = power" balance tests (15.3).
5. Heal helper, battle target greying, heal property test (15.5).
6. Side-quest stages, dormant mini-bosses, accept/decline, victory messages, save migration (15.6).
7. Equipment slots, EQUIP menu, `I`/`E` shortcuts, armor shops, save v4 and simulator re-check (15.4) —
   the largest item.
8. Building signs (15.7), including the armor shop sign added with 15.4.
9. Generic monster names and the colour-word test (15.8).
10. Slower Cleric MP regen, town exclusion and simulator re-check (15.9).
11. Field HP regen for all classes (Cleric > Paladin > others) with the same rules (15.10).
12. Verify: unit, balance and scene tests, lint, browser screenshots; push to PR #184.

### 15.12 Implementation notes

- **Signs (15.7):** signs are a transparent sprite drawn over the wall tile they hang on (the wall keeps its
  normal look), between the tiles and the characters. Aldmere has castle, chapel, item, smithy, tavern, inn and
  armorer signs; Brookhollow has inn and item signs.
- **Armorer (15.4):** a stall east of the Aldmere fountain sells all armor, shields and accessories. Bought gear
  goes to the bag and can be equipped on the spot (the replaced piece is traded in for half its price) or later
  with `E`.
- **Saves:** the side-quest stages (15.6) and gear slots (15.4) are optional fields, so the save version did not
  need a bump; older saves load with empty slots and quests derived from flags.
- **Field regen (15.9/15.10):** the balance simulator does not simulate walking regen between fights, so its win
  rates are slightly pessimistic.

---

## 16. Revision 5 (implemented; LPC objects and remaining monsters next)

Three requests after revision 4, plus the art and view follow-ups. Status per subsection: 16.3, 16.1 and 16.6
are implemented; 16.2 LPC tiles, characters and most monsters are in and LPC is the default art (16.7);
16.8 redraws the original (`?art=classic`) art natively at LPC density; 16.5 is not started.

### 16.1 Companions start low and level only in the party (implemented)

**Implemented:** `companionProgress: { level, xp }` replaces `companionLevels`; save version 4 migrates v2 and v3
saves (`{ level, xp: totalXpForLevel(level) }`, no downgrade). Every side-quest reward now includes at least 2
Herbs (companions already bring their class starting weapon). **Simulator result:** with a level-6 hero, a
level-1 companion needed about **21 fights** to reach level 4 (target ~10), a level-2 one about 19, and a level-3
one about **12**; win rate was ~100% in every case. So the fallback below was used: first-time companions join
at `companionJoinLevel(hero) = max(1, floor(hero / 2))`. Early in the game (hero level 1–3) that is level 1.
`simulateFight` now also returns which members survived, so the balance test grants XP like the battle scene.

**Now:** `createCompanion` makes a new companion at the **hero's level** (or their stored level, if higher).
XP is already given only to party members who survive a battle, so benched companions never gain XP.

**Plan:**

- A companion joins at **level 1** the first time. When they leave (tavern swap), their level and XP are stored
  (`companionLevels` becomes `companionProgress: { level, xp }`); when they rejoin they come back exactly as they
  left, never raised to the hero's level.
- Only the hero and companions **in the active party** gain XP (unchanged rule, now covered by a test). Benched
  companions stay frozen.
- **Catch-up stays natural:** battle XP is split equally between survivors and the XP curve is steep, so a level-1
  companion with a level-6 hero gains several levels in the first few fights without any extra rule. Victory text
  shows each level-up as today.
- **Keeping a low-level ally alive:** level-1 companions joining after the Goblin King would be one-shot by later
  monsters. To avoid that:
  - their side quest reward includes a starter kit (2 Herbs) and the companion's class starting weapon;
  - the party-wide encounter scaling (section 3) still uses the **highest** level, so areas don't get easier;
  - balance check: hero level 6 + one level-1 companion must still beat Forest/Hills encounters at ≥ 90%, and
    the companion must reach level 4 within ~10 fights. If not, give companions a small **join bonus** of
    "half the hero's level" (rounded down, minimum 1) instead of level 1 — decided by the simulator, not guessed.
- **Saves:** old saves keep their companions' current levels (no downgrade); `companionLevels` entries migrate
  to `{ level, xp: totalXpForLevel(level) }`. Save version bumps to 4 because the field changes shape.
- **Docs:** section 4.7 and the balance targets for "hero + companion at level 5" are updated to the new rule.
- **Tests:** a new companion is level 1 regardless of hero level; benched companions gain no XP from battles;
  a companion swapped out and back keeps level and XP; an old save with `companionLevels` loads correctly;
  simulator checks above.

### 16.2 Using third-party art (decision: LPC 32×32 primary, Kenney secondary)

**Today:** every tile, character, monster, sign and weather sprite is drawn in code by the `Art` class (16×16
logical, rendered at 2× detail). Scenes only call `art.tile(id, frame, variant)`, `art.character(...)`,
`art.monster(...)` and `art.sign(...)`, which return canvases. That narrow interface is what makes a swap
practical: only `Art` needs to change.

**Decision (2026-11-13, updated):** use **Liberated Pixel Cup (LPC)** art as the **primary** source, at native
32×32. It is top-down 3/4-view fantasy pixel art (SNES-era look, full colour), covers towns, dungeons, characters
with full animation and many monsters, and its license allows committing, sharing and showing the files to AI
tools. **Kenney CC0** packs are the **secondary** source for gaps (scaled 2× from 16×16), and the procedural
`Art` drawers remain the last fallback. The world view stays **top-down** (see 16.5). CraftPix stays a possible
later upgrade; the licensing review below is kept for that.

**Licensing (re-examined after the repository was made private, 2026-11-13):**

| Source | License | Files in this repo? | Notes |
| --- | --- | --- | --- |
| **CraftPix freebies** | CraftPix license §2: personal and commercial games, edits allowed, no attribution required | **Yes, while the repo stays private** | No reselling or redistributing the files or near-copies; no AI use (see below) |
| **CraftPix premium** | CraftPix license §1: same, bought per pack or by subscription; downloads stay usable after the subscription ends | **Yes, while private** | Same restrictions; non-transferable, licensed to the buyer only |
| **LPC (primary)** | CC-BY-SA 3.0 or GPL 3 (dual; we use CC-BY-SA 3.0); some layers CC-BY / OGA-BY / CC0 | Yes, always | 32×32 tiles, 64×64 character frames; credit every author; edited files stay CC-BY-SA |
| **Kenney (secondary)** | CC0 (public domain) | Yes, always | 16×16, scaled 2×; fills gaps LPC doesn't cover |
| **OpenGameArt / itch.io** | Per pack | Depends | Use only CC0/CC-BY (credit it) or licenses at least as permissive as CraftPix's |

**What the CraftPix license allows and forbids for this project:**

- **Allowed:** shipping the art inside the game on the website. Browsers download the PNGs to draw them, and the
  license explicitly says "an app that uses the art as part of the game is fine".
- **Forbidden:** any feature that lets players save or export the art (for example a sprite viewer or a
  "download sheet" button); publishing the raw files (public repo, public bucket listing, public GitHub
  release or artifact); giving the files to other developers to reuse — the license is **non-transferable**, so
  any future collaborator needs their own CraftPix account/license or must work with the procedural fallback.
- **AI clause (license §3):** the assets may not be used for "training, fine-tuning, developing, testing,
  validating, or improving" AI/ML systems. Writing game code with an AI assistant is not training a model, but
  to stay well clear of it: CraftPix images are **not uploaded or shown to AI tools** (including Copilot chat),
  sheet layouts are taken from each pack's file names, readme or Tiled `.tsx` data, and visual review of the
  result is done by a person. If unsure, ask CraftPix support before starting.
- **Account:** downloads require logging in on craftpix.net in a browser (no third-party sign-in), so packs are
  downloaded by the owner by hand, not by scripts or CI.

**If CraftPix is adopted later:** commit its PNGs only while the repo is private, under
`apps/jouster-ui/public/game-assets/craftpix/` (or a private submodule) with a `LICENSE-NOTE.md` per pack; purge
them from git history before the repo is ever made public; keep them out of AI tools; and credit them in
`CREDITS.md`. Its 32×32 packs match our real pixel density with no scaling.

**LPC: what the license requires (CC-BY-SA 3.0):**

- **Attribution:** credit every author of every file used (LPC files often have several authors). `CREDITS.md`
  lists file, authors, license and source URL; the in-game title screen links to it. Sources that ship credit
  files (the character generator's credits export, OpenGameArt `CREDITS` text) are copied as-is.
- **Share-alike:** any edited or recoloured PNG we commit is also CC-BY-SA 3.0 and is marked so in `CREDITS.md`.
  This applies to the art only; the game code keeps its own license (the art is used as separate files, not
  merged into code).
- **No other limits:** no AI clause, no login, no redistribution ban, so downloads can be scripted and the repo can
  go public again without purging history.

**LPC sources to use (coverage to confirm in the spike):**

| Source | Use |
| --- | --- |
| **LPC base assets** (original 2012 contest set) and **LPC Tile Atlas / Tile Atlas 2** (OpenGameArt compilations with credits) | Grass, dirt, water, trees, rocks, mountains/cliffs, houses, castle walls, fences, dungeon/cave floors and walls, torches |
| **Universal LPC Spritesheet Character Generator** (layered bodies, armour, weapons; exports a credits list) | The 6 hero classes, 3 companions and town NPCs |
| **LPC monster sets** on OpenGameArt (slime, bat, snake, bee, ghost, eyeball, worms, plant, and others) | Field and cave monsters; wolves, goblins, skeletons and dragons to be found or kept procedural |

**LPC fit:**

- **Pixel density:** our logical grid is 16 units per tile drawn at 2× (32 real pixels), so LPC 32×32 tiles map
  **1:1 with no scaling**. Colour depth is no constraint: the canvas is full 24-bit colour.
- **Characters:** 64×64 frames with 4-direction walk cycles (9 frames) plus slash, thrust, spellcast, shoot and
  hurt animations. The body is about 1 tile wide and 1.5 tiles tall, drawn bottom-aligned so it overlaps the tile
  above (the y-sorted sprite pass already supports this). The battle scene uses the left-facing attack and cast
  rows as real attack poses instead of our 2-frame placeholders.
- **Monsters:** sheet sprites, drawn at 2× in battle; look variants come from palette swaps at load time
  (share-alike applies only if recoloured PNGs are committed).
- **Rules to keep:** ≥ 3 variants for solid landscape tiles (seamless walls), signs and weather stay procedural or
  are hand-made, and sign/NPC placement still reads clearly against the busier LPC art (screenshot review).

**Larger view:** decided; see 16.6 (960×540 native canvas, 30×17 tiles, LPC art drawn 1:1).

**Kenney packs (secondary, for gaps):**

| Pack | Use | Size |
| --- | --- | --- |
| **Tiny Town** | Overworld and town tiles: grass, trees, water, paths, houses, walls, fences, signs | 16×16 |
| **Tiny Dungeon** | Cave tiles, torches, and heroes/monsters (knight, wizard, slime, goblin, etc.) | 16×16 |
| **Roguelike RPG / Roguelike Characters** | Extra terrain variants and NPC outfits if Tiny packs fall short | 16×16 |

**Kenney fit:** all packs are 16×16, our logical grid; they are scaled 2× (nearest-neighbour) to our real pixel
density, which looks chunkier than LPC, so Kenney is used only where its tiles don't sit next to LPC art in the
same scene. The Tiny series shares one style, so tiles, characters and monsters match.
Tiny packs have single-frame, mostly front-facing characters, so walk cycles (4 directions × 2 frames) are made by
flipping plus a 1px bob, or the procedural characters are kept; monster look variants come from palette swaps of
the sheet sprite at load time.

**What the swap takes:**

1. **Asset pipeline:** PNG sheets under `apps/jouster-ui/public/game-assets/lpc/` (and `.../kenney/` for gaps;
   already served by the `public` assets glob), plus a typed manifest in `@jouster/game/quest` mapping our ids (`grass`, `wall` variants,
   `warrior` facing/frame, `slime` variants, sign kinds) to sheet + cell.
2. **Loading:** a small async loader (Image → canvas) and a **loading screen** before the title, because the
   current `Art` is synchronous. The loader resolves to an `Art` that reads from sheets.
3. **Hybrid `Art`:** each lookup tries LPC, then Kenney, then the procedural drawer, so the switch can
   be done one category at a time (tiles → characters → monsters → UI) and node tests keep working without
   images.
4. **Fit to our rules:** packs must cover ≥ 3 variants for solid landscape tiles (seamless walls), 4-direction ×
   2-frame walk cycles for 6 classes plus NPCs, and recolourable monsters for look variants. Gaps (side-view
   battle poses, signs, weather) stay procedural or are hand-edited in Aseprite/LibreSprite.
5. **Style check:** packs mixed from different artists clash; pick one family per category and do a screenshot
   review before committing.
6. **Credits and tests:** add `CREDITS.md` (per file: authors, license, URL; LPC credits are required, Kenney's
   are given although not required); a test that every committed asset file has a `CREDITS.md` entry; tests that every manifest entry points inside its sheet and every tile/monster/class id has art (sheet or procedural).

**Effort estimate:** loader, manifest and hybrid `Art` ~1–2 days; tiles ~1–2 days; characters/NPCs with the
generator ~2 days (taller 64×64 sprites need draw-offset and battle-pose work); monsters with variants ~2 days;
credits and screenshots ~1 day. Roughly **1.5–2 weeks**, done incrementally; the larger view (16.6) adds
~3–5 days.

**First step (proposed):** download the LPC base assets / Tile Atlas (no login needed, so this can be scripted)
and record their credits, then a spike swaps only the overworld and town tiles behind an
`?art=classic|lpc|kenney` toggle, so the looks can be compared in the browser before converting characters and
monsters.

**Spike, as built (tiles only):**

- `public/game-assets/lpc/` holds the unmodified LPC Tile Atlas (`terrain_atlas.png`, `base_out_atlas.png`, the
  original `Attribution.txt`) and a `CREDITS.md` (authors, CC-BY-SA 3.0 / GPL 3.0, source URL).
- `art/lpc-manifest.ts` maps tile ids to 32 px sheet cells (2 or 3 look-alike ground cells each, chosen by
  `groundVariant(x, y)`; water cycles cells to animate). Objects (trees, mountains, towns, cave mouths, torches,
  bridges, fountains) are still our procedural art, drawn over the sheet ground.
- Loading is **non-blocking** instead of a loading screen: `?art=lpc` starts the game with procedural art and
  swaps tiles in once both sheets load (`loadLpcSheets` + `Art.useSheets`); a failed load keeps procedural art.
- `?art=kenney` is not offered (Kenney packs are not downloaded). After the owner's review LPC became the
  default (`?art=classic` opts out, see 16.7); tests cover cell bounds, credits for every sheet, the loader and the style switch.

### 16.3 Keep the jouster-ui control list in sync

**Problem:** the controls list on the `/jouster-quest` page is hand-written HTML, so new keys can be forgotten
(today `Backspace` = back is bound but not listed).

**Plan:**

- Export a `CONTROLS` list from the game libs (`{ keys: ['I'], action: 'items', label: 'items' }`) next to
  `KEY_BINDINGS`, and render the page's list from it with `@for`, so there is one source of truth.
- Add `Backspace` to the "go back" row.
- **Tests:** every bound `InputAction` appears in `CONTROLS`, every key in `CONTROLS` is actually bound, and the
  page renders one row per entry. A new key without a list entry fails CI.
- **Process:** any revision that adds or changes a key updates `CONTROLS` and section 3 "Input" in the same
  commit (added to the work breakdown checklist below).
- **Toggle keys (implemented):** the key that opens a screen closes it again: `I` (items) and `E` (equipment)
  close the field menu from any submenu, `M` closes the map. `X` / `Esc` open the menu and still step back one
  level at a time (closing it from the main menu). On a status page `E` keeps its meaning (equip that member).

### 16.5 Option: isometric view (evaluated, not committed to)

**Question:** switch the world view from top-down to isometric (diamond tiles), using isometric asset packs.

**What stays the same:** maps, collision, movement, encounters, fog *data*, weather *data* and saves all use grid
coordinates, so the game logic is unchanged. Battles (side view), menus, shops and the title screen are
unaffected.

**What changes:**

| Area | Work |
| --- | --- |
| Projection | World renderer maps grid (x, y) to screen ((x − y)·w/2, (x + y)·h/2); camera follows the projected leader |
| Depth sorting | Tall tiles (trees, walls, mountains, signs) are sorted together with characters by (x + y) so the party can walk behind buildings; today tiles draw first, then sprites |
| Controls | Arrow keys point along diamond diagonals on screen; either rotate input 45° (up = north-east) or accept "screen-diagonal" movement; needs play-testing |
| Fog, weather, signs, map overlay, quest pins | Redrawn in diamond shape / projected positions; world map overlay can stay top-down |
| Viewport | 384×216 shows fewer iso tiles; sight radius (sunny 8) and camera need retuning |
| Art | Every tile and character needs an isometric version with 4 diagonal facings; the procedural top-down art cannot be reused, so there is no fallback per tile |
| Tests | Projection round-trip, depth-order and input-mapping tests; scene tests mostly unchanged |

**Style risk (main concern):** Kenney's isometric packs are mostly smooth 3D-rendered art, not pixel art, which
moves away from the 16–32-bit Dragon Warrior / Zelda look in section 1 and toward a Final Fantasy Tactics feel.
Pixel-art CC0 isometric sets exist (e.g. Screaming Brain Studios on OpenGameArt) but their coverage of towns,
caves, characters and monsters must be checked first.

**Effort:** ~2–3 weeks (vs ~1.5–2 for the top-down LPC swap), mostly in rendering, depth sorting and art.

**Decision (2026-11-13):** stay top-down for now (faster to build); isometric may be revisited later. Do the
top-down LPC tile spike first; then, if wanted, a **one-map isometric
prototype** (Aldmere only, behind `?view=iso`) so both looks can be compared in the browser before committing.

### 16.6 Modern widescreen view at native resolution (implemented)

**Goal:** a larger, modern 16:9 view that shows more of the world, with art drawn at its real resolution (no
upscaled 16×16 pixels), while keeping crisp pixel art.

**Today:** 384×216 logical layout at 2× density = 768×432 canvas, 24×13.5 tiles of 32 real pixels. CSS stretches
it to 1152px wide, a **1.5× non-integer** scale that makes some pixels wider than others.

**Options considered:**

| Canvas | Tiles visible (32×32) | Integer scales | Notes |
| --- | --- | --- | --- |
| 768×432 (today) | 24×13.5 | 2.5× to 1080p (not integer) | Smallest view |
| **960×540 (chosen)** | **30×17** | **2× = 1920×1080, 4× = 3840×2160** | ~56% more world on screen; standard 16:9; LPC art 1:1 |
| 1280×720 | 40×22.5 | 1.5× to 1080p (not integer), 3× = 4K | Very wide view; characters look small; towns would need to be ~2× bigger |
| 1920×1080 with 64×64 tiles | 30×17 | 1× | Needs 64px art (LPC would be upscaled 2× again); far fewer pixel-art packs |

**Decision:** **960×540 canvas** (480×270 logical units at 2× density, so the existing layout code, `TILE = 16`
logical units and the renderer's density handling stay as they are). LPC 32×32 tiles and 64×64 characters are
drawn **1:1, never upscaled**; the full canvas is 24-bit colour, so there is no palette limit beyond the art's
own style.

**Display scaling (suggested):**

- The page shows the canvas at the **largest integer scale that fits** (1× = 960 px wide in the normal page;
  2× = 1920×1080 full screen), letterboxed in black, so pixels stay square and even.
- Add a **full-screen toggle** (`F` key and a page button; Fullscreen API) to get the 2× / 4× sizes on big
  monitors. On screens narrower than 960 px it falls back to fit-to-width (non-integer, acceptable on phones).
- Keep `image-rendering: pixelated`.

**What changes:**

| Area | Work |
| --- | --- |
| Screen constants | `SCREEN_W/H` 384×216 → 480×270 in `ui/widgets.ts`; canvas `width/height` 960×540 in the page; page and canvas tests updated |
| HUD and menus | Replace hard-coded positions/heights (title screen y values, class select window 184, menu window 200, map overlay `MAP_AREA_W` 216, battle panel widths, gold/sky boxes) with values derived from `SCREEN_W/H`, so a future size change is one edit |
| Battle scene | Wider field: spread heroes and up to 4 monsters further apart; LPC heroes use their side-facing attack/cast rows at 1:1; monsters drawn at their native size (larger sheet art where available) rather than scaled up |
| Small maps | Aldmere 24×18, Brookhollow 22×15, Goblin Cave 28×20 and the Den 20×14 are narrower than 30 tiles. Camera centres maps smaller than the view, and the area outside is filled: towns get a 4–6 tile decorative border (fields, forest, river) added to their maps; caves show solid rock / darkness |
| Fog and weather | Sight radius stays sunny 8 (17-tile circle; the wider view shows fog at the left/right edges, which suits exploring); revisit after play-testing. Cloud and particle spans already scale with `SCREEN_W/H` |
| Text | The bitmap font is drawn at logical size, so it shrinks ~20% relative to the window. Option: a crisper 2×-density font (finer glyphs, same layout size) if readability suffers |
| Controls list | Add `F` = full screen to `CONTROLS` (16.3) |

**Tests:** canvas is 960×540; every scene renders within `SCREEN_W/H` (no window drawn off-screen); camera
centring for maps smaller than the view; town border tiles are not walkable and don't trigger encounters.

**Effort:** constants and layout ~1–2 days; battle relayout ~1 day; town borders and camera centring ~1 day;
integer scaling and full screen ~0.5 day. Roughly **3–5 days**. Doing it **before** the LPC character work
avoids laying out sprites twice.

**As built:**

- `SCREEN_W/H` = 480×270 logical (960×540 canvas); scene layouts (title, class select, menus, shop, map
  overlay, battle panels and field) are derived from these constants, and text widths use `charsFit(width)`.
- **Small maps:** instead of adding border tiles to the town and cave maps, the camera (`cameraAxis`) centres
  and freezes any axis where the map is no bigger than the view; the off-map area already draws the map's
  outside tile (forest around towns, rock in caves), which reads as a natural border. Map data is unchanged.
- **Scaling:** the page shows the canvas at 1× (960 px; fit-to-width on narrower screens). Full screen
  (`F` or the page button, Fullscreen API) scales to the largest integer that fits (2× at 1080p), with black
  letterboxing. `F` is ignored while typing a name, and is listed in `CONTROLS`.
- Text kept at its logical size (crisp at 1×); a 2×-density font was not needed.

### 16.4 Work breakdown

1. Plan update (this section) — done first, before any code.
2. Controls single source of truth and sync tests (16.3) — smallest, do first. Done.
3. Companion level 1 / party-only XP, save v4 migration and simulator checks (16.1) — done (join bonus used).
3b. Widescreen 960×540 (16.6): constants, layout derived from screen size, integer scaling and full screen,
   camera centring for small maps; screenshots of every scene reviewed. Done.
4. Art spike (16.2): add LPC base / Tile Atlas sheets and `CREDITS.md`; swap tiles behind an `?art=` toggle
   (LPC → Kenney → procedural fallback); owner reviews screenshots before characters (character generator) and
   monsters are converted, and decides on the optional 480×270 viewport. Tile spike done behind `?art=lpc`
   (non-blocking load, no Kenney yet); reviewed and approved by the owner.
4b. LPC characters and monsters (16.7): build script, generated sheets and layout, credits, sprite anchoring,
   LPC as default. Done.
4b2. HD procedural art (16.8): original art redrawn natively at 2? density. Done.
4c. Next: art for the giant toad (the wolf and Alpha Wolf are done, see 16.7). ~~LPC objects~~ (trees and cave
   mouths done, §32; mountains, hills, towns and ruins stay procedural because the atlases have no
   overworld-sized ones), ~~attack and cast animations from the ULPC slash / spellcast rows~~ (done, §29), ~~animated
   slime and bat frames~~ (done, §30).
5. Optional (16.5): one-map isometric prototype behind `?view=iso`, only if the owner asks after the LPC
   spike review.
6. Verify: unit, balance and scene tests, lint, browser screenshots; push to PR #184.

### 16.7 LPC phase 2: characters and monsters (implemented)

- **Build script:** `tools/game-assets/build-lpc-sprites.py` downloads layers from the Universal LPC Spritesheet
  Generator (ULPC) and LPC Base Assets (cached in `tmp/lpc-cache`), composites one recipe per look (body, head,
  hair, clothes, armour, weapon), and writes:
  - `public/game-assets/lpc/characters.png`: 64?64 cells; one row per look (6 classes + 12 NPC looks), columns =
    4 facings ? 2 walk steps; then rows for the humanoid monsters (goblin ?3, skeleton ?3, Goblin King, goblin
    chief, bone captain) in a single left-facing frame; then the wolf ×3 and Alpha Wolf (see below).
  - `public/game-assets/lpc/monsters.png`: 32 px cells for slime ×6 and bat ×3 (LPC Base Assets, hue-shifted
    per variant), facing left; one column per look, one row per animation frame (§30).
  - `art/lpc-sprites.generated.ts` (layout constants) and a generated section of `CREDITS.md` that lists every
    layer's authors and licences (CC0, CC-BY, OGA-BY, CC-BY-SA, GPL); the composited sheets are CC-BY-SA 3.0.
  - Bow walk art exists only as ULPC `walk_128` custom animations; the script centre-crops those to 64 px.
    Missing layers are skipped rather than failing the build.
- **Sizes:** an LPC frame is 64 px drawn at density 2, i.e. 32?32 logical (a figure ~24 px tall on a 16 px
  tile). `tileAnchor(img)` centres a sprite on its tile with the feet on the tile's bottom edge;
  `fitScale(img, box)` scales any sprite into a battle or portrait box, so procedural 16 px and LPC 32 px art
  share the same call sites. `left` is a real frame (LPC) or a mirrored copy (procedural); scenes no longer flip.
- **Monsters face left** because the party stands on the left in battle. Variants keep their stats; only art
  changes. The giant toad has no suitable LPC art yet and stays procedural (the only LPC frog on OpenGameArt is a
  humanoid "Frogman" with a trident).
- **Wolves:** the wolf and Alpha Wolf use the left-facing standing frame of "[LPC] Wolf Animation" (Redshrike,
  commissioned by William.Thompsonj; CC-BY 3.0/4.0, OGA-BY 3.0, GPL 2.0/3.0), a 64×32 frame stood on the bottom
  of a 64×64 cell so battle and map placement need no special case. The build script recolours it per look to
  match the procedural palettes: grey (red eyes), brown (as drawn), white (blue eyes) and a dark, gold-eyed
  Alpha Wolf. The sheet also has bite / run / howl rows for later attack animations.
- **Default art:** LPC is the default (the `?art=classic` opt-out was later removed, see §26). Sheets still
  load non-blockingly, with procedural fallback if a sheet fails.
- **Known limitation:** ULPC has no child hair, so the child NPC is bald.
- **Since §39:** the six class rows moved out of `characters.png`; party members are layered from `paperdoll.png`
  in the gear they wear.
- **Tests:** every humanoid look has a row, every converted monster has all of its variants (and no extra ones),
  every cell is inside the shipped PNGs, credits list the sheets, anchor / fit helpers, sheet vs procedural
  fallback, and (until §26) the `?art=` switch.

### 16.8 HD procedural art at LPC density (implemented)

Goal: the original procedural art should be as pixel dense and detailed as the LPC art, instead of 16 px art
upscaled by EPX.

- **Toolkit:** `art/hd-paint.ts` is a small pure raster painter (`Paint`): shapes (ellipse, box, polygon,
  segment, union / cut / clip), shaded fills with a light direction, sphere shading, rim shade, ordered dither and
  value noise, plus `outline()` (dark, hue-matched selective outline) and `mirror()`. `tone(colour, k)` builds
  hue-shifted ramps: shadows shift cooler, highlights warmer, like hand-made pixel art.
- **Tiles** (`art/hd-tiles.ts`): every tile is painted natively at 32×32 real pixels (density 2) with
  3 to 5 shade ramps, texture noise and per-variant detail; water and lava keep their animation frames.
  Objects (trees, rocks, signs, markers) are separate layers with outlines, so LPC mode can draw them over
  LPC ground (`paintTile(id, frame, variant, false)`).
- **Characters** (`art/hd-characters.ts`): humanoids are 64×64 real cells (32 logical, feet on the bottom
  edge), the same frame size as LPC, so `tileAnchor` / `fitScale` need no special cases. Faces, hair, helmets,
  robes, armour and weapons are layered; `left` is the mirrored `right` frame. Monsters (slime shapes, bat, wolf,
  giant toad, skeleton, goblins, Goblin King) use 64×64 cells facing left; variants keep their colours.
  Shop signs are 32×32 real.
- **Modes:** the game uses LPC sheets plus the HD art for object overlays, monsters without LPC art (giant
  toad, Act II/III monsters) and shop signs. Until the sheets load (or if they fail) everything is HD art.
  The `?art=classic` HD-only mode was removed in §26.
- **Walls vs floors:** town floors must read apart from walls at a glance. Floors are warm (classic sandstone cobble; LPC taupe flagstones instead of the grey cobble), walls stay cool grey brick, and every wall / cave-rock tile (`SHADOW_CASTERS`) drops a soft shadow onto the tile below it. Further options if more contrast is needed: a lit top cap on walls, a 3/4 front face where a wall meets floor, or darker wall tops.
- **Unchanged:** UI, colours, variants and animation frame counts. The engine's EPX
  helpers stay (tested there) but quest no longer uses them.
- **Tests:** paint primitives (shapes, outline, mirror, tone ramps), every tile id paints at 32×32 with opaque
  ground, objects-only layers are transparent around the object, every look / facing / frame paints a 64×64
  figure standing on the bottom edge, every monster shape and sign paints and is distinct.

### 16.9 Mouse and touch controls (implemented)

Goal: the game is fully playable with a mouse, or on a phone or tablet with no keyboard. Keyboard controls are
unchanged and everything below is in addition to them.

- **Engine:** `InputManager` has a pointer API (`pointerDown` / `pointerMove` / `pointerUp`, read through
  `tap`, `pointer`, `pointerMovedThisFrame` and `pointerPresses`) and virtual presses (`press` / `release`) for
  buttons that are not keys. A tap fires when the pointer goes down (more responsive than waiting for release)
  and lasts one frame, so a tap that opens a scene is not also seen by the new scene. `firstStepToward()` is a
  small breadth-first path search that returns the next step towards a goal.
- **Canvas:** the game maps pointer events from page pixels to the 480x270 logical screen
  (`clientToLogical`, which follows the canvas's displayed size, including full screen). Left button / touch is
  the pointer, right-click is cancel (menu / back), the wheel scrolls lists. The canvas has
  `touch-action: none` so drags do not scroll or zoom the page.
- **World:** clicking or tapping a tile walks the party there along the shortest explored, unblocked path
  (warps are only entered if they are the target). Tapping a person, sign or shop counter walks up to it, turns
  to face it and talks or reads; tapping the hero checks the tile in front, like confirm. Holding and dragging
  steers. Gold corner marks show the target. Any direction key, a warp, an event or a battle cancels the walk.
- **Menus:** tapping a row picks it; mouse hover moves the cursor; tapping the top or bottom edge of a scrolled
  list scrolls it. Tapping a message shows the rest of the page, then goes on. In the field menu, tapping the
  main list while a sub-list is open jumps to the tapped entry. Status pages and the world map close on a tap.
  Tapping anywhere outside a menu's window acts like X / Esc: it closes the menu or steps back one level (a
  question's choice list picks its last option, as cancel does). The title list, class select and the battle
  command list opt out (`ListMenu`'s `cancelOnOutsideTap = false`), since they have nothing to close.
- **Battle:** tap a command; tap a monster sprite or an ally's status row to target it. Tapping skips the intro
  and speeds up messages; holding the button fast-forwards like holding confirm. A tap on the result screen
  continues.
- **Name entry:** an on-screen keyboard (A-Z, `-`, `'`, space, delete, BACK and OK) below the name box. Typing
  still works; direction keys do not drive the grid because WASD types letters there.
- **Touch pad (page):** on phones and tablets (coarse pointer and no fine pointer) the page shows a D-pad, A
  (confirm), B (menu / back) and ITEMS, EQUIP, MAP and MUTE buttons; a button under the game shows or hides them
  on any device. Each button sends the matching key to the canvas as a real keyboard event, so the game needs no
  special case; direction buttons repeat while held. Shortcut buttons send `key: 'Unidentified'` so they never
  type letters on the name screen. Buttons prevent the default pointer action so the canvas keeps focus (losing
  focus releases every held key). In full screen the pad floats over the bottom of the screen.
- **Controls list:** `POINTER_CONTROLS` (gestures) and `TOUCH_BUTTONS` (pad buttons) in `ui/controls.ts` are the
  single source of truth for the page's "Mouse and touch" list and pad; tests check that every touch button
  sends a bound key and that together they cover every game action.
- **Tests:** pointer taps and virtual presses, the path search, page-to-screen mapping, menu tap / hover /
  scroll, message taps, tap-to-walk, walking up to an NPC to talk, keys cancelling a walk, tapping the hero, the
  name keyboard layout and typing, and the page's pad (key events, repeat, focus) and lists.
- **Possible follow-ups:** swipe gestures for single steps, a long-press for the field menu, haptics
  (`navigator.vibrate`) on hits, and a saved pad size / position setting.

### 16.10 Much more detailed procedural art (implemented)

Goal: all the generated art should be much more detailed than in 16.8.

- **Supersampling:** `ART_SCALE = 2` in `art/hd-paint.ts`. Painters keep their 2×-density coordinates (32 per
  tile, 64 per character), but every shape, gradient, texture, dither and outline is evaluated on a grid twice as
  fine. Procedural art is now stored at 4 real pixels per logical pixel: 64×64 per tile, 128×128 per character.
- **Detail:** tiles gain finer texture (grass blades, flowers, pebbles, mortar, wood grain, ripples, cracks), and
  characters, monsters and signs gain finer faces, hair strands, cloth folds, armour rivets, scales and highlights.
- **Canvas:** the game canvas is 1920×1080 (`pixelRatio` 4) and still shown at 960×540 CSS pixels, so on
  high-DPI screens and in full screen the extra detail is shown 1:1. The logical screen stays 480×270.
  LPC character sheets stay at their native 2× density; LPC ground tiles are upscaled to 4× so the
  procedural object overlays line up. LPC trees and cave mouths (§32) are drawn at 4× too, which is half their
  native size.
- **Battle sprite density:** battle boxes enlarge mini-bosses (1.5×) and bosses (2×), which would make their
  pixels twice as coarse as the party's. `Art.sharp(sprite, scale)` (with `sharpFactor` in `art/art.ts`) gives
  any sprite drawn coarser than `ART_PIXEL` (½ logical px, the LPC grid) a cached EPX copy at 2× or 4× density
  with the same logical size, so curves and diagonals are re-drawn on the finer grid instead of turning into blocks.
- **Battle backdrops** (`art/hd-backdrops.ts`): the flat colour bands are replaced by painted scenes, cached per
  kind by `Art.backdrop()`:
  - field: dithered sky with haze and sun glow, clouds and birds, a hazy far ridge, round fruit trees and a
    striped, textured meadow with grass tufts, flowers and pebbles;
  - forest: two rows of conifers in front of the ridge, mushrooms on the ground;
  - hills: snow-capped mountains, a rocky mid ridge and a winding dirt path;
  - cave: a noisy rock wall, stalactites, stalagmites, glowing crystals and puddles.

  Each backdrop takes about 0.25 to 0.7 s to paint (Node, full size), once per kind, on the first battle there.
- **Title backdrop** (`paintTitleBackdrop`, cached by `Art.titleBackdrop()`): the flat sky, 1 px stars and
  column mountains are replaced by a painted night scene: a dithered sky with the Milky Way, hundreds of
  coloured stars with glints, a cratered moon with a halo, a dragon crossing the sky, moonlit snow-capped
  mountains, a castle with lit windows and a flag seated on a flat-topped hill (the hill's front crest is
  painted over the castle's foot, so it stands on the hill rather than floating in front of the far range), a road winding to it through a grassy field
  with fireflies, and dark pines framing the edges. Blinking glints are drawn over it each frame. It takes
  about 0.6 s to paint (Node, full size), once.
- **Class and name screens:** draw the same night scene dimmed behind their windows instead of plain black.
- **Battle shadows:** the hard translucent bar under each combatant is replaced by a soft painted ellipse
  (`Art.shadow()`). It follows the combatant's ground position, including diagonal lunges, but stays on
  the ground during hops and victory bounces (`pose(c, false)`).
- **Tests:** specs use `ART_SCALE` for sizes; backdrops are checked for size, opacity, determinism, being
  different per kind and a sky that darkens towards the top; the title backdrop for size, opacity, determinism,
  a dark sky and lit windows; the shadow for a dark centre fading to transparent corners.
- **Possible follow-ups:** pre-paint backdrops while the title screen is idle, time-of-day and weather variants,
  and dedicated backdrops for towns, swamps or the dragon's lair.

---

## 17. Act II: the Southlands (implemented)

Goal: the second act of the story (§6), playable after Act I, with the same balance rules (§4.6) and art density
(§16.10).

### 17.1 Getting there

- A **southern pass** (`P`, a gap between cliffs) south of Thornwick leads off the Greenwood Vale map. The warp uses the
  new `Warp.requires` flag: until `actOneComplete` is set (by the king, after the Goblin King) it shows
  `Warp.lockedLines` instead. A pass guard NPC explains the rule.
- King Aldric's Act I speech now names the pass, and he gets an Act II line once the act is complete.

### 17.2 Maps

| Map | Size | Notes |
| --- | --- | --- |
| The Southlands | 64×48 | Generated from a fixed seed (`data/southlands-gen.ts`): desert (sand, dunes, cacti, mesas) in the west, marsh (reeds, mire trees, bog, water) in the east. Roads in the desert, boardwalks over the marsh, all carved by the same cheapest-path search as the overworld so every landmark is reachable. |
| Sandhollow | 27×15 | Desert town: inn, item shop (adds `potion`, 70 HP), smith (tier-3 weapons), armorer (tier-3 armor), three townsfolk with hints. Shops read their stock from `NpcDef.stock`. |
| Sun Shrine | 22×16 | Sandstone dungeon in the south-west desert; boss: **Sand Wyrm**. |
| Mire Shrine | 22×16 | Sunken mossy-stone dungeon in the south-east marsh, walled in by mossy boulders; boss: **Marsh Witch**. |

Both shrines show on the world map (M) and the quest log tracks them.

### 17.3 Monsters and encounters

| Monster | Where | Notes |
| --- | --- | --- |
| Scorpion | desert | 3 colour looks |
| Sand Worm | desert | 2 looks |
| Lizardman | marsh | 3 looks |
| Wraith | marsh, shrines | 2 looks; undead (maces deal 1.5×) |
| Sand Wyrm | Sun Shrine boss | 330 HP before boss scaling |
| Marsh Witch | Mire Shrine boss | 280 HP before boss scaling |

New encounter tables: `desert`, `marsh` and `shrine`. Battles on desert tiles use a new **desert** backdrop (sky,
mesas, dunes, rippled sand, cacti); marsh tiles use a **marsh** backdrop (grey-green sky, misty dead trees, reeds,
murky pools). Fights inside the shrines use the cave backdrop.

### 17.4 Gear

Tier 3 (sold in Sandhollow): one weapon per family (Sunsteel Sword, Aegis Blade, Mirage Staff, Sun Mace, Fang
Daggers, Dune Knife) and armor, shields and accessories up to +6 DEF.

### 17.5 Balance (checked in `balance.spec.ts`)

- Revision 6 (4.4c): Act II expects a party. Every pair (hero at level 10, companion at 9, tier-3 gear) wins at
  least 90% of desert, marsh and shrine fights with up to 3 enemies. (Was: every class solo at level 10.)
- Every pair (levels 11 + 10) beats each shrine boss at least 70% of the time. (Was: every class solo at level 12,
  ≥ 60%.)
- Every three-class party beats each shrine boss at least 70% of the time at level 10.
- The Sunken Cistern's wardens (36.2): every pair beats each at its rung (levels 8 / 9 / 10) at least 70% of the
  time, and clears all three back to back at level 10 at least 50% of the time.
- Desert fights from level 8 to 11 earn enough gold for the most expensive tier-3 weapon.

### 17.6 Ending Act II

When both shrine bosses are beaten, King Aldric sets `actTwoComplete`, gives 500 gold and shows
"END OF ACT II". The world stays open to explore.

### 17.7 Art

Every Act II tile, monster and backdrop is procedural, at the §16.10 density: sand (3 variants), dunes, sand road,
cactus (3), mesa (3), marsh (3), boardwalk, mire tree (3), animated bog (3), shrine entrances (sandstone and mossy),
mossy boulders (3), the pass, and sun and mire shrine walls and floors. Shrine walls cast shadows.

## 18. Furnished interiors (implemented)

### 18.1 Decor tiles

Furniture is a composite tile id `object@floor` (for example `barrel@wood` or `banner@wall`). The object is
painted over the floor tile's ground, so one painter works on any floor. Some decor is walkable (thrones,
stools, rugs, straw); the rest is solid. Wall shadows use the floor part of the id.

Decor painters include banners, candelabras, plants, bookshelves, potion shelves, an altar, pews, barrels,
kegs, crates, sacks, tables, stools, beds, weapon racks, armor stands, an anvil, a hearth, rugs and chests.
Cave decor: jail bars, straw, bones, a gold pile, a campfire and a crude log throne.

Thrones are tall. The seat sits in its tile and the back is drawn over the tile above (`decorTopOf` /
`Art.decorTop`), so it rises behind the seated king's head.

### 18.2 Counters

Shopkeepers, the innkeeper, the barkeep and the priest stand behind a counter or altar. The hero talks
across any `counter`, `altar` or `jailBars` tile (`talkAcross`).

### 18.3 Aldmere (34x30)

- North: the castle, where the king sits on his throne between guards, a garden and the chapel.
- Middle: the item shop, smithy and armorer, each with a counter and sign.
- South: the tavern, where the barkeep works behind the bar, and the inn, which has beds.
- The town exit is at the bottom middle. A new game starts in the throne room.

### 18.4 Goblin Cave (30x22) and the cell key

- The tunnel from the entrance forks north to the Jailer's den and east to the throne room.
- The Goblin King sits on a crude throne. The prisoner is visible in a cell behind him, behind jail bars.
- The Goblin Jailer guards the key in his den from the start. The key can be won before or after the king.
- The prisoner joins only after the king falls. If the key was won early, the quest is already done when
  the hero reaches the cell.

### 18.5 Merchant access, companion homes and clue spots

- Wandering NPCs never step onto a tile that could block service or a passage (`wanderBlocked`):
  - any tile next to a `counter`, `altar` or `jailBars` tile;
  - any tile next to a standing NPC;
  - doorways and one-tile gaps.
- Benched companions go to a town rest spot (`CompanionSlot.rest`), not back to where they were found.
  The Goblin Cave prisoner and the Thornwick rogue wait at the Aldmere tavern table. A companion
  without a rest spot goes back to its usual place.
- Clue events have their own tiles: a torn fishing net on the lakeshore and a bone-strewn nest in the
  Wolf Den. The Thornwick clue is the ruins' own cobbled square (see ?34).

### 18.6 Turn-by-turn battles

- Battles no longer ask for every party member's command up front. Initiative is rolled at the start of each
  round (`Battle.beginRound`). `nextActor` then hands out turns one at a time:
  - enemies act on their own;
  - a party member gets the command menu, and the chosen action resolves at once (`act`).
- Timers tick once per round (`endRound`): regen, buffs, cooldowns and taunts. Defend lasts until that
  member's next turn.
- The command panel shows whose turn it is and the next two combatants in the order ("NEXT:").
- Items are spent as they are used, so the item menu shows the real count. Cancel no longer steps back
  to the previous member's choice, because that action has already happened.
- The balance simulator still uses `resolveRound`, which chooses every party action at the start of the
  round. Both modes share the same action and AI code.

## 19. Act III: the Frost Peaks (implemented)

Goal: the third act of the story (§6), playable after Act II, with the same balance rules (§4.6) and art
density (§16.10).

### 19.1 Getting there

- A **northern pass** at the top of the Greenwood Vale map, reached by a road from Aldmere, leads to the Frost
  Peaks. Its warp `requires` `actTwoComplete`; until then it shows locked lines. A guard (`northGuard`) explains
  the rule.
- King Aldric's Act II ending now points the hero north.

### 19.2 Maps

| Map | Size | Notes |
| --- | --- | --- |
| The Frost Peaks | 64×48 | Generated from a fixed seed (`data/frostpeaks-gen.ts`): snowfields, drifts, snowy pines, frozen lakes and icy water, ringed by glaciers. Roads are carved by the same cheapest-path search, so every landmark is reachable. |
| Frostgate | 27×15 | Snow town: inn, item shop, smith (tier-4 weapons), armorer (tier-4 armor) and townsfolk with hints. |
| Wyvern Roost | 22×16 | Ice cavern in the north-east peaks. Boss: **Wyvern Matriarch** with a wyvern escort. |

All three places show on the world map (M), and the quest log tracks the Matriarch.

### 19.3 Monsters and encounters

| Monster | Where | Notes |
| --- | --- | --- |
| Ice Troll | pines, roost | Slow and tough |
| Yeti | snowfield, pines | |
| Wyvern | snowfield, roost | Fast |
| Frost Mage | pines, roost | Robed humanoid |
| Wyvern Matriarch | Wyvern Roost boss | 360 HP before boss scaling |

New encounter tables: `snowfield`, `pines` and `roost`. Battles on snow tiles use a new **snow** backdrop.
Fights inside the roost use the cave backdrop.

### 19.4 Gear

Tier 4 is sold in Frostgate:

- Weapons: Frostbrand, Glacier Blade, Aurora Staff, Rime Mace, Icicle Daggers and Wolfsbane Knife.
- Armor: Aurora Robe, Snowcat Leather, Frost Mail and Glacier Plate.
- Shield: Wyvern Shield.
- Accessory: Frost Charm.

The catalogue test allows up to +12 HP and +9 for any other stat.

### 19.5 Balance (checked in `balance.spec.ts`)

- Revision 6 (4.4c): Act III expects a party. Every pair (hero at level 13, companion at 12, tier-4 gear) wins at
  least 90% of snowfield, pines and roost fights with up to 3 enemies. (Was: every class solo at level 13.)
- Every pair (levels 14 + 13) beats the Matriarch and her escort at least 70% of the time. (Was: every class solo
  at level 15, ≥ 60%.)
- Every three-class party beats them at least 70% of the time at level 13.
- The Frozen Quarry's wardens (36.2): every pair beats each at its rung (levels 11 / 12 / 13) at least 70% of the
  time, and clears all three back to back at level 13 at least 50% of the time.
- Snowfield fights from level 11 to 14 earn enough gold for the most expensive tier-4 weapon.

### 19.6 Ending Act III

Once the Matriarch is slain, King Aldric:

- sets `actThreeComplete` and `dragonbaneForged`;
- gives 900 gold;
- shows "END OF ACT III".

### 19.7 Art

Every Act III asset is procedural, at the §16.10 density:

- Tiles: snow (3 variants), drifts, snow road, snow pine, glacier, animated icy water, frozen lake, the roost
  entrance (icicles and bones), and ice walls and floors. Ice walls cast shadows.
- Monsters: new painters for the ice troll, yeti, wyvern (the Matriarch reuses its shape with her own palette)
  and frost mage.

### 17.8 Next

- ~~The finale: Vyrmorth's lair.~~ Done in §21.
- ~~Music loops.~~ Done in §22.
- ~~Smoother walking.~~ Done in §23.
- ~~Status curing at the chapel (§12 deferred list).~~ Done in §28 (poison, with Antidote and Heal cures).
- ~~A Cypress smoke test for `/jouster-quest`.~~ Done in §27.
- ~~LPC wolf art~~ Done in 16.7 (wolf ×3, Alpha Wolf). ~~LPC attack animations (16.4 item 4c).~~ Done in §29.
  Still open: giant toad (no suitable LPC art found; the CC0 "Frogs" pack on OpenGameArt was reviewed in §41 and
  rejected because its frogs stand upright and face the viewer). ~~LPC objects.~~ Done in §32 (trees, cave mouths).
  ~~Animated slime and bat frames.~~ Done in §30.
- ~~Make the classes more distinct (Paladin vs Cleric).~~ Done in §31: the Necromancer replaced the Paladin, and
  the Wizard starts with more Herbs and 2 Tonics.
- Apply the 4.4c suggestions (stronger Act II/III bosses for parties, a party attrition check for areas) once
  play-testing confirms parties find Act II/III too easy.
- ~~Inventory, monster gear drops, item rarity (Common to Legendary), random stat bonuses and selling at shops.~~
  Done in §33, with a simulator loot mode and drop-economy check (33.8). Watch item: well-looted Wizards end
  mini-boss fights in about half the rounds.
- ~~Grind dungeons with respawning mini-mini bosses.~~ Done in §36: the Old Mine (Act I), the Sunken Cistern,
  the Frozen Quarry and the Slag Pits (36.2).
- ~~Encounters seen through the fog start at once, bosses included.~~ Done in §37 (no FIGHT / RETREAT choice;
  bosses rebalanced for a party worn by the walk in).
- ~~Region-specific weather (no snow in the desert).~~ Done in §38.
- ~~Show each party member's armour, shield, accessory and weapon, with a plain look before any armour.~~ Done in
  §39.
- ~~Compare shop gear with what each member wears.~~ Done in §40.
- ~~More save slots.~~ Done in §41 (three slots).
- Deferred: gamepad support.

## 20. Revision 6: solo only before the unlock

The game is not meant to be played alone except before companions can join. Solo balance now covers only the
Prologue and Act I up to each companion's recruit mini-boss (4.1, 4.4b). From Act II on, a party is expected;
a hero who refuses to recruit may be unable to finish the game. The simulator tests every class pair (hero at the
expected level, companion one level behind) and every trio for Act II and III instead of a lone hero, and only
reports how a lone hero would fare (4.4c, 4.6, 17.5, 19.5). The measurements and the suggested tuning are in 4.4c.

## 21. Finale: the Ember Mountains (implemented)

Goal: the last chapter of the story (§6), playable after Act III, with the same party balance rules (§20, 4.6)
and art density (§16.10).

### 21.1 Getting there

- An **ember pass** on the northern rim of the Frost Peaks (`NORTH_LANDMARKS.emberPass`) leads to the Ember
  Mountains. Its warp `requires` `dragonbaneForged` (set when Act III ends); until then it shows locked lines.
  A warden (`emberWarden`) explains the rule.
- King Aldric's Act III ending now points the party to the ember pass.

### 21.2 Maps

| Map | Size | Notes |
| --- | --- | --- |
| The Ember Mountains | 64×48 | Generated from a fixed seed (`data/embermountains-gen.ts`): ash fields, charred woods, basalt, lava rivers and cooled obsidian flats. Roads are carved by the cheapest-path search, so every landmark is reachable. |
| Emberwatch | 27×15 | Last town: inn, item shop, smith (tier-5 weapons), armorer (tier-5 armor) and townsfolk with hints. |
| Vyrmorth's Lair | 22×16 | Obsidian cavern with lava pools at the top of the mountains. Final boss: **Vyrmorth**. |

All three places show on the world map (M), and the quest log tracks Vyrmorth.

### 21.3 Monsters and encounters

| Monster | Where | Notes |
| --- | --- | --- |
| Fire Drake | ash fields, charred woods, lair | Weak to ice |
| Magma Golem | charred woods, lair | Slow and very tough; weak to ice and lightning |
| Dragon Cultist | ash fields, charred woods, lair | Robed humanoid; weak to holy |
| Vyrmorth | lair boss, phase 1 | 700 HP, ATK 39, DEF 24 before boss scaling |
| Vyrmorth Unbound | lair boss, phase 2 | 520 HP, ATK 40, DEF 22 before boss scaling; also weak to holy |

New encounter tables: `ashfield`, `cinderwood` and `lair`. Battles on volcanic tiles use a new **volcano**
backdrop (smoky sky, lava runnels, a volcano cone and drifting embers). Fights inside the lair use the cave
backdrop.

### 21.4 Two-phase final boss

- Vyrmorth attacks as soon as the party can see him (plan §37), with no FIGHT or RETREAT choice. Winning the first
  fight shows his "unbound" lines and starts the second fight at once, with no rest in between (`BossDef.phaseTwo`).
- `vyrmorthDefeated` is set only after the second phase. Losing either phase is a normal defeat (wake at the
  Aldmere inn, half the gold lost).
- The first stats (380/280 HP) made the fight trivial (about 4 rounds), so both forms were raised until a duo
  needs about as many rounds as the Act III Matriarch.

### 21.5 Gear

Tier 5 is sold in Emberwatch:

- Weapons: Dragonfang, Emberguard Blade, Cinder Staff, Obsidian Mace, Ember Daggers and Drake Knife.
- Armor: Ember Silk, Drakehide, Cinder Mail and Dragon Plate.
- Shield: Basalt Shield.
- Accessory: Ember Heart.

### 21.6 Balance (checked in `balance.spec.ts`)

- Every pair (hero at level 16, companion at 15, tier-5 gear) wins at least 90% of ash field, charred wood and
  lair fights.
- Every pair (levels 18 + 17) beats both of Vyrmorth's phases back to back at least 70% of the time. Measured:
  most pairs win 94–100% in about 7.5–11.5 rounds. The weakest pairs have no healer (rogue + ranger 72%,
  ranger + rogue 78%).
- Every three-class party (level 17) beats both phases at least 70% of the time.
- The Slag Pits' wardens (36.2): every pair beats each at its rung (levels 14 / 15 / 16) at least 70% of the time,
  and clears all three back to back at level 16 at least 50% of the time.
- Ash field fights from level 14 to 17 earn enough gold for a tier-5 weapon.
- A lone hero is only reported, not required to win (§20).

### 21.7 Ending

Once Vyrmorth is slain, King Aldric:

- sets `gameComplete`;
- gives 2000 gold (once);
- shows the epilogue and "THE END".

The world stays open afterwards, so the party can keep exploring.

### 21.8 Art

Every finale asset is procedural, at the §16.10 density:

- Tiles: ash (2 variants), charred trees, basalt, animated lava, obsidian walls and floors (3 variants each),
  plus the town, road and lair entrance tiles. Obsidian walls cast shadows.
- Monsters: new painters for the magma golem, dragon cultist, dragon (Vyrmorth) and the burning "unbound"
  dragon. The fire drake reuses the wyvern shape with its own palette.
## 22. Polish: chiptune music (implemented)

Every scene now has a looping chiptune theme, played by the engine's WebAudio sequencer. The melodies are original
compositions for this game (no borrowed tunes), so no extra licence or credit is needed.

### 22.1 Engine

- `MusicTrack` (`libs/game/engine/src/lib/runtime/music.ts`): a tempo plus voices. Each voice has a wave
  (`square`, `triangle`, `sawtooth` or `noise`), a volume and a note string with one token per eighth note:
  a note such as `C4`, `F#3` or `Bb2`, `.` to hold, `-` to rest, `x` for a noise hit and `|` between bars.
- `AudioManager.playMusic(track | null)` loops a track. It schedules notes 0.25 s ahead on a 50 ms timer and
  crossfades over 0.4 s when the track changes. Asking for the track that is already playing does nothing, so the
  game calls it every frame. After a stall (e.g. a background tab) it skips ahead instead of bursting old notes.
- `N` mutes the music as well as the SFX; unmuting resumes the current scene's track.
- Volume channels: every sound goes through a per-channel gain bus feeding a master gain. Channels are Master,
  Music, Ambient (steps, doors), Battle (hits, magic, encounter and victory jingles), Dialogue (message page
  advance), and UI (menu cursor, confirm, cancel, coin). Defaults are Music 5% and every other channel 100%.
  The title screen's OPTIONS entry (after NEW GAME and CONTINUE) and the field menu's VOLUME entry open the same
  volume list (`ui/volume-rows.ts`); up/down picks a channel and left/right adjusts it in 10% steps. Levels are
  saved with the game as an optional `volumes` field (no save-version bump). A change is written straight into the
  stored save (only its `volumes`, never game progress) and into the game in progress. The title screen applies a
  save's levels on load, CONTINUE keeps them, and NEW GAME starts with the current levels. Bad or unknown values
  are clamped or dropped instead of rejecting the save.
- `Scene.music` is optional. `SceneStack.music` takes it from the topmost scene that defines it, so menus,
  dialogs and the world map keep the music underneath. An empty string means silence.

### 22.2 Themes

| Track | Where |
|---|---|
| `title` | Title, class select and name entry |
| `town` | Every map without encounters (the five towns) |
| `overworld` | Greenwood Vale |
| `southlands` | The Southlands |
| `frostpeaks` | The Frost Peaks |
| `embermountains` | The Ember Mountains |
| `dungeon` | Every cave-backdrop map (dungeons and Vyrmorth's Lair) |
| `battle` | Random encounters |
| `boss` | Mini-boss and act-boss fights |
| `finalBoss` | Both Vyrmorth fights |

When a battle ends, the music stops so the victory or defeat jingle plays alone, then the map theme fades back in.

### 22.3 Tests

- Engine (`music.spec.ts`, `engine.spec.ts`): channel defaults (Music 5%, others 100%), clamping, `play` routing
  to the right bus, note frequencies (A4 = 440 Hz), voice parsing, lookahead
  scheduling and looping against a fake AudioContext, no restart for the same track, crossfade, catching up after
  a stall, mute and unmute, no WebAudio, and `SceneStack.music`.
- Quest (`data/music.spec.ts`, `world-scene.spec.ts`): every track parses into whole bars at a sane tempo and
  volume, every map gets a theme, towns keep their theme under dialogs, and encounters and Vyrmorth pick the battle
  and final boss themes.
- Manual: listen in the browser. Each area should have its own loop, battles should switch smoothly and `N`
  should silence everything.

## 23. Polish: smooth walking (implemented)

Walking looked jerky for four reasons, all fixed:

1. **Limping walk cycle.** The LPC sheet kept only two walk frames (stand and one half-stride with the same leg
   forward every time), switched once per tile. `characters.png` now keeps all 9 LPC walk columns, and
   `Art.characterWalk(id, facing, phase)` plays the 8 stride frames over two tiles, so the feet alternate.
   Standing still still uses the stand and step pose (`Art.character`, frames 0 and 1). Classic (procedural) art
   keeps its 2-frame swap.
2. **A pause at every tile.** Each step ended one update before the next began, so the party froze for a frame on
   every tile (11 updates per tile instead of 9.6). A held direction now starts the next step in the same update,
   carrying over the leftover time, unless the step opened a dialog, battle or warp.
3. **No render interpolation.** Updates run at a fixed 60 Hz, but screens refresh at 60 to 144 Hz with uneven
   timing. `GameLoop` now passes `ahead` (seconds since the last update) to `render`, the scene stack hands it to
   the top scene only (0 during fades), and the world scene draws the party, camera and NPCs that far into their
   step.
4. **Leader wobble.** The camera was rounded to whole logical pixels while sprites were drawn at quarter pixels,
   so the leader shifted by up to half a pixel against the screen. The camera now follows the leader exactly and
   the renderer snaps everything to real pixels together.

Tests: `GameLoop` passes the leftover time to render; `SceneStack` passes it only to the top scene; holding a
direction for 10 step times takes 9 steps (8 with the old pause); `characterWalk` picks LPC columns 2..8 and 1
and keeps the procedural swap. Manual: hold a direction across a long field and compare feel on 60 Hz and
120/144 Hz screens.

## 24. Polish: tile animation artifacts (implemented)

With LPC art, animated tiles stepped through their list of look-alike ground cells on every animation frame.
That is right for water, where the ground itself ripples, but fountains (town flagstones) and cave torches only
animate an object on top. Their floor switched to a different flagstone or rock cell every other frame, so each
fountain flashed a square with mismatched seams. `LpcTile.animatedGround` now marks the tiles whose ground moves
(water, bridge, cave water). Every other tile keeps the cell picked by its position, while its procedural
object (fountain spray, torch flame) still animates.

Tests: only water, bridge and cave water cycle ground cells; fountain, torch and cobble keep the same cell on
both frames, both in `lpcGroundCell` and in the cell `Art.tile` draws. Manual: watch the Aldmere fountain and a
cave torch for a few seconds. The floor under them should no longer flicker, and water should still ripple.

**Seamless floors.** Plain floor tiles still showed thick double grout lines and cracks cut off at tile edges.
The flagstone list mixed the centre of the LPC 3x3 flagstone patch with its four corner pieces. Corner pieces
carry the patch's outer grout border, so wherever two met, the seam doubled up. Wood mixed a plank cell with
board ends on both sides with one that has a board end on one side, and the wall mixed a brick course with the
frame's bottom line. Each list now holds only fill cells: flagstone `t(17,27)`, wood `t(17,20)` and wall
`o(4,13)`. A test decodes the real atlases and checks that every ground list mixes only cells with matching
edges and no border lines on opposite sides. It fails on the old lists.

## 25. Polish: connected bridges and boardwalks (implemented)

Bridges and marsh boardwalks used to be drawn as one horizontal strip, so a road that stepped north or south
left gaps between the decks. They are now connection-aware. Each deck runs an arm out to every neighbour it
links to (another deck, a road, a town or an entrance). Straight runs go either way, and corners, T-junctions
and crossings join up. A dead end runs straight through its tile. A deck with no links spans across the water
around it. Inside a 2×2 block of decks the inner corners are filled, so the block has no hole. Planks turn with
the run, and bridge rails only line the closed sides.

`walkwayMask` (in `art/hd-tiles.ts`) works out the connections from the neighbouring tiles. `WorldScene` passes
that mask as the tile variant (256 cached variants per walkway tile), and every other tile keeps its
position-based variant.

Tests (`hd-art.spec.ts`): masks for straight runs, corners, T-junctions, dead ends, water-only decks and 2×2
blocks. Every pair of joined orientations meets along the same edge pixels, and 2×2 corners line up. Manual:
follow the zigzag boardwalk across the Southlands marsh and the river bridges on the overworld.

## 26. One art style: hybrid LPC + procedural (implemented)

The `?art=classic` toggle (procedural art only) is removed; it was a comparison aid during the LPC spike and no
longer worth keeping in step with the main look. The game always uses the hybrid: LPC sheets load in the
background, and the HD procedural art draws object overlays, monsters and signs the sheets do not cover, and
everything while the sheets load or if they fail. `JousterQuestOptions.art`, `artStyleFromQuery`, `ArtStyle` and
`Art.style` are gone; `Art.hasSheets` reports whether sheets are in use. The procedural art itself stays, because
the hybrid needs it.

Tests: the sheet switch tests use `Art.hasSheets`; the page test no longer passes an art option.

## 27. Cypress smoke test (implemented)

`apps/jouster-ui-e2e` was the untouched Nx scaffold, and it pointed at a project that does not exist. Its web
server now runs `jouster-ui:serve`, its tsconfig resolves modules as `node` (the root `bundler` setting is not
valid with CommonJS), and its ESLint config extends the root flat config. The scaffold spec and helpers are gone.

`src/e2e/jouster-quest.cy.ts` (tagged `@smoke @CI`) drives the real game in a browser. The game draws to a
canvas, so the spec reads the top scene from the canvas's `data-scene` attribute (`data-automation-id` is
`jouster-quest-screen`) and the save from `localStorage`:

1. **New game:** title → class select → name entry → intro message → world; the field menu opens and closes; no
   save is written.
2. **Save and continue:** a fixture save stands on the inn rug in Aldmere. The spec continues it, steps up to the
   counter, rests (the inn takes gold, heals and saves at the new tile), reloads and continues again.

Keys go to the canvas as `keydown`/`keyup` pairs held for a few frames, because the game reads held directions
per frame. `questPressUntil` presses a key until a check passes, and after each press waits up to 0.6 s for the
check before pressing again: during a 0.25 s scene fade the old scene id stays on the canvas and input is dropped,
and a repeated Enter would land in the next scene.

Run it with `npx nx e2e jouster-ui-e2e`, or against a running `nx serve jouster-ui` with
`npx cypress run --project apps/jouster-ui-e2e`.

## 28. Poison and cures (implemented)

Poison is the first lasting status effect. It gives the chapel something to cure and makes Antidotes worth buying.

| Rule | Detail |
| --- | --- |
| Sources | A landed melee hit from a venomous monster: Scorpion and Scorpion Queen 30%, Marsh Witch 25%, Wyvern and Wyvern Matriarch 20%. Act I has none, so solo play before the unlock is unchanged (§20). |
| In battle | At the end of each round a poisoned member loses `max(1, floor(maxHp / 12))` HP. Poison never knocks anyone out: it stops at 1 HP ("X is weakened by poison."). |
| In the field | Lasts after battle. A poisoned member loses 1 HP every 4 steps on any map (never below 1) and gets no walking HP regen; MP regen is unchanged. |
| Cures | **Heal** (Cleric; the Paladin's Heal too, until §31) also cures, even at full HP; **Antidote** (10 g, every item shop); the chapel's new **CURE** option (5 g per poisoned member); resting at the inn, a revive, a KO, or waking after defeat. |
| Display | `PSN` replaces the level and the HP bar turns purple in the party status; the status page says POISONED. Battle shows a purple damage float and "CURE" sparkles. |
| Saves | `PartyMember.poisoned` is optional; save version 4 is unchanged and older saves load as unpoisoned. |

The balance simulator models poison inside each battle but does not carry it between simulated fights; the
4.4 targets still pass.

Tests (`poison.spec.ts`): poisoning from venomous monsters only, round damage and the 1 HP floor, Heal, Antidote
("But nothing happens." on a healthy ally) and revive cures, carrying poison in and out of battle, field drain,
inn rest, save validation, field-menu restores, and that every item shop sells Antidotes. Manual: let a Southlands
scorpion poison someone, walk a few steps, then try the chapel's CURE, an Antidote and Heal.

## 29. Attack and cast animations (implemented)

Party members now swing, thrust, shoot and cast with the ULPC action rows instead of only stepping in or hopping
(16.4 item 4c). Merged in PR #212. Since §39 the poses are layered from `paperdoll.png` in each member's gear, and
`actions.png` is gone; the timing and fallbacks below are unchanged.

| Class | Attack (and damaging skills at enemies) | Spells |
| --- | --- | --- |
| Warrior, Necromancer (§31), Cleric, Rogue | Slash, 6 frames (oversize weapon layers where the weapon has them) | Necromancer and Cleric: spellcast, 7 frames |
| Wizard | Staff thrust, 8 frames | Spellcast, 7 frames |
| Ranger | Bow shot, 13 frames (Aimed Shot and Volley too) | none |

- **Sheet:** `build-lpc-sprites.py` composites each class's east-facing action row from the same layers and
  recolours as its walk sheet into `actions.png` (one row per class and action, 70×60 cells cropped to the union
  of all poses). `LPC_ACTIONS`, `LPC_ACTION_CELL` and `LPC_ACTION_ORIGIN` in the generated TS give each row's
  frame count and the offset that keeps the body where the standing frame draws it (ULPC's bow-shoot body sits
  1 px left of the walk frames, so the script nudges it back; every pose's first frame matches the standing head).
  Layers with no ULPC animation
  (the gnarled staff, arming sword and mace have no spellcast) are skipped and reported, so those weapons are
  sheathed while casting.
- **Timing:** a melee pose plays over the 0.6 s lunge, so the weapon connects on the frame the hit lands (0.32 s).
  Ranged attacks and spells play in place over 0.5 s / 0.6 s and replace the hop; projectiles keep their old timing.
- **Fallbacks:** NPC and enemy turns, Defend, items and support skills keep the old motion. Without the LPC sheets
  (procedural art), `Art.characterAction()` returns nothing and battles look as before.

Tests: `lpc-sprites.spec.ts` checks that every class has an attack pose, the casters have a cast pose, rows and
frames fit inside `actions.png`, credits list it, and that `characterAction` steps through frames with the right
crop and offset. `battle-scene.spec.ts` checks that attacks and spells start a pose that ends with its duration,
that classes without a pose keep the hop, and that enemies, Defend and ally buffs never pose. Manual: fight with
each class (or a full party) and watch the swing, thrust, shot and cast frames line up with the damage numbers.

## 30. Animated slime and bat (implemented)

Slimes and bats used a single standing frame from the LPC Base Assets and bobbed 1 px like the procedural art.
They now play the sheets' own left-facing frames (16.4 item 4c).

| Monster | Frames (source columns, in play order) | Speed |
| --- | --- | --- |
| Slime ×6 looks | rest, squash, stretch, squash (0, 1, 2, 1) | 6 fps |
| Bat ×3 looks | wing beat (0, 1, 2, 1) | 10 fps |

- **Sheet:** `build-lpc-sprites.py` writes `monsters.png` with one column per look (as before) and one row per
  frame (288×128). Row 0 is the old standing frame. `LPC_MONSTERS` entries gain `frames` and `fps`;
  characters-sheet monsters (goblins, skeletons, wolves, bosses) have one frame. `characters.png` and
  `actions.png` are unchanged.
- **Drawing:** `Art.monster(spriteId, variant, time)` picks the frame from `time` (wrapping, negative times
  included) and caches each frame. `Art.isAnimatedMonster()` tells callers to skip their 1 px idle bob. Battles
  offset each enemy's clock by its position, so a pack of slimes doesn't squash in lockstep; world-map monster
  NPCs animate too.
- **Fallbacks:** procedural art and single-frame LPC monsters ignore `time` and keep the bob.

Tests: `lpc-sprites.spec.ts` checks that every slime and bat look has several frames inside `monsters.png`,
characters-sheet monsters have one, `monster()` steps down the column over time with the right crop, wraps and
caches per frame, and that only those sheet monsters report as animated. Manual: fight slimes and giant bats on
the Greenwood plains and in the forest, and watch them squash and flap out of step.

## 31. Necromancer replaces the Paladin; Wizard starting kit (implemented)

The Paladin (sword-and-shield, Heal, holy strikes, faster field regen) overlapped too much with the Cleric. It is
replaced by the **Necromancer**, a dark caster with a scythe who survives by draining HP from foes. The Wizard,
who is fragile when alone, also gets a bigger starting kit.

| Necromancer | Value |
| --- | --- |
| Base stats | HP 22, MP 14, ATK 8, DEF 5, AGI 5, MAG 9 (growth per level: HP 5, MP 4, ATK 1, DEF 0.5, AGI 0.5, MAG 1.75) |
| Drain Life (L1, 3 MP) | Dark magic, power 5 + MAG; heals the caster for half the damage dealt (minimum 1) |
| Curse (L3, 2 MP) | One enemy's ATK × 0.7 for 3 rounds (new `debuff` ability effect) |
| Blight (L5, 5 MP) | Dark damage to all enemies (power 3 + 0.6 × MAG); 50% chance to poison each one, never bosses |
| Soul Harvest (passive) | +2 MP whenever an enemy falls (only while below max MP) |
| Starting kit | Bone Scythe; +1 Herb |

- **Scythes:** Bone (T1), Grave (T2), Dune Reaper (T3), Frostreap (T4) and Soulfire (T5) take the old Paladin
  blades' slots in each tier's weapon shop. They give ATK and some MAG, and hit undead for ×1.25 (Maces
  stay at ×1.5). Without that bonus the Necromancer won only ~13% of solo fights against the Bone Captain and
  Skeleton (both resist dark); with it, the solo mini-boss check passes.
- **Gear:** shields and plate are now Warrior-only. The Necromancer wears the casters' robes and leather.
- **Wizard kit:** +2 Herbs (5 total) and 2 Tonics at the start (`ClassDef.startingItems`), so a solo Wizard can
  refill MP in the first fights.
- **Engine:** abilities can set `drainPercent` and `poisonChance`. `debuff` applies a stat multiplier to an
  enemy. Combatants can set `mpOnKill`. The battle scene floats "CURSED" over a cursed enemy. The balance
  simulator casts Curse on a boss that isn't already weakened (keeping 3 MP spare), and counts Drain Life's healing when picking moves.
- **Saves (v5):** v4 saves migrate when loaded. Paladins, both party members and companions, become
  Necromancers. Paladin blades in the inventory or equipped turn into the scythe of the same tier. Shields and
  armor the new class can't wear go back to the bag, and HP/MP are clamped to the new maximums.
- **Art:** the HD painter draws a hooded Necromancer with a scythe. The LPC sheet uses a male skirt, long
  sleeves, a hood and the ULPC scythe (CC-BY-SA 3.0, bluecarrot16; the ULPC robe is female-only). The scythe
  has a slash pose but no spellcast pose, and `actions.png` cells are now 74 px wide.
- **Class select:** the class list is sized to its longest name, so "NECROMANCER" fits. The SKILLS column sits
  past the longest role ("HOLY FIGHTER / SUPPORT" used to run into the Cleric's first skill).

Tests: `necromancer.spec.ts` covers the class, scythes and gear rules, Drain Life, Curse, Blight (poison, never
on bosses), Soul Harvest, both starting kits and the v4→v5 migration. `title-scene.spec.ts` renders class select
for every class and checks that names fit the list and no text overlaps on a row. The balance, party, equipment, save,
side-quest, title and LPC specs now use the Necromancer instead of the Paladin. On the dev workstation Node
20.19.2 (and, less often, 20.12.1) crashes inside V8 while running `balance.spec.ts`. This happens on `main`
too ("Invalid bytecode" even with `--jitless`), so it is a machine problem, not a code one. All 686 balance
tests pass when run in smaller `-t` groups on Node 20.12.1. Manual: start a new game as a Necromancer and as a Wizard and play solo up to the Goblin King, and
load a v4 save with a Paladin.

## 32. LPC trees and cave mouths (implemented)

With the LPC sheets loaded, forests, lone trees and cave entrances used to paint the procedural tree or cave
over LPC grass. They now use objects cut from `terrain_atlas.png` (16.4 item 4c). The atlases are already
credited, so `CREDITS.md` is unchanged.

| Tile | Looks (by tile variant) |
| --- | --- |
| `forest` | Oak, pine, dark pine |
| `tree` | Oak, pine, sapling |
| `caveEntrance` | Cave mouth |

- **Manifest:** `LPC_OBJECTS` in `lpc-manifest.ts` lists each look as atlas pieces (`LpcPiece`) placed in an
  `LpcObject` box with a `base` line, the row where the object meets the ground. A pine is its canopy over a
  short trunk-with-shadow piece. The look follows the tile's variant, as the procedural trees do.
- **Art:** `Art.tile()` gives these tiles bare LPC ground (no procedural overlay). `Art.tileObject(id, variant)`
  returns the composed sprite at 4× density (half the native LPC size, the same scale as the procedural
  overlays) and its offset from the tile: centred, with its base on the tile's bottom edge. It returns null
  without sheets, so procedural art is unchanged.
- **Drawing:** objects are bigger than a tile (a pine is about 21×30 logical px). `WorldScene.render` draws them
  after all the ground, depth-sorted by row with the NPCs and the party: canopies overlap the tile above and
  the trees behind them, and a tree in a row below a character covers that character's legs, so nobody is drawn
  over a canopy in front of them. Each object sorts just above its own row (`OBJECT_DEPTH_BIAS`), so someone
  standing on a walkable forest tile is drawn over that tile's tree. A walker mid-step sorts by the lower of
  its two rows, so it isn't covered by a tree for most of a step and then suddenly drawn in front at the end.
  Because the objects now come after the season wash,
  each one is drawn as `Art.tinted(sprite, tints)`, a cached copy with the same wash (`seasonTint` in
  `weather-fx.ts`) laid over its own pixels. The pass reaches one tile past each side and two rows below the
  screen, so trees just off screen still show their tops.
- **Kept procedural:** mountains, hills, towns, ruins, torches and the Act II/III scenery. The LPC atlases have
  only cliff and building pieces, not overworld-sized mountains or towns, and the LPC torch doesn't animate.
- **Town exits:** taller trees hid the gap in a town's tree border, so the way out was hard to see.
  `exitRoads(map)` in `maps.ts` finds each warp within three solid tiles of the map edge. It runs a road from
  the warp through the border and past the edge, using the warp's floor (cobble in towns). In towns,
  `WorldScene` draws those tiles as that floor with no tree on them. The road continues `EXIT_ROAD_BEYOND`
  tiles past the edge, enough to leave the screen in any direction, so the exit reads as a road out of town.
  Only the drawing changes: the border stays solid, and stepping on the gate still warps.

Tests: `lpc-manifest.spec.ts` checks that every object tile has LPC ground and one look per tile variant, that the pieces
fit their object box, and that each piece is a whole sprite in the atlas: mostly opaque, with a transparent ring around it
except at listed seams (a canopy on its trunk, the cave cut from a tiled cliff). It also checks that
`tileObject` returns null without sheets, gives a cached 4× sprite with sheets, and that `tile()` skips the
procedural overlay only on object tiles. `lpc-sprites.spec.ts` checks that `Art.tinted` lays each wash over the
sprite with `source-atop`, keeps its size and caches the latest tint. `world-scene.spec.ts` renders the overworld
by a forest and checks that objects come after all the ground, that trees in rows above the party are drawn
before it, and that trees in rows below it are drawn after it. It also renders Aldmere's south
gate and checks the road is cobble with no tree on it down to the bottom of the screen. `content.spec.ts` checks
Aldmere's road tiles, that every town gets a road and that roads only replace border tiles inside a map, and
that warps deep inside the overworld get none. Manual: with LPC art on, walk
through the forests near Aldmere and past a cave entrance. Look for overlapping canopies, trees cut off at
the screen edge, and the party drawn over trees. Walk to each town's gate and check that the road out is plain to see.

## 33. Inventory, loot and item rarity (implemented)

Feedback: monsters should sometimes drop common gear that can be equipped or sold. Buying gear must not sell the
piece it replaces. Items should have rarity levels (Common, Uncommon, Rare, Epic, ...) and random stat bonuses,
and anything bought in a shop is Common.

### 33.1 Today (what changes)

- `state.inventory` is a `Record<string, number>`: consumables and gear are counted by id, so two Iron Swords are
  identical. Members wear base ids (`weaponId`, `armorId`, `shieldId`, `accessoryId`).
- Buying gear puts it in the bag and offers "Equip it now?". Equipping sells the replaced piece for half its
  price on the spot (`ShopScene.tradeIn`). There is no SELL option anywhere.
- Monsters drop only consumables (`MonsterDef.drops`, rolled in `Battle.rewards()`).

### 33.2 Rarity

| Rarity | Colour | Tag | Bonus rolls | Value × | Where from |
| --- | --- | --- | --- | --- | --- |
| Common | white | `C` | 0 (shop), 0–1 (drop) | 1 | Shops, common monsters |
| Uncommon | green | `U` | 1 | 1.5 | Common monsters (rarely), mini-bosses |
| Rare | blue | `R` | 2 | 2.5 | Common monsters (very rarely), mini-bosses, bosses |
| Epic | purple | `E` | 3 | 4 | Mini-bosses, bosses |
| Legendary | orange | `L` | 3, all at the top of the range, plus 1 more | 6 | Act bosses and the finale only |

- The tag letter is always shown next to the colour (`[R] IRON SWORD`), so rarity never depends on colour alone.
- **Shop items are Common with no bonus rolls**, so the shop list shows exact stats and the simulator's "best
  affordable gear" stays deterministic.

### 33.3 Random stat bonuses

- Each bonus roll picks a stat from HP, MP, ATK, DEF, AGI and MAG and adds it on top of the item's base stats.
  Rolls on one item use different stats, so they never stack on the same one.
- **Size by item tier** (`t` = 1–5): ATK/DEF/AGI/MAG `+1..t+1`, HP/MP `+4..4×(t+1)`. Rare and above roll in the
  upper half of the range; Legendary rolls the top value.
- **Weighting:** stats the item's slot already gives (ATK on weapons, DEF on armor and shields) are half as likely,
  so bonuses add variety instead of just bigger numbers.
- **Names:** the base name, plus a suffix from the largest bonus: *of Might* (ATK), *of Warding* (DEF), *of Haste*
  (AGI), *of Sorcery* (MAG), *of Vigor* (HP), *of Spirit* (MP). For example `[R] IRON SWORD OF HASTE  ATK+10 AGI+2 MP+6`.
  Commons with no bonus keep the plain name.
- Bonuses are rolled once, when the piece drops, and saved with it.

### 33.4 Inventory model

- **Consumables** stay counted by id in `state.inventory`.
- **Gear becomes item instances** in a new `state.gear: GearItem[]`:
  `{ uid, baseId, rarity, bonus: Partial<Stats> }`. `uid` comes from a new counter, `state.nextGearUid`.
- **Members wear instances:** the four slot fields hold a `GearItem` (the weapon is always set). `memberStats` adds
  the base def's stats and then `bonus`. Battle code that reads the weapon family, hits or undead multiplier
  uses `baseId`.
- **Bag limit:** 40 gear pieces (consumables are not limited). Nothing is ever sold automatically, because there
  is no merchant in the field.
- **Bag full when gear drops:** after the victory window, a **Bag full** window opens for each new piece:
  "Your bag is full. Found [U] Leather Armor of Haste." with two choices:
  - **DROP AN ITEM:** opens the bag list (same layout as the GEAR tab, with the new piece's stats shown for
    comparison). Pick a piece to leave behind; the new piece takes its place. CANCEL returns to the two choices.
  - **LEAVE IT:** the new piece is left behind.
  - Leaving behind a Rare or better piece (either the new one or one from the bag) asks for confirmation. Dropped
    pieces are gone for good; there is no ground pile to come back to. Worn gear isn't in the bag list, so it can't
    be dropped here. With several drops in one battle, the window repeats once per piece, in the order found.
- **Other ways the bag can overflow:**
  - *Unequip* in the EQUIP menu is blocked when the bag is full ("Your bag is full.").
  - *Buying* gear at a shop with a full bag is refused ("Your bag is full. Sell something first?") and jumps to
    SELL, since a merchant is right there.
  - *A companion leaving* with a full bag opens the same Bag full window for each returned piece.
- **Companions leaving:** `returnGear` moves their worn instances into the bag, as it does with ids today; the
  class's starting weapon stays with them.

### 33.5 Buying, equipping and selling

- **Buy:** the piece goes into the bag as a Common instance. The shop still asks "Equip it now?" with the members
  who can use it, plus LATER. Equipping moves **the replaced piece into the bag** ("Rowan equips the Iron Sword.
  The Bronze Sword is in your bag."). The automatic half-price trade-in is removed.
- **Shop menu:** BUY / SELL / LEAVE. Every shop (item shop, smith, armorer) buys anything, so you can sell a whole
  haul at one counter.
- **Sell list:** consumables (with counts) and every gear piece in the bag, each with its rarity tag, its bonuses
  and the sell price. Worn gear isn't listed; unequip it first. Selling Rare or better asks for confirmation.
- **Sell price:** `max(1, floor(value / 2))`, where `value = round(base price × rarity multiplier) + 5 × tier ×
  bonus rolls`. Rarity multipliers: Common ×0.15, Uncommon ×0.3, Rare ×0.75, Epic ×1.5, Legendary ×2.5 (lowered
  from ×1–×6 by the 33.8 economy check). For drops of starting gear (price 0), the base price is a tenth of the
  cheapest weapon of the tier above, so a Common Bronze Sword still sells for a few gold.
- **EQUIP menu (field, `E`):** the choice list shows instances with the rarity colour and tag, the bonuses and the
  usual stat change (`ATK 14>17 AGI 6>8`). Identical Commons with no bonus are grouped as one line with a count.
  Under the list, a comparison window (`scenes/gear-compare.ts`) shows NOW (the worn piece) and NEW (the
  highlighted piece, or REMOVE), each with its rarity colour and own stats, then every member stat as
  `before > after` with the change in green (gain) or red (loss), and the new piece's description.
- **BUY list:** since §40, each piece is compared with what every party member wears.
- **ITEM menu (`I`):** two tabs, ITEMS (consumables, as today) and GEAR (all pieces in the bag, sorted by slot,
  then tier, then rarity, with who can use each piece).

### 33.6 Monster loot

- **Gear drop chance per monster**, rolled on victory with the battle RNG after gold and consumable drops:
  common monsters 15% (raised from 6% after play-testing: about 1 drop in 11 fights felt like none), mini-bosses 60%, bosses 100%. A new optional `MonsterDef.gearChance` overrides the default.
- **Loot tier:** the region's shop tier (Act I outskirts 1, Act I after the Goblin Cave 2, Southlands 3, Frost
  Peaks 4, Ember Mountains 5). A monster can set `lootTier`, or it comes from the encounter area.
- **Base item:** a random weapon, armor, shield or accessory of that tier. Pieces someone in the current party can
  use are weighted 3:1, so most drops are useful but there is still something to sell.
- **Rarity odds:**

| Source | Common | Uncommon | Rare | Epic | Legendary |
| --- | --- | --- | --- | --- | --- |
| Common monster | 75% | 20% | 5% | — | — |
| Mini-boss | — | 50% | 38% | 12% | — |
| Boss | — | — | 60% | 35% | 5% (act bosses and Vyrmorth only; otherwise Epic) |

- **Engine change:** `Battle.rewards()` returns which enemies dropped gear (`gearDrops: { monsterId, tier }[]`).
  Picking the base item and rolling rarity and bonuses (`rollLoot` in `state/loot.ts`) is game data, so it lives in
  the quest lib. It runs once per victory with the same RNG, and the result is cached so re-reading rewards never
  rolls twice.
- The victory window lists each piece found: `Found [U] Leather Armor of Haste!`.
- The Rogue's Steal stays consumables and gold only.

### 33.7 Save

- `SAVE_VERSION` 6. Migration from v5 (and older saves through the existing chain):
  - each gear id counted in `inventory` becomes that many Common instances in `gear`;
  - each worn id becomes a worn Common instance;
  - `nextGearUid` starts after the last uid used.
- Validation: unknown `baseId`, an unknown rarity, a bonus key that isn't a stat, a bag over the limit, or a worn
  piece the class can't use make a save invalid, as unknown gear ids do today.

### 33.8 Balance

- Drops add power and gold, and enemies were tuned without them. The simulator gains a **loot mode**: at each
  4.6 checkpoint the party wears the best shop gear plus the *expected* loot for the battles fought so far
  (average rarity, mid-range bonuses). Every 4.6 target must still pass. If areas become too easy, lower the
  common-monster `gearChance` before touching rarity odds.
- **Economy check (15.2):** add the expected sell income from drops. A solo hero must still not afford the
  tier-2 weapon much earlier than today; target no more than one level earlier. If selling makes it too early,
  lower the value multipliers.
- Cap: at most one Legendary per act boss, and only on the first win (`flags.loot:<bossId>`), so replaying a boss
  can't farm Legendaries. Leaving a Legendary behind in the Bag full window is final, so its confirmation says so
  ("This Legendary can't be found again. Leave it?").

**Implemented** (`balance/loot-mode.ts`, `balance/loot-balance.spec.ts`; shared kits moved to `balance/kits.ts`):

- **Expected haul:** each stretch of the expected path (random fights in an area from one level to the next, or
  a boss fight shared by the party) adds drop chance × rarity odds × the chance the piece lands in a slot the
  class can use (the 3:1 weighting). Random fights are counted by XP, so the per-member haul doesn't depend on
  party size.
- **Loot mode** (`withExpectedLoot`): in every slot where the member has probably found a piece (expected count
  of that rarity or better ≥ 1), it wears that many bonus rolls at mid-range values on the stats it wants most
  (attack stat, DEF, HP, AGI, ...); an empty slot gets the best piece of the loot tier. It leans generous on
  purpose, so "still a fight" runs against a well-looted party.
- **Checks:** the Goblin King, the shrine bosses, the Wyvern Matriarch and both of Vyrmorth's forms stay a fight
  (≥ 4 rounds and ≥ 2/3 of the no-loot length; boss pairs keep ≥ 70% wins); mini-bosses keep the 4.6 ≥ 60%
  win rate; area pairs keep ≥ 90%. All pass with the 15% common drop chance, so it stays.
- **Watch item:** mini-boss fights were already short (about 3.6–6 rounds) without loot, and loot roughly halves
  them for the Wizard (Bone Captain 4.5 → 2.1 rounds), because MAG bonuses stack on every slot. Revisit if
  play-testing finds the mini-bosses trivial.
- **Economy:** with the first value formula a Greenwood slime drop sold for ~53 gold on average against ~2.6 gold
  per fight, so a solo hero could afford the tier-2 weapon 2.6 levels early (1.7–2.1 levels for tiers 3–5).
  Starting gear was valued at the full tier-2 price, and every drop resold for half a same-tier shop piece. The
  multipliers, the per-roll bonus value (15 → 5 × tier) and the starting-gear base price were lowered (see
  33.5). Now every area's next weapon comes no more than one level earlier with sales, and Greenwood sales add
  less per fight than fight gold.

### 33.9 Work breakdown

1. `data/rarity.ts` (rarities, colours, tags, value multipliers, odds) and `state/loot.ts` (`rollLoot`,
   `itemName`, `sellValue`) with seeded unit tests.
2. `GearItem` state, `memberStats` with bonuses, equip/unequip/returnGear on instances, save v6 and migration.
3. Shop: remove the automatic trade-in, and add BUY/SELL and the sell list with confirmation for Rare+.
4. Field ITEM tabs and the EQUIP list with rarity and bonus text.
5. Engine `gearDrops`, monster `gearChance`/`lootTier`, loot in the victory window, and the Bag full window
   (drop an item from the bag or leave the new piece).
6. Simulator loot mode and economy check; tune the drop chances.
7. Plan, controls list and README updates; a Cypress smoke step that opens the shop's SELL list.

### 33.10 Tests

- `loot.spec.ts`:
  - rarity frequencies over 10,000 seeded rolls fall within ±2% of the tables;
  - bonus counts and ranges match each rarity and tier;
  - there is no duplicate stat on one item;
  - names come from the largest bonus;
  - sell values match the formula.
- `equipment.spec.ts`:
  - buying and equipping puts the old piece in the bag, with no gold gained;
  - unequip and companion return keep instances intact;
  - stats include bonuses.
- `shop` specs:
  - SELL lists bag gear but not worn gear;
  - selling Rare+ asks first;
  - every shop buys every kind of item.
- `game-state.spec.ts`: v5 → v6 migration and the validation failures above.
- `rewards.spec.ts`:
  - gear drop chances by monster kind;
  - bag full: dropping a bag piece swaps in the new one, LEAVE IT keeps the bag unchanged, no gold is gained,
    worn gear is never offered, Rare+ asks first, and several drops each get their own prompt;
  - unequip is blocked and a companion's returned gear prompts when the bag is full;
  - the one-Legendary-per-boss flag.
- `balance.spec.ts`: the 4.6 targets in loot mode and the updated economy check.

### 33.11 Decisions (revisit after play-testing)

- Five rarities: Common, Uncommon, Rare, Epic and Legendary. Legendary is rare enough to stay special.
- Shop Commons have no random bonus (exact stats, fair prices). Only drops roll bonuses.
- Every shop buys everything; worn gear must be unequipped before it can be sold.
- Bag limit 40 gear pieces. When the bag is full you choose: drop a piece from the bag or leave the new one.
  Nothing is auto-sold, since there is no merchant in the field.

### 33.12 Implementation notes

What shipped differs from the plan above in these ways:

- **Worn gear:** the base-id slot fields (`weaponId`, `armorId`, ...) are still the source of truth, so battle code
  and older saves need no changes. `member.worn[slot]` holds the instance only for pieces with a rarity or bonus
  (an entry counts only while its `baseId` matches the slot). Worn plain Commons are implicit and get a fresh uid
  when they're taken off.
- **Engine:** `BattleRewards.gearDrops` is a `string[]` of monster ids. The loot tier comes from a per-monster
  `LOOT_TIER` map in `data/rarity.ts` instead of a `MonsterDef.lootTier` field; default drop chances come from
  `GEAR_DROP_CHANCE` (15% / 60% / 100%).
- **Victory window:** shows `Found: Rare Iron Sword of Haste!`, plus "Your bag is full." when the piece is
  waiting in `state.pendingGear`. The Bag full window opens on the field once the battle closes.
- **Bag full from other places:** a companion's returned gear that doesn't fit waits in `pendingGear` too, and a
  v5 save with more than 40 gear ids loads with the overflow there.
- **ITEM menu:** the GEAR tab lists the bag grouped (identical plain Commons as one line with a count). Choosing a
  piece offers EQUIP (to a member who can use it) or DROP; dropping Rare or better asks first.
- **Shop:** BUY / SELL / LEAVE. BUY refuses gear no one in the party can use. SELL lists consumables (half
  price) then grouped bag gear; there is no trade-in anywhere.
- **`addItem`** routes gear ids into the bag as plain Commons, so chest and quest rewards keep working.
- **Save v6:** gear ids counted in `inventory` become Common instances; worn ids stay as they are (see above).

- **Simulator loot mode and economy check:** see 33.8 *Implemented*.
- **e2e:** scenes may expose a sub-view (`Scene.view`); the game reports the top scene's view through
  `onViewChange`, and the page mirrors it onto the canvas as `data-view` (the shop reports `top`, `buy` or
  `sell`). The Cypress smoke test talks to the Aldmere merchant, opens SELL, checks `data-view="sell"` and backs
  out to the world (fixture `quest-save-aldmere-shop.json`).
- **Controls list and README:** `I` is "items and gear bag", `E` mentions the comparison; the quest README has a
  Gear and loot section.

## 34. Thornwick ruins and companion pacing (implemented)

**Feedback:** companions can't join until the Goblin King falls, so they shouldn't be standing around before then.
Thornwick should be a real ruin to walk through, with its companion inside the ruined town rather than outside it.

**Changes:**

- **Walkable ruins:** the `RUINS_AT` landmark on the overworld is now a warp into a new `thornwick` map (26x16,
  "Thornwick Ruins"): burnt-out houses, rubble, scattered graves and a roofless chapel to the north. There are no
  random encounters there. Leaving from the south edge puts you back just below the landmark. Two new decor painters,
  `grave` and `rubble`, live in `art/hd-tiles.ts`.
- **Companion inside the ruins:** the Thornwick companion stands among the graves in the north-east of the ruins.
  The Bone Captain (with a skeleton) is in the chapel aisle. It only appears while the quest is active and after an
  inn rest (`thornwickNight`). The overworld no longer has the Bone Captain or the Thornwick event. A quest pin on
  another map also marks that map's landmark on the overworld.
- **Companions after the king:** `companionPresent` requires `flags.bossDefeated`. The tavern, Thornwick and
  Brookhollow companions are hidden until the Goblin King falls, so they never refuse to join. `PRE_BOSS_HINT` is
  gone. A save from before this change that is still in the old `locked` stage only hears the intro.
- **Cave prisoner stays in his cell:** he is part of the king's throne room. Slots with `beforeKing` lines are
  present before the king falls, so he is always behind the bars. Before the victory he gives his intro plus his
  `beforeKing` line ("Bring him down, then we'll talk.") with no quest. Since bosses attack on sight (§37), the King
  spots the party at the throne-room door, so in play that line is only a fallback. `companionAvailable` also
  requires `bossDefeated`, so nobody can join early.
- **Dialog up to the king:**
  - On the first meeting, the King says few dare the roads while goblins raid, so the hero must go alone until
    their king falls. He no longer promises travelers.
  - After the victory, he says word is spreading and travelers seek you in the tavern, in Brookhollow and among
    the ruins of Thornwick.
  - Before the king falls, the barkeep says no sellsword stays long with goblins on the roads. After the victory,
    sellswords are returning and someone has been asking for you.
  - The farmer and the gate guard point to the newcomer and to the survivors burying the dead.
  - Companion intros mention the slain king. The Thornwick traveler has come back to bury the dead.
  - The quest log's empty-party line says that a victory over the Goblin King may draw allies.
- **Balance:** the mini-boss fight lists in `balance.spec.ts` and `loot-balance.spec.ts` now include the
  `thornwick` map.

## 35. Weather anchored to the ground (implemented)

**Feedback:** rain, lightning and all other weather should be anchored to the ground, as the clouds are, instead of following
the hero.

**Changes (`ui/weather-fx.ts`):**

- **Patchy density:** rain and snow are thinned by a world-space value-noise field (`cellDensity`, 110 px cells)
  that drifts slowly with the wind. Heavier and lighter patches visibly slide past as the hero walks, instead of a
  uniform field that repeats every screen. Storms and blizzards keep a higher floor, so they never go fully clear.
- **Slant from the fall:** a drop's sideways wind offset comes from its own fall distance, not its screen row, so
  walking up or down no longer slides the rain sideways. Splashes stay on fixed ground spots.
- **Lightning strikes the ground:** each bolt ends on a fixed world spot, with a ground glow there, and scrolls with
  the map while it is visible. The screen-wide flash and tint stay as sky lighting.

## 36. Grind dungeons and wardens (implemented for every act)

Merged in PR #225.

**Feedback:** add dungeons or towns with "mini-mini bosses" that help grind levels, especially for a solo Wizard, the
hardest class to start alone.

**Design:**

- A **grind dungeon** is a small side map next to a town: random-encounter tunnels between lit, encounter-free
  chambers. Each chamber holds a **warden**, a boss a step below the side-quest mini-bosses.
- Wardens are `boss: true` (no running away, solo ×0.75 HP), give boss-sized XP and gold, and roll loot from their
  own `warden` source. Their `BossDef` has `respawns: true`. `RESPAWN_FLAGS` (in `maps.ts`) collects those defeat
  flags, and every inn rest clears them, so the wardens come back. Dying sends the party to the inn without a rest,
  so a defeat does not reset them.
- Wardens form a ladder of rungs below the act boss, so a struggling hero (alone in Act I, a party after) always
  has a next fight that pays off.

### 36.1 Act I: the Old Mine (implemented)

- **Where:** landmark `oldMine` at (35,27) on the overworld, a short road north-east of Aldmere. The mountain notch
  is stamped **after** every other road is carved (`placeOldMine` in `overworld-gen.ts`), because changing tile
  costs earlier reorders Dijkstra ties and moves roads and bridges across the whole map. Only the 15 tiles around
  the mine changed. The world map labels it "Old Mine".
- **Map:** `oldMine`, 22x15, cave backdrop with fog. A lit entry hall (an old miner explains the wardens), tunnels
  with the `mine` encounter table (level 4: slimes, giant bats, goblins, a wolf with a bat) and three lit chambers.
- **Wardens** (each fought with one minion):

  | Warden | Rung | Stats (HP/ATK/DEF/AGI) | XP / gold | Weakness | Minion |
  | --- | --- | --- | --- | --- | --- |
  | Slime Matron | level 3, tier-1 weapon | 75 / 13 / 4 / 3 | 24 / 18 | fire | Slime |
  | Bat Broodmother | level 4, tier-1 weapon | 65 / 10 / 5 / 11 | 30 / 22 | lightning | Giant Bat |
  | Goblin Foreman | level 5, tier-2 weapon | 85 / 14 / 8 / 6 | 38 / 30 | ice | Goblin |

  The Foreman also has Cleave and Warcry. Wardens are drawn at mini-boss size (×3) in battle.
- **Loot:** source `warden`: 50% gear chance, Common 35% / Uncommon 50% / Rare 15% (never Epic or Legendary).
  Loot tiers 1, 1 and 2.
- **Balance check (`balance.spec.ts`):** every class beats each warden solo ≥ 70% at its rung with the starting kit
  plus 4 Herbs. Tuning run (200 fights each): the Wizard wins 97% / 91% / 99%. The weakest is the Necromancer against
  the Foreman, at 77%. The Wizard is at 47% against the Broodmother one level early (level 3), so the ladder order
  matters.
- **Tests:** `content.spec.ts` (warp, safe chambers, respawn flags), `world-scene.spec.ts` (an inn rest clears the
  warden flags only), `loot.spec.ts` (`warden` odds and source).

### 36.2 Acts II–IV: the Sunken Cistern, the Frozen Quarry and the Slag Pits (implemented)

- **Where:** each is a landmark on its act's region map, joined to the town by its own road. Like the Old Mine, the
  entrance notch is stamped **after** the main roads, so the other roads keep their course.

  | Act | Map (22x15, cave backdrop) | Landmark | Entrance tile | Talk NPC | Tunnel table |
  | --- | --- | --- | --- | --- | --- |
  | II | `sunkenCistern` | (8,20), south-west of Sandhollow | `cisternEntrance` in a sandstone shelf | Old Wellkeeper | `cistern` (level 9: scorpions, wraiths, sand worms) |
  | III | `frozenQuarry` | (7,33), south-west of Frostgate | `quarryEntrance` in a glacier face | Old Quarryman | `quarry` (level 12: yetis, ice trolls, frost mages) |
  | IV | `slagPits` | (52,39), south-east of Emberwatch | `slagEntrance` in a basalt ridge | Escaped Miner | `slagpits` (level 15: cultists, magma golems, fire drakes) |

- **Wardens** (each fought with one minion of its kind; rung = hero level and gear tier for a pair, the companion
  one level behind):

  | Warden | Rung | Stats (HP/ATK/DEF/AGI) | XP / gold | Weakness | Minion |
  | --- | --- | --- | --- | --- | --- |
  | Scorpion Queen | level 8, tier 2 | 120 / 22 / 13 / 8 | 70 / 50 | ice | Scorpion |
  | Cistern Worm | level 9, tier 2 | 140 / 23 / 12 / 4 | 80 / 60 | ice | Sand Worm |
  | Drowned Wraith | level 10, tier 3 | 125 / 24 / 12 / 10 | 90 / 70 | holy, fire | Wraith |
  | Yeti Matron | level 11, tier 3 | 210 / 30 / 14 / 7 | 110 / 80 | fire | Yeti |
  | Frost Hexer | level 12, tier 3 | 190 / 31 / 12 / 11 | 120 / 90 | fire, holy | Frost Mage |
  | Troll Quarrymaster | level 13, tier 4 | 240 / 32 / 16 / 5 | 130 / 100 | fire | Ice Troll |
  | Cultist Overseer | level 14, tier 4 | 255 / 36 / 15 / 10 | 150 / 110 | holy | Dragon Cultist |
  | Slag Golem | level 15, tier 4 | 300 / 36 / 19 / 4 | 165 / 120 | ice, lightning | Magma Golem |
  | Cinder Drake | level 16, tier 5 | 270 / 37 / 18 / 11 | 180 / 130 | ice | Fire Drake |

  Gear lags a tier because that tier is bought during the act. Each warden reuses its minion's art, drawn at
  mini-boss size.
- **Loot:** the `warden` source, with loot tiers 3 (Cistern), 4 (Quarry) and 5 (Slag Pits).
- **Respawn:** `RESPAWN_PLACES` (in `maps.ts`) maps each of the 12 warden defeat flags to its dungeon.
  `RESPAWN_FLAGS` is its key list. After a rest, the inn names every dungeon that stirred (`respawnLine`), e.g.
  "Deep in the Old Mine and the Slag Pits, something stirs again...".
- **XP:** one full clear pays about 1.2 levels' worth of XP at the first rung (split across the party). That is
  generous on purpose: it is the grind reward, and each repeat needs a trip back to the inn.
- **Balance check (`balance.spec.ts`, `grindDungeon`):** a grinding party carries half the act kit (rounded up) and
  fights at `BOSS_HP_SCALE[1]`. Checks:
  - every pair beats each warden ≥ 70% at its rung;
  - every three-class party one level under the rung beats each warden ≥ 70%;
  - every pair at the top rung clears the whole dungeon in one trip ≥ 50%, with all three wardens back to back
    and HP, MP and items carried over;
  - no warden has more HP than, or out-hits, the act's bosses.
- **Tuning:** a single warden fight could not tell the dungeons apart (pairs win ~100% from level 9 up, and so
  they do against the act bosses). The back-to-back clear was the useful measure. It showed the Quarry and Slag
  Pits were trivial, so their wardens got ×1.4 HP / +4 ATK and ×1.5 HP / +5 ATK. Measured with 200 runs per pair:

  | Dungeon | Clear at the middle rung (min / avg, worst pair) | Clear at the top rung (min / avg, worst pair) |
  | --- | --- | --- |
  | Sunken Cistern | 16% / 66%, ranger + rogue | 69% / 97%, necromancer + wizard |
  | Frozen Quarry | 6% / 78%, ranger + rogue | 80% / 97%, ranger + wizard |
  | Slag Pits | 7% / 80%, rogue + ranger | 77% / 97%, rogue + ranger |

  So a full clear is a stretch one level early and comfortable at the top rung. Healer-less pairs struggle most.
- **Solo (reported only, 4.4c):** alone at the rung, the Warrior and Cleric win 91–100% of warden fights, the
  Rogue 63–99% and the Ranger 17–100% (weakest against the first two Cistern wardens). The Wizard wins 5–91%
  (worst: the Scorpion Queen at level 8 and the Quarry's first two wardens) and the Necromancer 1–74%. This is
  expected: from Act II on a party is assumed.
- **Tests:** `content.spec.ts` (per dungeon: warp, encounter-free arrival and chambers, table, exits, three
  respawning wardens, a talk NPC; 12 respawn flags), `world-scene.spec.ts` (the inn names the dungeons that
  stirred), `balance.spec.ts` (above).

## 37. Bosses attack on sight (implemented)

Merged in PR #227.

**Goal:** every map boss (act bosses, mini-bosses and wardens) attacks as soon as the party can see it. There is no
FIGHT or RETREAT choice and no way to walk up rested; a party meets a boss worn from the walk in.

- **Rule (`WorldScene.spotBoss`):** a boss is in sight when it is inside the circle that lifts the fog of war:
  `CAVE_FOG_RADIUS` (3, +1 near a torch) in caves, else the weather's sight radius (8 on a sunny day). Sight
  ignores walls, like the fog. The check runs on each world update while the party stands still and after every
  step, as long as the world is the top scene, nothing is queued and no transition is running. So a boss that is
  already in sight on arrival attacks at once. On a step, a boss in sight wins over the random-encounter roll. The
  boss turns to face the party, its taunt (`BossDef.lines`) plays, then the battle starts (`engageBoss`). Talking
  to a boss (e.g. tapping it) starts the same fight. Boss battles can't be fled, as before. A defeated or hidden
  boss (e.g. the Alpha Wolf before its quest) is ignored.
- **Cave prisoner:** he sits two tiles from the Goblin King, so the King always spots the party first. The prisoner
  is still drawn in his cell (§34); his `beforeKing` line is now only a fallback.
- **Dungeon layouts:** in the Sunken Cistern, Frozen Quarry and Slag Pits, the central chamber that holds the top
  warden lost its old approach from the south (now walled off or flooded) and opens off the first warden's chamber
  instead. So the top warden is never sighted before the first one. The Old Mine already worked that way.
- **Sight order** (tiles walked from the entrance until each boss is first seen; every dungeon's wardens rise in
  rung order):

  | Map | Steps to sight |
  | --- | --- |
  | Overworld / Thornwick | Giant Toad 13 (from Brookhollow), Bone Captain 3 (an ambush soon after entering) |
  | Goblin Cave / Wolf Den | Goblin Chief 16, Goblin King 31, Alpha Wolf 18 |
  | Old Mine | Slime Matron 9, Bat Broodmother 13, Goblin Foreman 16 |
  | Sunken Cistern | 12 / 13 / 19 |
  | Frozen Quarry | 15 / 16 / 20 |
  | Slag Pits | 13 / 14 / 18 |

- **Arrival model (`balance/arrival.ts`):** boss balance is now measured after the walk in.
  - `findSightRoute` does a breadth-first search from the entrance (or from a previous boss) to the first tile
    where the boss is in sight, avoiding the sight of other given bosses. It records each random-encounter tile
    on the way.
  - `expectedFights` counts the fights expected on that route (grace steps and `scaledEncounterRate`); the trek is
    `max(1, round(expected))` fights when the route has encounter tiles.
  - `walkIn` plays those fights in order. Between fights the party uses its consumables in the field
    (`fieldTopUp`) and regenerates for 16 steps (`STEPS_BETWEEN_FIGHTS`). `arrivalFight` then fights the boss
    with the HP, MP and items that are left.
  - Every boss test in `balance.spec.ts` (solo stages, pairs and trios, act bosses, wardens and the back-to-back
    dungeon clears) uses it, as does the mini-boss win-rate test in `loot-balance.spec.ts`. The loot "still a
    fight" tests stay at full HP, since they compare loot against no loot under the same conditions. The §36.2
    clear-rate table was measured before this change.
- **Rebalance:** six targets fell short once the walk in was counted. Four ATK cuts fixed them (same seeds, 400
  runs):

  | Boss | ATK | Shortfall before → after |
  | --- | --- | --- |
  | Goblin King | 22 → 21 | rogue + ranger pair 64.5% → 78.8%, ranger + rogue 62.3% → 82.5% (≥ 70%) |
  | Alpha Wolf | 18 → 16 | solo Necromancer at level 7 50.7% → 74.8% (≥ 60%); solo Wizard one level under 40.3% → 63.2% (≥ 50%) |
  | Bat Broodmother | 11 → 10 | solo Wizard at its rung 68.3% → 82.5% (≥ 70%) |
  | Goblin Foreman | 15 → 14 | solo Necromancer at its rung 67.3% → 83.3% (≥ 70%) |

  Solo report after the change (4.4b, level 7 unless noted): Goblin King at level 6 — Wizard 92% (69% one level
  under), Warrior 98%; Giant Toad, Bone Captain and Goblin Chief — Wizard ≥ 99%; Alpha Wolf — Wizard 89% (63% one
  level under), Warrior 100%.
- **Tests:**
  - `world-scene.spec.ts`: a boss attacks when the party steps into sight (taunt, then the battle) and stays gone
    after the victory; defeated and hidden bosses are ignored; a boss already in sight attacks on arrival; a boss
    in sight wins over a random encounter on the same step; the cave prisoner is drawn before the King falls, but
    the King attacks first. The Vyrmorth and Alpha Wolf tests no longer confirm a choice.
  - `balance.spec.ts`: the Old Mine and each grind dungeon sight their wardens in rung order, and the top warden
    can't be sighted without passing the first one; all boss win rates use the arrival model.

## 38. Regional weather (implemented)

In PR #228.

**Problem:** weather was one table per season for the whole world, so the Southlands desert could get snow and
blizzards in winter, and the volcanic Ember Mountains too.

**Rule:** each outdoor tile has a **climate**, and the weather rolls from that climate's table for the season.

- **Climate of a tile (`climateAt` in `maps.ts`):** caves have none (still no weather underground). Elsewhere the
  map's backdrop decides (`BACKDROP_CLIMATE`), unless the tile is in one of the map's `climateZones`:

  | Climate | Maps |
  | --- | --- |
  | Temperate | Greenwood Vale (overworld), Aldmere, Brookhollow, Thornwick |
  | Desert | The Southlands west of the marsh line, Sandhollow |
  | Marsh | The Southlands from column 34 east (`SOUTH_MARSH_LINE`, the middle of the wavering shore) |
  | Alpine | The Frost Peaks, Frostgate |
  | Volcanic | The Ember Mountains, Emberwatch |

  The straight zone line puts about 1% of the Southlands' walkable tiles under the other land's sky.
- **Weather per climate (`CLIMATE_WEATHER`, weights per season):**

  | Climate | Spring | Summer | Autumn | Winter |
  | --- | --- | --- | --- | --- |
  | Temperate | unchanged (14.1.1) | unchanged | unchanged | unchanged |
  | Desert | clear 55, cloudy 20, sandstorm 20, storm 5 | clear 70, cloudy 10, sandstorm 20 | clear 55, cloudy 20, rain 5, sandstorm 20 | clear 45, cloudy 30, rain 15, sandstorm 10 |
  | Marsh | clear 25, cloudy 25, rain 25, fog 20, storm 5 | clear 35, cloudy 20, rain 15, fog 10, storm 20 | clear 20, cloudy 25, rain 25, fog 25, storm 5 | clear 20, cloudy 30, rain 25, fog 25 |
  | Alpine | clear 30, cloudy 25, snow 30, fog 10, blizzard 5 | clear 50, cloudy 25, snow 15, fog 10 | clear 25, cloudy 25, snow 30, fog 10, blizzard 10 | clear 15, cloudy 20, snow 30, fog 10, blizzard 25 |
  | Volcanic | clear 35, cloudy 25, ashfall 30, storm 10 | clear 40, cloudy 20, ashfall 30, storm 10 | clear 30, cloudy 25, ashfall 35, storm 10 | clear 25, cloudy 30, ashfall 35, storm 10 |

  So snow and blizzards fall only in temperate winters and the alpine north; the north never rains; sandstorms are
  desert-only and ashfall volcanic-only. Every table sums to 100 and starts with clear, so the period's one roll is
  a percentile shared by all climates: a roll low enough to be clear in both lands gives clear skies on both sides
  of a climate line.
- **New weather:**

  | Weather | Severity | Sight radius | Look |
  | --- | --- | --- | --- |
  | Sandstorm | 4 | 4 | Flickering ochre haze, pale dust banks racing low, wind-driven grains (signs sway) |
  | Ashfall | 3 | 5 | Dim, smoky tint, dark smoke clouds, grey flakes drifting down |

  Both reuse the anchored snow drift with their own colour, so they stay fixed to the ground like the rest (§35).
- **Season tints per climate:** only temperate and alpine winters frost the ground white. A desert winter cools the
  sand slightly, a marsh winter greys it, and a volcanic winter darkens it; summers warm each land differently.
- **Crossing a climate line:** the world scene keeps the sky of the last step (weather, season and climate). When a
  step lands in another climate, the old sky (weather and ground wash) fades out over `SKY_FADE_SECONDS` and the
  new weather is announced, as for any weather change. Warps start a new scene, so arriving in a new region simply
  shows its sky.
- **HUD and `M` map:** `SEASON - WEATHER` uses the climate underfoot (`currentWeather(state, climate)`).
- **Saves:** unchanged; weather is still derived from the step count and the journey seed. Temperate weather is
  exactly as before, so Act I skies don't change in existing saves.
- **Tests:**
  - `weather.spec.ts`: each climate rolls only its season's kinds and every kind shows up; no snow or blizzard in
    the desert, marsh or volcanic lands; no rain or storms in the alpine north; sandstorms and ashfall stay in their
    lands; the temperate year keeps snow to winter; every table sums to 100 and starts clear; each map's climate,
    no climate in caves; the Southlands split, with under 2% of walkable tiles under the other land's sky.
  - `weather-fx.spec.ts`: sandstorms and ashfall stay fixed to the ground as the camera moves and draw in their own
    colours; only temperate and alpine winters frost the ground; spring stays untinted everywhere.
  - `world-scene.spec.ts`: a step from the desert into the marsh fades the old sky out and announces the marsh's
    weather.

## 39. Party members wear their gear (implemented)

**Feedback:** each character's art should show the armour and gear they wear. With nothing equipped (a new game),
they should look very basic until they equip something.

- **Look:** every party member is drawn in layers: the class's plain base (body, head, hair and beard, an undyed
  shirt, brown trousers and plain shoes) under the armour, shield, accessory and weapon they wear. A new hero, and a
  companion waiting to join or rejoining (their gear went back to the bag), wears only the plain base and the
  class's starting weapon. Equipping, removing or swapping a piece changes the sprite at once: on the map, in
  battle (standing, walking and the attack and cast poses of §29) and in the status portrait.
- **Gear looks:**

  | Gear | Look |
  | --- | --- |
  | Cloth Robe (anyone) | Padded walnut long sleeves and a leather belt |
  | Leather, Shadow Leather, Snowcat Leather, Drakehide | Leather cuirass in brown, black, white or maroon; the Rogue adds a matching hood, the Ranger a feathered cap |
  | Sage, Mirage, Aurora Robe, Ember Silk (casters) | Blue, tan, sky and red robes (the Cleric's: blue, brown, white, red, with a white belt); the Wizard's hat matches (the Aurora hat is starry), the Necromancer adds a hood |
  | Chain, Scale, Frost, Cinder Mail | Steel, gold, frost-blue and cinder mail; Frost and Cinder add a sky or maroon tabard; the Warrior adds a mail coif, the Ranger her cap |
  | Plate, Sun, Glacier, Dragon Plate (Warrior) | Cuirass, arms, legs and sabatons in steel, gold, frost-blue and dragon-red, with an armet, gold armet, great helm or horned helm |
  | Shields (Warrior) | Buckler: round wooden. Kite: blue heraldic kite. Tower: maroon scutum with bronze trim. Wyvern: walnut heater with silver trim. Basalt: bronze spartan |
  | Accessories | Swift Boots: folded boots. Sage Charm: oval charm. Scarab Amulet: gold amulet with a blue stone. Frost Charm: silver chain with a blue gem. Ember Heart: gold chain with a red gem. Ring of Vigor: too small to see |
  | Weapons | Swords: bronze, iron and gold arming swords, Frostbrand's glowing blue blade, the Dragonfang longsword. Scythes: one blade in bone, iron, gold, frost and obsidian. Staves: gnarled, loop, gold and silver diamond, dark S. Maces: oak-, iron- and obsidian-headed maces, gold and frost flails. Daggers: bronze, steel, gold, frost, dragon-red. The Ranger's knives show as her bow: plain, dark, light and silver recurve, red great bow |

- **Title screen:** the line-up shows each class in typical Act I gear (`showcaseOutfit`); the class-select
  portrait shows the plain starting look the player actually gets.
- **Build (`tools/game-assets/build-lpc-sprites.py`):** `PARTY_BASES` and `GEAR_LOOKS` list ULPC layers per base
  and per weapon or gear id. For each class that can use a piece (on that class's male or female body), the script
  cuts each layer's 36 walk frames and the class's attack and cast pose frames, crops every strip to its art,
  stores identical strips once, and packs them into `paperdoll.png` (2304×2978, about 830 KB, 183 walk and 258
  pose strips). `lpc-paperdoll.generated.ts` lists each `part@class` with its layers (ULPC z-order and strip).
  Recolours added for gear: metal ramps ULPC lacks (frost, dragon, obsidian, cinder, derived from steel), palette
  swaps on pre-coloured weapons (`v:scythe+metal:steel>gold`) and `tone`, which repaints a weapon's grey metal
  along a palette by brightness (the mace and flail have no metal palette to swap).
- **Runtime (`Art`, `art/outfit.ts`):** `character`, `characterWalk` and `characterAction` take an `Outfit`
  (`outfitOf(member)`) or a look id; a class id means its starting outfit. Layers are sorted by z-order (ties keep
  the base, armour, shield, accessory, weapon order), drawn into a 64×64 walk frame or a 114×68 pose frame, and
  cached per outfit and frame. NPC looks still come from `characters.png`.
- **Replaced:** `actions.png` and the six class rows of `characters.png`.
- **Without the sheets** (procedural fallback): a plain shirt and trousers with no hat until armour is worn, then
  the class's familiar outfit; the weapon follows its family.
- **Known gaps:** ULPC weapons have no spellcast frames, so weapons are sheathed while casting (as before §39).
  The heater shield's back half and the great bow's back half have no slash or shoot frames.
- **Tests (`lpc-sprites.spec.ts`):** every weapon is drawn for its class and no other; every armour, shield and
  accessory for each class that can wear it and no other; only the ring is unseen; strips fit the sheet and cells;
  every class base has its attack (and cast) pose on every layer; a new member is the base plus the starting weapon;
  layers stack in z-order; poses use the same gear; the sprite changes with the gear and is cached per outfit;
  `outfitOf` reads a member; the procedural look stays plain until armour. `battle-scene.spec.ts` checks that poses
  are asked for in the member's outfit.

## 40. Shop comparison against worn gear (implemented)

**Feedback:** while shopping it is hard to tell whether a piece is better than what each member wears.

- **Party panel** (`drawShopCompare` in `scenes/gear-compare.ts`), under the BUY list of the smith and armorer, for
  the highlighted piece: one block per party member with their name, what they wear in that slot now (in its rarity
  colour, or NOTHING) and a verdict, then each stat that would change as `before > after` with the change in green
  (gain) or red (loss). The piece is compared as the plain Common the shop sells, against the worn piece with its
  rarity bonuses, so a Rare with a bonus can make a shop piece MIXED or WORSE.
- **Verdicts** (`shopCompare`): BETTER (only gains, green), WORSE (only losses, red), MIXED (gains and losses,
  gold), SAME (no change), WORN (already wearing it) and CAN'T USE (the class can't use it).
- **BUY list:** pieces that are BETTER for anyone are listed in green with `+` before the price (dim as usual when
  unaffordable). The marks update after an equip.
- **Info window:** the third line now reads `UPGRADE FOR: <names>` (green), `NOT A CLEAR UPGRADE FOR ANYONE`, or
  `NO ONE IN YOUR PARTY CAN USE THIS` (red), instead of listing everyone who can use it.
- **Equip it now?** each name in the choice list shows what that member would gain or lose (`ROWAN ATK+4`).
- **Tests (`gear-compare.spec.ts`):** BETTER, WORSE, MIXED, WORN and CAN'T USE verdicts and the change text; the
  BUY view draws every member, the worn piece, the verdict, coloured `before > after` stats, the green upgrade
  line and list mark, with the panel above the info window and no text overflowing or overlapping; the equip prompt
  shows the gain next to each name.

## 41. Three save slots (implemented)

**Goal:** the next open item after §40. The Save/Load row of the feature table deferred more than one slot; with
four classes worth trying solo, one slot forced players to lose a journey to start another.

- **Slots** (`state/game-state.ts`): `SAVE_SLOTS = 3`. Slot 1 keeps the original `localStorage` key, so saves from
  before this change load into slot 1 with no migration; slots 2 and 3 use `-slot2` / `-slot3` keys. A journey
  remembers its slot (`GameState.slot`, optional) and every inn or chapel save writes back to it and stamps
  `savedAt`. The key a save is read from decides its slot. `slotSummaries`, `latestSlot` and `hasSave` (any slot)
  read the slots; the save version is unchanged because both new fields are optional.
- **Title screen:** NEW GAME goes straight to class select while every slot is empty; otherwise it opens
  "NEW GAME: CHOOSE A SLOT" on the first empty slot. Picking a filled slot asks NO / YES before replacing that
  journey (the old save is only overwritten at the new journey's first save). CONTINUE loads directly when only one
  slot is filled; otherwise "CONTINUE: CHOOSE A SLOT" starts on the newest save and empty slots are disabled. Each
  row shows the slot, hero, class, level, where they saved and the play time (`slotRow`, `formatPlayTime`).
- **Volumes:** the title screen applies the newest save's levels; OPTIONS on the title
  screen writes the levels into every filled slot, and the field menu only into the journey's own slot.
- **Messages:** the inn says which slot the journey was recorded in; the chapel priest names the page.
- **Giant toad:** the CC0 "Frogs" pack on OpenGameArt (upright, front-facing 32×32 frogs and a frog reaper) was
  reviewed and does not fit a left-facing lake beast; the toad keeps its procedural art.
- **Tests:** `game-state.spec.ts` (slot keys, an old save loading into slot 1, saving to a slot with `savedAt`,
  invalid slot numbers, summaries, newest slot, volumes into every slot or one); `title-scene.spec.ts` (CONTINUE
  picker and cancel, continuing an older slot and saving back to it, NEW GAME into the first empty slot, the
  overwrite NO / YES, the slot surviving a step back from name entry, and every slot row fitting for every map).