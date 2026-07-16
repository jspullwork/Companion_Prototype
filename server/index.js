import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { exec } from "child_process";
import { buildSystemPrompt, needsAnswer } from "./promptBuilder.js";
import { generateNarrationStream, decideEvent, MODEL } from "./ollama.js";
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
} from "./store.js";
import { detectGift, applyGift, getStage } from "./gifting.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONTEXT_TURN_LIMIT = 16; // 최근 N턴(메시지 수 기준)
const EVENT_INTERVAL = 4; // 유저 턴 몇 번마다 사건을 개입시킬지
// 대화 기반 친밀도 판정(affinity_delta)은 모델의 자체 평가라, 프롬프트 지시만으로는
// 매 턴 후하게 남발되는 경향을 완전히 못 막았음 — 서버가 최소 턴 간격을 강제해
// "의미 있는 전환점"이라는 취지에 맞게 빈도를 억제한다.
const CONV_AFFINITY_MIN_GAP = 3;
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

async function respondStream(userMessage, res, lang) {
  const scenario = await loadScenario();
  const character = scenario.character_id ? await loadCharacter(scenario.character_id) : null;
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
    decidedEvent = await decideEvent(scenario, pickEventTier(), currentContext);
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

  const result = await generateNarrationStream(
    systemPrompt,
    history,
    userMessage,
    (delta) => {
      writeLine(res, { type: "chunk", text: delta });
    },
    () => {
      writeLine(res, { type: "reset" });
    }
  );

  if (userMessage !== null) {
    await appendConversation({ role: "user", content: userMessage });
  }
  await appendConversation({ role: "assistant", content: result.narration });

  if (result.memory_worthy) {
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
    await respondStream(null, res, req.query.lang);
  } catch (err) {
    console.error(err);
    writeLine(res, { type: "error" });
    res.end();
  }
});

app.post("/api/message", async (req, res) => {
  const { message, lang } = req.body;
  if (!message || typeof message !== "string") {
    return res.status(400).json({ error: "message_required" });
  }
  res.setHeader("Content-Type", "application/x-ndjson");
  res.setHeader("Cache-Control", "no-cache");
  try {
    await respondStream(message, res, lang);
  } catch (err) {
    console.error(err);
    writeLine(res, { type: "error" });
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
