// renderNarrationHtml은 실제로 두 번 버그가 난 함수라(닫는 「」 누락, 화자 이름이
// 「 바로 앞에 없는 경우) 회귀 테스트를 가장 두텁게 둔다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { renderNarrationHtml } from "../public/render.js";

test("정상적으로 닫힌 대사를 화자/대사로 분리한다", () => {
  const html = renderNarrationHtml("이유나「안녕하세요.」 그녀가 웃었다.", "ko");
  assert.match(html, /<p class="dialogue-line"><span class="speaker">이유나<\/span> : 안녕하세요\.<\/p>/);
  assert.match(html, /<p class="narration-line">그녀가 웃었다\.<\/p>/);
});

test("[회귀] 대사가 닫는 「」 대신 어중간한 \"로 끝나도 대사로 인식한다", () => {
  // 실제 발생했던 사례: `이유나「...에세이라서요.\"`
  const html = renderNarrationHtml('이유나「제가 좋아하는 책이에요."', "ko");
  assert.match(html, /<span class="speaker">이유나<\/span> : 제가 좋아하는 책이에요\./);
});

test("[회귀] 대사가 아예 닫히지 않고 문자열이 끝나도 대사로 인식한다", () => {
  const html = renderNarrationHtml("이유나「끝까지 못 닫힌 대사", "ko");
  assert.match(html, /<span class="speaker">이유나<\/span> : 끝까지 못 닫힌 대사/);
});

test("[회귀] 화자 이름이 「 바로 앞이 아니라 문장 앞쪽 주어로 나와도 캐릭터를 기본 화자로 인식한다", () => {
  // 실제 발생했던 사례: "잠시 후 이유나가 조용히 입을 열었다.「손님, 죄송하지만...」"
  const html = renderNarrationHtml(
    "잠시 후 이유나가 조용히 입을 열었다.「손님, 죄송하지만 저희는 우산이 없어요.」",
    "ko"
  );
  assert.match(html, /<p class="narration-line">잠시 후 이유나가 조용히 입을 열었다\.<\/p>/);
  assert.match(
    html,
    /<span class="speaker">이유나<\/span> : 손님, 죄송하지만 저희는 우산이 없어요\./
  );
});

test("한 응답에 대사가 여러 번 나와도 각각 분리한다", () => {
  const html = renderNarrationHtml(
    "이유나「첫 번째 대사.」 잠시 정적이 흘렀다. 이유나「두 번째 대사.」",
    "ko"
  );
  const dialogueCount = (html.match(/dialogue-line/g) || []).length;
  assert.equal(dialogueCount, 2);
});

test("대사가 전혀 없으면 전부 narration-line으로만 렌더링된다", () => {
  const html = renderNarrationHtml("비가 계속 내렸다. 아무도 입을 열지 않았다.", "ko");
  assert.ok(!html.includes("dialogue-line"));
  assert.match(html, /<p class="narration-line">/);
});

test("영어 모드에서는 영어 화자 이름(You/Yuna)을 인식한다", () => {
  const html = renderNarrationHtml('Yuna「Welcome in.」 She smiled softly.', "en");
  assert.match(html, /<span class="speaker">Yuna<\/span> : Welcome in\./);
  assert.match(html, /<p class="narration-line">She smiled softly\.<\/p>/);
});

test("HTML 특수문자는 이스케이프된다", () => {
  const html = renderNarrationHtml("이유나「<script>& 이런 것도 돼요?」", "ko");
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes("&amp;"));
});
