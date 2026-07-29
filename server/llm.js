// LLM 프로바이더 디스패처. 클라이언트가 보낸 provider 선택값("ollama"|"gemini")에 따라
// 두 모듈 중 하나를 골라준다. server/index.js는 이 함수를 통해서만 LLM을 호출해야 한다
// (planning.md 9번 참고) — 새 프로바이더가 추가되어도 index.js를 건드릴 필요가 없도록.
import * as ollamaProvider from "./ollama.js";
import * as geminiProvider from "./gemini.js";

const PROVIDERS = {
  ollama: ollamaProvider,
  gemini: geminiProvider,
};

export function getProvider(name) {
  return PROVIDERS[name] || PROVIDERS.ollama;
}
