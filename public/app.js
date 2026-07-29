import { escapeHtml, renderNarrationHtml as renderNarrationHtmlBase } from "./render.js";

const startScreen = document.getElementById("start-screen");
const chatScreen = document.getElementById("chat-screen");
const startBtn = document.getElementById("start-btn");
const messagesEl = document.getElementById("messages");
const inputForm = document.getElementById("input-form");
const inputBox = document.getElementById("input-box");
const choicesEl = document.getElementById("choices");
const resetBtn = document.getElementById("reset-btn");
const titleBtn = document.getElementById("title-btn");
const charNameEl = document.getElementById("char-name");
const langToggleBtns = [document.getElementById("lang-toggle-start")].filter(Boolean);
const giftToggle = document.getElementById("gift-toggle");
const giftPanel = document.getElementById("gift-panel");
const giftPanelWrap = document.getElementById("gift-panel-wrap");
const affinityBarWrap = document.getElementById("affinity-bar");
const affinityLabel = document.getElementById("affinity-label");
const affinityFill = document.getElementById("affinity-fill");
const detectiveStartBtn = document.getElementById("detective-start-btn");
const detectiveResetBtn = document.getElementById("detective-reset-btn");
const detectiveProgressWrap = document.getElementById("detective-progress");
const detectiveProgressLabel = document.getElementById("detective-progress-label");
const detectiveProgressFill = document.getElementById("detective-progress-fill");
const locationPanelWrap = document.getElementById("location-panel-wrap");
const locationToggle = document.getElementById("location-toggle");
const locationPanel = document.getElementById("location-panel");
const providerToggle = document.getElementById("provider-toggle");
const geminiKeyWrap = document.getElementById("gemini-key-wrap");
const geminiKeyInput = document.getElementById("gemini-key-input");
const geminiModelSelect = document.getElementById("gemini-model-select");

// 어떤 스토리가 진행 중인지 ("datingsim" | "detective"). 스토리마다 개별 구조를 갖는다는
// 설계 원칙(planning.md 8-1)에 따라, 이 값에 따라 API 엔드포인트와 UI 패널이 갈린다.
let currentStory = "datingsim";

// 탐정 시나리오는 1차 프로토타입에서 한국어만 지원하고 사건도 하나뿐이라, 화자 목록을
// 클라이언트에 하드코딩했다 — 사건이 여러 개로 늘어나면 서버에서 받아오는 방식으로 바꿔야 함.
const DETECTIVE_SPEAKERS = ["당신", "소피아 로렌스", "미스터 왕", "엔델로프", "브라운 남작"];

const I18N = {
  ko: {
    pickStoryTitle: "어떤 이야기를 시작할까요?",
    title: "안녕, 책방",
    subtitle: "우연한 만남",
    startBtn: "이야기 시작하기",
    resetBtn: "리셋",
    titleBtn: "타이틀로",
    inputPlaceholder: "무엇을 하시겠습니까?",
    sendBtn: "지시",
    connectionError: "(연결 오류)",
    resetConfirm: "대화 기록과 친밀도를 모두 초기화할까요? 되돌릴 수 없어요.",
    giftToggle: "🎁 선물함",
    giftExpected: (n) => `기대 친밀도 +${n}`,
    giftPhrase: (item) => `${item.name}을(를) 선물할게요`,
    affinity: (evt) => `친밀도 ${evt.affinity}/100 (${escapeHtml(evt.stage)})`,
    gift: (evt) =>
      `🎲 <b>${escapeHtml(evt.item)}</b> 선물 — 주사위 ${evt.roll} (${escapeHtml(evt.grade)})` +
      `<br>친밀도 ${evt.delta >= 0 ? "+" : ""}${evt.delta} → ${evt.affinity}/100 (${escapeHtml(evt.stage)})`,
  },
  en: {
    pickStoryTitle: "Which story do you want to start?",
    title: "Hello, Bookshop",
    subtitle: "A Chance Encounter",
    startBtn: "Start the Story",
    resetBtn: "Reset",
    titleBtn: "Title",
    inputPlaceholder: "What will you do?",
    sendBtn: "Go",
    connectionError: "(connection error)",
    resetConfirm: "Reset all conversation history and affinity? This can't be undone.",
    giftToggle: "🎁 Gifts",
    giftExpected: (n) => `Expected affinity +${n}`,
    giftPhrase: (item) => `I'd like to give you ${item.name_en || item.name}.`,
    affinity: (evt) => `Affinity ${evt.affinity}/100 (${escapeHtml(evt.stage)})`,
    gift: (evt) =>
      `🎲 <b>${escapeHtml(evt.item)}</b> gift — rolled ${evt.roll} (${escapeHtml(evt.grade)})` +
      `<br>Affinity ${evt.delta >= 0 ? "+" : ""}${evt.delta} → ${evt.affinity}/100 (${escapeHtml(evt.stage)})`,
  },
};

function getLang() {
  return localStorage.getItem("lang") === "en" ? "en" : "ko";
}

function applyLanguage(lang) {
  const t = I18N[lang];
  document.documentElement.lang = lang === "en" ? "en" : "ko";
  document.title = t.title;
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (!(key in t)) return;
    if (el.tagName === "INPUT") el.placeholder = t[key];
    else el.textContent = t[key];
  });
  for (const btn of langToggleBtns) {
    btn.textContent = lang === "en" ? "한글" : "EN";
  }
}

function setLang(lang) {
  localStorage.setItem("lang", lang);
  applyLanguage(lang);
  renderGiftPanel();
}

// 어떤 LLM 프로바이더를 쓸지 ("ollama" | "gemini"). 서버의 provider 파라미터와 이름이
// 일치해야 함 (server/llm.js의 getProvider 참고).
function getProvider() {
  return localStorage.getItem("provider") === "gemini" ? "gemini" : "ollama";
}

// Gemini 키는 로컬 개인용 도구라는 전제로 localStorage에 그대로 저장한다(암호화 없음) —
// 매번 다시 입력하지 않아도 되는 편의를 위함. 공개 배포 단계에서는 재검토 필요.
function getGeminiKey() {
  return localStorage.getItem("geminiApiKey") || "";
}

// 계정/모델별로 무료 일일 요청 한도(RPD)가 크게 달라서(issues.md 12-1) 유저가 직접
// 모델을 골라 쓸 수 있게 함. 기본값은 후보 중 순수 Gemini 계열(품질 이득 검증됨)인 flash-lite.
function getGeminiModel() {
  return localStorage.getItem("geminiModel") || "gemini-3.1-flash-lite";
}

function applyProviderLabel() {
  const isGemini = getProvider() === "gemini";
  providerToggle.textContent = `엔진: ${isGemini ? "Gemini" : "로컬"}`;
  geminiKeyWrap.classList.toggle("hidden", !isGemini);
}

function setProvider(provider) {
  localStorage.setItem("provider", provider);
  applyProviderLabel();
}

providerToggle.addEventListener("click", () => {
  setProvider(getProvider() === "gemini" ? "ollama" : "gemini");
});
geminiKeyInput.addEventListener("input", () => {
  localStorage.setItem("geminiApiKey", geminiKeyInput.value.trim());
});
geminiModelSelect.addEventListener("change", () => {
  localStorage.setItem("geminiModel", geminiModelSelect.value);
});
geminiKeyInput.value = getGeminiKey();
geminiModelSelect.value = getGeminiModel();
applyProviderLabel();

let giftItemsCache = null;

async function loadGiftItems() {
  if (giftItemsCache) return giftItemsCache;
  try {
    const res = await fetch("/api/items");
    giftItemsCache = await res.json();
  } catch {
    giftItemsCache = [];
  }
  renderGiftPanel();
  return giftItemsCache;
}

function renderGiftPanel() {
  if (!giftItemsCache) return;
  const t = I18N[getLang()];
  giftPanel.innerHTML = "";
  for (const item of giftItemsCache) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "gift-item-btn";
    const name = getLang() === "en" ? item.name_en || item.name : item.name;
    btn.innerHTML = `${escapeHtml(name)}<span class="gift-item-affinity">${escapeHtml(
      t.giftExpected(item.base_affinity)
    )}</span>`;
    btn.addEventListener("click", () => {
      inputBox.value = t.giftPhrase(item);
      inputBox.focus();
      giftPanel.classList.add("hidden");
    });
    giftPanel.appendChild(btn);
  }
}

giftToggle.addEventListener("click", async () => {
  await loadGiftItems();
  giftPanel.classList.toggle("hidden");
});

for (const btn of langToggleBtns) {
  btn.addEventListener("click", () => setLang(getLang() === "en" ? "ko" : "en"));
}
applyLanguage(getLang());

function renderNarrationHtml(text) {
  if (currentStory === "detective") return renderNarrationHtmlBase(text, DETECTIVE_SPEAKERS);
  return renderNarrationHtmlBase(text, getLang());
}

// 스토리에 따라 서로 다른 UI 패널(친밀도 바/선물함 vs 단서 진행도/장소 목록)을 보여준다.
function applyStoryUI(story) {
  const isDetective = story === "detective";
  affinityBarWrap.classList.toggle("hidden", isDetective);
  giftPanelWrap.classList.toggle("hidden", isDetective);
  detectiveProgressWrap.classList.toggle("hidden", !isDetective);
  locationPanelWrap.classList.toggle("hidden", !isDetective);
  charNameEl.textContent = isDetective ? "사라진 여명의 시계" : I18N[getLang()].title;
}

function updateDetectiveProgress(evt) {
  const solvedSuffix = evt.solved ? " — 사건 해결!" : "";
  detectiveProgressLabel.textContent = `단서 ${evt.clueFound}/${evt.clueTotal} 발견${solvedSuffix}`;
  const ratio = evt.clueTotal ? (evt.clueFound / evt.clueTotal) * 100 : 0;
  detectiveProgressFill.style.width = `${Math.max(0, Math.min(100, ratio))}%`;
  renderLocationPanel(evt.unlockedLocations || []);
}

function renderLocationPanel(locations) {
  locationPanel.innerHTML = "";
  for (const loc of locations) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "location-item-btn";
    btn.textContent = loc.name;
    btn.addEventListener("click", () => {
      inputBox.value = `${loc.name}(으)로 이동한다`;
      inputBox.focus();
      locationPanel.classList.add("hidden");
    });
    locationPanel.appendChild(btn);
  }
}

locationToggle.addEventListener("click", () => {
  locationPanel.classList.toggle("hidden");
});

function setAssistantContent(el, text) {
  el.innerHTML = renderNarrationHtml(text);
}

function addMessage(role, text) {
  const div = document.createElement("div");
  div.className = `msg ${role}`;
  if (role === "user") {
    div.textContent = `> ${text}`;
  } else {
    setAssistantContent(div, text);
  }
  messagesEl.appendChild(div);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  return div;
}

function updateAffinityBar(evt) {
  affinityLabel.textContent = I18N[getLang()].affinity(evt);
  affinityFill.style.width = `${Math.max(0, Math.min(100, evt.affinity))}%`;
}

function addGiftMessage(evt) {
  const div = document.createElement("div");
  div.className = "msg gift-result";
  div.innerHTML = I18N[getLang()].gift(evt);
  messagesEl.appendChild(div);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function renderChoices(choices) {
  choicesEl.innerHTML = "";
  if (!choices || choices.length === 0) return;
  for (const choice of choices) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "choice-btn";
    btn.textContent = choice;
    btn.addEventListener("click", () => sendMessage(choice));
    choicesEl.appendChild(btn);
  }
}

async function readNdjsonStream(res, handlers) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue;
      let evt;
      try {
        evt = JSON.parse(line);
      } catch {
        continue;
      }
      if (evt.type === "history" && handlers.onHistory) handlers.onHistory(evt.history);
      else if (evt.type === "chunk" && handlers.onChunk) handlers.onChunk(evt.text);
      else if (evt.type === "reset" && handlers.onReset) handlers.onReset();
      else if (evt.type === "final" && handlers.onFinal) handlers.onFinal(evt);
      else if (evt.type === "gift" && handlers.onGift) handlers.onGift(evt);
      else if (evt.type === "status" && handlers.onStatus) handlers.onStatus(evt);
      else if (evt.type === "detective-status" && handlers.onDetectiveStatus)
        handlers.onDetectiveStatus(evt);
      else if (evt.type === "userEcho" && handlers.onUserEcho) handlers.onUserEcho(evt);
      else if (evt.type === "error" && handlers.onError) handlers.onError(evt);
    }
  }
}

async function start() {
  if (getProvider() === "gemini" && !getGeminiKey()) {
    alert("Gemini API 키를 먼저 입력해주세요.");
    return;
  }

  startScreen.classList.add("hidden");
  chatScreen.classList.remove("hidden");
  applyStoryUI(currentStory);

  const keyParam =
    getProvider() === "gemini"
      ? `&apiKey=${encodeURIComponent(getGeminiKey())}&model=${encodeURIComponent(getGeminiModel())}`
      : "";
  const url =
    currentStory === "detective"
      ? `/api/detective/start?provider=${getProvider()}${keyParam}`
      : `/api/start?lang=${getLang()}&provider=${getProvider()}${keyParam}`;
  const res = await fetch(url);
  let pending = null;

  await readNdjsonStream(res, {
    onStatus: (evt) => updateAffinityBar(evt),
    onDetectiveStatus: (evt) => updateDetectiveProgress(evt),
    onHistory: (history) => {
      for (const turn of history) {
        addMessage(turn.role === "user" ? "user" : "assistant", turn.content);
      }
    },
    onChunk: (text) => {
      if (!pending) {
        pending = addMessage("assistant", "");
        pending.classList.add("pending");
      }
      pending.textContent += text;
      messagesEl.scrollTop = messagesEl.scrollHeight;
    },
    onReset: () => {
      if (pending) pending.textContent = "";
    },
    onFinal: (evt) => {
      if (!pending) pending = addMessage("assistant", "");
      setAssistantContent(pending, evt.narration);
      pending.classList.remove("pending");
      renderChoices(evt.choices);
    },
    onError: (evt) => {
      if (!pending) pending = addMessage("assistant", "");
      pending.textContent = evt?.message
        ? `${I18N[getLang()].connectionError} ${evt.message}`
        : I18N[getLang()].connectionError;
      pending.classList.remove("pending");
    },
  });
}

async function sendMessage(text) {
  choicesEl.innerHTML = "";
  const userBubble = addMessage("user", text);
  let pending = null;

  try {
    const url = currentStory === "detective" ? "/api/detective/message" : "/api/message";
    const apiKey = getProvider() === "gemini" ? getGeminiKey() : undefined;
    const model = getProvider() === "gemini" ? getGeminiModel() : undefined;
    const body =
      currentStory === "detective"
        ? { message: text, provider: getProvider(), apiKey, model }
        : { message: text, lang: getLang(), provider: getProvider(), apiKey, model };
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    await readNdjsonStream(res, {
      onGift: (evt) => {
        addGiftMessage(evt);
      },
      onStatus: (evt) => updateAffinityBar(evt),
      onDetectiveStatus: (evt) => updateDetectiveProgress(evt),
      // 서술체 선택지("~인지 묻는다")를 골라도 서버가 실제 말하는 문장으로 변환해서 쓸 수
      // 있음(issues.md 15-10) — 변환된 문장이 있으면 이미 그려둔 유저 말풍선을 갱신한다.
      onUserEcho: (evt) => {
        if (userBubble && evt.text && evt.text !== text) {
          userBubble.textContent = `> ${evt.text}`;
        }
      },
      onChunk: (delta) => {
        if (!pending) {
          pending = addMessage("assistant", "");
          pending.classList.add("pending");
        }
        pending.textContent += delta;
        messagesEl.scrollTop = messagesEl.scrollHeight;
      },
      onReset: () => {
        if (pending) pending.textContent = "";
      },
      onFinal: (evt) => {
        if (!pending) pending = addMessage("assistant", "");
        setAssistantContent(pending, evt.narration);
        pending.classList.remove("pending");
        renderChoices(evt.choices);
      },
      onError: (evt) => {
        if (!pending) pending = addMessage("assistant", "");
        pending.textContent = evt?.message
          ? `${I18N[getLang()].connectionError} ${evt.message}`
          : I18N[getLang()].connectionError;
        pending.classList.remove("pending");
      },
    });
  } catch (err) {
    if (!pending) pending = addMessage("assistant", "");
    pending.textContent = I18N[getLang()].connectionError;
    pending.classList.remove("pending");
  }
}

startBtn.addEventListener("click", () => {
  currentStory = "datingsim";
  start();
});

detectiveStartBtn.addEventListener("click", () => {
  currentStory = "detective";
  start();
});

detectiveResetBtn.addEventListener("click", async () => {
  if (!confirm("탐정 사건 진행 상황을 모두 초기화할까요? 되돌릴 수 없어요.")) return;
  await fetch("/api/detective/reset", { method: "POST" });
  location.reload();
});

inputForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = inputBox.value.trim();
  if (!text) return;
  inputBox.value = "";
  sendMessage(text);
});

resetBtn.addEventListener("click", async () => {
  if (!confirm(I18N[getLang()].resetConfirm)) return;
  await fetch("/api/reset", { method: "POST" });
  location.reload();
});

titleBtn.addEventListener("click", () => {
  chatScreen.classList.add("hidden");
  startScreen.classList.remove("hidden");
});
