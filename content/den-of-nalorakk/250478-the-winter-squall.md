---
npcId: 250478
name: "The Winter Squall"   # auto
count: 50   # auto — forces per unit

threat: high
role: melee
rank: miniboss

spells:
  - id: 1309947
    name: "Harsh Winter"   # auto
    tag: dodge
    prio: 1
    note: "A dense cloud around itself, and nobody can target into or out of it: ranged lose the mob, the healer loses whoever walked in. Its tooltip figures are unscaled, so the data says nothing about its damage or its size."

# The trap: the sentence that avoids the wipe. Leave empty if the mob is harmless.
trap: "Harsh Winter blocks line of sight both ways. A player inside the cloud cannot be healed from outside it — that is what kills, not the damage."
---

Fifty forces on a single body, the largest one-mob share in the dungeon.

**Harsh Winter** is unusual in that its damage is the least of it. The cloud prevents targeting
in either direction: melee inside it are cut off from the healer, ranged outside it cannot
touch the mob. Whichever side the group ends up on, half of them stop working.

One honest caveat: this spell's tooltip carries **broken values** — 0 damage in a 0-yard
radius. The mechanic is legible; the dimensions are not, and this card does not guess at them.
