import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeText,
  fixLatinIConfusion,
  fixFullWidthPunctuation,
  fixStrayHtmlTags,
  sanitizeAffinityDelta,
  lacksDialogue,
  endsWithUnfulfilledSpeechPromise,
  tryParse,
  generateNarration,
  rewriteAsDirectSpeech,
} from "../server/ollama.js";

function fakeOllamaResponse(content) {
  return { ok: true, json: async () => ({ message: { content } }) };
}

test("[회귀] fixLatinIConfusion: '이유나' 앞의 라틴 i를 한글 '이'로 교정한다", () => {
  assert.equal(fixLatinIConfusion("i유나가 웃었다"), "이유나가 웃었다");
});

test("fixLatinIConfusion: 정상적인 영문 단어는 건드리지 않는다", () => {
  assert.equal(fixLatinIConfusion("hello world"), "hello world");
});

test("[회귀] fixLatinIConfusion: '미스터 왕' 앞의 라틴 m을 한글 '미'로 교정한다", () => {
  // 실제 발생 사례: "미스터 왕" → "m스터 왕" (탐정 미스터리 시나리오 스모크 테스트 중 관찰)
  assert.equal(fixLatinIConfusion("m스터 왕이 대답했다"), "미스터 왕이 대답했다");
});

test("[회귀] tryParse: 가타카나가 섞인 narration은 오염으로 간주해 null을 반환한다", () => {
  // 실제 발생 사례: "소피아 로렌ス" (스 → ス, 가타카나로 새어나옴)
  const raw = JSON.stringify({ narration: "소피아 로렌ス가 대답했다.", choices: [] });
  assert.equal(tryParse(raw), null);
});

test("[회귀] fixFullWidthPunctuation: 전각 문장부호를 일반 문장부호로 교정한다", () => {
  // 실제 발생 사례: "웃는다。「좋아요" 처럼 대사 마커 앞에 붙어 파싱을 깨뜨림
  assert.equal(fixFullWidthPunctuation("웃는다。「좋아요"), "웃는다.「좋아요");
  assert.equal(fixFullWidthPunctuation("음、그러니까"), "음,그러니까");
});

test("[회귀] fixStrayHtmlTags: <br>/</br> 등을 줄바꿈으로 치환한다", () => {
  assert.equal(fixStrayHtmlTags("첫 줄</br>둘째 줄"), "첫 줄\n둘째 줄");
  assert.equal(fixStrayHtmlTags("첫 줄<br>둘째 줄"), "첫 줄\n둘째 줄");
});

test("normalizeText: 세 가지 교정을 모두 순서대로 적용한다", () => {
  const result = normalizeText("i유나가。「안녕」<br>하고 말했다");
  assert.ok(!result.includes("i유나"));
  assert.ok(!result.includes("。"));
  assert.ok(!result.includes("<br>"));
});

test("[회귀] sanitizeAffinityDelta: -3~+3 범위를 벗어나면 클램프한다", () => {
  // 모델이 지시를 무시하고 큰 값을 줘도 폭주하지 않아야 함
  assert.equal(sanitizeAffinityDelta(10), 3);
  assert.equal(sanitizeAffinityDelta(-10), -3);
  assert.equal(sanitizeAffinityDelta(3), 3);
  assert.equal(sanitizeAffinityDelta(-3), -3);
  assert.equal(sanitizeAffinityDelta(1), 1);
  assert.equal(sanitizeAffinityDelta(-1), -1);
});

test("sanitizeAffinityDelta: 숫자가 아니거나 없으면 0으로 처리한다", () => {
  assert.equal(sanitizeAffinityDelta(undefined), 0);
  assert.equal(sanitizeAffinityDelta(null), 0);
  assert.equal(sanitizeAffinityDelta("abc"), 0);
});

test("[회귀] lacksDialogue: 화자이름「」 마커가 전혀 없으면 true를 반환한다", () => {
  // 실제 발생 사례: "작은 포장지를 꺼내 들었다." 로 대사 없이 끝난 응답
  assert.equal(lacksDialogue("이유나는 작은 포장지를 꺼내 들었다."), true);
});

test("lacksDialogue: 대사가 하나라도 있으면 false를 반환한다", () => {
  assert.equal(lacksDialogue("이유나「안녕하세요.」"), false);
});

test("endsWithUnfulfilledSpeechPromise: '입을 열었다'로 끝나고 실제 대사가 없으면 true", () => {
  assert.equal(endsWithUnfulfilledSpeechPromise("그녀가 조심스럽게 입을 열었다."), true);
});

test("endsWithUnfulfilledSpeechPromise: 실제 대사로 이어지면 false", () => {
  assert.equal(
    endsWithUnfulfilledSpeechPromise("그녀가 입을 열었다.\n이유나「안녕하세요.」"),
    false
  );
});

test("[회귀] endsWithUnfulfilledSpeechPromise: '입을 뗀다'로 끝나고 실제 대사가 없으면 true (탐정 시나리오에서 자유 질문에 답을 미루던 버그)", () => {
  assert.equal(
    endsWithUnfulfilledSpeechPromise("그녀는 시각을 떠올리려 애쓰며 천천히 입을 뗀다."),
    true
  );
});

test("[회귀] endsWithUnfulfilledSpeechPromise: '읊조린다'/'말을 잇는다'/'한숨을 내쉰다'로 끝나도 true (DEBUG_RAW 로그로 확인된 실제 실패 패턴)", () => {
  assert.equal(endsWithUnfulfilledSpeechPromise("그는 경계하는 눈빛으로 낮게 읊조린다."), true);
  assert.equal(endsWithUnfulfilledSpeechPromise("그는 당신에게 다가와 낮은 목소리로 말을 잇는다."), true);
  assert.equal(endsWithUnfulfilledSpeechPromise("그는 침묵을 지키려다 한숨을 내쉰다."), true);
});

test("tryParse: 정상 JSON을 파싱하고 정규화한다", () => {
  const raw = JSON.stringify({
    narration: "이유나「안녕하세요.」",
    memory_worthy: null,
    choices: ["인사한다", "자리에 앉는다"],
    affinity_delta: 1,
  });
  const parsed = tryParse(raw);
  assert.equal(parsed.narration, "이유나「안녕하세요.」");
  assert.deepEqual(parsed.choices, ["인사한다", "자리에 앉는다"]);
  assert.equal(parsed.affinity_delta, 1);
});

test("[회귀] tryParse: npcNames로 넘긴 인물이 화자인 choices 항목은 걸러낸다 (플레이어가 아닌 NPC의 대사가 선택지로 노출되는 버그)", () => {
  const raw = JSON.stringify({
    narration: "이유나「안녕하세요.」",
    choices: ["인사한다", "이유나「저도 반가워요.」", "자리에 앉는다"],
  });
  const parsed = tryParse(raw, ["이유나"]);
  assert.deepEqual(parsed.choices, ["인사한다", "자리에 앉는다"]);
});

test("tryParse: npcNames를 넘기지 않으면 화자 태그가 붙은 choices도 그대로 통과한다 (플레이어 자신의 대사는 문제 없음)", () => {
  const raw = JSON.stringify({
    narration: "이유나「안녕하세요.」",
    choices: ["당신「안녕하세요.」"],
  });
  const parsed = tryParse(raw);
  assert.deepEqual(parsed.choices, ["당신「안녕하세요.」"]);
});

test("tryParse: narration 필드가 없으면 null을 반환한다", () => {
  assert.equal(tryParse(JSON.stringify({ choices: [] })), null);
});

test("tryParse: 깨진 JSON이면 null을 반환한다", () => {
  assert.equal(tryParse("{ narration: 이건 유효한 json이 아님"), null);
});

test("tryParse: 코드펜스로 감싸진 JSON도 추출해서 파싱한다", () => {
  const raw = "```json\n" + JSON.stringify({ narration: "테스트", choices: [] }) + "\n```";
  const parsed = tryParse(raw);
  assert.equal(parsed.narration, "테스트");
});

test("[회귀] generateNarration: 재시도를 다 거쳐도 대사가 없으면 마지막에 좁은 보정 호출로 대사 한 줄을 이어붙인다 (issues.md 15-9 — 원인 추적 대신 결과 보장하는 안전망)", async (t) => {
  const noDialogue = JSON.stringify({ narration: "그는 곤란한 표정으로 머뭇거렸다.", choices: [] });
  let call = 0;
  t.mock.method(global, "fetch", async () => {
    call += 1;
    if (call <= 3) return fakeOllamaResponse(noDialogue);
    return fakeOllamaResponse(JSON.stringify({ dialogueLine: "엔델로프「그건... 말씀드리기 곤란합니다만.」" }));
  });
  const result = await generateNarration("system", [], "질문");
  assert.equal(call, 4);
  assert.match(result.narration, /엔델로프「그건... 말씀드리기 곤란합니다만.」/);
});

test("[회귀] generateNarration: 보정 호출마저 실패하면 원본 narration을 그대로 반환한다 (대사 없다고 장면 전체를 날리지 않음)", async (t) => {
  const noDialogue = JSON.stringify({ narration: "그는 곤란한 표정으로 머뭇거렸다.", choices: [] });
  t.mock.method(global, "fetch", async () => fakeOllamaResponse(noDialogue));
  const result = await generateNarration("system", [], "질문");
  assert.equal(result.narration, "그는 곤란한 표정으로 머뭇거렸다.");
});

test("[회귀] generateNarration: 응답이 재시도를 다 거쳐도 속이 빈 JSON('{}')이면 폴백 문구를 반환한다 (로컬 gemma4:e4b 실제 테스트 중 '{}' 텍스트가 그대로 노출되던 버그, issues.md 17)", async (t) => {
  t.mock.method(global, "fetch", async () => fakeOllamaResponse("{}"));
  const result = await generateNarration("system", [], "질문");
  assert.equal(result.narration, "(잠시 정신이 아득해졌다...) 다시 한번 말해줄래?");
});

test("[회귀] rewriteAsDirectSpeech: 서술체 문장을 자연스러운 1인칭 발화로 변환한다 (issues.md 15-10 — 선택지 문체 강제를 포기하고 클릭 시 변환하는 방식으로 전환)", async (t) => {
  t.mock.method(global, "fetch", async () =>
    fakeOllamaResponse(JSON.stringify({ rewritten: "미스터 왕이 마지막으로 나간 게 정확히 몇 시였나요?" }))
  );
  const result = await rewriteAsDirectSpeech("미스터 왕이 마지막으로 전시장을 나간 시각이 언제인지 묻는다.");
  assert.equal(result, "미스터 왕이 마지막으로 나간 게 정확히 몇 시였나요?");
});

test("[회귀] rewriteAsDirectSpeech: 변환 실패(깨진 JSON 등) 시 null을 반환한다 (호출부가 원본 텍스트를 그대로 쓰도록)", async (t) => {
  t.mock.method(global, "fetch", async () => fakeOllamaResponse("이건 유효한 JSON이 아님"));
  const result = await rewriteAsDirectSpeech("아무 문장");
  assert.equal(result, null);
});
