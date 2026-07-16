---
title: "Content Routes & IP-Partner Approach (Licensing vs UGC)"
type: analysis
analysis_type: decision
date: 2026-07-15
tags: [ai-roleplay, strategy, ip, licensing, ugc, partnership]
sources_used: []
---

# Content Routes & IP-Partner Approach (Licensing vs UGC)

Two strategic forks for the [[AI Roleplay — Project Overview]] platform, nested:

1. **Where does the content come from?** → **Licensing** vs **UGC** (the primary axis).
2. **If licensing: build the IP relationships ourselves, or partner** with someone who already has them (and maybe a working chatbot)? → the [[Tappytoon]] question.

---

## Fork 1 — Licensing vs UGC

The single biggest content-strategy decision. They are **not mutually exclusive** — most platforms blend them — but they imply very different moats, cost structures, and risks.

### Route A — Licensing (official IP characters)

Partner/license established characters from webtoons, novels, anime, etc.

**For:**
- **Quality + brand safety** — curated, on-model characters; no garbage or clones.
- **Proven engagement + spend lift** — Naver Webtoon's licensed Character Chat drove **+97% episode reads and +44% payments** for a source title; 41% of interactions paid by May 2025.
- **Differentiation** — recognizable IP is a draw pure UGC platforms can't fully replicate.
- **Legally clean** — *if* rights are properly secured.

**Against:**
- **Rights-gated + expensive** — per-title negotiation, revenue share, creator consent required (industry norm: chat limited to consented IP).
- **Doesn't scale like UGC** — catalog grows one deal at a time.
- **No user-network-effect moat** — the moat is contracts, which competitors can also sign.

### Route B — UGC (users create characters)

Let users build and share their own characters ([[Character.AI]] model).

**For:**
- **Infinite scale + near-zero content cost** — [[Character.AI]] has **18M+ user-made characters, ~9M added/month**.
- **Network-effect moat** — creators + their audiences are the real lock-in (Character.AI's actual moat once its tech edge disappeared).
- **Community + long-tail** — covers niches no licensing deal would.

**Against:**
- **IP infringement risk** — users clone copyrighted characters; Character.AI had to **mass-delete fan bots (2023)**.
- **Moderation + safety burden** — the source of the category's lawsuits, NSFW exposure, and the [[Character.AI]] under-18 ban. **This is the risk a company like DoubleU may least want to own.**
- **Quality variance** and harder monetization of user content.

### DoubleU lens

- **UGC** leans hardest on DoubleU's scale/engagement DNA and gives the durable moat — but carries the safety/legal/brand risk that cuts against a public, Korean, regulated-adjacent company.
- **Licensing** is safer, more brand-aligned, and monetizes proven — but slower, costlier, and without a UGC network moat.
- **Likely answer: a hybrid**, sequenced — e.g. launch on licensed/original IP for quality and safety, add gated UGC later once moderation is solved. (To be decided, not assumed.)

### Platform archetype & layout — Netflix vs YouTube

The clearest mental model: **the content model dictates the layout**, not the reverse.

| | **Netflix model = Licensing** | **YouTube model = UGC** |
|---|---|---|
| Content supply | Closed — curated, licensed/original, finite | Open — anyone uploads, infinite long-tail |
| Who creates | Platform + rights holders | Users/creators |
| Cost structure | High fixed content cost | Near-zero (creators supply free) |
| Moat | Exclusive catalog + brand | Network effects + creator lock-in |
| Quality | Consistently high, on-brand | Wildly variable, self-policed |
| Monetization | Subscription | Ads + rev-share + creator economy |
| Risk | Content cost, catalog gaps | Moderation, IP infringement, safety |

**Layout follows supply:**
- **Netflix layout = editorial/merchandised** (scarce premium supply): hero banners, hand-built rows, genre collections, finite browse. The platform decides what you see.
- **YouTube layout = algorithmic/search** (infinite supply): endless recommended feed, dominant search, creator channels/subscriptions, trending. The algorithm decides.

**Mapped to character-chat:** [[Character.AI]] = YouTube (search + feed over 18M user characters). Naver Webtoon / [[Tappytoon]] chat = Netflix (curated official-IP shelf).

**Key insight:** route ≠ layout lock-in. Mature platforms blend *within one app* (YouTube Originals inside YouTube; Spotify = licensed music + UGC podcasts). A realistic design: a **YouTube-style discovery layout** (search + feed + creators = the scale engine) with a **Netflix-style "Official" shelf** of licensed/premium characters (the brand-safe anchor + monetization showcase) — the concrete UX shape of the hybrid above.

---

## Fork 2 — Build vs Partner (the licensing route)

If we go licensing, [[Tappytoon]] is the prompt for a build-vs-partner question. Objective read:

- Partnering **can** de-risk product + rights at once — **but only if the partner genuinely has both.** [[Tappytoon]]'s chatbot is **unverified** and it's the **smaller, romance-niche** player; the proven model is **Naver Webtoon**.
- **The rights problem transfers, it doesn't vanish.** Tappytoon mostly *licenses* its catalog, so their chatbot skips the AI-rights wall only to the extent *they* already cleared AI consent. That clearance (if it exists) is the actual asset — verify it.
- **Define what DoubleU contributes and captures.** If a partner brings IP + product + distribution, the deal only makes sense if we add what they lack (capital, monetization science, Western reach) and capture durable value — otherwise it drifts into operating someone else's product rather than owning a platform.

## Open due-diligence questions

> [!QUESTION] What is Tappytoon's chatbot actually — scale, maturity, quality, monetization? (No public data found.)

> [!QUESTION] Which of Tappytoon's titles are **cleared for AI/derivative use**? Owned Studio originals only, or licensed titles too?

> [!QUESTION] For the UGC route — could DoubleU tolerate the moderation/safety/IP-infringement liability that comes with it? If not, UGC may be off the table regardless of its moat advantages.

> [!QUESTION] Hybrid sequencing — launch licensed/original first, add UGC later? Or pick one lane?

## Next steps

1. Profile **Naver Webtoon Character Chat** — the proven proof-of-model (and a benchmark for any licensing play).
2. If Tappytoon stays live: get real data on the chatbot + a rights inventory.
3. Fold the route decision into the eventual viability scan.

## Related
- [[Character.AI]] — the UGC-model reference (moat = 18M+ user characters).
- [[Tappytoon]] — potential licensing/product partner.
- [[Randomization Mechanic (Differentiator)]] — mechanic-based differentiation, orthogonal to the content route.
