---
title: "AI Roleplay — Project Overview"
type: project-readme
date: 2026-07-14
tags: [ai-roleplay, roleplay, ai-chat, conversational-ai]
status: scoping
---

# AI Roleplay

Broad umbrella for a role-playing / AI-chat style project. Scope is intentionally
wide right now — this holds anything in the space of AI-driven conversational
role-play: character chat, interactive fiction, persona-driven companions, RP
scenarios, etc.

> [!NOTE]
> Deliberately broad name. As the concept sharpens, we can narrow it or spin out
> sub-topics. Obsidian wikilinks match by note name (not path), so renaming or
> migrating pages later won't break links.

## Direction (as of 2026-07-15)

Product hypothesis: a **Western AI character-chat / story platform** in the mold of
Character.AI and Zeta (제타). First deliverable is a **competitive teardown** of the
Western majors — **Character.AI, Talkie, Chai** (Zeta kept as the Korean reference
point) — dissected on three dimensions:

1. **Monetization & unit economics** — business model, conversion, pricing, and the
   model/inference cost problem (rent-vs-build).
2. **Engagement & retention** — the core chat/roleplay loop and stickiness.
3. **Content moat & ecosystem** — UGC vs official characters, creator network effects, IP.

Audience/safety/legal-risk parked for the later viability phase.

Method: incremental, one competitor at a time, grounded in public web research.

## Status

- 2026-07-14 — Project created (broad umbrella).
- 2026-07-15 — Direction set to Western character-chat teardown. **Character.AI profiled** (filed to [[Character.AI]] in `shared/entities/`). Next: Talkie.

## Open questions

> [!QUESTION] What exactly is this project? Product, market research, competitor
> teardown, or an internal build? To be defined.

> [!QUESTION] Relationship to [[Project: AI Companion|ai-companion]]? Both touch
> AI conversation — clarify the boundary so the two projects don't overlap or
> duplicate. (ai-companion is wellbeing-first, NON-casino.)

## Structure

- `sources/` — ingested source documents (articles, reports, transcripts)
- `entities/` — companies, products, people specific to this project
- `concepts/` — market/product concepts specific to this project
- `analyses/` — comparisons, decisions, deep-dives filed back from queries
- `decks/` — versioned pitch decks (create only when needed)
