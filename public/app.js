const startScreen = document.getElementById("start-screen");
const chatScreen = document.getElementById("chat-screen");
const startBtn = document.getElementById("start-btn");
const messagesEl = document.getElementById("messages");
const inputForm = document.getElementById("input-form");
const inputBox = document.getElementById("input-box");
const choicesEl = document.getElementById("choices");
const resetBtn = document.getElementById("reset-btn");
const titleBtn = document.getElementById("title-btn");
const langToggleBtns = [document.getElementById("lang-toggle-start")].filter(Boolean);
const giftToggle = document.getElementById("gift-toggle");
const giftPanel = document.getElementById("gift-panel");
const affinityLabel = document.getElementById("affinity-label");
const affinityFill = document.getElementById("affinity-fill");

const I18N = {
  ko: {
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

const KNOWN_SPEAKERS_BY_LANG = {
  ko: ["당신", "이유나"],
  en: ["You", "Yuna"],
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

function escapeHtml(str) {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// 대사는 프롬프트에서 '화자이름「대사」' 형식(공백 없이 붙여서)으로 오도록 강제하고 있음.
// 이 마커를 기준으로 지문/대사를 나눠서, 대본처럼 "화자 : 대사" 형태의 독립된 줄로 렌더링한다.
// 화자 이름을 임의의 문자열로 매칭하면, 모델이 화자 이름을 빠뜨렸을 때 직전 문장의
// 끝부분(예: "웃는다.")을 화자 이름으로 잘못 인식하는 문제가 있어, 알려진 화자만 매칭한다.
// (캐릭터가 여러 명으로 늘어나면 이 목록을 캐릭터 카드 기반으로 동적 생성해야 함)
function renderNarrationHtml(text) {
  const html = [];
  let lastIndex = 0;
  const knownSpeakers = KNOWN_SPEAKERS_BY_LANG[getLang()];
  const defaultSpeaker = knownSpeakers[knownSpeakers.length - 1];
  const speakerAlternation = knownSpeakers
    .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
  // 원칙은 '화자이름「대사」'처럼 이름을 바로 붙여쓰는 것이지만, 모델이 문장 앞쪽에서
  // 이미 화자를 주어로 언급한 뒤(예: "이유나가 조용히 입을 열었다.") 이름 없이 「」만 여는
  // 경우가 잦다. 그래서 이름은 '있으면 그 이름 사용, 없으면 캐릭터를 기본 화자로 간주'로
  // 완화한다 — 이 앱에서 「」 대사는 사실상 항상 캐릭터의 대사이므로 안전한 기본값이다.
  // 「」로 정상적으로 닫히는 게 원칙이지만, 모델이 가끔 닫는 괄호 대신 어중간한 "로
  // 끝내거나 아예 안 닫고 문자열이 끝나버리는 경우가 있어 그런 경우도 대사로 인식한다.
  const dialogueRe = new RegExp(`(?:(${speakerAlternation})\\s*)?「([^」"]*)(?:」|"|$)`, "g");
  let m;

  const pushNarration = (chunk) => {
    for (const line of chunk.split(/\n+/)) {
      const trimmed = line.trim();
      if (trimmed) html.push(`<p class="narration-line">${escapeHtml(trimmed)}</p>`);
    }
  };

  while ((m = dialogueRe.exec(text))) {
    pushNarration(text.slice(lastIndex, m.index));
    const speaker = escapeHtml(m[1] || defaultSpeaker);
    const line = escapeHtml(m[2]);
    html.push(
      `<p class="dialogue-line"><span class="speaker">${speaker}</span> : ${line}</p>`
    );
    lastIndex = dialogueRe.lastIndex;
  }
  pushNarration(text.slice(lastIndex));

  return html.join("");
}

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
      else if (evt.type === "error" && handlers.onError) handlers.onError();
    }
  }
}

async function start() {
  startScreen.classList.add("hidden");
  chatScreen.classList.remove("hidden");

  const res = await fetch(`/api/start?lang=${getLang()}`);
  let pending = null;

  await readNdjsonStream(res, {
    onStatus: (evt) => updateAffinityBar(evt),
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
  });
}

async function sendMessage(text) {
  choicesEl.innerHTML = "";
  addMessage("user", text);
  let pending = null;

  try {
    const res = await fetch("/api/message", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text, lang: getLang() }),
    });

    await readNdjsonStream(res, {
      onGift: (evt) => {
        addGiftMessage(evt);
      },
      onStatus: (evt) => updateAffinityBar(evt),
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
      onError: () => {
        if (!pending) pending = addMessage("assistant", "");
        pending.textContent = I18N[getLang()].connectionError;
        pending.classList.remove("pending");
      },
    });
  } catch (err) {
    if (!pending) pending = addMessage("assistant", "");
    pending.textContent = I18N[getLang()].connectionError;
    pending.classList.remove("pending");
  }
}

startBtn.addEventListener("click", start);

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
