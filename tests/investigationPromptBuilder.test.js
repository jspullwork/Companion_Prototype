import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSystemPrompt, buildFreeDialoguePrompt } from "../server/investigationPromptBuilder.js";
import { judgeAccusation } from "../server/investigation.js";
import caseData from "../data/cases/dawn-watch.json" with { type: "json" };

const hall = caseData.locations.find((l) => l.id === "exhibition-hall");
const wangRestaurant = caseData.locations.find((l) => l.id === "wang-restaurant");

test("buildSystemPrompt: 첫 턴에는 opening_instruction이 포함된다", () => {
  const prompt = buildSystemPrompt(caseData, {
    isFirstTurn: true,
    currentLocation: hall,
    revealedNodeIds: [],
  });
  assert.match(prompt, /소피아 로렌스가 다급하게/);
});

test("buildSystemPrompt: knownSuspectIds에 있는 용의자는 화자 표기 규칙에 포함된다", () => {
  const allSuspectIds = caseData.suspects.map((s) => s.id);
  const prompt = buildSystemPrompt(caseData, {
    currentLocation: hall,
    revealedNodeIds: [],
    knownSuspectIds: allSuspectIds,
  });
  assert.match(prompt, /소피아 로렌스/);
  assert.match(prompt, /미스터 왕/);
  assert.match(prompt, /엔델로프/);
  assert.match(prompt, /브라운 남작/);
});

// 예전엔 caseData.rules 문장 안에 진범 이름이 "진범(미스터 왕)이라도..." 식으로 박혀 있어서
// knownSuspectIds 게이팅과 무관하게 매 턴 이름이 샜음(issues.md 19) — 이 leak 채널은
// rules 문장을 일반화해서 제거함(data/cases/dawn-watch.json). 지금은 castAndSpeakerSections로
// 좁혀서 등장인물 그라운딩/화자 허용 목록만 검사하지만, 별도로 프롬프트 전체에 이름이
// 전혀 없는지도 검사하는 테스트를 아래에 추가해뒀다(issues.md 19 회귀 테스트).
function castAndSpeakerSections(prompt) {
  const castStart = prompt.indexOf("[등장인물");
  const castEnd = prompt.indexOf("[규칙]");
  const speakerLine = prompt.split("\n").find((l) => l.startsWith("[대사 표기]"));
  return prompt.slice(castStart, castEnd) + "\n" + (speakerLine || "");
}

test("[회귀] buildSystemPrompt: 아직 힌트로 소개되지 않은 용의자는 등장인물 그라운딩/화자 목록에 등장하지 않는다 (힌트 없이도 모든 용의자를 처음부터 알고 있어, 아직 소개되지 않은 레드헤링 용의자가 선택지에 불쑥 등장하던 버그, issues.md 18)", () => {
  // knownSuspectIds를 아예 안 넘기면(게임 시작 직후와 동일) 의뢰인만 알려진 상태여야 한다.
  const prompt = buildSystemPrompt(caseData, { currentLocation: hall, revealedNodeIds: [] });
  const section = castAndSpeakerSections(prompt);
  assert.match(section, /소피아 로렌스/);
  assert.ok(!section.includes("미스터 왕"), "아직 소개되지 않은 미스터 왕이 등장인물/화자 목록에 있으면 안 됨");
  assert.ok(!section.includes("엔델로프"), "아직 소개되지 않은 엔델로프가 등장인물/화자 목록에 있으면 안 됨");
  assert.ok(!section.includes("브라운 남작"), "아직 소개되지 않은 브라운 남작이 등장인물/화자 목록에 있으면 안 됨");
});

test("[회귀] buildSystemPrompt: 아직 소개되지 않은 용의자 이름이 프롬프트 전체 어디에도(rules 문장 포함) 등장하지 않는다 (rules 문장에 진범 이름이 박혀 있어 knownSuspectIds 게이팅을 우회해 이름이 새던 문제, issues.md 19)", () => {
  const prompt = buildSystemPrompt(caseData, { currentLocation: hall, revealedNodeIds: [] });
  assert.ok(!prompt.includes("미스터 왕"), "아직 소개되지 않은 미스터 왕이 프롬프트 어디에도 있으면 안 됨(rules 포함)");
  assert.ok(!prompt.includes("엔델로프"), "아직 소개되지 않은 엔델로프가 프롬프트 어디에도 있으면 안 됨(rules 포함)");
  assert.ok(!prompt.includes("브라운 남작"), "아직 소개되지 않은 브라운 남작이 프롬프트 어디에도 있으면 안 됨(rules 포함)");
});

test("[회귀] buildSystemPrompt: knownSuspectIds에 일부만 있으면 그 인물만 등장인물/화자 목록에 등장하고 나머지는 여전히 감춰진다", () => {
  const prompt = buildSystemPrompt(caseData, {
    currentLocation: hall,
    revealedNodeIds: [],
    knownSuspectIds: ["wang"],
  });
  const section = castAndSpeakerSections(prompt);
  assert.match(section, /미스터 왕/);
  assert.ok(!section.includes("엔델로프"));
  assert.ok(!section.includes("브라운 남작"));
});

test("[회귀] buildSystemPrompt: 질문의 핵심 내용과 무관한 의미심장한 대사로 얼버무리지 말라는 규칙과 구체적 예시가 포함된다 (지어내기 금지 규칙이 쌓이면서 모델이 과도하게 조심스러워져 질문을 회피하던 문제, issues.md 16-2)", () => {
  const prompt = buildSystemPrompt(caseData, { currentLocation: hall, revealedNodeIds: [] });
  assert.match(prompt, /\[질문 회피 금지\]/);
  assert.match(prompt, /그날 밤, 안개 속에서 사라진 것은 그림만이 아니었어요/);
});

test("[회귀] buildSystemPrompt: choices는 플레이어(당신)의 말/행동이어야 하고 다른 인물의 대사가 아니라는 규칙이 포함된다 (choices에 NPC 대사가 섞여 나오던 버그)", () => {
  const prompt = buildSystemPrompt(caseData, { currentLocation: hall, revealedNodeIds: [] });
  assert.match(prompt, /choices.*당신\(플레이어\)이 다음에 할 말\/행동이어야 한다/);
});

test("[회귀] buildSystemPrompt: 응답 형식 직전(recency 위치)에 '현재 장소에 있을 수 있는 인물만' 규칙이 다시 강조된다 (대화가 길어지면 위치 제한이 무너지던 문제, issues.md 16)", () => {
  const prompt = buildSystemPrompt(caseData, { currentLocation: hall, revealedNodeIds: [] });
  const reminderPos = prompt.indexOf("[!! 최우선 지시: 등장인물/사건 결말 통제 !!]");
  const formatPos = prompt.indexOf("[응답 형식]");
  assert.ok(reminderPos > 0 && formatPos > reminderPos);
  assert.match(prompt, /이번 응답에 등장하거나 대사를 할 수 있는 인물은 오직 당신, 소피아 로렌스뿐이다/);
});

test("[회귀] buildSystemPrompt: 등장인물 통제 규칙이 금지 인물 이름을 직접 나열하지 않는다 (이름을 나열하면 오히려 그 이름이 recency 위치에서 엉뚱하게 언급되는 부작용이 있었음, issues.md 16-1)", () => {
  const prompt = buildSystemPrompt(caseData, { currentLocation: hall, revealedNodeIds: [] });
  const guardBlock = prompt.slice(
    prompt.indexOf("[!! 최우선 지시: 등장인물/사건 결말 통제 !!]"),
    prompt.indexOf("[응답 형식]")
  );
  assert.ok(!guardBlock.includes("미스터 왕"), "금지 인물 이름(미스터 왕)이 recency 블록에 직접 나열되면 안 됨");
});

test("[회귀] buildSystemPrompt: caseData에 없는 새 인물/장소를 지어내지 말라는 규칙이 포함된다 (필립 로렌스 본인·그의 저택처럼 데이터에 없는 인물/장소가 등장하던 문제)", () => {
  const prompt = buildSystemPrompt(caseData, { currentLocation: hall, revealedNodeIds: [] });
  assert.match(prompt, /목록에 없는 새로운 인물이나 장소.*지어내지 않는다/);
});

test("[회귀] buildSystemPrompt: 정답 판정이 없으면 정식 지목 전까지 자백하지 말라는 규칙이 포함된다 (유저가 몰아붙이기만 해도 진범이 자백하며 사건이 가짜로 완결되던 문제)", () => {
  const prompt = buildSystemPrompt(caseData, { currentLocation: hall, revealedNodeIds: [] });
  assert.match(prompt, /서버가 정답 판정으로 사건을 해결\(solved\)로 확정하기 전까지는 어떤 용의자도.*자백하거나 털어놓지 않는다/);
});

test("[회귀] buildSystemPrompt: 알려진 인물의 role/personality는 항상 주입된다 (그라운딩 없어 정체를 지어내던 버그)", () => {
  const allSuspectIds = caseData.suspects.map((s) => s.id);
  const prompt = buildSystemPrompt(caseData, {
    currentLocation: hall,
    revealedNodeIds: [],
    knownSuspectIds: allSuspectIds,
  });
  for (const person of [caseData.client, ...caseData.suspects]) {
    assert.ok(prompt.includes(person.role), `${person.name}의 role이 프롬프트에 없음`);
  }
});

test("[회귀] buildSystemPrompt: 현재 장소의 resident가 아닌 용의자는 등장 금지 지시가 포함된다 (아직 만나지 않은 용의자가 마음대로 등장하던 버그)", () => {
  const wangRestaurant = caseData.locations.find((l) => l.id === "wang-restaurant");
  const prompt = buildSystemPrompt(caseData, { currentLocation: wangRestaurant, revealedNodeIds: [] });
  assert.match(prompt, /자연스럽게 있을 수 있는 인물은 당신\(플레이어\)과 미스터 왕뿐이다/);
});

test("[회귀] buildSystemPrompt: 확정된 사실이 아닌 자유 질문에도 침묵/대답 미루기 없이 즉석에서 답하라는 규칙이 포함된다 (자유 질문에 '입을 뗀다'로 얼버무리며 끝나던 버그)", () => {
  const prompt = buildSystemPrompt(caseData, { currentLocation: hall, revealedNodeIds: [] });
  assert.match(prompt, /\[자유 질문 응답\]/);
  assert.match(prompt, /행위 자체만 서술하고 응답을 끝내면 미완성이다/);
});

test("[회귀] buildSystemPrompt: 자유 질문 응답 허용이 새 인물 창작에는 적용되지 않는다는 예외 규칙이 포함된다 (caseData에 없는 완전히 새로운 이름의 인물을 지어내던 버그, issues.md 20)", () => {
  const prompt = buildSystemPrompt(caseData, { currentLocation: hall, revealedNodeIds: [] });
  assert.match(prompt, /\[예외 — 새 인물 창작 금지\]/);
  assert.match(prompt, /caseData에 없는 새 이름의 인물을 지어내서 등장시키지 않는다/);
});

test("[회귀] buildSystemPrompt: 인물이 직전 턴에 스스로 언급한 잡담성 디테일을 유저가 더 캐물어도 망설이지 말고 구체화하라는 규칙이 포함된다 (후속 질문에서 '지어내면 안 될까봐' 서술로 도망가던 버그, issues.md 15-5)", () => {
  const prompt = buildSystemPrompt(caseData, { currentLocation: hall, revealedNodeIds: [] });
  assert.match(prompt, /방금 전 턴에서 스스로 언급한 잡담성 디테일/);
  assert.match(prompt, /망설이지 말고 계속 구체화해서 답한다/);
});

test("[회귀] buildSystemPrompt: 대사 강제 지시가 응답 형식 직전(recency 위치)에도 반복된다 (프롬프트 앞부분에만 있으면 용의자 목록/장소 정보 등으로 프롬프트가 길어질 때 묻혀서 무시되는 문제가 실제로 재발했음)", () => {
  const prompt = buildSystemPrompt(caseData, { currentLocation: hall, revealedNodeIds: [] });
  const reminderPos = prompt.indexOf("[!! 최우선 지시: 반드시 대사로 응답 !!]");
  const formatPos = prompt.indexOf("[응답 형식]");
  assert.ok(reminderPos > 0 && formatPos > reminderPos, "대사 강제 지시가 응답 형식 직전에 있어야 함");
});

test("[회귀] buildSystemPrompt: 인물이 의도적으로 대답을 거부/회피하는 상황에도 그 거부 자체를 대사로 표현하라는 규칙이 포함된다 (용의자가 추궁을 피할 때 행동 묘사만으로 침묵하며 끝나던 버그)", () => {
  const prompt = buildSystemPrompt(caseData, { currentLocation: hall, revealedNodeIds: [] });
  assert.match(prompt, /대답을 거부하거나 침묵으로 회피하는 상황이어도 예외가 아니다/);
});

test("buildSystemPrompt: 시작 장소(전시장)에서는 의뢰인만 등장 가능하다는 지시가 포함된다", () => {
  const prompt = buildSystemPrompt(caseData, { currentLocation: hall, revealedNodeIds: [] });
  assert.match(prompt, /자연스럽게 있을 수 있는 인물은 당신\(플레이어\)과 소피아 로렌스뿐이다/);
});

test("buildSystemPrompt: 사건 진실(동기/트릭)은 정답 판정 없이는 프롬프트에 노출되지 않는다", () => {
  const prompt = buildSystemPrompt(caseData, { currentLocation: hall, revealedNodeIds: [] });
  assert.ok(!prompt.includes(caseData.solution.trick));
});

test("buildSystemPrompt: 조사 결과(단서 발견) 블록이 포함되면 해당 단서 내용이 주입된다", () => {
  const node = hall.nodes.find((n) => n.id === "velvet-stand-detail");
  const prompt = buildSystemPrompt(caseData, {
    currentLocation: hall,
    revealedNodeIds: ["display-stand"],
    examineResult: node,
  });
  assert.match(prompt, /기름 얼룩/);
});

test("buildSystemPrompt: 조사 실패(막다른 길) 블록은 새 단서를 지어내지 말라고 지시한다", () => {
  const prompt = buildSystemPrompt(caseData, {
    currentLocation: hall,
    revealedNodeIds: [],
    examineFailed: true,
  });
  assert.match(prompt, /존재하지 않는 단서나 정보를 지어내지 않는다/);
});

test("[회귀] buildSystemPrompt: 정답 판정(해결)이면 동기와 트릭이 정확히 주입된다", () => {
  const judgeResult = judgeAccusation(
    "범인은 미스터 왕입니다",
    caseData.suspects,
    ["clue1", "clue2", "clue3", "clue4"],
    caseData.clues.length,
    caseData.clueThreshold
  );
  const prompt = buildSystemPrompt(caseData, { currentLocation: hall, accusationResult: judgeResult });
  assert.match(prompt, /사건이 해결된다/);
  assert.ok(prompt.includes(caseData.solution.motive));
  assert.ok(prompt.includes(caseData.solution.trick));
});

test("buildSystemPrompt: 정답 판정(증거 부족)이면 자백 거부 지시가 포함된다", () => {
  const judgeResult = judgeAccusation(
    "범인은 미스터 왕입니다",
    caseData.suspects,
    ["clue1"],
    caseData.clues.length,
    caseData.clueThreshold
  );
  const prompt = buildSystemPrompt(caseData, { currentLocation: hall, accusationResult: judgeResult });
  assert.match(prompt, /무슨 근거로 저를 범인이라 하시는 거죠/);
});

test("buildSystemPrompt: 정답 판정(오답)이면 해당 인물의 알리바이가 주입된다", () => {
  const judgeResult = judgeAccusation(
    "범인은 엔델로프입니다",
    caseData.suspects,
    [],
    caseData.clues.length,
    caseData.clueThreshold
  );
  const prompt = buildSystemPrompt(caseData, { currentLocation: hall, accusationResult: judgeResult });
  const endelope = caseData.suspects.find((s) => s.id === "endelope");
  assert.ok(prompt.includes(endelope.alibi));
});

test("buildSystemPrompt: 힌트 블록에는 giverId 대신 실제 인물 이름이 표시된다", () => {
  const hint = caseData.hints.find((h) => h.id === "hint_wang_location");
  const prompt = buildSystemPrompt(caseData, { currentLocation: hall, hintResult: hint });
  assert.match(prompt, /소피아 로렌스/);
  assert.ok(!prompt.includes("'sophia'가"));
});

// --- buildFreeDialoguePrompt (issues.md 19/20, planning.md 8-11) ---
// 자유 질문 턴 전용의 훨씬 좁은 프롬프트 — 현재 장소의 화자 1명만 그라운딩하고
// 그 외 인물의 정체/다른 장소/정답 판정 규칙 등은 아예 포함하지 않는다.

test("buildFreeDialoguePrompt: 현재 장소의 화자(resident) role/personality가 포함된다", () => {
  const prompt = buildFreeDialoguePrompt(caseData, { currentLocation: hall, knownSuspectIds: [] });
  assert.match(prompt, /소피아 로렌스/);
  assert.ok(prompt.includes(caseData.client.role));
});

test("[회귀] buildFreeDialoguePrompt: 화자가 의뢰인(용의자가 아님)이면 '자백하지 않는다' 규칙이 포함되지 않는다 (용의자 전용 규칙이 협조적인 의뢰인에게도 적용되어, 모델이 의뢰인을 뭔가 숨기는 인물처럼 취급해 질문과 무관한 의미심장한 대사를 지어내던 문제, issues.md 22 — Gemini 3.1 Flash Lite로 실제 재현)", () => {
  const prompt = buildFreeDialoguePrompt(caseData, { currentLocation: hall, knownSuspectIds: [] });
  assert.ok(
    !prompt.includes("사건의 동기·트릭을 스스로 자백하지 않는다"),
    "의뢰인(소피아)은 용의자가 아니므로 자백 관련 규칙이 적용되면 안 됨"
  );
});

test("buildFreeDialoguePrompt: 화자가 용의자면 '자백하지 않는다' 규칙이 포함된다", () => {
  const prompt = buildFreeDialoguePrompt(caseData, {
    currentLocation: wangRestaurant,
    knownSuspectIds: ["wang"],
  });
  assert.match(prompt, /사건의 동기·트릭을 스스로 자백하지 않는다/);
});

test("[회귀] buildFreeDialoguePrompt: knownSuspectIds에 있어도 현재 화자가 아닌 인물의 role/personality는 포함되지 않는다 (전체 캐스트를 다 아는 무거운 프롬프트 대신, 지금 장면의 화자 1명만 아는 좁은 프롬프트로 분리, planning.md 8-11)", () => {
  const prompt = buildFreeDialoguePrompt(caseData, {
    currentLocation: wangRestaurant,
    knownSuspectIds: ["wang", "endelope"],
  });
  const wang = caseData.suspects.find((s) => s.id === "wang");
  const endelope = caseData.suspects.find((s) => s.id === "endelope");
  assert.ok(prompt.includes(wang.role), "현재 화자(미스터 왕)의 role은 포함되어야 함");
  assert.ok(!prompt.includes(endelope.role), "현재 화자가 아닌 엔델로프의 role은 포함되면 안 됨");
  assert.match(prompt, /엔델로프/, "이미 알려진 인물이니 이름 정도는 참고로 언급될 수 있음");
});

test("[회귀] buildFreeDialoguePrompt: 아직 알려지지 않은 인물은 이름조차 등장하지 않는다", () => {
  const prompt = buildFreeDialoguePrompt(caseData, { currentLocation: hall, knownSuspectIds: [] });
  assert.ok(!prompt.includes("미스터 왕"));
  assert.ok(!prompt.includes("엔델로프"));
  assert.ok(!prompt.includes("브라운 남작"));
});

test("[회귀] buildFreeDialoguePrompt: 새 인물 창작 금지, 질문 회피 금지 규칙이 포함된다 (issues.md 19, 20, 16-2)", () => {
  const prompt = buildFreeDialoguePrompt(caseData, { currentLocation: hall, knownSuspectIds: [] });
  assert.match(prompt, /없는 인물을 만들어 소개하지 않는다/);
  assert.match(prompt, /애매하고 의미심장한 말로 분위기만 잡으며 답을 피하지 않는다/);
});

test("[회귀] buildFreeDialoguePrompt: 질문 회피 금지 규칙에 구체적 예시(틀린 예/맞는 예)와 '질문으로 되받아치기 금지'가 포함된다 (추상적 설명만으로는 부족하다는 15-8의 교훈이 이 좁은 프롬프트에는 누락돼 있었음 — Gemini 3.1 Flash Lite로 재현 확인, issues.md 22-1)", () => {
  const prompt = buildFreeDialoguePrompt(caseData, { currentLocation: hall, knownSuspectIds: [] });
  assert.match(prompt, /\[틀린 예\]/);
  assert.match(prompt, /\[맞는 예\]/);
  assert.match(prompt, /질문에 질문으로 되받아치거나/);
});

test("[회귀] buildFreeDialoguePrompt: 새 인물뿐 아니라 caseData에 없는 새로운 사물/장소/사건 요소 전반을 지어내지 말라는 규칙과 '의심되는 사람' 질문 전용 지침이 포함된다 ('의심되는 사람이 있나요?' 질문에 사건과 무관한 '배에 실린 화물' 같은 설정을 통째로 지어내던 문제, Gemini 3.1 Flash Lite로 재현, issues.md 22-1)", () => {
  const prompt = buildFreeDialoguePrompt(caseData, { currentLocation: hall, knownSuspectIds: [] });
  assert.match(prompt, /새 인물뿐 아니라 caseData에 없는 새로운 사물·장소·사건 요소 전반에 적용된다/);
  assert.match(prompt, /"의심되는 사람이 있나요\?" 같은 질문에는 이미 알려진 인물 안에서만 답하거나/);
});

test("[회귀] buildFreeDialoguePrompt: 유저 입력이 질문이 아니라 시도한 행동/요청일 수도 있다는 규칙이 포함된다 (아직 해금 안 된 곳으로 이동을 시도하는 등 질문 형태가 아닌 입력에서 응답 생성이 통째로 실패하던 문제, 로컬 자체 검증 중 발견, planning.md 8-11)", () => {
  const prompt = buildFreeDialoguePrompt(caseData, { currentLocation: hall, knownSuspectIds: [] });
  assert.match(prompt, /질문이 아니라 시도한 행동\/요청일 수도 있다/);
});

test("buildFreeDialoguePrompt: 응답 형식(narration/choices JSON) 섹션이 포함된다", () => {
  const prompt = buildFreeDialoguePrompt(caseData, { currentLocation: hall, knownSuspectIds: [] });
  assert.match(prompt, /\[응답 형식\]/);
  assert.match(prompt, /"choices"/);
});

test("buildFreeDialoguePrompt: 현재 장소에 resident가 없으면(설계상 항상 있지만 방어적으로) 플레이어 혼자인 상황으로 처리한다", () => {
  const noResidentLocation = { ...hall, residentId: undefined };
  const prompt = buildFreeDialoguePrompt(caseData, { currentLocation: noResidentLocation, knownSuspectIds: [] });
  assert.match(prompt, /아무도 없다/);
});
