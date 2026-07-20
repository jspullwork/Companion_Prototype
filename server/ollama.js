const OLLAMA_URL = process.env.OLLAMA_URL || "http://localhost:11434";
const MODEL = process.env.OLLAMA_MODEL || "gemma4:e4b";
// JSON 강제(format:"json")가 형식 준수도를 높여줌 (planning.md 2-2 참고).
const FORCE_JSON_MODE = process.env.FORCE_JSON_MODE !== "false";

async function callOllamaOnce(systemPrompt, history, userMessage) {
  const messages = [
    { role: "system", content: systemPrompt },
    ...history,
  ];
  if (userMessage !== null) {
    messages.push({ role: "user", content: userMessage });
  }

  const body = {
    model: MODEL,
    messages,
    stream: false,
    // 로컬 모델이 이전 응답을 그대로 반복하는 루프에 빠지는 현상 완화.
    // temperature를 너무 올리면 오히려 형식이 깨지는 사례가 있어 보수적으로 설정.
    // num_ctx 기본값(4096)이 길어진 스토리(시스템 프롬프트+대화기록+메모리)에 비해 작아서
    // 앞부분이 잘려나가 맥락을 잃는 문제가 있었음 → 8192로 확장.
    options: { repeat_penalty: 1.2, temperature: 0.8, num_ctx: 16384 },
  };
  if (FORCE_JSON_MODE) {
    body.format = "json";
  }

  const res = await fetch(`${OLLAMA_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(`Ollama request failed: ${res.status} ${await res.text()}`);
  }

  const data = await res.json();
  const content = data.message?.content ?? "";
  if (process.env.DEBUG_RAW) console.log("[RAW]", content);
  return content;
}

function findUnescapedQuoteEnd(s, start) {
  for (let i = start; i < s.length; i++) {
    if (s[i] === '"') {
      let backslashes = 0;
      let j = i - 1;
      while (j >= start && s[j] === "\\") {
        backslashes++;
        j--;
      }
      if (backslashes % 2 === 0) return i;
    }
  }
  return -1;
}

const NARRATION_KEY_RE = /"narration"\s*:\s*"/;

// 한글(가-힣)이 아닌 한자(CJK Unified Ideographs)가 섞이면 언어 이탈로 간주.
// qwen2.5:14b가 가끔 이 필드에서 중국어로 새는 현상이 관찰되어 방어적으로 필터링.
function containsHanScript(text) {
  return typeof text === "string" && /[一-鿿]/.test(text);
}

// gemma4:e4b가 가끔 유니코드 조합에 실패해 "<0xEB><0xB9><0xB3>" 같은 raw 바이트 태그를
// 그대로 텍스트에 남기는 현상이 관찰되어 방어적으로 필터링.
function containsByteArtifact(text) {
  return typeof text === "string" && /<0x[0-9A-Fa-f]{2}>/.test(text);
}

function isCorrupted(text) {
  return containsHanScript(text) || containsByteArtifact(text);
}

// gemma4:e4b가 이름 앞의 한글 음절 "이"를 라틴 문자 "i"로 잘못 조합해서 내보내는 현상이
// 관찰됨 (예: "이유나" → "i유나"). 한국어만 출력하도록 강제하고 있어 라틴 i가 한글 바로
// 앞에 붙어 나올 정상적인 경우가 없으므로, 항상 "이"로 교정한다.
function fixLatinIConfusion(text) {
  if (typeof text !== "string") return text;
  return text.replace(/(^|[^A-Za-z0-9])i(?=[가-힣])/g, "$1이");
}

// gemma4:e4b가 한글 마침표/쉼표 대신 일본어식 전각 문장부호(。、)를 섞어 쓰는 현상이
// 관찰됨. 특히 "。「" 처럼 대사 마커 바로 앞에 붙으면 클라이언트의 화자 인식 파싱이
// 깨지므로 일반 문장부호로 교정한다.
function fixFullWidthPunctuation(text) {
  if (typeof text !== "string") return text;
  return text.replace(/。/g, ".").replace(/、/g, ",");
}

// gemma4:e4b가 학습 데이터의 HTML 잔재로 보이는 "<br>", "</br>" 같은 태그를
// 문장 중간에 그대로 끼워 넣는 현상이 관찰됨. 정상적인 한국어 서술에 나올 이유가
// 없으므로 제거하고 문단 구분이 필요하면 줄바꿈으로 대체한다.
function fixStrayHtmlTags(text) {
  if (typeof text !== "string") return text;
  return text.replace(/<\/?(br|p|div|span)\s*\/?>/gi, "\n");
}

function normalizeText(text) {
  return fixStrayHtmlTags(fixFullWidthPunctuation(fixLatinIConfusion(text)));
}

// Ollama 스트리밍 응답에서 "narration" 필드 값만 실시간으로 추출해 onDelta로 전달.
// JSON 전체가 완성되기 전까지는 화면에 원시 JSON 조각이 노출되지 않도록 함.
// 스트리밍 도중 중국어가 섞인 게 감지되면(최종 검증에서 어차피 재시도됨) 그 시점부터
// 더 이상 화면에 내보내지 않고 onCorrupted를 호출해 클라이언트가 대기 상태로 되돌리게 함.
async function callOllamaStream(systemPrompt, history, userMessage, onDelta, onCorrupted) {
  const messages = [{ role: "system", content: systemPrompt }, ...history];
  if (userMessage !== null) {
    messages.push({ role: "user", content: userMessage });
  }

  const body = {
    model: MODEL,
    messages,
    stream: true,
    options: { repeat_penalty: 1.2, temperature: 0.8, num_ctx: 16384 },
  };
  if (FORCE_JSON_MODE) {
    body.format = "json";
  }

  const res = await fetch(`${OLLAMA_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(`Ollama request failed: ${res.status} ${await res.text()}`);
  }

  let fullText = "";
  let narrationStart = -1;
  let emittedLen = 0;
  let corrupted = false;
  let buf = "";
  const decoder = new TextDecoder();

  for await (const chunk of res.body) {
    buf += decoder.decode(chunk, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue;
      let json;
      try {
        json = JSON.parse(line);
      } catch {
        continue;
      }
      fullText += json.message?.content ?? "";

      if (narrationStart === -1) {
        const m = NARRATION_KEY_RE.exec(fullText);
        if (m) narrationStart = m.index + m[0].length;
      }
      if (narrationStart !== -1 && !corrupted) {
        const end = findUnescapedQuoteEnd(fullText, narrationStart);
        const rawSlice = fullText.slice(narrationStart, end === -1 ? undefined : end);
        try {
          const decoded = normalizeText(JSON.parse(`"${rawSlice}"`));
          if (isCorrupted(decoded)) {
            corrupted = true;
            onCorrupted();
          } else if (decoded.length > emittedLen) {
            onDelta(decoded.slice(emittedLen));
            emittedLen = decoded.length;
          }
        } catch {
          // 이스케이프 시퀀스가 잘린 상태라 아직 파싱 불가 — 다음 청크를 기다림
        }
      }
    }
  }

  if (process.env.DEBUG_RAW) console.log("[RAW]", fullText);
  return fullText;
}

function extractJsonBlock(raw) {
  const withoutFences = raw.replace(/```(?:json)?/gi, "");
  const start = withoutFences.indexOf("{");
  const end = withoutFences.lastIndexOf("}");
  if (start === -1 || end === -1 || end < start) return raw;
  return withoutFences.slice(start, end + 1);
}

function normalizeNullish(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" && value.trim().toLowerCase() === "null") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  return value;
}

// 대화 중 감정 반응에 따른 친밀도 변화 — 선물처럼 서버가 계산하는 게 아니라, 이번엔
// narration을 만드는 모델 스스로 "이유나의 감정이 실제로 드러났는지"를 판단해야 하므로
// 같은 JSON 응답의 필드로 받는다. 다만 모델이 임의로 큰 값을 줄 수 있으므로 항상
// -2~+2 정수로 강제 클램프해 폭주를 막는다.
function sanitizeAffinityDelta(value) {
  const n = typeof value === "number" ? value : parseInt(value, 10);
  if (!Number.isFinite(n)) return 0;
  return Math.max(-2, Math.min(2, Math.round(n)));
}

function sanitizeChoices(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((c) => typeof c === "string" && c.trim() && !isCorrupted(c))
    .map((c) => normalizeText(c))
    .slice(0, 3);
}

function tryParse(raw) {
  try {
    const parsed = JSON.parse(extractJsonBlock(raw));
    if (typeof parsed.narration !== "string") return null;
    if (isCorrupted(parsed.narration)) return null; // 재시도/폴백 유도
    parsed.narration = normalizeText(parsed.narration);
    parsed.memory_worthy = normalizeNullish(parsed.memory_worthy);
    if (isCorrupted(parsed.memory_worthy)) parsed.memory_worthy = null;
    parsed.memory_worthy = normalizeText(parsed.memory_worthy);
    parsed.choices = sanitizeChoices(parsed.choices);
    parsed.affinity_delta = sanitizeAffinityDelta(parsed.affinity_delta);
    return parsed;
  } catch {
    return null;
  }
}

// "말을 걸어왔다", "입을 열었다"처럼 대사가 나올 것을 예고하는 문장으로 narration이
// 끝나버리고, 정작 화자이름「대사」로 실제 대사가 이어지지 않는 경우가 있음
// (프롬프트 지시만으로는 100% 방지가 안 돼서 재시도를 유도하는 감지 로직을 추가).
const SPEECH_PROMISE_RE =
  /(말을 걸어왔다|말을 건넸다|말을 걸었다|입을 열었다|입을 열기 시작했다|말을 하려)[.]?\s*$/;

function endsWithUnfulfilledSpeechPromise(narration) {
  if (typeof narration !== "string") return false;
  return SPEECH_PROMISE_RE.test(narration.trim());
}

// "대사를 최소 1회 포함하라"는 프롬프트 지시만으로는 지문(행동 묘사)만으로 응답을 끝내는
// 경우가 계속 발생해 대화하는 느낌이 안 든다는 피드백이 있었음 — 화자이름「」 마커가
// 응답 전체에 하나도 없으면 대사가 아예 없는 것으로 간주하고 재시도를 유도한다.
function lacksDialogue(narration) {
  return typeof narration === "string" && !narration.includes("「");
}

const DIALOGUE_RETRY_HINT =
  "\n\n[재시도 지시] 방금 시도한 응답에는 이유나의 실제 대사(화자이름「대사」)가 없었다. 이번 응답에는 반드시 이유나의 대사나 혼잣말을 최소 한 번 포함시켜라.";

function hasDialogueDefect(narration) {
  return endsWithUnfulfilledSpeechPromise(narration) || lacksDialogue(narration);
}

function isNearDuplicate(a, b) {
  if (!a || !b) return false;
  const na = a.trim();
  const nb = b.trim();
  if (na.length < 20) return false;
  return na === nb || na.slice(0, 40) === nb.slice(0, 40);
}

function findLastAssistantMessage(history) {
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].role === "assistant") return history[i].content;
  }
  return null;
}

export async function generateNarration(systemPrompt, history, userMessage) {
  const lastAssistant = findLastAssistantMessage(history);

  let raw = await callOllamaOnce(systemPrompt, history, userMessage);
  let parsed = tryParse(raw);
  if (parsed && isNearDuplicate(parsed.narration, lastAssistant)) parsed = null;
  let dialogueDefect = parsed && hasDialogueDefect(parsed.narration);
  if (dialogueDefect) parsed = null;

  if (!parsed) {
    // 4-4: 1회 재시도 (형식 오류, 직전 응답과 거의 동일한 반복 루프, 대사 예고/대사 누락 모두 포함).
    // 대사 관련 결함이었다면 재시도 프롬프트에 보정 지시를 덧붙여 실제로 고쳐질 확률을 높인다.
    raw = await callOllamaOnce(
      dialogueDefect ? systemPrompt + DIALOGUE_RETRY_HINT : systemPrompt,
      history,
      userMessage
    );
    parsed = tryParse(raw);
    if (parsed && isNearDuplicate(parsed.narration, lastAssistant)) parsed = null;
    dialogueDefect = parsed && hasDialogueDefect(parsed.narration);
    if (dialogueDefect) parsed = null;
  }

  if (!parsed && dialogueDefect) {
    // 대사 누락은 대화 상호작용의 핵심이라 한 번 더 재시도한다.
    // 이후에도 남아있으면 그냥 수용한다 — 나머지 서술은 멀쩡한데 사소한 결함 하나 때문에
    // 장면 전체를 폴백 문구로 날려버리는 건 손해가 더 큼.
    raw = await callOllamaOnce(systemPrompt + DIALOGUE_RETRY_HINT, history, userMessage);
    parsed = tryParse(raw);
    if (parsed && isNearDuplicate(parsed.narration, lastAssistant)) parsed = null;
  }

  if (!parsed) {
    // 4-4: 재시도 후에도 실패하면 폴백.
    // raw 텍스트가 깨진 JSON 조각·중국어 등 지저분한 내부 데이터일 수 있으므로,
    // 그런 경우 원문을 그대로 노출하지 않고 안전한 일반 문구로 대체한다.
    const cleaned = raw.trim();
    const looksBroken =
      isCorrupted(cleaned) || /"(narration|choices|memory_worthy)"\s*:/.test(cleaned);
    return {
      narration: looksBroken || !cleaned ? "(잠시 정신이 아득해졌다...) 다시 한번 말해줄래?" : normalizeText(cleaned),
      memory_worthy: null,
      choices: [],
      affinity_delta: 0,
    };
  }

  return {
    narration: parsed.narration,
    memory_worthy: parsed.memory_worthy || null,
    choices: parsed.choices || [],
    affinity_delta: parsed.affinity_delta || 0,
  };
}

// 스트리밍 버전: 1차 시도만 스트리밍으로 진행해 체감 속도를 개선하고,
// 형식 오류/반복 감지로 재시도가 필요한 경우는 기존처럼 비스트리밍으로 처리.
export async function generateNarrationStream(systemPrompt, history, userMessage, onDelta, onCorrupted) {
  const lastAssistant = findLastAssistantMessage(history);

  let raw = await callOllamaStream(systemPrompt, history, userMessage, onDelta, onCorrupted || (() => {}));
  let parsed = tryParse(raw);
  if (parsed && isNearDuplicate(parsed.narration, lastAssistant)) parsed = null;
  let dialogueDefect = parsed && hasDialogueDefect(parsed.narration);
  if (dialogueDefect) parsed = null;

  if (!parsed) {
    // 재시도는 비스트리밍으로 처리 (기존 방식 유지). 대사 관련 결함이었다면 재시도
    // 프롬프트에 보정 지시를 덧붙인다 (위 generateNarration 주석 참고).
    raw = await callOllamaOnce(
      dialogueDefect ? systemPrompt + DIALOGUE_RETRY_HINT : systemPrompt,
      history,
      userMessage
    );
    parsed = tryParse(raw);
    if (parsed && isNearDuplicate(parsed.narration, lastAssistant)) parsed = null;
    dialogueDefect = parsed && hasDialogueDefect(parsed.narration);
    if (dialogueDefect) parsed = null;
  }

  if (!parsed && dialogueDefect) {
    // 대사 누락은 한 번 더 재시도 (위 generateNarration 주석 참고)
    raw = await callOllamaOnce(systemPrompt + DIALOGUE_RETRY_HINT, history, userMessage);
    parsed = tryParse(raw);
    if (parsed && isNearDuplicate(parsed.narration, lastAssistant)) parsed = null;
  }

  if (!parsed) {
    const cleaned = raw.trim();
    const looksBroken =
      isCorrupted(cleaned) || /"(narration|choices|memory_worthy)"\s*:/.test(cleaned);
    return {
      narration: looksBroken || !cleaned ? "(잠시 정신이 아득해졌다...) 다시 한번 말해줄래?" : normalizeText(cleaned),
      memory_worthy: null,
      choices: [],
      affinity_delta: 0,
    };
  }

  return {
    narration: parsed.narration,
    memory_worthy: parsed.memory_worthy || null,
    choices: parsed.choices || [],
    affinity_delta: parsed.affinity_delta || 0,
  };
}

const EVENT_TIER_GUIDE = {
  minor: "작은 사건: 눈에 띄는 물건, 사소한 우연, 짧은 스쳐 지나가는 만남처럼 잔잔한 수준.",
  medium: "중간 사건: 유저가 무시하기 어려운 실질적인 사건. 갈등, 예상치 못한 요청, 곤란한 상황 등.",
  major: "극적인 사건: 명백하고 강렬한 전환점. 위험, 대립, 충격적인 사실 등.",
};

// 사건 개입을 "본 서술 프롬프트 안의 지시 하나"로 묻어두면 다른 규칙들에 묻혀 무시되는 경우가
// 잦았음 (지시 과다로 인한 우선순위 누락). 그래서 사건 자체는 짧고 집중된 별도 요청으로
// 먼저 확정한 뒤, 그 결과를 본 서술 프롬프트에 "이미 정해진 사실"로 주입하는 2단계 방식으로 전환.
export async function decideEvent(scenario, tier, currentContext) {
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
    const res = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL,
        messages: [{ role: "user", content: prompt }],
        stream: false,
        options: { temperature: 0.9, num_ctx: 2048 },
      }),
    });
    if (!res.ok) return "";
    const data = await res.json();
    return (data.message?.content || "").trim();
  }

  let text = await attempt();
  if (!text || isCorrupted(text)) text = await attempt();
  if (!text || isCorrupted(text)) return null;
  return text;
}

export { MODEL };

// 순수 함수들(외부 API 호출 없음)만 테스트 용도로 별도 export.
// 회귀 테스트에서 실제 Ollama 호출 없이 이 함수들의 동작만 검증할 수 있도록 함.
export {
  normalizeText,
  fixLatinIConfusion,
  fixFullWidthPunctuation,
  fixStrayHtmlTags,
  sanitizeAffinityDelta,
  lacksDialogue,
  endsWithUnfulfilledSpeechPromise,
  tryParse,
  sanitizeChoices,
};
