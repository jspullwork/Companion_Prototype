// Gemini API 프로바이더. server/ollama.js와 동일한 인터페이스
// (generateNarration, generateNarrationStream, decideEvent, MODEL)를 구현해서
// server/llm.js 디스패처가 두 프로바이더를 동일하게 다룰 수 있게 한다.
// JSON 파싱/정규화/결함 감지 로직은 프로바이더 무관하므로 ollama.js에서 재사용한다
// (planning.md 9번 참고).
import {
  tryParse,
  normalizeText,
  isCorrupted,
  isNearDuplicate,
  findLastAssistantMessage,
  hasDialogueDefect,
  DIALOGUE_RETRY_HINT,
  extractJsonBlock,
  looksLikeEmptyJson,
} from "./ollama.js";

const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
// 환경변수는 기본값(폴백)일 뿐 — 유저가 타이틀 화면에서 직접 입력한 키/고른 모델이 있으면
// 그쪽을 우선한다 (요청마다 options.apiKey/options.model로 전달됨). 서버를 공유해서 여러 명이
// 각자의 키·모델로 쓸 수 있어야 하므로 모듈 전역 상수로 고정하지 않는다.
const GEMINI_API_KEY_ENV = process.env.GEMINI_API_KEY || "";

function geminiUrl(model) {
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
}

// 우리 내부 표현(role: "user"|"assistant")을 Gemini 표현(role: "user"|"model")으로 변환.
function buildContents(history, userMessage) {
  const contents = history.map((turn) => ({
    role: turn.role === "assistant" ? "model" : "user",
    parts: [{ text: turn.content }],
  }));
  if (userMessage !== null) {
    contents.push({ role: "user", parts: [{ text: userMessage }] });
  }
  // Gemini는 contents가 최소 1개 있어야 함 — 첫 턴(대화 기록도 유저 입력도 없음)에는
  // 시스템 프롬프트의 [상황] 지시에 이미 시작 방법이 담겨 있으므로 형식적인 트리거만 넣는다.
  if (contents.length === 0) {
    contents.push({ role: "user", parts: [{ text: "(이야기를 시작해줘)" }] });
  }
  return contents;
}

async function callGeminiOnce(systemPrompt, history, userMessage, apiKey, model) {
  if (!apiKey) {
    throw new Error(
      "Gemini API 키가 없습니다. 타이틀 화면에서 키를 입력하거나 GEMINI_API_KEY 환경변수를 설정하세요."
    );
  }

  const body = {
    contents: buildContents(history, userMessage),
    systemInstruction: { parts: [{ text: systemPrompt }] },
    generationConfig: {
      responseMimeType: "application/json",
      temperature: 0.8,
    },
  };

  const res = await fetch(`${geminiUrl(model)}?key=${apiKey}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(`Gemini request failed: ${res.status} ${await res.text()}`);
  }

  const data = await res.json();
  const content = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  if (process.env.DEBUG_RAW) console.log("[GEMINI RAW]", content);
  return content;
}

// ollama.js의 repairMissingDialogue()와 동일한 목적/구조 — 원인을 계속 추적하는 대신
// "이미 쓴 서술 뒤에 대사 한 줄만 이어붙이라"는 좁은 보정 요청으로 결과를 보장한다
// (issues.md 15~15-9 참고).
async function repairMissingDialogue(narration, npcNames, apiKey, model) {
  const speakerHint = npcNames.length ? npcNames.join(", ") : "지금 장면에 있는 인물";
  const repairPrompt = [
    "다음은 아직 완성되지 않은 이야기 서술이다 (실제 대사가 없다):",
    `"${narration}"`,
    "",
    `이 서술의 마지막 장면에 자연스럽게 이어지는, 지금 있는 인물(${speakerHint} 중 하나)의 실제 대사를 딱 한 줄만 작성하라. 형식은 반드시 '화자이름「대사」'다.`,
    "다른 설명 없이 아래 JSON 형식으로만 응답하라.",
    '{ "dialogueLine": "화자이름「대사」" }',
  ].join("\n");
  try {
    const raw = await callGeminiOnce(repairPrompt, [], null, apiKey, model);
    const parsed = JSON.parse(extractJsonBlock(raw));
    if (
      typeof parsed.dialogueLine === "string" &&
      parsed.dialogueLine.includes("「") &&
      !isCorrupted(parsed.dialogueLine)
    ) {
      return normalizeText(parsed.dialogueLine);
    }
  } catch {
    // 보정 실패 시 null 반환 — 호출부가 원본 narration을 그대로 쓰도록 함.
  }
  return null;
}

// ollama.js의 rewriteAsDirectSpeech()와 동일한 목적/구조 — choices 문체를 프롬프트로 강제하려던
// 시도(issues.md 15-6~15-8)를 포기하고, 유저가 서술체 선택지를 고르면 실제 말하는 문장으로
// 변환해서 보내는 방식으로 전환(issues.md 15-10).
export async function rewriteAsDirectSpeech(text, options = {}) {
  const apiKey = options.apiKey || GEMINI_API_KEY_ENV;
  const model = options.model || MODEL;
  const rewritePrompt = [
    "다음은 유저가 하려는 말/질문을 3인칭 서술로 요약한 문장이다:",
    `"${text}"`,
    "",
    '이 내용을 유저가 그 자리에서 실제로 입 밖으로 낼 말 그대로, 자연스러운 1인칭 질문/발언 문장으로 바꿔라. 예: "미스터 왕이 마지막으로 나간 시각이 언제인지 묻는다." → "미스터 왕이 마지막으로 나간 게 정확히 몇 시였나요?"',
    "다른 설명 없이 아래 JSON 형식으로만 응답하라.",
    '{ "rewritten": "바뀐 문장" }',
  ].join("\n");
  try {
    const raw = await callGeminiOnce(rewritePrompt, [], null, apiKey, model);
    const parsed = JSON.parse(extractJsonBlock(raw));
    if (typeof parsed.rewritten === "string" && parsed.rewritten.trim() && !isCorrupted(parsed.rewritten)) {
      return normalizeText(parsed.rewritten.trim());
    }
  } catch {
    // 변환 실패 시 null 반환 — 호출부가 원본 텍스트를 그대로 쓰도록 함.
  }
  return null;
}

async function finalizeNarrationResult(parsed, npcNames, apiKey, model) {
  let narration = parsed.narration;
  if (hasDialogueDefect(narration)) {
    const repaired = await repairMissingDialogue(narration, npcNames, apiKey, model);
    if (repaired) narration = `${narration}\n\n${repaired}`;
  }
  return {
    narration,
    memory_worthy: parsed.memory_worthy || null,
    choices: parsed.choices || [],
    affinity_delta: parsed.affinity_delta || 0,
  };
}

function fallbackResult(raw) {
  const cleaned = (raw || "").trim();
  const looksBroken =
    isCorrupted(cleaned) ||
    looksLikeEmptyJson(cleaned) ||
    /"(narration|choices|memory_worthy)"\s*:/.test(cleaned);
  return {
    narration: looksBroken || !cleaned ? "(잠시 정신이 아득해졌다...) 다시 한번 말해줄래?" : normalizeText(cleaned),
    memory_worthy: null,
    choices: [],
    affinity_delta: 0,
  };
}

// ollama.js의 generateNarration()과 동일한 재시도/결함 감지 구조를 그대로 따른다 —
// 프로바이더가 바뀌어도 신뢰도 안전장치는 동일하게 적용되어야 하기 때문.
// options.apiKey: 유저가 타이틀 화면에서 입력한 키(요청마다 다를 수 있음). 없으면
// 서버 환경변수(GEMINI_API_KEY)로 폴백 — 둘 다 없으면 callGeminiOnce가 에러를 던진다.
// options.model: 유저가 타이틀 화면에서 고른 모델(요청마다 다를 수 있음). 없으면
// 서버 환경변수(GEMINI_MODEL) 또는 기본값(MODEL)으로 폴백 — RPD(일일 요청 한도)가
// 계정/모델별로 크게 달라서(issues.md 12-1, planning.md 9-1) 유저가 직접 선택 가능하게 함.
export async function generateNarration(systemPrompt, history, userMessage, options = {}) {
  const apiKey = options.apiKey || GEMINI_API_KEY_ENV;
  const model = options.model || MODEL;
  const npcNames = options.npcNames || [];
  const lastAssistant = findLastAssistantMessage(history);

  let raw = await callGeminiOnce(systemPrompt, history, userMessage, apiKey, model);
  let parsed = tryParse(raw, npcNames);
  if (parsed && isNearDuplicate(parsed.narration, lastAssistant)) parsed = null;
  let dialogueDefect = parsed && hasDialogueDefect(parsed.narration);
  if (dialogueDefect) parsed = null;

  if (!parsed) {
    raw = await callGeminiOnce(
      dialogueDefect ? systemPrompt + DIALOGUE_RETRY_HINT : systemPrompt,
      history,
      userMessage,
      apiKey,
      model
    );
    parsed = tryParse(raw, npcNames);
    if (parsed && isNearDuplicate(parsed.narration, lastAssistant)) parsed = null;
    dialogueDefect = parsed && hasDialogueDefect(parsed.narration);
    if (dialogueDefect) parsed = null;
  }

  if (!parsed && dialogueDefect) {
    raw = await callGeminiOnce(systemPrompt + DIALOGUE_RETRY_HINT, history, userMessage, apiKey, model);
    parsed = tryParse(raw, npcNames);
    if (parsed && isNearDuplicate(parsed.narration, lastAssistant)) parsed = null;
  }

  if (!parsed) return fallbackResult(raw);

  return finalizeNarrationResult(parsed, npcNames, apiKey, model);
}

// 1차 구현은 비스트리밍 (planning.md 9번 확정 사항). onDelta는 완성된 narration을
// 한 번에 전달만 하고, 실제 스트리밍(문자 단위 점진 전송)은 하지 않는다 — 클라이언트는
// 이미 "final" 이벤트에서 전체 내용을 다시 렌더링하므로 기능상 문제는 없다.
export async function generateNarrationStream(systemPrompt, history, userMessage, onDelta, _onReset, options = {}) {
  const result = await generateNarration(systemPrompt, history, userMessage, options);
  if (onDelta && result.narration) onDelta(result.narration);
  return result;
}

// decideEvent도 동일한 원칙(계산과 서술 분리)을 유지 — 이벤트 개입 여부/강도는 서버가
// 이미 정했고(server/index.js), 여기서는 그 조건에 맞는 사건 문장 하나만 생성한다.
const EVENT_TIER_GUIDE = {
  minor: "작은 사건: 눈에 띄는 물건, 사소한 우연, 짧은 스쳐 지나가는 만남처럼 잔잔한 수준.",
  medium: "중간 사건: 유저가 무시하기 어려운 실질적인 사건. 갈등, 예상치 못한 요청, 곤란한 상황 등.",
  major: "극적인 사건: 명백하고 강렬한 전환점. 위험, 대립, 충격적인 사실 등.",
};

export async function decideEvent(scenario, tier, currentContext, options = {}) {
  const apiKey = options.apiKey || GEMINI_API_KEY_ENV;
  const model = options.model || MODEL;
  if (!apiKey) return null;

  const canonList = (scenario.canon_events || []).map((e) => `- ${e}`).join("\n");
  const prompt = [
    `너는 인터랙티브 텍스트 어드벤처의 사건 기획자다. 배경: ${scenario.setting}`,
    currentContext ? `[현재 상황 - 반드시 이 장소·맥락과 자연스럽게 이어지는 사건이어야 함]\n${currentContext}` : "",
    `이번 사건의 강도는 "${tier}" 수준이어야 한다: ${EVENT_TIER_GUIDE[tier]}`,
    canonList ? `[원작 기반 사건 후보]\n${canonList}` : "",
    "위 후보 중 지금 상황(장소, 함께 있는 인물)과 자연스럽게 이어지고 아직 이야기에 등장하지 않은 것이 있으면 하나 고르고, 맞는 게 하나도 없으면 후보를 무시하고 지금 상황에 맞는 새로운 사건을 강도에 맞춰 직접 창작하라. 지금 있는 장소와 동떨어진 사건(예: 다른 곳에 있는데 기차 안 사건을 고르는 것)은 절대 고르지 마라.",
    "반드시 한국어로, 다른 설명 없이 사건 내용만 1~2문장으로 출력하라.",
  ]
    .filter(Boolean)
    .join("\n\n");

  async function attempt() {
    const res = await fetch(`${geminiUrl(model)}?key=${apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.9 },
      }),
    });
    if (!res.ok) return "";
    const data = await res.json();
    return (data.candidates?.[0]?.content?.parts?.[0]?.text || "").trim();
  }

  let text = await attempt();
  if (!text || isCorrupted(text)) text = await attempt();
  if (!text || isCorrupted(text)) return null;
  return text;
}

export { MODEL, buildContents };
