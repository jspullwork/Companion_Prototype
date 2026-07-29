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

// 가타카나(일본어)가 섞이면 언어 이탈로 간주. 한글 텍스트에 가타카나가 정상적으로
// 등장할 이유가 없으므로(한자보다도 더 확실한 신호), 탐정 미스터리 시나리오 테스트 중
// "소피아 로렌ス"(스 → ス)처럼 음절이 가타카나로 새는 현상이 관찰되어 방어적으로 필터링.
function containsKatakana(text) {
  return typeof text === "string" && /[゠-ヿ]/.test(text);
}

function isCorrupted(text) {
  return containsHanScript(text) || containsByteArtifact(text) || containsKatakana(text);
}

// 실제 로컬 모델(gemma4:e4b) 테스트 중 재시도를 다 거쳐도 raw 응답이 `{}`처럼 필드가 아예
// 빈 JSON으로 오는 경우가 관찰됨 — 기존 폴백 감지(isCorrupted, narration/choices 키 포함
// 여부)로는 안 걸러져서 "{}"라는 텍스트가 그대로 화면에 노출되는 버그가 있었음. JSON
// 문법 기호와 공백을 제거했을 때 남는 내용이 거의 없으면 "속이 빈 JSON"으로 간주한다.
function looksLikeEmptyJson(text) {
  return text.replace(/[{}[\]",\s]/g, "").length < 10;
}

// gemma4:e4b가 한글 음절을 라틴 문자 한두 글자로 잘못 조합해서 내보내는 현상이 관찰됨
// (예: "이유나" → "i유나", "미스터 왕" → "m스터 왕"). 한국어만 출력하도록 강제하고 있어
// 이런 라틴 문자가 한글 바로 앞에 붙어 나올 정상적인 경우가 없으므로 항상 교정한다.
// 관찰된 사례만 다루는 화이트리스트 방식 — 새로운 사례가 발견되면 추가한다.
const LATIN_SYLLABLE_CONFUSION = { i: "이", m: "미" };
function fixLatinIConfusion(text) {
  if (typeof text !== "string") return text;
  return text.replace(
    /(^|[^A-Za-z0-9])([im])(?=[가-힣])/g,
    (_, prefix, letter) => prefix + LATIN_SYLLABLE_CONFUSION[letter]
  );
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
// -3~+3 정수로 강제 클램프해 폭주를 막는다.
function sanitizeAffinityDelta(value) {
  const n = typeof value === "number" ? value : parseInt(value, 10);
  if (!Number.isFinite(n)) return 0;
  return Math.max(-3, Math.min(3, Math.round(n)));
}

// choices는 유저(플레이어)가 다음에 할 말/행동의 후보여야 하는데, 모델이 narration을 서술하듯
// NPC(예: "소피아 로렌스「...」")가 할 대사를 선택지에 그대로 넣어버리는 경우가 있었음 —
// 유저가 그 선택지를 클릭하면 자신이 하지도 않은 NPC의 말이 유저 발화로 서버에 전송되어
// 혼란을 일으킴(issues.md 참고). '화자이름「대사」' 형식 자체(플레이어 자신의 대사 포함)는
// 문제가 아니므로, npcNames로 넘어온 이름이 화자로 붙은 선택지만 걸러낸다.
function isNpcAuthoredChoice(text, npcNames) {
  return npcNames.some((name) => name && text.includes(`${name}「`));
}

function sanitizeChoices(value, npcNames = []) {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (c) => typeof c === "string" && c.trim() && !isCorrupted(c) && !isNpcAuthoredChoice(c, npcNames)
    )
    .map((c) => normalizeText(c))
    .slice(0, 3);
}

function tryParse(raw, npcNames = []) {
  try {
    const parsed = JSON.parse(extractJsonBlock(raw));
    if (typeof parsed.narration !== "string") return null;
    if (isCorrupted(parsed.narration)) return null; // 재시도/폴백 유도
    parsed.narration = normalizeText(parsed.narration);
    parsed.memory_worthy = normalizeNullish(parsed.memory_worthy);
    if (isCorrupted(parsed.memory_worthy)) parsed.memory_worthy = null;
    parsed.memory_worthy = normalizeText(parsed.memory_worthy);
    parsed.choices = sanitizeChoices(parsed.choices, npcNames);
    parsed.affinity_delta = sanitizeAffinityDelta(parsed.affinity_delta);
    return parsed;
  } catch {
    return null;
  }
}

// "말을 걸어왔다", "입을 열었다"처럼 대사가 나올 것을 예고하는 문장으로 narration이
// 끝나버리고, 정작 화자이름「대사」로 실제 대사가 이어지지 않는 경우가 있음.
// 이 목록은 "특정 단어를 막는다"는 게 본질이 아니라 어디까지나 lacksDialogue()(narration
// 전체에 「가 하나도 없으면 무조건 걸림 — 표현과 무관하게 이미 일반적인 1차 방어선)를
// 보조하는 2차 휴리스틱일 뿐이다: narration 어딘가에는 「가 있지만 정작 마지막 문장이
// 말하는 행위만 예고하고 끝나는(예: 다른 인물 대사는 있는데 방금 예고된 인물 대사만 빠짐)
// 애매한 경우를 추가로 잡기 위함. 재시도 유도 문구(DIALOGUE_RETRY_HINT)는 이 단어 목록을
// 그대로 나열하는 방식이 아니라 일반 원칙으로 작성한다 — 그래야 여기 없는 새로운 회피
// 표현이 나와도 원칙 자체로 커버됨(issues.md 15-2 논의 참고).
const SPEECH_PROMISE_RE =
  /(말을 걸어왔다|말을 건넸다|말을 걸었다|입을 열었다|입을 열기 시작했다|말을 하려|입을 뗀다|입을 떼려|읊조린다|말을 잇는다|한숨을 내쉰다)[.]?\s*$/;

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

// 특정 캐릭터 이름(예: "이유나")을 박아넣으면 그 캐릭터가 없는 다른 시나리오(탐정 미스터리 등)에
// 재사용될 때 모델이 존재하지 않는 인물을 찾다가 오히려 더 정체되는 문제가 있었다 (issues.md 참고) —
// 그래서 특정 인물을 지목하지 않는 일반적인 문구로 둔다.
// 처음엔 "읊조린다"/"말을 잇는다" 등 실제 관찰된 회피 표현을 하나씩 나열해 금지하는 식으로
// 수정했으나, 이건 새 회피 표현이 나올 때마다 또 추가해야 하는 대응이라 확장성이 없다는
// 피드백을 반영해 원칙 중심으로 재작성함(issues.md 15-2/15-3 참고). 핵심은 "이 단어를 쓰지
// 마라"가 아니라 "인물이 반응/설명/대답하는 행위 자체를 서술하는 것으로는 응답이 끝난 게
// 아니다 — 그 행위의 결과인 실제 말이 화자이름「」 안에 있어야 비로소 완성된 응답"이라는
// 완결 기준(completion criterion)이다. 예시는 원칙을 보여주기 위한 것 하나로 최소화한다.
const DIALOGUE_RETRY_HINT =
  "\n\n[재시도 지시] 방금 시도한 응답에는 등장인물의 실제 대사(화자이름「대사」)가 없었다. 인물이 '반응한다/설명한다/대답하려 한다/말을 잇는다'처럼 말하는 행위 자체만 서술하고 끝내면 응답이 아직 미완성인 것으로 간주한다 — narration의 마지막 문장은 반드시 그 인물이 실제로 하는 말을 '화자이름「대사」' 형식으로 담아야 완성된다 (예: 엔델로프「그건... 말하기 좀 곤란합니다만.」). 지금 장면에 있는 인물의 실제 대사나 혼잣말을 최소 한 번 포함시켜라.";

function hasDialogueDefect(narration) {
  return endsWithUnfulfilledSpeechPromise(narration) || lacksDialogue(narration);
}

// 3회 재시도까지 다 거쳐도 대사 결함이 남아있으면, 지금까지는 그냥 수용했음(issues.md 7-1).
// 그런데 원인(다중 화자, 즉흥 설정 캐묻기, 유저 입력 문체 등)을 계속 추적해 프롬프트를
// 고쳐도 매번 새로운 변형이 나오는 걸 반복 확인함(issues.md 15~15-8) — 그래서 원인 추적
// 대신 "전체를 다시 쓰게 하는" 무거운 재시도가 아니라 "이미 쓴 서술 뒤에 대사 한 줄만
// 이어붙이라"는 훨씬 좁고 기계적인 보정 요청을 마지막에 한 번 더 시도한다. 원인이 뭐든
// 상관없이 결과(대사 존재)를 보장하는 게 목표라 범용적으로 적용 가능하다.
async function repairMissingDialogue(narration, npcNames) {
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
    const raw = await callOllamaOnce(repairPrompt, [], null);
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

// choices 자체의 문체(대사체 vs 서술체)를 프롬프트로 강제하려는 시도(issues.md 15-6~15-8)가
// 세 차례 실패해서, 접근을 바꿔 "선택지는 지금처럼 서술체로 두고, 유저가 그 선택지를 고르면
// 실제로 말하는 것 같은 문장으로 변환해서 보낸다"는 방식으로 전환함(issues.md 15-10). 이동/조사
// 등 이미 서버가 의도/판정을 확정한 턴에는 적용하지 않고, 아무 판정도 없는 순수 자유 발화
// 턴에서만 호출된다 (server/index.js에서 호출 여부를 결정).
export async function rewriteAsDirectSpeech(text) {
  const rewritePrompt = [
    "다음은 유저가 하려는 말/질문을 3인칭 서술로 요약한 문장이다:",
    `"${text}"`,
    "",
    '이 내용을 유저가 그 자리에서 실제로 입 밖으로 낼 말 그대로, 자연스러운 1인칭 질문/발언 문장으로 바꿔라. 예: "미스터 왕이 마지막으로 나간 시각이 언제인지 묻는다." → "미스터 왕이 마지막으로 나간 게 정확히 몇 시였나요?"',
    "다른 설명 없이 아래 JSON 형식으로만 응답하라.",
    '{ "rewritten": "바뀐 문장" }',
  ].join("\n");
  try {
    const raw = await callOllamaOnce(rewritePrompt, [], null);
    const parsed = JSON.parse(extractJsonBlock(raw));
    if (typeof parsed.rewritten === "string" && parsed.rewritten.trim() && !isCorrupted(parsed.rewritten)) {
      return normalizeText(parsed.rewritten.trim());
    }
  } catch {
    // 변환 실패 시 null 반환 — 호출부가 원본 텍스트를 그대로 쓰도록 함.
  }
  return null;
}

async function finalizeNarrationResult(parsed, npcNames) {
  let narration = parsed.narration;
  if (hasDialogueDefect(narration)) {
    const repaired = await repairMissingDialogue(narration, npcNames);
    if (repaired) narration = `${narration}\n\n${repaired}`;
  }
  return {
    narration,
    memory_worthy: parsed.memory_worthy || null,
    choices: parsed.choices || [],
    affinity_delta: parsed.affinity_delta || 0,
  };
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

export async function generateNarration(systemPrompt, history, userMessage, options = {}) {
  const npcNames = options.npcNames || [];
  const lastAssistant = findLastAssistantMessage(history);

  let raw = await callOllamaOnce(systemPrompt, history, userMessage);
  let parsed = tryParse(raw, npcNames);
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
    parsed = tryParse(raw, npcNames);
    if (parsed && isNearDuplicate(parsed.narration, lastAssistant)) parsed = null;
    dialogueDefect = parsed && hasDialogueDefect(parsed.narration);
    if (dialogueDefect) parsed = null;
  }

  if (!parsed && dialogueDefect) {
    // 대사 누락은 대화 상호작용의 핵심이라 한 번 더 재시도한다.
    // 이후에도 남아있으면 그냥 수용한다 — 나머지 서술은 멀쩡한데 사소한 결함 하나 때문에
    // 장면 전체를 폴백 문구로 날려버리는 건 손해가 더 큼.
    raw = await callOllamaOnce(systemPrompt + DIALOGUE_RETRY_HINT, history, userMessage);
    parsed = tryParse(raw, npcNames);
    if (parsed && isNearDuplicate(parsed.narration, lastAssistant)) parsed = null;
  }

  if (!parsed) {
    // 4-4: 재시도 후에도 실패하면 폴백.
    // raw 텍스트가 깨진 JSON 조각·중국어 등 지저분한 내부 데이터일 수 있으므로,
    // 그런 경우 원문을 그대로 노출하지 않고 안전한 일반 문구로 대체한다.
    const cleaned = raw.trim();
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

  return finalizeNarrationResult(parsed, npcNames);
}

// 스트리밍 버전: 1차 시도만 스트리밍으로 진행해 체감 속도를 개선하고,
// 형식 오류/반복 감지로 재시도가 필요한 경우는 기존처럼 비스트리밍으로 처리.
export async function generateNarrationStream(systemPrompt, history, userMessage, onDelta, onCorrupted, options = {}) {
  const npcNames = options.npcNames || [];
  const lastAssistant = findLastAssistantMessage(history);

  let raw = await callOllamaStream(systemPrompt, history, userMessage, onDelta, onCorrupted || (() => {}));
  let parsed = tryParse(raw, npcNames);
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
    parsed = tryParse(raw, npcNames);
    if (parsed && isNearDuplicate(parsed.narration, lastAssistant)) parsed = null;
    dialogueDefect = parsed && hasDialogueDefect(parsed.narration);
    if (dialogueDefect) parsed = null;
  }

  if (!parsed && dialogueDefect) {
    // 대사 누락은 한 번 더 재시도 (위 generateNarration 주석 참고)
    raw = await callOllamaOnce(systemPrompt + DIALOGUE_RETRY_HINT, history, userMessage);
    parsed = tryParse(raw, npcNames);
    if (parsed && isNearDuplicate(parsed.narration, lastAssistant)) parsed = null;
  }

  if (!parsed) {
    const cleaned = raw.trim();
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

  return finalizeNarrationResult(parsed, npcNames);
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

// 순수 함수들(외부 API 호출 없음)은 테스트 용도 + 다른 프로바이더(server/gemini.js)의
// 재사용 용도로 export한다. JSON 파싱/정규화/결함 감지 로직은 어떤 LLM을 쓰든 동일하게
// 적용되어야 하므로, 프로바이더별로 중복 구현하지 않고 여기서 가져다 쓴다.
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
  isCorrupted,
  isNearDuplicate,
  findLastAssistantMessage,
  hasDialogueDefect,
  DIALOGUE_RETRY_HINT,
  extractJsonBlock,
  looksLikeEmptyJson,
};
