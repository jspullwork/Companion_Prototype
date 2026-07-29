import { test } from "node:test";
import assert from "node:assert/strict";
import { buildContents, MODEL, generateNarration, rewriteAsDirectSpeech } from "../server/gemini.js";
import { getProvider } from "../server/llm.js";
import * as ollamaProvider from "../server/ollama.js";
import * as geminiProvider from "../server/gemini.js";

function fakeFetchResponse(narration) {
  return {
    ok: true,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ narration: `A「${narration}」`, choices: [] }) }] } }],
    }),
  };
}

function fakeRawGeminiResponse(rawText) {
  return {
    ok: true,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: rawText }] } }],
    }),
  };
}

test("buildContents: 대화 기록의 role을 Gemini 표현(assistant→model)으로 변환한다", () => {
  const history = [
    { role: "user", content: "안녕하세요" },
    { role: "assistant", content: "어서 오세요." },
  ];
  const contents = buildContents(history, "질문 있어요");
  assert.deepEqual(contents, [
    { role: "user", parts: [{ text: "안녕하세요" }] },
    { role: "model", parts: [{ text: "어서 오세요." }] },
    { role: "user", parts: [{ text: "질문 있어요" }] },
  ]);
});

test("buildContents: userMessage가 null이면 유저 턴을 추가하지 않는다", () => {
  const history = [{ role: "assistant", content: "이야기 시작." }];
  const contents = buildContents(history, null);
  assert.equal(contents.length, 1);
  assert.equal(contents[0].role, "model");
});

test("[회귀] buildContents: 대화 기록도 유저 입력도 없으면(첫 턴) 빈 contents를 보내지 않는다", () => {
  // Gemini API는 contents가 최소 1개 있어야 함 — 첫 턴에 빈 배열을 보내면 요청이 실패한다.
  const contents = buildContents([], null);
  assert.equal(contents.length, 1);
  assert.equal(contents[0].role, "user");
});

test("MODEL: 기본값은 gemini-2.5-flash다 (환경변수 미설정 시)", () => {
  assert.equal(MODEL, "gemini-2.5-flash");
});

test("getProvider: 'gemini'를 요청하면 gemini 모듈을 반환한다", () => {
  assert.equal(getProvider("gemini"), geminiProvider);
});

test("getProvider: 'ollama'를 요청하면 ollama 모듈을 반환한다", () => {
  assert.equal(getProvider("ollama"), ollamaProvider);
});

test("[회귀] getProvider: 알 수 없는 값이거나 없으면 ollama로 폴백한다", () => {
  assert.equal(getProvider("unknown"), ollamaProvider);
  assert.equal(getProvider(undefined), ollamaProvider);
});

test("두 프로바이더 모두 동일한 인터페이스(generateNarration/generateNarrationStream/decideEvent/rewriteAsDirectSpeech/MODEL)를 노출한다", () => {
  for (const provider of [ollamaProvider, geminiProvider]) {
    assert.equal(typeof provider.generateNarration, "function");
    assert.equal(typeof provider.generateNarrationStream, "function");
    assert.equal(typeof provider.decideEvent, "function");
    assert.equal(typeof provider.rewriteAsDirectSpeech, "function");
    assert.equal(typeof provider.MODEL, "string");
  }
});

test("generateNarration: options.model을 넘기면 그 모델로 요청 URL을 구성한다 (RPD가 계정/모델별로 달라 유저가 직접 선택 가능해야 함)", async (t) => {
  let calledUrl = null;
  t.mock.method(global, "fetch", async (url) => {
    calledUrl = url;
    return fakeFetchResponse("테스트 대사");
  });
  await generateNarration("system", [], "안녕", { apiKey: "fake-key", model: "gemma-4-26b-a4b-it" });
  assert.ok(calledUrl.includes("gemma-4-26b-a4b-it"));
});

test("[회귀] generateNarration: options.model이 없으면 기본 MODEL로 폴백한다", async (t) => {
  let calledUrl = null;
  t.mock.method(global, "fetch", async (url) => {
    calledUrl = url;
    return fakeFetchResponse("테스트 대사");
  });
  await generateNarration("system", [], "안녕", { apiKey: "fake-key" });
  assert.ok(calledUrl.includes(MODEL));
});

test("[회귀] generateNarration: 재시도를 다 거쳐도 대사가 없으면 마지막에 좁은 보정 호출로 대사 한 줄을 이어붙인다 (issues.md 15-9)", async (t) => {
  const noDialogue = JSON.stringify({ narration: "그는 곤란한 표정으로 머뭇거렸다.", choices: [] });
  let call = 0;
  t.mock.method(global, "fetch", async () => {
    call += 1;
    if (call <= 3) return fakeRawGeminiResponse(noDialogue);
    return fakeRawGeminiResponse(JSON.stringify({ dialogueLine: "엔델로프「그건... 말씀드리기 곤란합니다만.」" }));
  });
  const result = await generateNarration("system", [], "질문", { apiKey: "fake-key" });
  assert.equal(call, 4);
  assert.match(result.narration, /엔델로프「그건... 말씀드리기 곤란합니다만.」/);
});

test("[회귀] rewriteAsDirectSpeech: 서술체 문장을 자연스러운 1인칭 발화로 변환한다 (issues.md 15-10)", async (t) => {
  t.mock.method(global, "fetch", async () =>
    fakeRawGeminiResponse(JSON.stringify({ rewritten: "미스터 왕이 마지막으로 나간 게 정확히 몇 시였나요?" }))
  );
  const result = await rewriteAsDirectSpeech("미스터 왕이 마지막으로 전시장을 나간 시각이 언제인지 묻는다.", {
    apiKey: "fake-key",
  });
  assert.equal(result, "미스터 왕이 마지막으로 나간 게 정확히 몇 시였나요?");
});
