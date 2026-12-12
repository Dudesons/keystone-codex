---
npcId: 888030
name: Folded Spell Fixture   # auto

threat: medium
role: melee
spells:
  - id: 1306517
    name: "Blood Sacrifice"   # auto
    tag: tank
    prio: 1
  - id: 1306657
    name: "Blood Sacrifice"   # auto
    tag: dodge
    prio: 1
---

A fixture card, unreachable from the app. Two `prio: 1` entries whose ids share one name: MDT
6.3.20 folded every such pair on a real Season 2 mob into a single id, so no card in the pool
carries the case the highlights merge any more. Both ids are real — the Ritual Chieftain's and
the Ritual Spirit's Blood Sacrifice — so the shared name comes from the real label table.
