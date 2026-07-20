---
title: "Interrogate the Recording (Design Pattern)"
type: concept
tags: [ai-roleplay, design-pattern, detective, gameplay, chat-as-game]
source_count: 0
last_updated: 2026-07-15
---

# Interrogate the Recording (Design Pattern)

> [!TIP] Inspiration (Ben, 2026-07-15)
> The *I, Robot* scene: Detective Spooner questions a **hologram** left by the murdered
> Dr. Lanning. It only answers what it was built to answer — *"I'm sorry, my responses are
> limited. You must ask the right questions."* The player extracts clues to the cause of death
> by figuring out **what to ask.** The most concrete gameplay vision the project has hit.

A specific, buildable embodiment of [[Chat-as-Game-Interface]] for the **detective** genre.

## Why it's engaging
1. **The limitation *is* the game.** A bounded-knowledge character turns "chat" into a puzzle — the challenge is deducing the right questions, not the AI being clever.
2. **Discovery through dialogue.** You pull clues out of someone who knows more than they volunteer (the "get info through chat" mechanic).
3. **Posthumous framing = stakes + justification.** A dead man left breadcrumbs; he could only anticipate certain questions — so the mystery pulls you forward *and* the limited responses feel natural, not artificial.

## The two-layer mapping
- **Role layer** = the recording/hologram — a character with personality but **bounded knowledge**.
- **Game layer** = the authored **clue-graph** Lanning left (facts, gates, the solution).
- **Loop** = ask the right questions → unlock authored clues → deduce the cause of death.

## The key insight — constraint as feature

> [!TIP]
> This **turns the LLM's biggest weakness into a feature.** The hardest technical problem is
> keeping the AI from hallucinating / going off-script. But if the character is *diegetically* a
> **limited recording — a hologram, a ghost, an AI with bounded knowledge** — then constrained,
> grounded answers aren't a flaw, they're **the fiction.** Players expect a recording to only
> say so much. The framing gives you **narrative permission to ground the LLM** to authored
> content. (See the "LLM as grounded interface over authored content" architecture in
> [[Chat-as-Game-Interface]].)

## Where the LLM beats a scripted hologram
The movie's hologram is rigidly scripted — wrong words → dead end (guess-the-password). An LLM
interface fixes exactly that:
- Accepts **infinite phrasings** of the right question.
- Gives **characterful deflections** to wrong ones ("That's not something I can speak to…")
  instead of a hard stop.

So the LLM makes the *I, Robot* fantasy **actually playable** — the reason to use AI here rather
than a branching script.

## The risk to design around

> [!WARNING]
> **Guess-the-password frustration.** If the "right questions" aren't *discoverable* — through
> context, hints, or what earlier clues imply — deduction degrades into tedious probing. The
> authored clue-graph must **lead** the player, not just gate them. This is the same
> authored-puzzle-design challenge seen in Ace Attorney.

## Connections
- [[Chat-as-Game-Interface]] — the general model this instantiates (detective genre).
- [[Randomization Mechanic (Differentiator)]] — optional: variance in what a witness reveals.
- Reusable beyond murder mysteries: any "extract gated knowledge from a bounded character" —
  a defecting spy, a cryptic oracle, a locked AI, an amnesiac recalling fragments.
