// 지문/대사 렌더링 로직. app.js에서 분리한 이유: 이 함수가 두 번이나 버그의 근원지였어서
// (닫는 「」 누락, 화자 이름이 「 바로 앞에 없는 경우) DOM 의존성 없는 순수 모듈로 빼서
// tests/render.test.js에서 브라우저 없이 회귀 테스트할 수 있게 하기 위함.

export const KNOWN_SPEAKERS_BY_LANG = {
  ko: ["당신", "이유나"],
  en: ["You", "Yuna"],
};

export function escapeHtml(str) {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// 대사는 프롬프트에서 '화자이름「대사」' 형식(공백 없이 붙여서)으로 오도록 강제하고 있음.
// 이 마커를 기준으로 지문/대사를 나눠서, 대본처럼 "화자 : 대사" 형태의 독립된 줄로 렌더링한다.
// 화자 이름을 임의의 문자열로 매칭하면, 모델이 화자 이름을 빠뜨렸을 때 직전 문장의
// 끝부분(예: "웃는다.")을 화자 이름으로 잘못 인식하는 문제가 있어, 알려진 화자만 매칭한다.
// (캐릭터가 여러 명으로 늘어나면 이 목록을 캐릭터 카드 기반으로 동적 생성해야 함)
export function renderNarrationHtml(text, lang) {
  const html = [];
  let lastIndex = 0;
  const knownSpeakers = KNOWN_SPEAKERS_BY_LANG[lang] || KNOWN_SPEAKERS_BY_LANG.ko;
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
