# Persuasion Engine — Prototype Spec

## What this is

An **authored-content spec** for the "persuade-to-win" gameplay loop — the core mechanic
behind the AIE new-business proposal. The player **types freely** to talk their way past a
character (talk their way out of trouble, extract information, get past a guard). Instead of
picking from a menu, the player's words are **classified at runtime** into a broad *tactic*
(lie, flattery, intimidation, bribery, logic, emotional appeal…), and a hidden **resistance
gauge** decides whether they succeed.

The key design move: **we author *parameters*, not *choices*.** A scene is not a script — it's
a small spec (who the adversary is, what they're vulnerable/immune to, which facts catch a lie,
a gauge with thresholds). One engine + one sensor then runs *any* scene.

> This is the free-text evolution of the earlier Twine menu prototypes in `examples/`
> (same loop, but with hard-coded choices instead of typed input — useful to *feel* the
> mechanic first).

## Why it exists (product thesis, in two lines)

Competitors have huge engagement but **can't monetize** (flat subscriptions, no whale tier).
Turning open chat into a **winnable game** gives it an "ending" and a hidden math engine to
meter — which is exactly the layer DoubleU is world-class at. Full argument: see
`../analyses/monetization-what-makes-people-pay.md` and the AIE proposal §4.

## How it's intended to be integrated (the runtime loop)

```
   Player free text
        │
        ▼
 ┌──────────────┐   {tactics[], assertions[], quality}
 │  ① SENSOR    │ ─────────────────────────────────────►┐
 │ small cheap  │   classify the line; extract claims    │
 │    LLM       │                                        │
 └──────────────┘                                        ▼
                                              ┌────────────────────────┐
                                              │  ② ENGINE (deterministic)│
                                              │  • apply tactic_response │
                                              │  • caught-lie override   │
                                              │    vs authored_facts     │
                                              │  • clamp + house floor   │
                                              │  • resolution_bands      │
                                              │  ★ the DoubleU-owned layer│
                                              └────────────────────────┘
                                                        │ gauge result
        ┌───────────────────────────────────────────────┘
        ▼
 ┌──────────────┐
 │ ③ CHARACTER  │  narrates the adversary's reply IN VOICE,
 │    LLM       │  but only ACTS OUT the result the engine gave.
 └──────────────┘
```

**The rule that makes it work:** the **engine**, not the character LLM, decides win/lose. The
LLM performs the outcome; it never gets talked into it. That prevents players from "arguing the
AI into" a win (the failure mode observed on competitor apps).

- **① Sensor** — a small/cheap model. Its exact I/O is defined in `persuasion_scenes.json →
  sensor_contract`. Broad taxonomy = robust classification.
- **② Engine** — deterministic code (this is the layer DoubleU should own and where the RTP /
  whale design lives). Consumes each scene's `tactic_response`, `authored_facts`, gauge and
  `resolution_bands`.
- **③ Character** — a voice/persona model that renders the reply.

**Reuse the existing prototype:** the local "Hello Bookstore" prototype already implements the
hard part — **server adjudication ↔ AI narration separation** (server code computes the result,
then injects it into the AI as fixed fact). That is exactly ②→③. To get to this: keep that
separation, add the **① sensor classification** step, and swap in these scene specs +
monetization hooks.

**Monetization hook (where the money enters):** when the gauge sits near a win/lose edge, offer
paid **near-miss interventions** — summon an ally, remove a spoiler, buy a retry. Skill stays
real, outcomes stay banded, and the floor is the house edge. This is the whale trigger.

## File layout

| File | What it is |
|---|---|
| `persuasion_scenes.json` | The spec data: `tactic_taxonomy`, `sensor_contract`, `engine_rules`, and `scenes[]`. |
| `examples/snape_corridor_scene.twee` | Earlier **menu-based** prototype of the Snape scene (Twine/Twee). The same loop with hard-coded choices. |
| `examples/book1_opening.twee` | A broader branching-story example (platform → Sorting) showing basic state + branching. |

## How a scene is structured (schema)

Each entry in `scenes[]` carries:

- **`adversary`** — `vulnerable_to` / `immune_to` / `enraged_by`, and whether they `fact_check`.
  This is what makes the *same* tactic behave differently per character.
- **`authored_facts`** — the truths the world knows. A lie only triggers the big penalty if it
  **contradicts a fact this adversary can check** (so an uncaught lie can even help).
- **`tactic_response`** — per-tactic effect on the gauge (negative = good for the player). Some
  are conditional on the tactic's *target* (e.g. flattery about the right subject vs. generic).
- **`gauge`** — a named resistance meter with `start` / `min` / `max` and a **`win_floor`**
  (the house edge — you can never fully "win for free").
- **`resolution_bands`** — the 2–3 outcomes, read off the final gauge value.

## The scenes (brief) — and what each one teaches

The point of having several is to prove **one engine generalizes**: the same tactic language
produces *opposite* results per adversary.

| # | Scene | Adversary | What it demonstrates |
|---|---|---|---|
| 1 | `snape_corridor` | Cold, fact-checking authority | Caught-lies (his known facts); immune to charm/bribery/threats; only honesty or subject-specific flattery helps. |
| 2 | `knockturn_shop` | Greedy dealer | **Bribery works**; profit-logic works; emotion is useless; intimidation only if credible. |
| 3 | `gringotts_goblin` | Incorruptible literalist | **Bribery is an insult** (backfires); precise logic / rules / proof work; lies caught against the ledger. |
| 4 | `guardian_portrait` | Vain showman | **Flattery & humor** open him; dry logic *bores* him and makes it worse; he can't actually harm you. |
| 5 | `gentle_giant_guard` | Warm, loyal keeper | **Emotion & honesty** work; lies *wound* him (leaves a betrayed-trust flag); intimidation/logic fail. |
| 6 | `ministry_clerk` | Procedural blame-avoider | **Real authority / the correct rule** work; bribery is dangerous; defiance escalates; bluffed authority is checked. |
| 7 | `poltergeist_standoff` | Chaos-lover | **Humor / shared mischief** work; commands & threats **backfire** unless you invoke the one thing it fears. |

Read across the rows and you can see bribery swing from *−3 (great)* to *+4 (grave insult)*, and
flattery from *−3 (loves it)* to *useless* — same input taxonomy, character-specific meaning.

## Status & caveats

- **These are specs, not running code.** To make it live you need: the sensor prompt/classifier,
  the engine implementation, a scene runner, and the monetization layer.
- **IP caveat:** the wizarding-world flavor is **illustrative only** — copyrighted
  (Warner Bros. / Rowling). The schema and engine are **IP-agnostic**; swap in owned or licensed
  content for anything shippable.
- **Related design docs** (in `../`): `concepts/chat-as-game-interface.md`,
  `concepts/interrogate-the-recording.md`, `analyses/monetization-what-makes-people-pay.md`.
