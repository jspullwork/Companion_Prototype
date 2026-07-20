import { test } from "node:test";
import assert from "node:assert/strict";
import { needsAnswer, buildSystemPrompt, getSpeakerTags } from "../server/promptBuilder.js";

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

test("buildSystemPrompt: affinity_delta 필드 지시와 남발 방지 문구가 포함된다", () => {
  const prompt = buildSystemPrompt(scenario, character, [], { lang: "ko" });
  assert.match(prompt, /affinity_delta/);
  assert.match(prompt, /대부분의 응답에서는 반드시 0이다/);
});
