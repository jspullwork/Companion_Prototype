import { promises as fs } from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, "..", "data");

async function readJson(file, fallback) {
  try {
    const text = await fs.readFile(path.join(DATA_DIR, file), "utf-8");
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

async function writeJson(file, data) {
  await fs.writeFile(
    path.join(DATA_DIR, file),
    JSON.stringify(data, null, 2),
    "utf-8"
  );
}

export async function loadScenario() {
  return readJson("scenario.json", null);
}

export async function loadCharacter(id) {
  return readJson(path.join("characters", `${id}.json`), null);
}

export async function loadItems() {
  return readJson("items.json", []);
}

export async function loadState() {
  return readJson("state.json", { affinity: 0 });
}

export async function saveState(state) {
  await writeJson("state.json", state);
  return state;
}

export async function loadMemory() {
  return readJson("memory.json", []);
}

export async function appendMemory(entry) {
  const memory = await loadMemory();
  const normalized = entry.text.trim();
  const isDuplicate = memory.some((m) => m.text.trim() === normalized);
  if (isDuplicate) return memory;
  memory.push({
    id: memory.length + 1,
    text: entry.text,
    category: entry.category || "기타",
    created_at: new Date().toISOString(),
  });
  await writeJson("memory.json", memory);
  return memory;
}

export async function loadConversation() {
  return readJson("conversation.json", []);
}

export async function appendConversation(turn) {
  const conversation = await loadConversation();
  conversation.push(turn);
  await writeJson("conversation.json", conversation);
  return conversation;
}

export async function resetAll() {
  await writeJson("conversation.json", []);
  await writeJson("memory.json", []);
  await writeJson("state.json", { affinity: 0 });
}

// 탐정 미스터리 시나리오 전용 저장소. planning.md 8-1에서 결정한 "스토리마다 개별
// 구조" 원칙에 따라 연애 시뮬의 conversation/memory/state.json과는 완전히 분리된
// 파일을 사용한다 (같은 서버에서 두 스토리를 동시에 진행해도 상태가 섞이지 않도록).
export async function loadCase(id) {
  return readJson(path.join("cases", `${id}.json`), null);
}

function detectiveStateDefault() {
  return {
    currentLocationId: null,
    unlockedLocationIds: [],
    revealedNodesByLocation: {},
    foundClueIds: [],
    solved: false,
    // 힌트로 소개되기 전까지는 모델이 그 인물의 존재 자체를 모르게 해야 함(issues.md 18) —
    // 그렇지 않으면 아직 등장하지 않은 용의자가 선택지/narration에 불쑥 나타나는 문제가 생김.
    knownSuspectIds: [],
  };
}

export async function loadDetectiveState() {
  return readJson("detective-state.json", detectiveStateDefault());
}

export async function saveDetectiveState(state) {
  await writeJson("detective-state.json", state);
  return state;
}

export async function loadDetectiveConversation() {
  return readJson("detective-conversation.json", []);
}

export async function appendDetectiveConversation(turn) {
  const conversation = await loadDetectiveConversation();
  conversation.push(turn);
  await writeJson("detective-conversation.json", conversation);
  return conversation;
}

export async function resetDetective() {
  await writeJson("detective-conversation.json", []);
  await writeJson("detective-state.json", detectiveStateDefault());
}
