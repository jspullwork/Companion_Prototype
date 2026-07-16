# 안녕, 책방

로컬 LLM(Ollama) 기반 AI 연애 시뮬 스토리 챗 프로토타입. 유저가 자유 텍스트로 행동을 지시하면 AI가 3인칭으로 서술하며 이야기를 이어간다.

**완전히 로컬에서 동작하는 프로그램이라, 플레이하려는 사람 각자 자기 PC에 아래 항목을 직접 설치해야 함.** 서버를 하나 띄워두고 여러 명이 접속하는 구조가 아님.

## 필요한 것 (사전 준비)

- **[Node.js](https://nodejs.org)** 18 이상
- **[Ollama](https://ollama.com)** (Windows/Mac/Linux 지원)
- **디스크 공간**: 모델 하나당 수 GB (아래 모델 받기 단계에서 다운로드됨)
- **하드웨어**: GPU(VRAM 8GB 이상 권장)가 있으면 훨씬 빠름. GPU가 없어도 CPU로 동작은 하지만 응답이 많이 느려짐 — 이 경우 더 가벼운 모델(예: `gemma2:2b`, `llama3.1:8b`)로 바꾸는 걸 권장 (`OLLAMA_MODEL` 환경 변수로 교체)
- **Git** (또는 GitHub에서 ZIP으로 다운로드해도 됨)

## 실행 방법

1. 저장소 받기:
   ```
   git clone <이 저장소 주소>
   cd <저장소 폴더>
   ```
2. Ollama 설치 후 모델 받기 (최초 1회, 용량이 커서 시간이 걸릴 수 있음):
   ```
   ollama pull gemma4:e4b
   ```
3. 의존성 설치:
   ```
   npm install
   ```
4. 서버 실행:
   ```
   npm start
   ```
5. 브라우저에서 `http://localhost:3000` 접속.

**주의**: Ollama는 설치하면 보통 백그라운드에서 자동 실행되지만, 안 되어 있다면 서버 실행 전에 Ollama 앱(또는 `ollama serve`)이 켜져 있는지 먼저 확인할 것. 첫 응답은 모델을 메모리에 올리는 과정 때문에 평소보다 느릴 수 있음.

## 환경 변수 (선택)

- `OLLAMA_MODEL` — 사용할 Ollama 모델 (기본값 `gemma4:e4b`)
- `OLLAMA_URL` — Ollama API 주소 (기본값 `http://localhost:11434`)
- `PORT` — 서버 포트 (기본값 `3000`)
- `DEBUG_RAW=1` — Ollama 원본 응답을 서버 콘솔에 출력
- `FORCE_JSON_MODE=false` — Ollama의 `format:"json"` 강제 옵션 끄기

## 프로젝트 구조

- `server/` — Express 서버, Ollama 연동, 프롬프트 조립, 선물/주사위 판정
- `public/` — 프론트엔드 (바닐라 HTML/JS/CSS)
- `data/scenario.json` — 세계관·룰·로어
- `data/characters/` — 캐릭터 카드
- `data/items.json` — 선물 아이템 카탈로그
- `data/conversation.json`, `memory.json`, `state.json` — 플레이 진행 상태 (git에는 포함 안 됨, 로컬에서 자동 생성)
- `planning.md` — 현재 단계 기획 문서 (히스토리는 `planning_history.md` 참고)

## 알려진 제약

- 로컬 소형 모델 특성상 가끔 JSON 형식 오류나 언어 혼입이 발생할 수 있음 (재시도·폴백 안전장치 있음)
- 캐릭터는 현재 1명(이유나)만 지원
