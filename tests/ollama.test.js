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
} from "../server/ollama.js";

test("[회귀] fixLatinIConfusion: '이유나' 앞의 라틴 i를 한글 '이'로 교정한다", () => {
  assert.equal(fixLatinIConfusion("i유나가 웃었다"), "이유나가 웃었다");
});

test("fixLatinIConfusion: 정상적인 영문 단어는 건드리지 않는다", () => {
  assert.equal(fixLatinIConfusion("hello world"), "hello world");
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

test("[회귀] sanitizeAffinityDelta: -2~+2 범위를 벗어나면 클램프한다", () => {
  // 모델이 지시를 무시하고 큰 값을 줘도 폭주하지 않아야 함
  assert.equal(sanitizeAffinityDelta(10), 2);
  assert.equal(sanitizeAffinityDelta(-10), -2);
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
