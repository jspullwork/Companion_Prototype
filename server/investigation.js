// 탐정 미스터리 시나리오의 조사 로직.
// gifting.js와 동일한 원칙: 판정(이동/힌트/조사/정답)은 LLM에게 맡기지 않고 서버가
// 직접 결정론적으로 계산하며, 그 결과만 "이미 정해진 사실"로 narration 프롬프트에 주입한다.

const MOVE_INTENT_RE =
  /(이동|간다|가본다|가볼게|가야겠|가야지|찾아간다|찾아가|향한다|가자|들르|\bgo to\b|\bhead to\b|\bmove to\b)/i;

const EXAMINE_INTENT_RE =
  /(살펴본다|살펴보다|살핀다|살펴|조사한다|조사해|조사하|확인한다|확인해|확인하|찾아본다|뒤져본다|훑어본다|들여다본다|\bexamine\b|\binvestigate\b|\bcheck\b|\blook at\b)/i;

const ACCUSE_INTENT_RE =
  /(범인은|범인이|범인:|당신이 범인|당신이야|당신입니다|\bthe culprit is\b|\byou(?:'| a)?re the culprit\b)/i;

function matchesAlias(userMessage, aliases) {
  return aliases.some((alias) => userMessage.includes(alias));
}

// 힌트: 특정 주제 키워드가 포함되면 매칭. 선물 감지(GIFT_INTENT_RE)와 달리 별도의
// "질문 의도" 정규식을 두지 않는다 — 대화 상대에게 주제 키워드를 언급하는 것 자체가
// 충분한 신호이고, 과도하게 문장 형태를 제한하면 자연스러운 질문 표현을 놓치기 쉽다.
export function detectHint(userMessage, hints) {
  if (typeof userMessage !== "string") return null;
  return hints.find((hint) => matchesAlias(userMessage, hint.triggerKeywords)) || null;
}

// 장소 이동: 이미 해금된 장소 중에서만 매칭한다. 해금 안 된 장소는 유저가 이름 자체를
// 모르므로 타이핑으로 맞힐 수 없다는 전제 — 별도의 "잠금" 로직이 필요 없다 (planning.md 8-2).
export function detectMove(userMessage, unlockedLocations) {
  if (typeof userMessage !== "string" || !MOVE_INTENT_RE.test(userMessage)) return null;
  return unlockedLocations.find((loc) => userMessage.includes(loc.name)) || null;
}

// 유저가 조사 의도로 말했는지만 별도로 확인 — detectExamine()이 null을 반환했을 때
// "애초에 조사 시도가 아니었다"와 "조사하려 했지만 대상이 없었다(막다른 길)"를
// 구분하기 위해 필요하다 (호출부에서 후자에만 "막다른 길" 서술 지시를 추가한다).
export function isExamineAttempt(userMessage) {
  return typeof userMessage === "string" && EXAMINE_INTENT_RE.test(userMessage);
}

// 조사: 현재 장소의 노드 중 "조사 가능한" 것만 대상으로 한다 — 최상위 노드(parentId 없음)는
// 항상 가능, 하위 노드는 그 부모를 먼저 조사해 revealedNodeIds에 들어있어야 가능.
// 아직 부모를 조사하지 않았다면 그 자식 노드의 존재 자체를 유저가 모르므로 매칭 대상에서 제외.
export function detectExamine(userMessage, nodes, revealedNodeIds) {
  if (typeof userMessage !== "string" || !EXAMINE_INTENT_RE.test(userMessage)) return null;
  const examinable = nodes.filter(
    (n) => n.parentId === null || revealedNodeIds.includes(n.parentId)
  );
  return examinable.find((n) => matchesAlias(userMessage, n.aliases)) || null;
}

export function computeClueProgress(foundClueIds, totalClueCount) {
  const found = foundClueIds.length;
  return {
    found,
    total: totalClueCount,
    ratio: totalClueCount === 0 ? 0 : found / totalClueCount,
  };
}

// 정답 판정: 선물 주사위 판정과 동일한 원칙으로 서버가 직접 계산한다.
// 지목된 인물이 실제 범인인지, 단서 발견 비율이 기준(clueThreshold)을 넘는지를 함께 반환하고,
// 최종 서사(자백 / 자백 거부 / 알리바이로 부인)는 이 결과를 바탕으로 프롬프트 레이어에서 결정한다.
export function judgeAccusation(userMessage, suspects, foundClueIds, totalClueCount, clueThreshold) {
  if (typeof userMessage !== "string" || !ACCUSE_INTENT_RE.test(userMessage)) return null;
  const accused = suspects.find((s) => userMessage.includes(s.name));
  if (!accused) return null;

  const progress = computeClueProgress(foundClueIds, totalClueCount);
  const isCulprit = !!accused.isCulprit;
  const thresholdMet = progress.ratio >= clueThreshold;

  return {
    accused,
    isCulprit,
    thresholdMet,
    solved: isCulprit && thresholdMet,
    progress,
  };
}

// 사건 해결(자백) 순간은 이 시나리오의 클라이맥스라 특히 중요한데, 실제 테스트에서
// 모델이 "해결됐다"는 지시를 무시하고 직전 턴(자백 거부/알리바이 부인)의 대사를 거의
// 그대로 반복하는 현상이 관찰됨 — 유저 입력이 이전 턴과 동일("범인은 OO입니다")해서
// 모델이 직전 대화 패턴에 이끌린 것으로 추정. 결과 텍스트에 이런 불일치 신호가 있는지
// 감지해서 재시도를 유도한다 (ollama.js의 대사 누락 재시도와 같은 원칙).
export function narrationMismatchesSolvedOutcome(narration, caseData) {
  if (typeof narration !== "string") return true;
  if (narration.includes("무슨 근거로")) return true;
  return caseData.suspects.some((s) => s.alibi && narration.includes(s.alibi));
}

// 위치 제한 규칙(현재 장소에 있을 수 있는 인물만 등장)이 프롬프트 지시만으로는 대화가
// 길어질수록(20턴+) 지켜지지 않는 경우가 실제로 관찰됨 — 한 번 규칙을 어기고 등장한
// 인물이 이후 대화 기록에 계속 남아있으면서, 시스템 프롬프트의 "여기 없어야 한다"는
// 지시보다 "이미 여기 있었다"는 대화 기록 쪽이 더 강하게 작용해 눈덩이처럼 커지는 문제였음
// (issues.md 16). 매 턴 narration을 검사해 아직 등장할 수 없는 인물이 화자로 나오면
// 결함으로 감지해 재시도를 유도한다 — 정답 판정 턴(accusationResult가 있는 턴)은 예외로
// 둔다(그 경우 진범이 어디서든 등장할 수 있는 게 자연스러움).
export function narrationHasUngroundedSpeaker(narration, allowedNames, allKnownNames) {
  if (typeof narration !== "string") return false;
  return allKnownNames.some(
    (name) => name && !allowedNames.includes(name) && narration.includes(`${name}「`)
  );
}

// 위 재시도(1회)로도 못 없앤 경우를 위한 최후 안전망(issues.md 23) — 자동 회귀 테스트로
// 실제 재현된 사례: 재시도 응답조차 어긋난 인물의 대사를 다시 포함하는 경우가 있었음.
// 해당 인물의 대사가 포함된 문단만 코드로 제거해, 최소한 유저에게 어긋난 인물의 등장은
// 노출되지 않게 한다. 문단을 통째로 지우는 거친 방식이지만, 잘못된 인물의 대사를 그대로
// 노출하는 것보다는 낫다.
export function stripUngroundedDialogue(narration, allowedNames, allKnownNames) {
  if (typeof narration !== "string") return narration;
  const forbidden = allKnownNames.filter((name) => name && !allowedNames.includes(name));
  if (!forbidden.length) return narration;
  const paragraphs = narration.split(/\n\n+/);
  const kept = paragraphs.filter(
    (p) => !forbidden.some((name) => p.includes(`${name}「`))
  );
  const result = kept.join("\n\n").trim();
  return result || narration;
}
