import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { exec } from "child_process";
import { buildSystemPrompt, needsAnswer, contradictsIdentity } from "./promptBuilder.js";
import {
  buildSystemPrompt as buildDetectiveSystemPrompt,
  buildFreeDialoguePrompt,
  resolvePersonName,
  PLAYER_TAG as DETECTIVE_PLAYER_TAG,
} from "./investigationPromptBuilder.js";
import { MODEL } from "./ollama.js";
import { getProvider } from "./llm.js";
import {
  loadScenario,
  loadCharacter,
  loadMemory,
  appendMemory,
  loadConversation,
  appendConversation,
  loadItems,
  loadState,
  saveState,
  resetAll,
  loadCase,
  loadDetectiveState,
  saveDetectiveState,
  loadDetectiveConversation,
  appendDetectiveConversation,
  resetDetective,
} from "./store.js";
import { detectGift, applyGift, getStage } from "./gifting.js";
import {
  detectMove,
  detectHint,
  detectExamine,
  isExamineAttempt,
  judgeAccusation,
  computeClueProgress,
  narrationMismatchesSolvedOutcome,
  narrationHasUngroundedSpeaker,
  stripUngroundedDialogue,
} from "./investigation.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONTEXT_TURN_LIMIT = 16; // 최근 N턴(메시지 수 기준)
const EVENT_INTERVAL = 4; // 유저 턴 몇 번마다 사건을 개입시킬지
// 대화 기반 친밀도 판정(affinity_delta)은 모델의 자체 평가라, 프롬프트 지시만으로는
// 빈도를 정교하게 통제하기 어려움 — 서버가 최소 턴 간격을 둬서 매 턴 연속 반영되는
// 것만 막는다. (판정 기준 자체는 러프하게 완화했으므로 간격도 짧게 유지: 이전 3 → 2)
const CONV_AFFINITY_MIN_GAP = 2;
// 매번 강한 사건이 나오면 피로해지므로, 강도를 가중치 랜덤으로 서버가 결정해서 지시함.
const EVENT_TIER_WEIGHTS = [
  ["minor", 0.6],
  ["medium", 0.3],
  ["major", 0.1],
];

function pickEventTier() {
  const r = Math.random();
  let acc = 0;
  for (const [tier, weight] of EVENT_TIER_WEIGHTS) {
    acc += weight;
    if (r <= acc) return tier;
  }
  return "minor";
}

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "..", "public")));

function writeLine(res, obj) {
  res.write(JSON.stringify(obj) + "\n");
}

// gifting.js/getStage()의 등급·단계 이름은 프롬프트 지시용으로는 한국어 그대로 두고
// (모델에게 주는 지시문 언어와 narration 출력 언어는 별개), 클라이언트에 보여줄 라벨만
// 언어 토글에 맞춰 여기서 번역한다.
const GRADE_LABELS_EN = {
  대실패: "Critical Fail",
  실패: "Fail",
  보통: "Normal",
  성공: "Success",
  대성공: "Critical Success",
};
const STAGE_LABELS_EN = {
  어색함: "Awkward",
  친구: "Friends",
  썸: "Something More",
  연인: "Dating",
};

function localizeStatusEvent(state, lang) {
  const isEn = lang === "en";
  const stage = getStage(state.affinity);
  return {
    type: "status",
    affinity: state.affinity,
    stage: isEn ? STAGE_LABELS_EN[stage] || stage : stage,
  };
}

function localizeGiftEvent(giftItem, giftResult, lang) {
  const isEn = lang === "en";
  return {
    type: "gift",
    item: isEn ? giftItem.name_en || giftItem.name : giftItem.name,
    roll: giftResult.roll,
    grade: isEn ? GRADE_LABELS_EN[giftResult.grade] || giftResult.grade : giftResult.grade,
    delta: giftResult.delta,
    affinity: giftResult.nextAffinity,
    stage: isEn ? STAGE_LABELS_EN[giftResult.nextStage] || giftResult.nextStage : giftResult.nextStage,
  };
}

async function respondStream(userMessage, res, lang, provider, apiKey, model) {
  const llm = getProvider(provider);
  const scenario = await loadScenario();
  const character = scenario.character_id ? await loadCharacter(scenario.character_id) : null;
  const llmOptions = {
    apiKey,
    model,
    npcNames: character ? [character.name, character.name_en].filter(Boolean) : [],
  };
  const memory = await loadMemory();
  const conversation = await loadConversation();
  const items = await loadItems();
  let state = await loadState();

  // 선물 판정: 계산은 서버가 직접 하고(gifting.js), 결과만 "확정된 사실"로 프롬프트에 넘긴다.
  const giftItem = detectGift(userMessage, items);
  let giftResult = null;
  if (giftItem) {
    giftResult = applyGift(giftItem, state);
    state = { ...state, affinity: giftResult.nextAffinity };
    await saveState(state);
    writeLine(res, localizeGiftEvent(giftItem, giftResult, lang === "en" ? "en" : "ko"));
  }
  const affinityInfo = { affinity: state.affinity, stage: getStage(state.affinity) };
  writeLine(res, localizeStatusEvent(state, lang === "en" ? "en" : "ko"));

  const isFirstTurn = userMessage === null && conversation.length === 0;
  const priorUserTurns = conversation.filter((t) => t.role === "user").length;
  const currentUserTurnCount = priorUserTurns + (userMessage !== null ? 1 : 0);
  const triggerEvent =
    !isFirstTurn && currentUserTurnCount > 0 && currentUserTurnCount % EVENT_INTERVAL === 0;
  // 사건 발생 여부는 짧고 집중된 별도 요청으로 먼저 확정 (본 프롬프트에 지시로만 묻어두면
  // 다른 규칙들에 밀려 무시되는 경우가 많았음 — planning 논의 참고).
  // 현재 장소·맥락을 함께 넘겨줘야 엉뚱한 장소의 사건이 끼어드는 걸 방지할 수 있음.
  let decidedEvent = null;
  if (triggerEvent) {
    const lastNarration = conversation.length ? conversation[conversation.length - 1].content : "";
    const recentMemory = memory
      .slice(-5)
      .map((m) => `- ${m.text}`)
      .join("\n");
    const currentContext = [
      lastNarration ? `가장 최근 장면: ${lastNarration}` : "",
      recentMemory ? `최근 있었던 일:\n${recentMemory}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");
    decidedEvent = await llm.decideEvent(scenario, pickEventTier(), currentContext, llmOptions);
  }
  const options = {
    isFirstTurn,
    decidedEvent,
    needsAnswer: needsAnswer(userMessage),
    giftResult,
    affinityInfo,
    lang: lang === "en" ? "en" : "ko",
  };

  const systemPrompt = buildSystemPrompt(scenario, character, memory, options);
  const history = conversation
    .slice(-CONTEXT_TURN_LIMIT)
    .map((turn) => ({ role: turn.role, content: turn.content }));

  const result = await llm.generateNarrationStream(
    systemPrompt,
    history,
    userMessage,
    (delta) => {
      writeLine(res, { type: "chunk", text: delta });
    },
    () => {
      writeLine(res, { type: "reset" });
    },
    llmOptions
  );

  if (userMessage !== null) {
    await appendConversation({ role: "user", content: userMessage });
  }
  await appendConversation({ role: "assistant", content: result.narration });

  // 즉흥 발언 한 번은 넘어갈 수 있어도, 캐릭터의 핵심 정체성(이름 등)을 부정하는 내용이
  // 그대로 영구 기억으로 저장되면 스스로 계속 강화되는 문제가 생긴다 (issues.md 참고).
  if (result.memory_worthy && !contradictsIdentity(result.memory_worthy)) {
    await appendMemory({ text: result.memory_worthy });
  }

  // 선물과 별개로, 대화 자체에서 이유나의 감정이 뚜렷하게 드러났다면 그 정도만큼
  // 친밀도를 반영한다 (모델이 같은 응답 안에서 직접 판단한 값, -2~+2로 클램프됨).
  // 다만 모델이 매 턴 후하게 판정하는 경향이 있어, 최소 턴 간격을 서버가 강제한다.
  const turnsSinceLastConvDelta = currentUserTurnCount - (state.lastConvDeltaTurn || 0);
  if (result.affinity_delta && turnsSinceLastConvDelta >= CONV_AFFINITY_MIN_GAP) {
    state = {
      ...state,
      affinity: Math.max(0, Math.min(100, state.affinity + result.affinity_delta)),
      lastConvDeltaTurn: currentUserTurnCount,
    };
    await saveState(state);
    writeLine(res, localizeStatusEvent(state, lang === "en" ? "en" : "ko"));
  }

  writeLine(res, { type: "final", narration: result.narration, choices: result.choices });
  res.end();
}

app.get("/api/start", async (req, res) => {
  res.setHeader("Content-Type", "application/x-ndjson");
  res.setHeader("Cache-Control", "no-cache");
  try {
    const conversation = await loadConversation();
    if (conversation.length > 0) {
      const state = await loadState();
      writeLine(res, localizeStatusEvent(state, req.query.lang === "en" ? "en" : "ko"));
      writeLine(res, { type: "history", history: conversation });
      return res.end();
    }
    await respondStream(null, res, req.query.lang, req.query.provider, req.query.apiKey, req.query.model);
  } catch (err) {
    console.error(err);
    writeLine(res, { type: "error", message: err.message });
    res.end();
  }
});

app.post("/api/message", async (req, res) => {
  const { message, lang, provider, apiKey, model } = req.body;
  if (!message || typeof message !== "string") {
    return res.status(400).json({ error: "message_required" });
  }
  res.setHeader("Content-Type", "application/x-ndjson");
  res.setHeader("Cache-Control", "no-cache");
  try {
    await respondStream(message, res, lang, provider, apiKey, model);
  } catch (err) {
    console.error(err);
    writeLine(res, { type: "error", message: err.message });
    res.end();
  }
});

app.get("/api/items", async (req, res) => {
  try {
    const items = await loadItems();
    res.json(items);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "items_unavailable" });
  }
});

app.post("/api/reset", async (req, res) => {
  try {
    await resetAll();
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false });
  }
});

// ===== 탐정 미스터리 시나리오 =====
// planning.md 8-1 "스토리마다 개별 구조" 원칙에 따라 연애 시뮬(respondStream)과는
// 별도의 상태/로직으로 관리한다. 판정(이동/힌트/조사/정답)은 investigation.js가 이미
// 확정하므로, 여기서는 그 결과를 상태에 반영하고 프롬프트에 "확정된 사실"로 넘기기만 한다.
const DETECTIVE_CASE_ID = "dawn-watch"; // 1차 프로토타입은 사건 하나만 지원 (planning.md 8-6)

const ACCUSATION_SOLVED_RETRY_HINT =
  "\n\n[재시도 지시] 방금 시도는 사건을 해결하지 않고 이전 턴의 반응(자백 거부 또는 알리바이 부인)을 그대로 반복했다. 이번엔 반드시 미스터 왕이 자백하며 사건이 해결되는 새로운 장면을 서술하라 — 이전 턴과 같은 대사를 반복하지 않는다.";

// 대화 기록에 이미 등장한 인물이라도 지금 이 장소에는 없어야 한다면 다시 등장시키지 말라는
// 지시 — 대화가 길어질수록 이 제약이 무너지던 문제(issues.md 16)에 대한 재시도용 보정.
const UNGROUNDED_SPEAKER_RETRY_HINT = (allowedSpeakers) =>
  `\n\n[재시도 지시] 방금 시도한 응답에 지금 이 장소에 있을 수 없는 인물이 등장하거나 대사를 했다. 대화 기록에 그 인물이 이전에 등장했더라도, 유저가 실제로 그 인물의 장소로 이동하지 않았다면 이번 장면에 다시 등장시키지 마라. 이번 응답에 등장 가능한 인물은 오직 ${allowedSpeakers.join(", ")}뿐이다.`;

function detectiveProgressEvent(state, caseData) {
  const progress = computeClueProgress(state.foundClueIds, caseData.clues.length);
  const unlockedLocations = caseData.locations.filter((l) =>
    state.unlockedLocationIds.includes(l.id)
  );
  return {
    type: "detective-status",
    clueFound: progress.found,
    clueTotal: progress.total,
    unlockedLocations: unlockedLocations.map((l) => ({ id: l.id, name: l.name })),
    solved: state.solved,
  };
}

async function respondDetectiveStream(userMessage, res, provider, apiKey, model) {
  const llm = getProvider(provider);
  const caseData = await loadCase(DETECTIVE_CASE_ID);
  // choices에 유저(플레이어)가 아닌 NPC의 대사가 섞이는 것을 걸러내기 위해
  // 등장 가능한 모든 NPC 이름(의뢰인+용의자)을 넘긴다 (issues.md 참고).
  const llmOptions = {
    apiKey,
    model,
    npcNames: [caseData.client.name, ...caseData.suspects.map((s) => s.name)],
  };
  const conversation = await loadDetectiveConversation();
  let state = await loadDetectiveState();

  const isFirstTurn = userMessage === null && conversation.length === 0;
  if (isFirstTurn) {
    const startLocation = caseData.locations.find((l) => l.startLocation);
    state = { ...state, currentLocationId: startLocation.id, unlockedLocationIds: [startLocation.id] };
    await saveDetectiveState(state);
  }

  const currentLocation =
    caseData.locations.find((l) => l.id === state.currentLocationId) ||
    caseData.locations.find((l) => l.startLocation);
  const unlockedLocations = caseData.locations.filter((l) =>
    state.unlockedLocationIds.includes(l.id)
  );
  const revealedNodeIds = state.revealedNodesByLocation[currentLocation.id] || [];

  // 판정 우선순위: 정답 지목 > 이동 > 힌트 질문 > 조사. 서로 다른 의도 표현이라
  // 겹칠 일은 거의 없지만, 겹치는 경우 더 명확한 의도(정답 지목)를 우선한다.
  let moveResult = null;
  let hintResult = null;
  let examineResult = null;
  let examineFailed = false;
  let accusationResult = null;

  if (!isFirstTurn) {
    accusationResult = judgeAccusation(
      userMessage,
      caseData.suspects,
      state.foundClueIds,
      caseData.clues.length,
      caseData.clueThreshold
    );
    if (!accusationResult) {
      moveResult = detectMove(userMessage, unlockedLocations);
    }
    if (!accusationResult && !moveResult) {
      hintResult = detectHint(userMessage, caseData.hints);
    }
    if (!accusationResult && !moveResult && !hintResult) {
      examineResult = detectExamine(userMessage, currentLocation.nodes, revealedNodeIds);
      if (!examineResult && isExamineAttempt(userMessage)) {
        examineFailed = true;
      }
    }
  }

  // choices 문체(대사체 vs 서술체)를 프롬프트로 강제하려던 시도(issues.md 15-6~15-8)가 계속
  // 실패해서, 유저가 서술체 선택지("~인지 묻는다")를 그대로 골라도 실제 말하는 문장으로
  // 변환해서 사용하는 방식으로 전환함(issues.md 15-10). 이동/힌트/조사/정답 지목처럼 이미
  // 판정이 확정된 턴에는 원본 문구가 이미 필요한 키워드를 담고 있어야 하므로 건드리지 않고,
  // 아무 판정도 없는 순수 자유 발화 턴에서만 변환한다.
  const isFreeSpeechTurn =
    !isFirstTurn && !accusationResult && !moveResult && !hintResult && !examineResult && !examineFailed;
  if (isFreeSpeechTurn && userMessage) {
    const rewritten = await llm.rewriteAsDirectSpeech(userMessage, llmOptions);
    if (rewritten) userMessage = rewritten;
  }

  // 결정된 사실을 LLM 호출 전에 먼저 상태에 반영한다 (gifting.js와 동일한 원칙).
  if (moveResult) {
    state = { ...state, currentLocationId: moveResult.id };
  }
  if (
    hintResult?.unlocksLocationId &&
    !state.unlockedLocationIds.includes(hintResult.unlocksLocationId)
  ) {
    state = {
      ...state,
      unlockedLocationIds: [...state.unlockedLocationIds, hintResult.unlocksLocationId],
    };
  }
  // 힌트가 장소 해금과 별개로(또는 장소 해금 없이) 특정 용의자를 처음 소개하는 경우, 그
  // 인물을 "알려진 용의자"로 기록한다 — 브라운 남작처럼 조사 가능한 장소가 없는 레드헤링
  // 용의자도 힌트를 통해서만 존재가 알려져야 함(issues.md 18).
  if (
    hintResult?.introducesSuspectId &&
    !(state.knownSuspectIds || []).includes(hintResult.introducesSuspectId)
  ) {
    state = {
      ...state,
      knownSuspectIds: [...(state.knownSuspectIds || []), hintResult.introducesSuspectId],
    };
  }
  if (examineResult) {
    const locId = currentLocation.id;
    const existing = state.revealedNodesByLocation[locId] || [];
    if (!existing.includes(examineResult.id)) {
      state = {
        ...state,
        revealedNodesByLocation: {
          ...state.revealedNodesByLocation,
          [locId]: [...existing, examineResult.id],
        },
      };
    }
    if (examineResult.clueId && !state.foundClueIds.includes(examineResult.clueId)) {
      state = { ...state, foundClueIds: [...state.foundClueIds, examineResult.clueId] };
    }
  }
  if (accusationResult?.solved) {
    state = { ...state, solved: true };
  }
  await saveDetectiveState(state);
  writeLine(res, detectiveProgressEvent(state, caseData));
  // 유저 입력이 위에서 대사체로 변환됐을 수 있으므로, 클라이언트가 채팅창에 그리는 유저
  // 말풍선도 변환된 문장을 쓰도록 실제 사용될 텍스트를 알려준다.
  if (userMessage !== null) {
    writeLine(res, { type: "userEcho", text: userMessage });
  }

  const promptLocation = caseData.locations.find((l) => l.id === state.currentLocationId);
  const promptRevealedNodeIds = state.revealedNodesByLocation[promptLocation.id] || [];

  // 자유 발화 턴(isFreeSpeechTurn)은 이동/힌트/조사/정답 지목처럼 서버가 확정한 사실이 없어
  // buildDetectiveSystemPrompt의 무거운 프롬프트(전체 캐스트+캐넌가드+자백금지+새인물금지 등)를
  // 그대로 쓸 필요가 없고, 오히려 그 안의 상충 가능한 규칙들이 반복적으로 결함을 냈음
  // (issues.md 15, 16-2, 19, 20 전부 이 경로) — 그래서 이 턴만 "지금 장면의 화자 1명만 아는"
  // 훨씬 좁은 buildFreeDialoguePrompt를 사용한다(planning.md 8-11).
  const systemPrompt = isFreeSpeechTurn
    ? buildFreeDialoguePrompt(caseData, {
        currentLocation: promptLocation,
        knownSuspectIds: state.knownSuspectIds || [],
      })
    : buildDetectiveSystemPrompt(caseData, {
        isFirstTurn,
        currentLocation: promptLocation,
        revealedNodeIds: promptRevealedNodeIds,
        knownSuspectIds: state.knownSuspectIds || [],
        moveResult,
        hintResult,
        examineResult,
        examineFailed,
        accusationResult,
      });

  const history = conversation
    .slice(-CONTEXT_TURN_LIMIT)
    .map((turn) => ({ role: turn.role, content: turn.content }));

  let result = await llm.generateNarrationStream(
    systemPrompt,
    history,
    userMessage,
    (delta) => writeLine(res, { type: "chunk", text: delta }),
    () => writeLine(res, { type: "reset" }),
    llmOptions
  );

  if (accusationResult?.solved && narrationMismatchesSolvedOutcome(result.narration, caseData)) {
    writeLine(res, { type: "reset" });
    result = await llm.generateNarrationStream(
      systemPrompt + ACCUSATION_SOLVED_RETRY_HINT,
      history,
      userMessage,
      (delta) => writeLine(res, { type: "chunk", text: delta }),
      () => writeLine(res, { type: "reset" }),
      llmOptions
    );
  }

  // 위치 제한 규칙이 대화가 길어질수록 무너져, 아직 등장할 수 없는 용의자가 narration에
  // 계속 등장하는 문제가 실제로 있었음(issues.md 16) — 정답 판정 턴(용의자가 어디서든
  // 등장할 수 있는 게 자연스러움)이 아닐 때만 검사해서, 걸리면 1회 재시도한다. 재시도
  // 응답조차 같은 결함을 갖고 있는 사례가 자동 테스트로 실제 재현돼(issues.md 23), 재시도
  // 후에도 남아있으면 코드 레벨로 해당 문단을 제거하는 최후 안전망을 둔다.
  if (!accusationResult?.solved) {
    const allowedSpeakers = [DETECTIVE_PLAYER_TAG, resolvePersonName(caseData, promptLocation.residentId)].filter(
      Boolean
    );
    const allKnownNames = [caseData.client, ...caseData.suspects].map((p) => p.name);
    if (narrationHasUngroundedSpeaker(result.narration, allowedSpeakers, allKnownNames)) {
      writeLine(res, { type: "reset" });
      result = await llm.generateNarrationStream(
        systemPrompt + UNGROUNDED_SPEAKER_RETRY_HINT(allowedSpeakers),
        history,
        userMessage,
        (delta) => writeLine(res, { type: "chunk", text: delta }),
        () => writeLine(res, { type: "reset" }),
        llmOptions
      );
      if (narrationHasUngroundedSpeaker(result.narration, allowedSpeakers, allKnownNames)) {
        result = { ...result, narration: stripUngroundedDialogue(result.narration, allowedSpeakers, allKnownNames) };
      }
    }
  }

  if (userMessage !== null) {
    await appendDetectiveConversation({ role: "user", content: userMessage });
  }
  await appendDetectiveConversation({ role: "assistant", content: result.narration });

  writeLine(res, { type: "final", narration: result.narration, choices: result.choices });
  res.end();
}

app.get("/api/detective/start", async (req, res) => {
  res.setHeader("Content-Type", "application/x-ndjson");
  res.setHeader("Cache-Control", "no-cache");
  try {
    const conversation = await loadDetectiveConversation();
    if (conversation.length > 0) {
      const caseData = await loadCase(DETECTIVE_CASE_ID);
      const state = await loadDetectiveState();
      writeLine(res, detectiveProgressEvent(state, caseData));
      writeLine(res, { type: "history", history: conversation });
      return res.end();
    }
    await respondDetectiveStream(null, res, req.query.provider, req.query.apiKey, req.query.model);
  } catch (err) {
    console.error(err);
    writeLine(res, { type: "error", message: err.message });
    res.end();
  }
});

app.post("/api/detective/message", async (req, res) => {
  const { message, provider, apiKey, model } = req.body;
  if (!message || typeof message !== "string") {
    return res.status(400).json({ error: "message_required" });
  }
  res.setHeader("Content-Type", "application/x-ndjson");
  res.setHeader("Cache-Control", "no-cache");
  try {
    await respondDetectiveStream(message, res, provider, apiKey, model);
  } catch (err) {
    console.error(err);
    writeLine(res, { type: "error", message: err.message });
    res.end();
  }
});

app.post("/api/detective/reset", async (req, res) => {
  try {
    await resetDetective();
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false });
  }
});

// OS별 기본 브라우저로 URL을 여는 명령어가 달라서 플랫폼을 구분해서 실행한다.
function openBrowser(url) {
  const cmd =
    process.platform === "win32"
      ? `start "" "${url}"`
      : process.platform === "darwin"
      ? `open "${url}"`
      : `xdg-open "${url}"`;
  exec(cmd, (err) => {
    if (err) console.error(`브라우저를 자동으로 열지 못했습니다. 직접 ${url} 로 접속해주세요.`);
  });
}

const PORT = process.env.PORT || 3000;
console.log("서버를 시작하는 중입니다...");
app.listen(PORT, () => {
  const url = `http://localhost:${PORT}`;
  console.log(`서버 가동 완료: ${url}`);
  console.log(`Using Ollama model: ${MODEL}`);
  openBrowser(url);
});
