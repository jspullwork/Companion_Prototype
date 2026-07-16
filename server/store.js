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
