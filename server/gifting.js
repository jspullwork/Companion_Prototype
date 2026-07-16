// 선물 + 주사위 판정 시스템.
// LLM에게 판정과 서술을 동시에 맡기면 신뢰도가 떨어진다는 걸(decideEvent) 이미 확인했으므로,
// 주사위 굴림과 친밀도 계산은 이 모듈이 직접 담당하고, 그 결과만 "이미 정해진 사실"로
// narration 프롬프트에 주입한다.

export const RELATIONSHIP_STAGES = [
  { key: "어색함", min: 0, max: 19 },
  { key: "친구", min: 20, max: 49 },
  { key: "썸", min: 50, max: 79 },
  { key: "연인", min: 80, max: 100 },
];

export function getStage(affinity) {
  const stage = RELATIONSHIP_STAGES.find((s) => affinity >= s.min && affinity <= s.max);
  return stage ? stage.key : RELATIONSHIP_STAGES[RELATIONSHIP_STAGES.length - 1].key;
}

// 선물 의도로 볼 만한 표현 + 아이템 이름이 유저 메시지에 함께 있을 때만 선물로 인식한다.
// 아이템 이름만 언급된 경우(예: "그 시집 재밌어요?")는 선물로 오인하지 않기 위함.
// 한국어/영어 두 언어 표현을 모두 인식한다 (언어 토글 기능).
const GIFT_INTENT_RE =
  /(선물|드릴게|드릴께|줄게|드려요|건네|선사|받아요|받으세요|드리고 싶|\bgift\b|\bpresent\b|\bgive\b|\bhand(s|ed)? (her|over)\b)/i;

export function detectGift(userMessage, items) {
  if (typeof userMessage !== "string" || !GIFT_INTENT_RE.test(userMessage)) return null;
  return (
    items.find(
      (item) =>
        userMessage.includes(item.name) ||
        (item.name_en && userMessage.toLowerCase().includes(item.name_en.toLowerCase()))
    ) || null
  );
}

const DICE_GRADES = [
  { max: 1, grade: "대실패", multiplier: -0.5 },
  { max: 5, grade: "실패", multiplier: 0.5 },
  { max: 14, grade: "보통", multiplier: 1 },
  { max: 19, grade: "성공", multiplier: 1.5 },
  { max: 20, grade: "대성공", multiplier: 2 },
];

function rollDice() {
  const roll = 1 + Math.floor(Math.random() * 20);
  const { grade, multiplier } = DICE_GRADES.find((g) => roll <= g.max);
  return { roll, grade, multiplier };
}

// state를 직접 수정하지 않고 다음 값을 반환 — 호출부에서 저장 여부를 결정한다.
export function applyGift(item, state) {
  const { roll, grade, multiplier } = rollDice();
  const delta = Math.round(item.base_affinity * multiplier);
  const prevAffinity = state.affinity || 0;
  const nextAffinity = Math.max(0, Math.min(100, prevAffinity + delta));

  return {
    item,
    roll,
    grade,
    delta,
    prevAffinity,
    nextAffinity,
    prevStage: getStage(prevAffinity),
    nextStage: getStage(nextAffinity),
  };
}
