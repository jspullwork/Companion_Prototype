import { test } from "node:test";
import assert from "node:assert/strict";
import {
  needsAnswer,
  buildSystemPrompt,
  getSpeakerTags,
  contradictsIdentity,
} from "../server/promptBuilder.js";

const scenario = {
  setting: "테스트 세계관",
  tone: "테스트 톤",
  rules: ["테스트 규칙"],
};
const character = { id: "yuna", name: "이유나", name_en: "Yuna" };

test("needsAnswer: 기본 질문 트리거 키워드를 인식한다", () => {
  assert.equal(needsAnswer("이거 뭐냐고 물어봤어"), true);
  assert.equal(needsAnswer("설명해달라고 부탁한다"), true);
});

test("[회귀] needsAnswer: '추천'/'문의' 같은 흔한 질문 표현을 놓치지 않는다", () => {
  // 실제로 이 두 문장이 needsAnswer=false로 판정되어 답변 강제 지시가 빠졌던 버그가 있었음.
  assert.equal(needsAnswer("혹시 이 근처에서 시간을 보낼 만한 장소를 추천받는다"), true);
  assert.equal(needsAnswer("다른 메뉴가 있는지 이유나에게 다시 문의해 본다"), true);
});

test("needsAnswer: 물음표가 있으면 질문으로 간주한다", () => {
  assert.equal(needsAnswer("오늘 날씨 어때요?"), true);
});

test("needsAnswer: 평범한 행동 지시는 질문으로 간주하지 않는다", () => {
  assert.equal(needsAnswer("창가 자리에 앉는다"), false);
  assert.equal(needsAnswer("책을 펼쳐 읽기 시작한다"), false);
});

test("getSpeakerTags: 언어에 따라 화자 태그가 바뀐다", () => {
  assert.deepEqual(getSpeakerTags(character, "ko"), { player: "당신", characterName: "이유나" });
  assert.deepEqual(getSpeakerTags(character, "en"), { player: "You", characterName: "Yuna" });
});

test("buildSystemPrompt: 유저 발화 재인용 금지 규칙이 항상 포함된다", () => {
  const prompt = buildSystemPrompt(scenario, character, [], { lang: "ko" });
  assert.match(prompt, /다시 반복해서 인용하지 않는다/);
});

test("buildSystemPrompt: 대사 없이 지문으로만 끝내지 말라는 강제 규칙이 항상 포함된다", () => {
  const prompt = buildSystemPrompt(scenario, character, [], { lang: "ko" });
  assert.match(prompt, /대사 없이 행동 묘사로만 끝나는 응답은 실패로 간주된다/);
});

test("[회귀] buildSystemPrompt: 대사 강제 지시가 응답 형식 직전(recency 위치)에도 한 번 더 반복된다 (프롬프트 앞부분에만 있으면 프롬프트가 길어질 때 묻혀서 무시되는 문제가 있었음)", () => {
  const prompt = buildSystemPrompt(scenario, character, [], { lang: "ko" });
  assert.match(prompt, /\[!! 최우선 지시: 반드시 대사로 응답 !!\]/);
  const reminderPos = prompt.indexOf("[!! 최우선 지시: 반드시 대사로 응답 !!]");
  const formatPos = prompt.indexOf("[응답 형식]");
  assert.ok(reminderPos > 0 && formatPos > reminderPos, "대사 강제 지시가 응답 형식 직전에 있어야 함");
});

test("[회귀] buildSystemPrompt: choices는 캐릭터가 아니라 유저의 말/행동이어야 한다는 규칙이 포함된다 (choices에 NPC 대사가 섞여 나오던 버그)", () => {
  const prompt = buildSystemPrompt(scenario, character, [], { lang: "ko" });
  assert.match(prompt, /choices.*이유나이\(가\) 할 말이나 반응을 choices에 적지 마라/);
});

test("[회귀] buildSystemPrompt: 선물 방향(누가 주고 누가 받는지)을 명시한다", () => {
  const giftResult = {
    item: { name: "책갈피" },
    grade: "보통",
    delta: 2,
    prevStage: "어색함",
    nextStage: "어색함",
  };
  const prompt = buildSystemPrompt(scenario, character, [], { lang: "ko", giftResult });
  assert.match(prompt, /물건을 준 사람은 유저이고 받는 사람은 이유나다/);
});

test("buildSystemPrompt: affinity_delta 필드 지시가 포함되고, 감정 반영을 적극적으로 하도록 안내한다", () => {
  const prompt = buildSystemPrompt(scenario, character, [], { lang: "ko" });
  assert.match(prompt, /affinity_delta/);
  assert.match(prompt, /적극적으로 반영한다/);
});

test("buildSystemPrompt: 캐릭터 카드에 없는 설정을 즉흥적으로 지어내지 말라는 규칙이 포함된다", () => {
  const prompt = buildSystemPrompt(scenario, character, [], { lang: "ko" });
  assert.match(prompt, /즉흥적으로 지어내지 않는다/);
  assert.match(prompt, /이름을 밝히기 꺼리는 전개는 만들지 않는다/);
});

test("[회귀] contradictsIdentity: 캐릭터가 자기 이름을 숨기는 내용이면 true를 반환한다", () => {
  // 실제 발생 사례: "이유나는 사적인 경계(성함)에 대해 민감하게 반응하며..."가
  // memory_worthy로 저장되어 캐릭터 카드에 없는 '이름 비공개' 설정이 canon화됨.
  assert.equal(
    contradictsIdentity("이유나는 자신의 이름을 밝히지 않으려 하며 가명을 사용한다."),
    true
  );
  assert.equal(contradictsIdentity("이유나는 성함을 말씀드리기 곤란하다고 답했다."), true);
});

test("contradictsIdentity: 정체성과 무관한 일반적인 사실은 걸러내지 않는다", () => {
  assert.equal(contradictsIdentity("이유나는 비 오는 날 특유의 냄새를 좋아한다."), false);
  assert.equal(contradictsIdentity(null), false);
});
