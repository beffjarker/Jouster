# Jouster Quest test saves

Generated from the game's own data and validated with `loadGame` (save version 4).
Companion names/classes are rolled per seed, so each file has a different roster.

## How to load

1. Open the game page, then DevTools (F12) > Console.
2. Paste (replace the object with the contents of a file):

```js
localStorage.setItem('jouster-quest-save-v1', JSON.stringify(/* paste file contents here */));
```

3. Reload the page and choose **CONTINUE**. Or: DevTools > Application > Local Storage > edit `jouster-quest-save-v1`.

If CONTINUE is greyed out, the save failed validation (check for a paste/typo).

## Saves

| File | Act | Scenario | Party | Location | What to test |
| --- | --- | --- | --- | --- | --- |
| `act1-01-new-game-aldmere.json` | I | Fresh start in Aldmere | ROWAN (Wizard L1) | Aldmere (6,5) | Brand-new solo wizard. Town NPCs, shops, first steps outside, companions refuse to join (pre-boss hint). |
| `act1-02-greenwood-grind.json` | I | Greenwood grind (L3 rogue) | VEXA (Rogue L3) | Greenwood Vale (24,37) | Encounter rate and win rate in Greenwood at the expected level; Steal; Brookhollow and Thornwick ruins (sawRuins) discovery. |
| `act1-03-goblin-cave-solo-king.json` | I | Goblin Cave entrance, solo L6 warrior | BRAKA (Warrior L6) | Goblin Cave (2,19) | Solo Goblin King at the expected level with shop gear; the Goblin Jailer den off the north tunnel (can be beaten before the king). |
| `act1-04-report-king-fell.json` | I | Goblin King slain - report to King Aldric | ODA (Paladin L7) | Aldmere (6,4) | Talk to the king: sets actOneComplete and opens the southern pass. Then visit each companion - all four quests should be offered. |
| `act1-05-wolf-den-quest.json` | I | Wolf Den with an active Alpha Wolf quest | MAREK (Cleric L7), Maren (Paladin L4) | Wolf Den (8,11) | Alpha Wolf appears only while the tavern quest is active; beat it, return to the Aldmere tavern to turn in. |
| `act1-06-thornwick-night.json` | I | Thornwick ruins at night | SKYE (Ranger L8), Sera (Cleric L5) | Greenwood Vale (70,55) | thornwickNight is set and the quest is active, so the Bone Captain should be standing in the ruins. Mace/holy vs undead. |
| `act1-07-lake-toad-solo.json` | I | Giant Toad on the lakeshore (solo wizard) | ILSE (Wizard L7) | Greenwood Vale (38,61) | Solo wizard mini-boss checkpoint; Giant Toad visible only while the Brookhollow quest is active. |
| `act1-08-cell-key-full-party.json` | I | Jailer beaten, full party at the cell | KAEL (Rogue L8), Hilda (Warrior L6), Ashe (Ranger L5) | Goblin Cave (18,2) | Cave quest is READY: turn in at the cell, then recruit with a full party (swap prompt; leaving member returns gear and benches). |
| `act1-09-benched-companions.json` | I | Benched companions waiting at the tavern | TORA (Warrior L9), Elin (Cleric L7), Vex (Rogue L6) | Aldmere (9,25) | Thornwick and Brookhollow companions left the party; both rest spots in the Aldmere tavern. Rejoin keeps their exact level/XP. |
| `act2-01-southlands-arrival.json` | II | Just through the southern pass | NOVA (Paladin L9), Bren (Warrior L8), Morwen (Wizard L8) | The Southlands (30,4) | First steps in the Southlands; desert encounter rates at L8-9; walk to Sandhollow. |
| `act2-02-sandhollow-shopping.json` | II | Sandhollow with a fat purse | JUNO (Ranger L10), Cedric (Paladin L9), Nim (Rogue L9) | Sandhollow (12,12) | Tier-3 weapon/armor shops, Potion stock, equip screen with class restrictions, inn price. |
| `act2-03-sun-shrine.json` | II | Sun Shrine entrance, tier-3 trio | ASHA (Cleric L11), Joan (Paladin L10), Zephyr (Wizard L10) | Sun Shrine (9,13) | Shrine encounters and the Sand Wyrm (full-party win rate target 70-90%). |
| `act2-04-mire-shrine-pair.json` | II | Mire Shrine with a pair (hero + 1 behind) | DREN (Warrior L11), Morwen (Wizard L10) | Mire Shrine (12,13) | Smallest-party balance check: hero at expected level, companion one level behind, vs Marsh Witch + Lizardman. |
| `act2-05-report-both-seals.json` | II | Both southern seals freed - report to the king | PIP (Rogue L12), Cedric (Paladin L11), Ivo (Cleric L11) | Aldmere (6,4) | Talk to the king: sets actTwoComplete and opens the northern pass (guard dialogue changes). |
| `act3-01-frostpeaks-arrival.json` | III | Just through the northern pass | EIRA (Wizard L12), Hilda (Warrior L11), Rook (Rogue L11) | The Frost Peaks (32,43) | Snowfield encounters at L12 with tier-3 gear; walk to Frostgate. |
| `act3-02-frostgate-shopping.json` | III | Frostgate with gold to spend | HALE (Paladin L13), Garrick (Warrior L12), Rook (Rogue L12) | Frostgate (12,12) | Tier-4 shops and the inn; elder points to the Wyvern Roost. |
| `act3-03-wyvern-roost.json` | III | Wyvern Roost entrance, tier-4 trio | CORIN (Ranger L14), Garrick (Warrior L13), Joan (Paladin L13) | Wyvern Roost (10,13) | Roost encounters and the Wyvern Matriarch + Wyvern (bolt/lightning weakness). |
| `act3-04-roost-wounded-ko.json` | III | Battered in the Roost (one ally KO'd) | MIRA (Cleric L14), Hilda (Warrior L13, KO), Quill (Wizard L13) | Wyvern Roost (10,13) | Low HP/MP hero, one KO'd companion: Phoenix Feather in the field, Revive/Heal, walking regen, retreat to the inn. |
| `act3-05-ember-pass-locked.json` | III | At the ember pass without Dragonbane | GRIM (Warrior L14), Ilya (Wizard L13), Fenn (Ranger L13) | The Frost Peaks (20,4) | Matriarch is dead but the king has not been told: the ember pass must stay locked and the warden explains why. |
| `act3-06-report-matriarch.json` | III | Third seal taken - report to the king | LYRA (Wizard L15), Cedric (Paladin L14), Torvald (Warrior L14) | Aldmere (6,4) | Talk to the king: sets actThreeComplete + dragonbaneForged; ember pass opens. |
| `act4-01-ember-arrival.json` | Finale | Just through the ember pass | THEO (Paladin L15), Tamsin (Cleric L14), Fenn (Ranger L14) | The Ember Mountains (30,43) | Ash-field encounters (fire-immune drakes/golems) at L15 with tier-4 gear; walk to Emberwatch. |
| `act4-02-emberwatch-shopping.json` | Finale | Emberwatch with a dragon hoard | SABLE (Rogue L16), Torvald (Warrior L15), Ivo (Cleric L15) | Emberwatch (12,12) | Tier-5 shops, captain/scout hints, inn before the lair. |
| `act4-03-vyrmorth-lair.json` | Finale | Vyrmorth's Lair entrance, tier-5 trio | ARDEN (Warrior L18), Vex (Rogue L17), Elin (Cleric L17) | Vyrmorth's Lair (10,13) | Lair encounters, Vyrmorth then Vyrmorth Unbound (phase two, no rest between). |
| `act4-04-vyrmorth-solo-max.json` | Finale | Max-level solo hero at the lair | ZED (Cleric L30) | Vyrmorth's Lair (10,13) | L30 cap, max stats/abilities, solo Vyrmorth; very low encounter rate from level gap. |
| `act4-05-report-dragon-slain.json` | Finale | Vyrmorth slain - report to the king | WREN (Ranger L19), Ilya (Wizard L18), Garrick (Warrior L18) | Aldmere (6,4) | Talk to the king: sets gameComplete (ending / post-game dialogue). |
| `postgame-01-free-roam.json` | Post-game | Game complete, every map revealed | JOUST (Paladin L22), Quill (Wizard L21), Ivo (Cleric L21) | Greenwood Vale (24,37) | Post-game king lines, world map with all fog cleared, every pass open, swap companions freely. |
