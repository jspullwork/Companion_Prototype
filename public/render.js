// 지문/대사 렌더링 로직. app.js에서 분리한 이유: 이 함수가 두 번이나 버그의 근원지였어서
// (닫는 「」 누락, 화자 이름이 「 바로 앞에 없는 경우) DOM 의존성 없는 순수 모듈로 빼서
// tests/render.test.js에서 브라우저 없이 회귀 테스트할 수 있게 하기 위함.

export const KNOWN_SPEAKERS_BY_LANG = {
  ko: ["당신", "이유나"],
  en: ["You", "Yuna"],
};

const UNKNOWN_SPEAKER_LABEL = "???";
const BACKSCAN_WINDOW = 40;

export function escapeHtml(str) {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// 두 번째 인자는 언어 코드("ko"/"en", 연애 시뮬처럼 화자가 2명 고정인 경우) 또는
// 화자 이름 배열(탐정 미스터리처럼 화자가 여러 명인 경우)을 모두 받을 수 있다.
// 배열의 첫 번째 항목은 항상 유저 자신의 화자 태그로 간주한다.
function resolveKnownSpeakers(speakersOrLang) {
  if (Array.isArray(speakersOrLang)) return speakersOrLang;
  return KNOWN_SPEAKERS_BY_LANG[speakersOrLang] || KNOWN_SPEAKERS_BY_LANG.ko;
}

// 대사는 프롬프트에서 '화자이름「대사」' 형식(공백 없이 붙여서)으로 오도록 강제하고 있음.
// 이 마커를 기준으로 지문/대사를 나눠서, 대본처럼 "화자 : 대사" 형태의 독립된 줄로 렌더링한다.
// 화자 이름을 임의의 문자열로 매칭하면, 모델이 화자 이름을 빠뜨렸을 때 직전 문장의
// 끝부분(예: "웃는다.")을 화자 이름으로 잘못 인식하는 문제가 있어, 알려진 화자만 매칭한다.
export function renderNarrationHtml(text, speakersOrLang) {
  const html = [];
  let lastIndex = 0;
  const knownSpeakers = resolveKnownSpeakers(speakersOrLang);
  const playerTag = knownSpeakers[0];
  const npcSpeakers = knownSpeakers.filter((s) => s !== playerTag);
  // 캐릭터가 정확히 1명(연애 시뮬처럼)이면 이름이 안 붙어도 그 캐릭터로 간주해도 안전하다.
  // 화자가 여러 명(탐정 미스터리처럼)이면 단일 기본값이 없으므로 아래에서 문맥으로 추정한다.
  const singleDefaultSpeaker = npcSpeakers.length === 1 ? npcSpeakers[0] : null;
  const speakerAlternation = knownSpeakers
    .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
  // 원칙은 '화자이름「대사」'처럼 이름을 바로 붙여쓰는 것이지만, 모델이 문장 앞쪽에서
  // 이미 화자를 주어로 언급한 뒤(예: "이유나가 조용히 입을 열었다.") 이름 없이 「」만 여는
  // 경우가 잦다. 그래서 이름은 '있으면 그 이름 사용, 없으면 문맥으로 추정'으로 완화한다.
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

  // 화자 이름이 「 바로 앞에 없을 때 대체할 화자를 추정한다.
  // - 화자가 1명(연애 시뮬)이면 그 캐릭터로 확정.
  // - 화자가 여러 명(탐정물)이면 직전 일정 구간(BACKSCAN_WINDOW) 안에서 가장 가까운
  //   NPC 이름을 찾는다 — "당신"(유저 자신)은 지문 안에서 목적어로도 흔히 등장해
  //   화자로 착각하기 쉬우므로 추정 대상에서 제외한다.
  function guessSpeaker(precedingText) {
    if (singleDefaultSpeaker) return singleDefaultSpeaker;
    const window = precedingText.slice(Math.max(0, precedingText.length - BACKSCAN_WINDOW));
    let best = null;
    let bestPos = -1;
    for (const name of npcSpeakers) {
      const pos = window.lastIndexOf(name);
      if (pos > bestPos) {
        bestPos = pos;
        best = name;
      }
    }
    return best || UNKNOWN_SPEAKER_LABEL;
  }

  while ((m = dialogueRe.exec(text))) {
    pushNarration(text.slice(lastIndex, m.index));
    const speaker = escapeHtml(m[1] || guessSpeaker(text.slice(0, m.index)));
    const line = escapeHtml(m[2]);
    html.push(
      `<p class="dialogue-line"><span class="speaker">${speaker}</span> : ${line}</p>`
    );
    lastIndex = dialogueRe.lastIndex;
  }
  pushNarration(text.slice(lastIndex));

  return html.join("");
}
