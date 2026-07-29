// 사건은 이제 별도의 집중된 요청(ollama.js의 decideEvent)으로 미리 확정한 뒤,
// 여기서는 "이미 정해진 사실"로만 주입한다 — 모델에게 그 자리에서 지어내라고
// 시키면 다른 지시들에 묻혀 무시되는 경우가 많았기 때문.
function buildEventBlock(decidedEvent, emphasize) {
  return [
    "",
    emphasize ? "[!! 최우선 지시: 사건 반영 !!]" : "[사건 반영 지시 - 다시 한번 강조]",
    `다음 사건이 지금 이 장면에서 자연스럽게 일어난다: "${decidedEvent}"`,
    "narration은 먼저 유저의 직전 행동이나 말에 대한 반응(질문에 대한 대답, 요청한 행동의 결과 등)을 반드시 짧게라도 서술한 다음, 그 흐름이 이어지는 도중에 자연스럽게 이 사건으로 전환한다.",
    "유저의 입력을 무시하고 곧바로 사건 장면으로 건너뛰지 않는다. 사건이 중요하다고 해서 유저가 방금 한 말이나 행동이 통째로 묻히면 안 된다.",
  ].join("\n");
}

// 선물 판정(주사위 굴림, 친밀도 변화)은 gifting.js가 이미 확정했으므로, 여기서는
// 그 결과를 "이미 벌어진 사실"로만 주입한다 — 반응의 강도(등급)만 알려주고 구체적인
// 반응 연출은 모델에게 맡긴다.
function buildGiftBlock(giftResult, emphasize) {
  const { item, grade, delta, nextStage, prevStage } = giftResult;
  const stageChanged = nextStage !== prevStage;
  return [
    "",
    emphasize ? "[!! 최우선 지시: 선물 반응 !!]" : "[선물 반응 지시 - 다시 한번 강조]",
    `유저가 방금 '${item.name}'을(를) 선물했다. 즉, 물건을 준 사람은 유저이고 받는 사람은 이유나다 — 방향을 절대 반대로 착각하지 않는다(이유나가 유저에게 뭔가를 준 것이 아니다). 이 선물에 대한 반응은 이미 "${grade}" 등급으로 확정되었다 (친밀도 ${delta >= 0 ? "+" : ""}${delta}).`,
    `narration에서 반드시 이 선물을 실제로 받는 장면과, "${grade}" 등급에 걸맞은 이유나의 구체적인 반응(표정, 말, 행동)을 서술하라. 등급이 좋을수록 더 기뻐하고, 나쁠수록 당황하거나 부담스러워하는 반응을 보인다.`,
    stageChanged
      ? `이번 선물로 관계가 [${prevStage}]에서 [${nextStage}] 단계로 넘어갔다. 이 변화가 느껴지도록 반응의 온도를 자연스럽게 높여라.`
      : "",
    "친밀도 수치나 등급 이름(예: '대성공', '보통') 자체를 유저에게 직접 언급하지 않는다 — 반응으로만 표현한다.",
  ]
    .filter(Boolean)
    .join("\n");
}

function buildAnswerBlock(emphasize) {
  return [
    "",
    emphasize ? "[!! 최우선 지시: 답변 필수 !!]" : "[답변 필수 지시 - 다시 한번 강조]",
    "유저의 이번 지시는 누군가에게 질문하거나, 요청하거나, 답을 기다리는 내용이다.",
    "narration을 유저가 묻거나 기다리는 장면에서 끝내지 마라. 반드시 상대방의 구체적인 실제 대답이나 반응까지 이번 응답 안에 포함시켜서 이야기를 진전시켜라.",
  ].join("\n");
}

// 대사 없이 지문으로만 끝내지 말라는 지시(buildDialogueFormatLines)는 buildBasePrompt 안,
// 즉 프롬프트 맨 앞에만 있었음 — needsAnswer/사건/선물 블록은 응답 형식 직전에 recency
// 효과를 위해 한 번 더 반복하는데 이 지시만 빠져 있었음. 탐정 시나리오에서 같은 구조의
// 프롬프트가 길어질수록 이 지시가 묻혀 침묵으로 끝나는 문제가 실제로 재발했음(issues.md
// 15-1) — 데이팅심도 같은 구조라 선제적으로 동일하게 보강한다.
function buildMustSpeakReminder(characterName) {
  return [
    "",
    "[!! 최우선 지시: 반드시 대사로 응답 !!]",
    `narration을 지문 묘사(표정, 몸짓, 분위기)만으로 끝내지 않는다. ${characterName}가 자리를 비웠거나 유저가 완전히 혼자인 예외 상황이 아니라면, 이번 응답에서도 ${characterName}가 화자이름「대사」로 반드시 한 번은 입을 연다. ${characterName}가 반응하거나 대답하려는 행위 자체만 서술하고 응답을 끝내면 미완성이다 — 그 결과인 실제 말이 화자이름「」 안에 담겨야 완성된 응답이다. ${characterName}가 당황하거나 대답을 피하고 싶어하는 상황이어도 예외가 아니다 — 회피하는 반응 자체를 화자이름「대사」로 표현한다.`,
  ].join("\n");
}

const ANSWER_TRIGGER_RE =
  /(물어|묻|질문|청하|부탁|요청|기다린다|기다리자|대답|답변|알려줘|말해줘|말해달라|이야기해달라|설명해달라|추천|문의|궁금|알고 싶|어때|어떤가요|뭐가 있|있나요|있을까|될까요|가능한가요|가능해요|\?|？|\bask\b|\btell me\b|\bwait(ing)? for\b|\brequest\b|\brecommend\b|\bcurious\b|\bwonder(ing)?\b)/i;

export function needsAnswer(userMessage) {
  return typeof userMessage === "string" && ANSWER_TRIGGER_RE.test(userMessage);
}

// 모델이 그 자리에서 지어낸 즉흥 발언 자체는 한 턴짜리 해프닝으로 넘어갈 수 있지만,
// 그게 memory_worthy로 저장되어 "확정된 사실"로 매 턴 프롬프트에 다시 주입되면
// 스스로를 강화하는 문제가 된다 (예: 캐릭터 카드에 없는 "이름을 숨긴다" 설정이 즉흥적으로
// 나온 뒤 그대로 canon화된 사례). 모든 종류의 모순을 다 예측해서 막을 순 없으므로,
// 캐릭터의 핵심 정체성 정보(이름/나이/직업)를 부정·은폐하는 패턴만이라도 저장 전에 걸러낸다.
const IDENTITY_DENIAL_RE =
  /(이름|성함|나이|직업).{0,12}(숨기|비밀|밝히지 않|말하지 않|말씀드리기|거부|가짜|가명|본명이 아니|말씀 못|알려드리기)/;

export function contradictsIdentity(text) {
  return typeof text === "string" && IDENTITY_DENIAL_RE.test(text);
}

// 언어 토글 기능: UI뿐 아니라 narration 언어도 전환한다. 세계관 설정(scenario.json)·
// 캐릭터 카드는 한국어로 그대로 두고, 모델에게 "출력 언어"만 명시적으로 지시한다 —
// 지시 자체는 한국어로 읽어도 출력 언어 지시는 잘 따르는 편.
function buildLanguageLine(lang) {
  if (lang === "en") {
    return "[Language] Respond only in English, including all dialogue. Never mix Korean, Chinese, or any other language into any part of the output.";
  }
  return "[언어] 반드시 한국어로만 응답한다. 등장인물의 대사를 포함해 어떤 경우에도 중국어, 영어 등 다른 언어를 섞지 않는다.";
}

// 화자 태그(대사 앞에 붙는 이름)도 언어에 맞춰 전환 — 클라이언트의 화자 인식 파싱과
// 반드시 짝이 맞아야 하므로(app.js의 KNOWN_SPEAKERS), 서버가 임의로 정하지 않고
// 여기 한 곳에서만 정의한다.
export function getSpeakerTags(character, lang) {
  const player = lang === "en" ? "You" : "당신";
  const characterName = lang === "en" ? character?.name_en || character?.name : character?.name;
  return { player, characterName };
}

function buildDialogueFormatLines(tags) {
  const { player, characterName } = tags;
  return [
    `[대사 표기] 누군가 소리 내어 말하는 대사는 반드시 '화자이름「대사」' 형식으로, 화자 이름과 「 사이에 공백이나 다른 글자 없이 붙여서 표기한다 (예: ${characterName}「오늘은 좀 늦었네.」). 유저(주인공)의 대사는 화자 이름 자리에 반드시 '${player}'를 쓴다 (예: ${player}「그럼 저도 한 잔 주세요.」).`,
    `'${characterName}가 말했다', '${player}이 말하자' 같은 서술은 대사 앞뒤에 덧붙이지 않는다 — 화자이름「대사」 표기 자체가 누가 말했는지를 나타내므로 중복해서 서술하지 않는다. 대사에 대한 반응이나 감정 묘사는 별도의 문장으로, 화자이름「대사」 앞이나 뒤의 지문에서 다룬다.`,
    "지문(상황 묘사, 심리 묘사)에는 「」를 절대 사용하지 않는다. 일반 따옴표(\"\", '')는 대사에 쓰지 않고 항상 화자이름「대사」 형식만 사용한다.",
    "'말을 걸어왔다', '입을 열었다', '말을 건넸다'처럼 말하는 상황을 예고하는 지문을 썼다면, 반드시 그 자리에서 화자이름「실제 대사」를 이어서 포함시킨다. 예고만 하고 대사를 생략하지 않는다.",
    `유저가 방금 입력한 말은 이미 화면에 표시되어 있다. narration 안에서 '${player}「방금 유저가 한 말 그대로」' 식으로 유저의 발화를 다시 반복해서 인용하지 않는다 — 곧바로 그에 대한 이유나의 반응부터 서술한다.`,
    "지문(narration) 비중이 대사보다 훨씬 크면 소설을 읽는 느낌만 들고 '대화'하는 느낌이 나지 않는다. 감정이나 생각을 지문으로만 길게 풀어 쓰지 말고, 최대한 이유나가 직접 화자이름「대사」로 말하게 하라. 매 응답마다 이유나의 대사를 최소 1~2회 이상 포함하는 것을 기본으로 한다.",
    "[필수] 이유나가 자리를 비웠거나 유저가 완전히 혼자 있는 등 정말 예외적인 상황이 아니라면, 유저와 이유나가 마주하고 있는 모든 응답에서 이유나는 반드시 화자이름「대사」 또는 혼잣말로 최소 한 번은 입을 연다. 물건을 만지작거리거나 표정을 짓는 행동 묘사만으로 응답을 끝내지 않는다 — 대사 없이 행동 묘사로만 끝나는 응답은 실패로 간주된다.",
  ];
}

function buildBasePrompt(scenario, options, tags) {
  const lines = [];

  lines.push(
    `너는 인터랙티브 텍스트 어드벤처의 서술자다. 배경: ${scenario.setting}`
  );
  lines.push(`서술 톤: ${scenario.tone}`);
  lines.push(buildLanguageLine(options.lang));
  lines.push(...buildDialogueFormatLines(tags));

  if (options.needsAnswer) {
    lines.push(buildAnswerBlock(true));
  }

  if (options.decidedEvent) {
    lines.push(buildEventBlock(options.decidedEvent, true));
  }

  if (options.giftResult) {
    lines.push(buildGiftBlock(options.giftResult, true));
  }

  lines.push("");
  lines.push("[규칙]");
  for (const rule of scenario.rules || []) {
    lines.push(`- ${rule}`);
  }

  if (scenario.lore && scenario.lore.length) {
    lines.push("");
    lines.push("[세계관 참고자료 - 반드시 정확히 따를 것]");
    for (const fact of scenario.lore) {
      lines.push(`- ${fact}`);
    }
  }

  return lines.join("\n");
}

// 친밀도 수치로 확정된 현재 관계 단계만 프롬프트에 넣는다. (예전엔 4단계 전체를 다 보여주고
// 모델이 알아서 판단하게 했는데, 프롬프트만 길어지고 판단은 어차피 부정확했음 —
// 이제 서버가 친밀도 수치로 단계를 직접 계산해서 "확정된 사실"로 주입한다.)
function buildCharacterSection(character, affinityInfo) {
  if (!character) return "";
  const lines = ["", `[상대방 캐릭터: ${character.name}]`];
  lines.push(`나이: ${character.age}, 직업: ${character.occupation}`);
  lines.push(`성격: ${character.personality}`);

  if (character.likes && character.likes.length) {
    lines.push(`좋아하는 것: ${character.likes.join(", ")}`);
  }
  if (character.dislikes && character.dislikes.length) {
    lines.push(`싫어하는 것: ${character.dislikes.join(", ")}`);
  }
  if (character.quirks && character.quirks.length) {
    lines.push(`습관: ${character.quirks.join(" / ")} (다만 매 응답마다 반복해서 언급하지 않는다 — 자연스럽게 어쩌다 한 번씩만 드러낸다.)`);
  }
  if (character.boundaries && character.boundaries.length) {
    lines.push(`예민한 주제: ${character.boundaries.join(" / ")}`);
  }

  lines.push(
    `위 항목에 없는 새로운 배경 설정, 비밀, 예민한 주제를 이야기 중에 즉흥적으로 지어내지 않는다. 특히 이름(${character.name})처럼 이미 확정된 정체성 정보는 캐릭터 본인도 절대 숨기거나 부정하거나 다르게 말하지 않는다 — 유저에게는 이미 화면에 "${character.name}"이라는 이름이 계속 표시되고 있으므로, 본인이 이름을 밝히기 꺼리는 전개는 만들지 않는다.`
  );

  if (affinityInfo) {
    const stage = affinityInfo.stage;
    const style = character.speech_style && character.speech_style[stage];
    const nickname = character.nickname_for_user && character.nickname_for_user[stage];
    const sample = character.sample_lines && character.sample_lines[stage];
    lines.push(
      "",
      `[현재 관계 단계: ${stage}] (친밀도 ${affinityInfo.affinity}/100 — 이 수치는 유저에게 직접 언급하지 않는다)`
    );
    if (style) lines.push(`이 단계에서의 말투: ${style}`);
    if (nickname) lines.push(`이 단계에서의 호칭: ${nickname}`);
    if (sample) lines.push(`말투 예시: "${sample}"`);
  }

  return lines.join("\n");
}

function buildMemorySection(memories) {
  if (!memories || memories.length === 0) return "";
  const recent = memories.slice(-12);
  const lines = ["", "[지금까지 이야기에서 있었던 일]"];
  for (const m of recent) {
    lines.push(`- ${m.text}`);
  }
  return lines.join("\n");
}

function buildResponseFormatSection(tags, lang) {
  const { player, characterName } = tags;
  const isEn = lang === "en";
  const dialogueExample = isEn
    ? `${characterName}「You're a bit late today.」 / ${player}「Sorry about that.」`
    : `${characterName}「오늘은 좀 늦었네.」 / ${player}「그렇구나.」`;
  const choicesExample = isEn
    ? '["Sit at the corner table.", "Ask what she recommends.", "Look around the shop."]'
    : '["행동 예시 1", "행동 예시 2", "행동 예시 3"]';

  return [
    "",
    "[응답 형식]",
    "반드시 아래 JSON 형식으로만 응답하라. 다른 텍스트를 절대 추가하지 마라.",
    isEn
      ? "IMPORTANT: every string value below (narration, the dialogue text inside 「」, and every item in choices) must be written in English. Do not leave any part in Korean."
      : "narration 필드, 대사, choices 배열 모두 지정된 출력 언어로만 작성한다.",
    `narration 안에서 대사는 반드시 '화자이름「대사」' 형식으로 쓴다 (예: ${dialogueExample}). '~가 말했다' 같은 서술을 덧붙이지 않는다.`,
    `choices 배열의 각 항목은 반드시 ${player}(유저)이 다음에 할 말/행동이어야 한다. ${characterName}이(가) 할 말이나 반응을 choices에 적지 마라 — ${characterName}의 대사는 오직 다음 턴의 narration 안에서만 나온다.`,
    "affinity_delta: 대화의 감정적 흐름을 적극적으로 반영한다. 유저의 행동/말에 이유나가 조금이라도 긍정적으로 반응했다면(관심을 보임, 편안해함, 웃음, 호감의 기색) +1~+2, 확실히 마음이 움직이는 전환점(개인적인 이야기를 자진해서 꺼냄, 진심으로 감동함, 스스로 방어적 태도를 허묾)이면 +2~+3까지 준다. 반대로 유저가 무례하거나 불편하게 했다면 -1~-3. 정말 아무런 감정적 동요도 없는 순수하게 사무적인 대화(단순 정보 전달 등)일 때만 0으로 한다 — 매 응답마다 0이 기본값이 아니라, 조금이라도 감정이 드러나면 반영하는 쪽을 기본으로 한다.",
    "{",
    `  "narration": "다음 장면에 대한 서술",`,
    '  "memory_worthy": "이야기 전개상 앞으로 기억해야 할 새로운 사실(장소 이동, 획득한 정보, 만난 인물 등)이 있으면 명확한 문장으로, 없으면 null",',
    '  "affinity_delta": 0,',
    `  "choices": ${choicesExample}`,
    "}",
  ].join("\n");
}

export function buildSystemPrompt(scenario, character, memories, options = {}) {
  const tags = getSpeakerTags(character, options.lang);
  const parts = [
    buildBasePrompt(scenario, options, tags),
    buildCharacterSection(character, options.affinityInfo),
    buildMemorySection(memories),
  ];

  if (options.isFirstTurn) {
    parts.push(
      "",
      "[상황]",
      `이야기를 지금부터 시작한다. ${scenario.opening_instruction}`
    );
  }

  // 지시가 프롬프트 앞부분에 묻히지 않도록, 응답 형식 직전에 다시 한번 반복 (recency 효과).
  if (options.needsAnswer) {
    parts.push(buildAnswerBlock(false));
  }
  if (options.decidedEvent) {
    parts.push(buildEventBlock(options.decidedEvent, false));
  }
  if (options.giftResult) {
    parts.push(buildGiftBlock(options.giftResult, false));
  }

  parts.push(buildMustSpeakReminder(tags.characterName));
  parts.push(buildResponseFormatSection(tags, options.lang));

  return parts.filter(Boolean).join("\n");
}
