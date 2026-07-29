// 탐정 미스터리 시나리오 전용 프롬프트 빌더.
// planning.md 8-1에서 결정한 "스토리마다 개별 구조" 원칙에 따라 연애 시뮬용
// promptBuilder.js와는 별도로 관리한다. 판정(이동/힌트/조사/정답)은 investigation.js가
// 이미 확정했으므로, 여기서는 그 결과를 "이미 벌어진 사실"로만 주입한다.
// 1차 프로토타입 범위: 한국어만 지원 (영어는 추후 확장).

export const PLAYER_TAG = "당신";

function buildDialogueFormatLines(speakerNames) {
  const allTags = [PLAYER_TAG, ...speakerNames];
  return [
    `[대사 표기] 누군가 소리 내어 말하는 대사는 반드시 '화자이름「대사」' 형식으로, 화자 이름과 「 사이에 공백이나 다른 글자 없이 붙여서 표기한다 (예: 소피아 로렌스「도와주세요.」). 등장 가능한 화자: ${allTags.join(", ")}. 유저(주인공)의 대사는 반드시 '${PLAYER_TAG}'를 쓴다.`,
    "'~가 말했다' 같은 서술은 대사 앞뒤에 덧붙이지 않는다 — 화자이름「대사」 표기 자체가 누가 말했는지를 나타낸다.",
    "지문(상황 묘사)에는 「」를 절대 사용하지 않는다.",
    "등장인물이 여러 명일 수 있으므로, 화자 이름을 반드시 명시한다 — 이름 없이 「」만 쓰지 않는다.",
    // "서버가 확정한 사실과 다른 결과를 지어내지 않는다"는 규칙을 모델이 과도하게 확대 해석해서
    // (단서/조사 결과가 아닌) 평범한 자유 질문에도 정확한 세부사항을 모른다는 이유로 아예
    // 침묵하거나 "입을 뗀다"처럼 대답을 미루는 서술로 끝내버리는 문제가 실제로 있었음(issues.md 15).
    // "확정된 사실"은 단서/조사 결과/힌트/정답 판정에만 해당하고, 그 외 자유 대화는 인물 성격에
    // 맞게 즉석에서 답해도 된다는 걸 명확히 구분해준다.
    // 후속 분석(issues.md 15-5): 이 경계가 "새로 나온 질문"에만 적용되고 "인물이 직전 턴에
    // 스스로 언급한 잡담성 디테일을 유저가 더 파고드는 후속 질문"까지는 명확히 커버하지
    // 않아서, 모델이 "이걸 더 구체화하면 금지된 단서/진실을 흘리는 게 아닐까" 망설이다가
    // 다시 서술로 도망가는 경우가 있었음. 데이팅심(안녕, 책방)은 이런 "지어내면 안 되는
    // 숨겨진 진실"을 보호할 필요 자체가 없어서 이 문제가 없다는 게 비교로 확인됨 — 그래서
    // "보호 대상은 오직 caseData의 실제 단서/정답뿐"이라는 경계를 후속 질문까지 명시적으로
    // 넓힌다.
    "[자유 질문 응답] 단서/조사 결과/힌트/정답 판정처럼 서버가 확정한 사실이 아닌, 평범한 자유 질문(예: 정확한 시각, 그날의 세부 정황 등)에는 인물의 성격에 맞게 즉석에서 자유롭게 대답해도 된다 — 이런 대화 디테일은 '지어내면 안 되는 확정된 사실'이 아니다. 정확히 모르는 세부사항이면 얼버무리거나 대략적으로 답하면 된다. 인물이 방금 전 턴에서 스스로 언급한 잡담성 디테일(예: '누군가를 봤다', '뭔가를 찾고 있었다' 같은 세부 정황)을 유저가 더 캐물어도 마찬가지다 — 그건 여전히 '지어내면 안 되는 사실'이 아니므로, 망설이지 말고 계속 구체화해서 답한다. '지어내지 않는다'는 규칙은 오직 서버가 실제로 확정한 단서/정답/동기/트릭에만 적용되고, 그 외의 모든 대화 디테일은 인물의 즉흥적인 창작이라도 자유롭게 이어가도 된다. 인물이 반응하거나 대답하려는 행위 자체만 서술하고 응답을 끝내면 미완성이다 — 그 행위의 결과인 실제 말이 화자이름「」 안에 담겨야 비로소 완성된 응답이다.",
    // 위 [자유 질문 응답] 규칙("그 외의 모든 대화 디테일은... 자유롭게 이어가도 된다")이
    // 시간/장소 같은 세부 정황뿐 아니라 새로운 이름의 인물을 지어내는 것까지 허용하는 것으로
    // 오해되어, "의심되는 사람 있나요?" 같은 질문에 caseData에 아예 없는 완전히 새로운
    // 이름의 용의자(예: "마커스"라는 시계 수리공)를 만들어내는 문제가 실제로 있었음
    // (issues.md 20) — 등장인물 그라운딩 규칙(목록에 없는 인물을 지어내지 않는다)과 정면으로
    // 충돌하는 부분이라 명시적인 예외로 못박는다.
    `[예외 — 새 인물 창작 금지] 위 자유 질문 응답 허용은 시간/장소/분위기 같은 세부 정황에만 적용되고, 새로운 이름의 인물(용의자가 될 수 있는 사람 포함)을 만들어내는 것에는 절대 적용되지 않는다. "의심되는 사람이 있나요?" 같은 질문에는, 이미 알려진 인물 안에서만 답하거나(아직 아무도 의심할 근거가 없다면) 명확한 단서 없이는 특정할 수 없다는 식으로 얼버무린다 — caseData에 없는 새 이름의 인물을 지어내서 등장시키지 않는다.`,
    // "지어내지 마라"/"함부로 등장인물을 등장시키지 마라"/"정답 판정 전엔 자백하지 마라" 같은
    // 규칙이 여러 겹 쌓이면서, 모델이 과도하게 조심스러워져 평범한 질문에도 애매하고
    // 의미심장한 대사로 얼버무리며 회피하는 새로운 문제가 실제로 발생함(issues.md 16-2) —
    // 질문을 무시하고 분위기만 잡는 대사는 형식상 대사(화자이름「」)는 있지만 사실상 무응답과
    // 같다. 질문의 핵심 내용에 실제로 대응하는 구체적인 답을 요구해 이를 막는다.
    `[질문 회피 금지] 유저의 질문에는 질문의 핵심 내용(누가/언제/어디서/무엇을/왜)에 실제로 대응하는 구체적인 대사로 답한다. 질문과 무관하게 애매하고 의미심장한 말로 분위기만 잡으며 답을 피하지 않는다.`,
    `[틀린 예] "마지막으로 시계를 본 게 언제인가요?"라는 질문에 "그날 밤, 안개 속에서 사라진 것은 그림만이 아니었어요."처럼 질문과 무관한 암시적인 대사로 답을 회피함 (이렇게 답하지 않는다)`,
    `[맞는 예] "어젯밤 9시쯤, 폐관 정리를 하면서 마지막으로 확인했어요."처럼 질문에 실제로 대응하는 구체적인 답 (정확한 사실을 모르면 인물 성격에 맞게 지어내거나 얼버무려도 되지만, 질문 자체는 회피하지 않는다)`,
  ];
}

// 등장인물 그라운딩(issues.md 14)이 caseData.suspects 전원을 매 턴 무조건 주입하다 보니,
// 아직 힌트로 소개되지 않은 용의자(예: 장소가 없는 레드헤링 "브라운 남작")까지 모델이
// 처음부터 알고 있게 되어 아직 등장할 계기가 없는 인물이 선택지/narration에 불쑥 나타나는
// 문제가 있었음(issues.md 18). 그래서 지어내기 방지 그라운딩은 유지하되, 대상을
// "알려진 인물"(의뢰인 + knownSuspectIds에 있는 용의자)로만 제한한다.
function knownCast(caseData, knownSuspectIds) {
  const knownSuspects = caseData.suspects.filter((s) => knownSuspectIds.includes(s.id));
  return [caseData.client, ...knownSuspects];
}

// 각 인물의 role/personality를 turn마다 항상 프롬프트에 못박아둔다 — 이 정보가 없으면
// 모델이 아직 정식으로 소개되지 않은 인물의 정체를 그럴듯하게 지어내 버리는 문제가
// 실제로 발생했다(예: 중식당 주인 "미스터 왕"을 "보안 책임자"로 창작, issues.md 14 참고).
// 데이팅심의 buildCharacterSection과 같은 목적 — "설정에 없는 걸 지어내지 못하게" 항상 그라운딩.
function buildCastSection(caseData, knownSuspectIds) {
  const cast = knownCast(caseData, knownSuspectIds);
  const lines = ["", "[등장인물 — 아래 설명이 각 인물의 정체에 대한 유일한 사실이다]"];
  for (const p of cast) {
    lines.push(`- ${p.name}: ${p.role}. ${p.personality}`);
  }
  lines.push(
    "위 목록에 없는 새로운 직업·역할·배경 설정을 이 인물들에게 즉흥적으로 지어내지 않는다 — 특히 이미 정해진 직업/역할을 다른 것으로 바꿔 말하지 않는다.",
    "위 목록에 없는 인물(아직 유저가 이야기 안에서 접해보지 못한 인물)은 존재 자체를 언급하거나 등장시키지 않는다 — narration, choices 어디에도 이름을 꺼내지 않는다."
  );
  return lines.join("\n");
}

function buildBaseRules(caseData, knownSuspectIds) {
  return [
    `너는 인터랙티브 추리 어드벤처의 서술자다. 배경: ${caseData.setting}`,
    `서술 톤: ${caseData.tone}`,
    "[언어] 반드시 한국어로만 응답한다.",
    ...buildDialogueFormatLines(knownCast(caseData, knownSuspectIds).map((p) => p.name)),
    "",
    "[규칙]",
    ...caseData.rules.map((r) => `- ${r}`),
    buildCastSection(caseData, knownSuspectIds),
  ].join("\n");
}

export function resolvePersonName(caseData, id) {
  if (!id) return null;
  if (caseData.client.id === id) return caseData.client.name;
  const suspect = caseData.suspects.find((s) => s.id === id);
  return suspect ? suspect.name : null;
}

function buildLocationContext(caseData, location, revealedNodeIds) {
  const revealedNodes = location.nodes.filter((n) => revealedNodeIds.includes(n.id));
  const residentName = resolvePersonName(caseData, location.residentId);
  const lines = [
    "",
    `[현재 장소: ${location.name}]`,
    `장소 설명(첫 도착 시 사실): ${location.arrivalText}`,
    residentName
      ? `[등장인물 제한] 이 장소에 지금 자연스럽게 있을 수 있는 인물은 ${PLAYER_TAG}(플레이어)과 ${residentName}뿐이다. 다른 의뢰인/용의자는 아직 이 장소로 이동하지 않았으므로 절대 등장시키거나 대사를 주지 않는다.`
      : `[등장인물 제한] 이 장소에는 지금 ${PLAYER_TAG}(플레이어) 외에 아무도 없다. 의뢰인이나 용의자를 이 장면에 등장시키지 않는다.`,
  ];
  if (revealedNodes.length) {
    lines.push("지금까지 이 장소에서 조사해 이미 밝혀진 것들:");
    for (const n of revealedNodes) {
      lines.push(`- ${n.name}: ${n.revealText || "(더 조사할 대상이 드러남)"}`);
    }
  }
  return lines.join("\n");
}

function buildMoveBlock(location, emphasize) {
  return [
    "",
    emphasize ? "[!! 최우선 지시: 장소 이동 !!]" : "[장소 이동 지시 - 다시 한번 강조]",
    `유저가 방금 '${location.name}'(으)로 이동했다. 이 이동은 이미 확정된 사실이다.`,
    `narration에서 이 장소에 막 도착하는 장면을 서술하라. 장소의 첫인상은 반드시 다음 사실과 일치해야 한다: "${location.arrivalText}"`,
    "아직 조사하지 않은 세부 사항이나 단서를 미리 흘리지 않는다 — 도착 장면에서는 큰 틀의 풍경만 보여준다.",
  ].join("\n");
}

function resolveGiverName(caseData, giverId) {
  return resolvePersonName(caseData, giverId) || giverId;
}

function buildHintBlock(hint, giverName, emphasize) {
  return [
    "",
    emphasize ? "[!! 최우선 지시: 정보 제공 !!]" : "[정보 제공 지시 - 다시 한번 강조]",
    `유저의 질문에 대해 '${giverName}'가 다음 정보를 알려주기로 이미 확정되었다: "${hint.text}"`,
    "narration에서 이 정보를 실제로 알려주는 대화 장면을 서술하라. 화자이름「대사」 형식으로 이 정보를 정확히 전달해야 한다 — 내용을 바꾸거나 다른 정보를 지어내지 않는다.",
  ].join("\n");
}

function resolveExamineText(caseData, node) {
  if (node.clueId) {
    const clue = caseData.clues.find((c) => c.id === node.clueId);
    return clue ? clue.text : "특별한 단서 없이, 더 자세히 들여다볼 만한 부분이 드러났다.";
  }
  return node.revealText || "특별한 단서 없이, 더 자세히 들여다볼 만한 부분이 드러났다.";
}

function buildExamineBlock(caseData, node, emphasize) {
  const lines = [
    "",
    emphasize ? "[!! 최우선 지시: 조사 결과 !!]" : "[조사 결과 지시 - 다시 한번 강조]",
    `유저가 '${node.name}'을(를) 조사했다. 그 결과는 이미 다음과 같이 확정되었다: "${resolveExamineText(caseData, node)}"`,
    "narration은 반드시 이 확정된 결과만 서술한다 — 여기 없는 새로운 단서나 정보를 절대 지어내지 않는다.",
  ];
  if (node.clueId) {
    lines.push(
      "이번 조사로 결정적인 단서를 발견했다. 유저가 이 발견의 의미를 확실히 알아챌 수 있도록 narration에서 분명하게 드러내라 (다만 사건의 진범이나 결론까지 미리 단정 짓지는 않는다)."
    );
  }
  return lines.join("\n");
}

function buildExamineDeadEndBlock(emphasize) {
  return [
    "",
    emphasize ? "[!! 최우선 지시: 조사 결과 없음 !!]" : "[조사 결과 없음 - 다시 한번 강조]",
    "유저가 시도한 조사는 아직 존재가 알려지지 않은 대상이거나, 이 장소/장면과 무관하다.",
    "narration에서 그 시도가 특별한 성과 없이 끝났음을 자연스럽게 서술하라 (예: 별다른 게 눈에 띄지 않는다). 존재하지 않는 단서나 정보를 지어내지 않는다.",
  ].join("\n");
}

function buildAccusationBlock(judgeResult, solution, emphasize) {
  const { accused, solved, thresholdMet } = judgeResult;
  const lines = [
    "",
    emphasize ? "[!! 최우선 지시: 범인 지목 결과 !!]" : "[범인 지목 결과 - 다시 한번 강조]",
    `유저가 '${accused.name}'을(를) 범인으로 지목했다.`,
  ];
  if (solved) {
    lines.push(
      `이 지목은 정확하다 — 사건이 해결된다. ${accused.name}이(가) 결국 자백하며 범행을 인정한다.`,
      `자백 내용은 반드시 다음 사실을 포함해야 한다 — 동기: "${solution.motive}", 트릭: "${solution.trick}". 이 내용을 벗어난 다른 동기나 방법을 지어내지 않는다.`,
      "narration에서 사건이 해결되었음을 명확히 드러내라."
    );
  } else if (accused.isCulprit && !thresholdMet) {
    lines.push(
      `이 인물이 진범인 것은 맞지만, 유저가 아직 충분한 물증을 확보하지 못한 상태다. ${accused.name}은(는) 자백하지 않고 오히려 "무슨 근거로 저를 범인이라 하시는 거죠?" 같은 태도로 강하게 반박하며 넘어간다.`,
      "narration에서 이 인물이 범행을 인정하지 않고 빠져나가는 장면을 서술하라. 사건은 아직 해결되지 않는다."
    );
  } else {
    lines.push(
      `이 지목은 틀렸다. ${accused.name}은(는) 자신의 결백을 주장하며 알리바이를 댄다: "${accused.alibi}"`,
      "narration에서 이 인물이 자신의 알리바이로 결백을 주장하는 장면을 서술하라. 사건은 아직 해결되지 않는다."
    );
  }
  return lines.join("\n");
}

// 대사 관련 지시(buildDialogueFormatLines)는 buildBaseRules 안, 즉 프롬프트 맨 앞에만
// 있었음 — 이동/힌트/조사/정답 판정 블록은 응답 형식 직전에 한 번 더 반복해 recency 효과를
// 주는데 이 지시만 빠져 있었고, 실제로 프롬프트가 길어질수록(용의자 목록+장소 정보+규칙 등)
// 자유 질문에 대사 없이 침묵하고 끝나는 문제가 재발했음(issues.md 15-1). 그래서 이 지시만
// 별도로 응답 형식 직전에 다시 강조한다.
function buildMustSpeakReminder() {
  return [
    "",
    "[!! 최우선 지시: 반드시 대사로 응답 !!]",
    "narration을 지문 묘사(표정, 몸짓, 분위기)만으로 끝내지 않는다. 이번 응답에서도 지금 장면에 있는 인물이 화자이름「대사」로 반드시 한 번은 입을 연다 — 정확한 세부사항을 모르면 얼버무리거나 대략적으로라도 대사로 답한다. 인물이 반응하거나 대답하려는 행위 자체만 서술하고 응답을 끝내면 미완성이다 — 그 결과인 실제 말이 화자이름「」 안에 담겨야 완성된 응답이다. 인물이 의도적으로 대답을 거부하거나 침묵으로 회피하는 상황이어도 예외가 아니다 — '거부/회피한다'는 지문만으로 끝내지 말고, 그 거부 자체를 화자이름「대사」로 표현한다(예: 왕「그건... 말씀드릴 수 없습니다.」).",
  ].join("\n");
}

// 실제 플레이에서 대화가 길어질수록(20턴+) 두 가지 규칙이 무너지는 게 관찰됨(issues.md 16):
// (1) 위치 제한 규칙이 한 번 깨지면(용의자가 잘못된 장소에 등장) 그 다음부터는 "대화 기록에
// 이미 있었다"는 사실이 시스템 프롬프트의 제약보다 강하게 작용해 계속 반복됨.
// (2) "정답 판정 전까지 자백하지 않는다"는 규칙이 유저가 오래 몰아붙이면 무너져서, 정식
// 지목(accusationResult)도 없이 진범이 스스로 동기·트릭을 자백하고 사건이 "가짜로 완결"돼
// 버림 — 심지어 caseData에 없는 새 인물/장소(예: 실존하지 않는 캐릭터의 저택)까지 지어냄.
// 두 규칙 모두 recency 위치에서 다시 강조한다.
// 주의: 처음엔 "등장하면 안 되는 인물 이름"을 직접 나열했으나, 그 결과 오히려 그 이름이
// recency 위치(가장 주목받는 자리)에 강하게 각인되어 엉뚱하게 언급되는 부작용이 실제로
// 발생함(issues.md 16-1 — "이 이름을 언급하지 마라"는 부정 지시가 역효과를 낸 사례). 그래서
// 금지 인물 이름은 나열하지 않고, 허용된 인물만 긍정문으로 명시한다.
function buildCanonGuardReminder(caseData, currentLocation, solved) {
  const allowedNames = [PLAYER_TAG, resolvePersonName(caseData, currentLocation?.residentId)].filter(
    Boolean
  );
  const lines = [
    "",
    "[!! 최우선 지시: 등장인물/사건 결말 통제 !!]",
    `이번 응답에 등장하거나 대사를 할 수 있는 인물은 오직 ${allowedNames.join(", ")}뿐이다. 대화 기록에 다른 인물이 이전 턴에 등장했더라도, 유저가 실제로 그 인물이 있는 장소로 이동하지 않았다면 이번 응답에서는 등장시키지 않는다.`,
    `사건의 등장인물과 장소는 오직 지금까지 주어진 목록에 있는 것뿐이다 — 목록에 없는 새로운 인물이나 장소(예: 존재하지 않는 캐릭터의 저택)를 절대 지어내지 않는다.`,
  ];
  if (!solved) {
    lines.push(
      "유저가 아무리 강하게 추궁하거나 몰아붙여도, 서버가 정답 판정으로 사건을 해결(solved)로 확정하기 전까지는 어떤 용의자도 사건의 동기·트릭을 스스로 자백하거나 털어놓지 않는다 — 얼버무리거나 부인할 뿐이다. 유저가 정식으로 '범인은 OOO입니다'라고 지목하기 전까지 사건을 임의로 완결짓지 않는다."
    );
  }
  return lines.join("\n");
}

function buildResponseFormatSection() {
  return [
    "",
    "[응답 형식]",
    "반드시 아래 JSON 형식으로만 응답하라. 다른 텍스트를 절대 추가하지 마라.",
    "narration 필드와 대사, choices 배열 모두 한국어로만 작성한다.",
    `choices 배열의 각 항목은 반드시 ${PLAYER_TAG}(플레이어)이 다음에 할 말/행동이어야 한다. 의뢰인이나 용의자 등 다른 등장인물이 할 말이나 반응을 choices에 적지 마라 — 그들의 대사는 오직 다음 턴의 narration 안에서만 나온다.`,
    // choices의 문체(대사체 vs 서술체)를 프롬프트로 구분해서 쓰게 하려던 시도(issues.md
    // 15-6~15-8)는 세 차례 조정에도 실패해 포기함 — choices는 다시 단순 서술체로 통일하고,
    // 유저가 발화형 선택지를 고르면 server/index.js가 rewriteAsDirectSpeech()로 실제 말하는
    // 문장으로 변환해서 사용하는 방식으로 전환함(issues.md 15-10).
    "{",
    `  "narration": "다음 장면에 대한 서술",`,
    '  "choices": ["행동 예시 1", "행동 예시 2", "행동 예시 3"]',
    "}",
  ].join("\n");
}

// 자유 질문 턴(이동/힌트/조사/정답 지목처럼 서버가 확정한 사실이 없는 순수 자유 대화)에서만
// 반복적으로 결함이 발생했음(issues.md 15, 16-2, 19, 20 — 전부 이 경로) — 확정된 사실을 그대로
// 서술하기만 하면 되는 다른 턴들은 비교적 안정적이었음. 원인은 매번 다른 규칙 하나씩이
// 아니라, 이 경로가 buildSystemPrompt()의 무거운 프롬프트(전체 캐스트+캐넌가드+자백금지+
// 새인물금지 등 상충 가능한 규칙들이 전부 쌓인)를 그대로 쓰고 있었다는 것 — 규칙을 계속
// 추가해도 새 충돌이 계속 생기는 구조적 한계로 판단됨(issues.md 19/20, planning.md 8-11).
// 그래서 이 경로 전용으로 "지금 장면의 유일한 화자 1명만 아는" 훨씬 좁은 프롬프트를 별도로
// 둔다 — 다른 인물의 정체/다른 장소/정답 판정 규칙 등은 애초에 이 프롬프트에 없으므로
// 새어나가거나 충돌할 수 없다(issue 15-9의 "좁은 범위로 결과를 보장" 원리를 프롬프트
// 레벨로 확장한 것).
export function buildFreeDialoguePrompt(caseData, options = {}) {
  const { currentLocation, knownSuspectIds = [] } = options;
  const speakerName = resolvePersonName(caseData, currentLocation?.residentId);
  const speaker = speakerName
    ? knownCast(caseData, knownSuspectIds).find((p) => p.name === speakerName)
    : null;
  const speakerIsSuspect = !!speaker && caseData.suspects.some((s) => s.id === speaker.id);

  const otherKnownNames = knownCast(caseData, knownSuspectIds)
    .map((p) => p.name)
    .filter((name) => name !== speakerName);

  const parts = [
    `너는 인터랙티브 추리 어드벤처의 서술자다. 배경: ${caseData.setting}`,
    `서술 톤: ${caseData.tone}`,
    "[언어] 반드시 한국어로만 응답한다.",
    "narration은 2~3개 문단 정도로 짧게 쓴다.",
  ];

  if (speaker) {
    parts.push(
      "",
      `[지금 이 장면의 유일한 대화 상대 — 아래 설명이 이 인물의 정체에 대한 유일한 사실이다]`,
      `- ${speaker.name}: ${speaker.role}. ${speaker.personality}`,
      "위 설명에 없는 새로운 직업·역할·배경을 이 인물에게 즉흥적으로 지어내지 않는다 — 이미 정해진 직업/역할을 다른 것으로 바꿔 말하지 않는다.",
      `[대사 표기] 대사는 반드시 '화자이름「대사」' 형식으로 쓴다 (예: ${speaker.name}「...」). 유저(주인공)의 대사는 '${PLAYER_TAG}'를 쓴다. 지문에는 「」를 쓰지 않는다.`,
      `[등장인물 제한] 이번 응답에 등장하거나 대사를 할 수 있는 인물은 오직 ${PLAYER_TAG}과 ${speaker.name}뿐이다. 다른 인물을 이 장면에 등장시키지 않는다.`
    );
  } else {
    parts.push(
      "",
      `[상황] 지금 이 장면에는 ${PLAYER_TAG}(플레이어) 외에 아무도 없다. 다른 인물을 등장시키지 않는다.`
    );
  }

  if (otherKnownNames.length) {
    parts.push(
      "",
      `[참고 — 이미 알려진 다른 인물] ${otherKnownNames.join(", ")}. 대화 중 이름 정도는 자연스럽게 언급될 수 있지만, 이들을 이 장면에 등장시키거나 이들의 입장에서 말하지 않는다.`
    );
  }

  parts.push(
    "",
    "[규칙]",
    "- 서버가 아직 확정하지 않은 단서/힌트/사건의 결론(진범·동기·트릭)을 지어내거나 암시하지 않는다.",
    "- 정확한 시각/그날의 세부 정황처럼 사소한 대화 디테일은 인물 성격에 맞게 자유롭게 답해도 된다 — 정확히 모르면 얼버무리거나 대략적으로 답한다.",
    "- 다만 이 자유로운 답변 허용은 새로운 이름의 인물(용의자가 될 수 있는 사람 포함)을 지어내는 데는 절대 적용되지 않는다 — 없는 인물을 만들어 소개하지 않는다.",
    // "새 인물 지어내지 않는다"만으로는 부족했음 — 실제로 "의심되는 사람이 있나요?" 같은
    // 열린 질문에서 새 인물이 아니라 사건과 전혀 무관한 설정(예: "배에 실린 화물")을 통째로
    // 지어내는 더 넓은 범위의 환각이 Gemini 3.1 Flash Lite에서 재현됨(issues.md 22-1). 새
    // 인물뿐 아니라 caseData에 없는 새로운 사물/사건 요소 전반을 지어내지 말라고 명시하고,
    // "의심되는 사람" 질문 전용 구체적 지침(전체 프롬프트의 buildDialogueFormatLines에는
    // 있었는데 이 좁은 프롬프트에는 빠져 있었음)도 포함한다.
    "- 이 규칙은 새 인물뿐 아니라 caseData에 없는 새로운 사물·장소·사건 요소 전반에 적용된다 — 배, 화물, 문서 등 지금까지 전혀 언급되지 않은 구체적인 설정을 열린 질문에 답하답시고 새로 지어내지 않는다. 확실한 근거가 없으면 모른다고 답하거나 인물 성격에 맞게 얼버무리는 쪽을 택한다.",
    `"의심되는 사람이 있나요?" 같은 질문에는 이미 알려진 인물 안에서만 답하거나(아직 아무도 의심할 근거가 없다면) "아직 확신이 안 서요/근거가 없어서 특정할 수 없어요"처럼 얼버무린다 — 새 인물이나 새 사건 요소를 지어내서 답하지 않는다.`,
    "- 유저의 질문에는 질문의 핵심 내용(누가/언제/어디서/무엇을/왜)에 실제로 대응하는 구체적인 대사로 답한다. 질문과 무관하게 애매하고 의미심장한 말로 분위기만 잡으며 답을 피하지 않는다.",
    // buildDialogueFormatLines(전체 프롬프트용)에는 있던 [틀린 예]/[맞는 예] 구체적 예시가
    // 이 좁은 프롬프트에는 빠져 있었음 — 추상적 설명만으로는 부족하다는 게 issue 15-8에서
    // 이미 확인됐는데 여기서 그 교훈을 놓쳤음. 게다가 Gemini 3.1 Flash Lite로 실제 재현한
    // 결과, "질문에 질문으로 되받아치는" 새로운 회피 패턴("그날 밤의 진실이 어디에 숨겨져
    // 있는 거죠?")이 나와서 이것도 명시적으로 금지 대상에 추가함(issues.md 22-1).
    `[틀린 예] "마지막으로 시계를 본 게 언제인가요?"라는 질문에 "그날 밤의 진실이 대체 어디에 숨겨져 있는 거죠?"처럼 질문에 질문으로 되받아치거나, 의미심장한 암시로 답을 피함 (이렇게 답하지 않는다)`,
    `[맞는 예] "어젯밤 9시쯤, 폐관 정리를 하면서 마지막으로 확인했어요."처럼 질문에 실제로 대응하는 구체적인 답 (정확한 사실을 모르면 인물 성격에 맞게 지어내거나 얼버무려도 되지만, 질문 자체는 회피하지 않는다)`,
    // 자유 발화 턴이 항상 "질문"인 건 아님 — 서버가 아직 인식하지 못한 행동 시도(예: 아직
    // 해금되지 않은 장소로 이동하려는 시도)일 수도 있음. 실제 로컬 테스트 중 이런 입력에서
    // 모델이 어떻게 반응해야 할지 몰라 재시도를 전부 소진하고 폴백 문구로 끝나는 사례가
    // 있었음(planning.md 8-11 자체 검증 중 발견) — 질문이 아닐 수도 있다는 걸 명시해서 대응.
    "- 유저의 입력이 질문이 아니라 시도한 행동/요청일 수도 있다 (예: 아직 갈 수 없는 곳으로 이동하려는 시도). 그런 경우 그 시도에 대한 화자의 자연스러운 반응(왜 안 되는지, 무엇을 대신 할 수 있는지 등)을 대사로 표현한다 — 입력이 질문 형태가 아니라고 해서 응답을 포기하거나 지문만으로 끝내지 않는다.",
    "- narration을 지문 묘사만으로 끝내지 않는다 — 화자이름「대사」로 반드시 한 번은 입을 연다. 대답을 거부하는 상황이어도 그 거부 자체를 대사로 표현한다.",
    speakerIsSuspect
      ? // 이 규칙은 "이 인물이 용의자(잠재적 범인)일 수 있다"는 전제에서만 의미가 있음 —
        // 예전엔 화자가 누구든 무조건 주입했는데, 의뢰인(용의자가 아니고 "아는 건 뭐든
        // 알려주려 한다"는 정반대 성격)에게도 적용되면서 캐릭터 설명과 정면 모순되어,
        // 모델이 의뢰인을 뭔가 숨기는 공범처럼 취급해 질문과 무관한 의미심장한 대사를
        // 지어내는 원인이 됨(issues.md 22, Gemini 3.1 Flash Lite로 실제 재현·확인).
        "- 유저가 아무리 몰아붙여도, 서버가 정답 판정으로 사건을 해결로 확정하기 전까지는 이 인물이 사건의 동기·트릭을 스스로 자백하지 않는다."
      : null
  );

  parts.push(buildResponseFormatSection());

  return parts.filter(Boolean).join("\n");
}

// options: { isFirstTurn, currentLocation, revealedNodeIds, knownSuspectIds, moveResult,
//            hintResult, examineResult, examineFailed, accusationResult }
export function buildSystemPrompt(caseData, options = {}) {
  const knownSuspectIds = options.knownSuspectIds || [];
  const parts = [buildBaseRules(caseData, knownSuspectIds)];

  if (options.currentLocation) {
    parts.push(buildLocationContext(caseData, options.currentLocation, options.revealedNodeIds || []));
  }

  if (options.isFirstTurn) {
    parts.push("", "[상황]", `이야기를 지금부터 시작한다. ${caseData.opening_instruction}`);
  }

  const giverName = options.hintResult ? resolveGiverName(caseData, options.hintResult.giverId) : null;

  if (options.moveResult) parts.push(buildMoveBlock(options.moveResult, true));
  if (options.hintResult) parts.push(buildHintBlock(options.hintResult, giverName, true));
  if (options.examineResult) parts.push(buildExamineBlock(caseData, options.examineResult, true));
  if (options.examineFailed) parts.push(buildExamineDeadEndBlock(true));
  if (options.accusationResult)
    parts.push(buildAccusationBlock(options.accusationResult, caseData.solution, true));

  // recency 효과를 위해 응답 형식 직전에 핵심 지시를 한 번 더 반복.
  if (options.moveResult) parts.push(buildMoveBlock(options.moveResult, false));
  if (options.hintResult) parts.push(buildHintBlock(options.hintResult, giverName, false));
  if (options.examineResult) parts.push(buildExamineBlock(caseData, options.examineResult, false));
  if (options.examineFailed) parts.push(buildExamineDeadEndBlock(false));
  if (options.accusationResult)
    parts.push(buildAccusationBlock(options.accusationResult, caseData.solution, false));

  parts.push(buildMustSpeakReminder());
  parts.push(buildCanonGuardReminder(caseData, options.currentLocation, !!options.accusationResult?.solved));
  parts.push(buildResponseFormatSection());

  return parts.filter(Boolean).join("\n");
}
