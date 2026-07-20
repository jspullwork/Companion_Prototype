import { test } from "node:test";
import assert from "node:assert/strict";
import { getStage, detectGift, applyGift } from "../server/gifting.js";

const items = [
  { id: "bookmark", name: "책갈피", name_en: "a bookmark", base_affinity: 4 },
  { id: "music-box", name: "오르골", name_en: "a music box", base_affinity: 9 },
];

test("getStage: 관계 단계 경계값이 올바르게 매핑된다", () => {
  assert.equal(getStage(0), "어색함");
  assert.equal(getStage(19), "어색함");
  assert.equal(getStage(20), "친구");
  assert.equal(getStage(49), "친구");
  assert.equal(getStage(50), "썸");
  assert.equal(getStage(79), "썸");
  assert.equal(getStage(80), "연인");
  assert.equal(getStage(100), "연인");
});

test("detectGift: 선물 의도 표현 + 아이템 이름이 함께 있어야 매칭된다", () => {
  const item = detectGift("책갈피을(를) 선물할게요", items);
  assert.equal(item?.id, "bookmark");
});

test("detectGift: 아이템 이름만 있고 선물 의도 표현이 없으면 매칭하지 않는다", () => {
  // "그 책갈피 예쁘네요" 같은 문장을 선물로 오인하면 안 됨
  assert.equal(detectGift("그 책갈피 예쁘네요", items), null);
});

test("detectGift: 영어 아이템명도 대소문자 무관하게 매칭한다", () => {
  const item = detectGift("I'd like to give you A BOOKMARK.", items);
  assert.equal(item?.id, "bookmark");
});

test("detectGift: 목록에 없는 아이템은 매칭하지 않는다", () => {
  assert.equal(detectGift("초콜릿을 선물할게요", items), null);
});

test("applyGift: 주사위 1(대실패)이면 배율 -0.5가 적용된다", (t) => {
  t.mock.method(Math, "random", () => 0); // roll = 1
  const result = applyGift(items[0], { affinity: 10 }); // base_affinity 4
  assert.equal(result.roll, 1);
  assert.equal(result.grade, "대실패");
  assert.equal(result.delta, -2); // round(4 * -0.5)
  assert.equal(result.nextAffinity, 8);
});

test("applyGift: 주사위 20(대성공)이면 배율 2가 적용된다", (t) => {
  t.mock.method(Math, "random", () => 0.95); // roll = 20
  const result = applyGift(items[1], { affinity: 10 }); // base_affinity 9
  assert.equal(result.roll, 20);
  assert.equal(result.grade, "대성공");
  assert.equal(result.delta, 18); // round(9 * 2)
  assert.equal(result.nextAffinity, 28);
});

test("applyGift: 친밀도는 0 미만으로 내려가지 않는다", (t) => {
  t.mock.method(Math, "random", () => 0); // roll = 1, 대실패
  const result = applyGift(items[1], { affinity: 2 }); // delta = round(9*-0.5) = -5
  assert.equal(result.nextAffinity, 0);
});

test("applyGift: 친밀도는 100을 초과하지 않는다", (t) => {
  t.mock.method(Math, "random", () => 0.95); // roll = 20, 대성공
  const result = applyGift(items[1], { affinity: 95 }); // delta = +18
  assert.equal(result.nextAffinity, 100);
});

test("applyGift: 관계 단계 전환(prevStage/nextStage)이 함께 계산된다", (t) => {
  t.mock.method(Math, "random", () => 0.95); // roll = 20, 대성공
  const result = applyGift(items[1], { affinity: 18 }); // 18 + 18 = 36
  assert.equal(result.prevStage, "어색함");
  assert.equal(result.nextStage, "친구");
});
