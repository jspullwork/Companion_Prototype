import { test } from "node:test";
import assert from "node:assert/strict";
import {
  detectHint,
  detectMove,
  detectExamine,
  computeClueProgress,
  judgeAccusation,
  narrationMismatchesSolvedOutcome,
  narrationHasUngroundedSpeaker,
  stripUngroundedDialogue,
} from "../server/investigation.js";
import caseData from "../data/cases/dawn-watch.json" with { type: "json" };

// --- detectHint ---

test("detectHint: 주제 키워드가 있으면 힌트를 반환한다", () => {
  const hint = detectHint("케이터링은 누가 했나요?", caseData.hints);
  assert.equal(hint?.id, "hint_wang_location");
});

test("detectHint: 무관한 대화는 매칭하지 않는다", () => {
  assert.equal(detectHint("오늘 날씨가 좋네요", caseData.hints), null);
});

// --- detectMove ---

const unlockedAtStart = [caseData.locations.find((l) => l.startLocation)];
const allLocations = caseData.locations;

test("detectMove: 해금된 장소 이름 + 이동 의도가 있으면 매칭한다", () => {
  const loc = detectMove("전시장으로 이동한다", unlockedAtStart);
  assert.equal(loc?.id, "exhibition-hall");
});

test("[회귀] detectMove: 해금되지 않은 장소는 이름이 언급되어도 매칭하지 않는다", () => {
  // 유저가 우연히 정확한 이름을 알고 있더라도(예: 힌트 없이 추측), 아직 해금 목록에
  // 없다면 이동할 수 없다 — '잠금 로직 없이 자연스러운 제약'이라는 설계 의도(8-2) 검증.
  const loc = detectMove("미스터 왕의 중식당으로 이동한다", unlockedAtStart);
  assert.equal(loc, null);
});

test("detectMove: 이동 의도 표현이 없으면 매칭하지 않는다", () => {
  assert.equal(detectMove("전시장이 참 예쁘네요", unlockedAtStart), null);
});

// --- detectExamine ---

const hallNodes = caseData.locations.find((l) => l.id === "exhibition-hall").nodes;

test("detectExamine: 최상위 노드는 처음부터 조사 가능하다", () => {
  const node = detectExamine("진열대를 살펴본다", hallNodes, []);
  assert.equal(node?.id, "display-stand");
});

test("[회귀] detectExamine: 부모를 조사하기 전엔 하위 노드가 매칭되지 않는다", () => {
  // "받침대"는 "진열대"를 먼저 조사해야만 존재를 알 수 있는 하위 노드
  const node = detectExamine("받침대를 자세히 조사한다", hallNodes, []);
  assert.equal(node, null);
});

test("detectExamine: 부모를 조사한 뒤엔 하위 노드도 조사 가능해진다", () => {
  const node = detectExamine("받침대를 자세히 조사한다", hallNodes, ["display-stand"]);
  assert.equal(node?.id, "velvet-stand-detail");
  assert.equal(node?.clueId, "clue1");
});

test("detectExamine: 조사 의도 표현이 없으면 매칭하지 않는다", () => {
  assert.equal(detectExamine("진열대가 멋지다", hallNodes, []), null);
});

// --- computeClueProgress ---

test("computeClueProgress: 발견 비율을 정확히 계산한다", () => {
  const progress = computeClueProgress(["clue1", "clue2"], caseData.clues.length);
  assert.equal(progress.found, 2);
  assert.equal(progress.total, 5);
  assert.equal(progress.ratio, 0.4);
});

// --- judgeAccusation ---

test("judgeAccusation: 진범을 단서 70% 이상으로 지목하면 해결된다", () => {
  const result = judgeAccusation(
    "범인은 미스터 왕입니다",
    caseData.suspects,
    ["clue1", "clue2", "clue3", "clue4"],
    caseData.clues.length,
    caseData.clueThreshold
  );
  assert.equal(result.accused.id, "wang");
  assert.equal(result.isCulprit, true);
  assert.equal(result.thresholdMet, true);
  assert.equal(result.solved, true);
});

test("[회귀] judgeAccusation: 진범을 지목해도 단서가 70% 미만이면 해결되지 않는다", () => {
  const result = judgeAccusation(
    "범인은 미스터 왕입니다",
    caseData.suspects,
    ["clue1", "clue2"],
    caseData.clues.length,
    caseData.clueThreshold
  );
  assert.equal(result.isCulprit, true);
  assert.equal(result.thresholdMet, false);
  assert.equal(result.solved, false);
});

test("judgeAccusation: 엉뚱한 사람을 지목하면 단서와 무관하게 해결되지 않는다", () => {
  const result = judgeAccusation(
    "범인은 엔델로프입니다",
    caseData.suspects,
    ["clue1", "clue2", "clue3", "clue4", "clue5"],
    caseData.clues.length,
    caseData.clueThreshold
  );
  assert.equal(result.isCulprit, false);
  assert.equal(result.solved, false);
});

test("judgeAccusation: 지목 의도가 없으면 null을 반환한다", () => {
  assert.equal(
    judgeAccusation("오늘 날씨가 좋네요", caseData.suspects, [], caseData.clues.length, 0.7),
    null
  );
});

// --- narrationMismatchesSolvedOutcome ---

test("[회귀] narrationMismatchesSolvedOutcome: 자백 거부 문구가 남아있으면 불일치로 감지한다", () => {
  // 실제 발생 사례: solved=true인데도 모델이 직전 턴의 자백 거부 대사를 반복함
  const narration = "미스터 왕「무슨 근거로 저를 범인이라 하시는 거죠?」";
  assert.equal(narrationMismatchesSolvedOutcome(narration, caseData), true);
});

test("narrationMismatchesSolvedOutcome: 다른 용의자의 알리바이 대사가 섞여 있으면 불일치로 감지한다", () => {
  const endelope = caseData.suspects.find((s) => s.id === "endelope");
  const narration = `엔델로프「${endelope.alibi}」`;
  assert.equal(narrationMismatchesSolvedOutcome(narration, caseData), true);
});

test("narrationMismatchesSolvedOutcome: 정상적인 자백 서술은 불일치로 감지하지 않는다", () => {
  const narration = "미스터 왕은 결국 고개를 떨구며 모든 것을 인정했다.";
  assert.equal(narrationMismatchesSolvedOutcome(narration, caseData), false);
});

// --- narrationHasUngroundedSpeaker ---

test("[회귀] narrationHasUngroundedSpeaker: 현재 장소에 없어야 할 용의자가 화자로 등장하면 감지한다 (위치 제한이 대화가 길어지면 무너지던 문제, issues.md 16)", () => {
  const allowedNames = ["당신", "소피아 로렌스"];
  const allNames = [caseData.client, ...caseData.suspects].map((p) => p.name);
  const narration = "미스터 왕「결국 올 사람이 오고야 말았군.」";
  assert.equal(narrationHasUngroundedSpeaker(narration, allowedNames, allNames), true);
});

test("narrationHasUngroundedSpeaker: 허용된 인물만 화자로 등장하면 감지하지 않는다", () => {
  const allowedNames = ["당신", "소피아 로렌스"];
  const allNames = [caseData.client, ...caseData.suspects].map((p) => p.name);
  const narration = "소피아 로렌스「제발 도와주세요.」";
  assert.equal(narrationHasUngroundedSpeaker(narration, allowedNames, allNames), false);
});

// --- stripUngroundedDialogue ---

test("[회귀] stripUngroundedDialogue: 재시도 후에도 어긋난 인물의 대사가 남아있으면 그 문단만 제거한다 (자동 회귀 테스트로 실제 재현, issues.md 23)", () => {
  const allowedNames = ["당신", "소피아 로렌스"];
  const allNames = [caseData.client, ...caseData.suspects].map((p) => p.name);
  const narration =
    "소피아가 몸을 움츠렸다.\n\n엔델로프「그녀가 지금 느끼는 감정은 죄책감에 가깝습니다.」";
  const result = stripUngroundedDialogue(narration, allowedNames, allNames);
  assert.equal(result.includes("엔델로프「"), false);
  assert.equal(result.includes("소피아가 몸을 움츠렸다"), true);
});

test("stripUngroundedDialogue: 어긋난 인물이 없으면 원문을 그대로 반환한다", () => {
  const allowedNames = ["당신", "소피아 로렌스"];
  const allNames = [caseData.client, ...caseData.suspects].map((p) => p.name);
  const narration = "소피아 로렌스「제발 도와주세요.」";
  assert.equal(stripUngroundedDialogue(narration, allowedNames, allNames), narration);
});

test("stripUngroundedDialogue: 모든 문단이 제거될 상황이면(전부 어긋난 인물뿐) 원문을 그대로 반환한다", () => {
  const allowedNames = ["당신", "소피아 로렌스"];
  const allNames = [caseData.client, ...caseData.suspects].map((p) => p.name);
  const narration = "엔델로프「어차피 다 들킬 거였어.」";
  assert.equal(stripUngroundedDialogue(narration, allowedNames, allNames), narration);
});

// --- 데이터 정합성 검증 (사건 데이터 저작 실수를 잡기 위한 구조 테스트) ---

test("[데이터 정합성] 모든 노드의 parentId는 같은 장소 안에 실존해야 한다", () => {
  for (const location of caseData.locations) {
    const nodeIds = new Set(location.nodes.map((n) => n.id));
    for (const node of location.nodes) {
      if (node.parentId !== null) {
        assert.ok(
          nodeIds.has(node.parentId),
          `${location.id}의 노드 ${node.id}가 존재하지 않는 parentId(${node.parentId})를 참조함`
        );
      }
    }
  }
});

test("[데이터 정합성] 모든 clueId는 clues 목록에 실존해야 한다", () => {
  const clueIds = new Set(caseData.clues.map((c) => c.id));
  for (const location of caseData.locations) {
    for (const node of location.nodes) {
      if (node.clueId) {
        assert.ok(clueIds.has(node.clueId), `${node.id}가 존재하지 않는 clueId(${node.clueId})를 참조함`);
      }
    }
  }
});

test("[데이터 정합성] culpritId는 suspects 목록에 실존하고 정확히 한 명만 진범이어야 한다", () => {
  const culprits = caseData.suspects.filter((s) => s.isCulprit);
  assert.equal(culprits.length, 1);
  assert.equal(culprits[0].id, caseData.culpritId);
});

test("[데이터 정합성] unlocksLocationId가 있는 힌트는 locations 목록에 실존하는 장소를 참조해야 한다 (없어도 되는 필드 — 브라운 남작 힌트처럼 장소 해금 없이 인물만 소개하는 힌트도 있음, issues.md 18)", () => {
  const locationIds = new Set(caseData.locations.map((l) => l.id));
  for (const hint of caseData.hints) {
    if (hint.unlocksLocationId) {
      assert.ok(locationIds.has(hint.unlocksLocationId), `${hint.id}가 존재하지 않는 장소를 해금함`);
    }
  }
});

test("[데이터 정합성] introducesSuspectId가 있는 힌트는 suspects 목록에 실존하는 용의자를 참조해야 한다", () => {
  const suspectIds = new Set(caseData.suspects.map((s) => s.id));
  for (const hint of caseData.hints) {
    if (hint.introducesSuspectId) {
      assert.ok(suspectIds.has(hint.introducesSuspectId), `${hint.id}가 존재하지 않는 용의자를 소개함`);
    }
  }
});

test("[데이터 정합성] 시작 장소가 정확히 하나 존재해야 한다", () => {
  const starts = caseData.locations.filter((l) => l.startLocation);
  assert.equal(starts.length, 1);
});

test("[데이터 정합성] residentId가 있으면 client 또는 suspects 목록에 실존해야 한다 (아직 만나지 않은 인물이 마음대로 등장하는 걸 막는 근거 데이터)", () => {
  const knownIds = new Set([caseData.client.id, ...caseData.suspects.map((s) => s.id)]);
  for (const location of caseData.locations) {
    if (location.residentId) {
      assert.ok(knownIds.has(location.residentId), `${location.id}가 존재하지 않는 residentId(${location.residentId})를 참조함`);
    }
  }
});

// 모든 용의자는 반드시 "발견 가능한 계기"(residentId로 등록된 장소 방문, 또는
// introducesSuspectId를 가진 힌트)가 있어야 한다 — 없으면 buildCastSection이 그 인물을
// 영원히 그라운딩하지 못해 지어내기 방지가 안 되거나(모순 시), 애초에 게임 안에서 플레이어가
// 그 인물의 존재를 알 방법이 없는 채로 방치됨. 브라운 남작이 정확히 이 상태였음 —
// 발견 계기(힌트) 자체가 데이터에 없어서 issues.md 18 버그로 이어짐. 이 테스트는 새 사건을
// 작성할 때 같은 실수(용의자는 만들었지만 발견 계기를 깜빡함)를 실제 플레이 없이 잡아준다.
test("[데이터 정합성] 모든 용의자는 residentId(장소) 또는 introducesSuspectId(힌트) 중 하나로 발견 가능해야 한다 (issues.md 18 — 발견 계기 없는 용의자가 처음부터 알려진 것처럼 등장하던 버그)", () => {
  const discoverableViaLocation = new Set(
    caseData.locations.filter((l) => l.residentId).map((l) => l.residentId)
  );
  const discoverableViaHint = new Set(
    caseData.hints.filter((h) => h.introducesSuspectId).map((h) => h.introducesSuspectId)
  );
  for (const suspect of caseData.suspects) {
    const discoverable = discoverableViaLocation.has(suspect.id) || discoverableViaHint.has(suspect.id);
    assert.ok(
      discoverable,
      `${suspect.name}(${suspect.id})을(를) 발견할 방법(residentId 또는 힌트의 introducesSuspectId)이 데이터에 없음`
    );
  }
});

// caseData.rules는 investigationPromptBuilder.js의 buildBaseRules()를 통해 knownSuspectIds
// 게이팅과 무관하게 매 턴 무조건 프롬프트에 주입된다 — 그래서 rules 문장 안에 특정 용의자
// 이름을 박아넣으면(예: "진범(미스터 왕)이라도...") 그 인물이 아직 소개되기 전인데도
// 모델이 이름만은 알게 되는 leak 채널이 됨. 실제로 이 leak 때문에 모델이 아직 발견되지
// 않은 용의자를 조기에 등장시키면서, 진짜 프로필(role/personality, 게이팅으로 가려짐)이
// 없으니 완전히 지어낸 엉뚱한 정체로 등장시키는 문제가 있었음(issues.md 19). rules 문장은
// 특정 인물을 지목하지 않는 일반적인 문구로만 작성해야 한다.
test("[데이터 정합성] rules 문장에는 특정 용의자의 이름이 직접 포함되면 안 된다 (knownSuspectIds 게이팅과 무관하게 매 턴 항상 주입되어 이름이 새는 채널이 됨, issues.md 19)", () => {
  for (const rule of caseData.rules) {
    for (const suspect of caseData.suspects) {
      assert.ok(
        !rule.includes(suspect.name),
        `rules 문장 "${rule}"에 용의자 이름(${suspect.name})이 직접 포함되어 있음 — 아직 소개되지 않은 인물의 이름이 새어나가는 채널이 됨`
      );
    }
  }
});
