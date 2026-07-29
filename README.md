# 안녕, 책방

로컬 LLM(Ollama) 기반 AI 연애 시뮬 스토리 챗 프로토타입. 유저가 자유 텍스트로 행동을 지시하면 AI가 3인칭으로 서술하며 이야기를 이어간다.

**완전히 로컬에서 동작하는 프로그램이라, 플레이하려는 사람 각자 자기 PC에 아래 항목을 직접 설치해야 함.** 서버를 하나 띄워두고 여러 명이 접속하는 구조가 아님.

## 필요한 것 (사전 준비)

- **디스크 공간**: 모델 하나당 수 GB (자동으로 다운로드됨)
- **하드웨어**: GPU(VRAM 8GB 이상 권장)가 있으면 훨씬 빠름. GPU가 없어도 CPU로 동작은 하지만 응답이 많이 느려짐 — 이 경우 더 가벼운 모델(예: `gemma2:2b`, `llama3.1:8b`)로 바꾸는 걸 권장 (`OLLAMA_MODEL` 환경 변수로 교체)
- Windows 10/11 (아래 원클릭 스크립트 기준. Mac/Linux는 수동 설치 방법 참고)

## 실행 방법 — Windows 원클릭 (추천)

1. 이 저장소를 다운로드 (GitHub에서 `Code` → `Download ZIP`, 또는 `git clone`)
2. 압축을 풀고 **`start.bat`을 더블클릭**

`start.bat`이 자동으로 해주는 것:
- Node.js, Ollama가 없으면 winget으로 설치 (설치 직후엔 창을 닫고 한 번 더 실행해야 인식됨)
- 모델(`gemma4:e4b`)이 없으면 다운로드
- 패키지 설치(`npm install`)
- 서버 실행 + 브라우저 자동으로 열기

이 창을 닫으면 서버도 함께 꺼진다. 이후엔 `start.bat`만 다시 더블클릭하면 바로 실행됨(이미 설치된 건 건너뜀).

## 실행 방법 — 수동 (Mac/Linux 또는 직접 제어하고 싶은 경우)

1. [Node.js](https://nodejs.org) 18 이상, [Ollama](https://ollama.com) 설치
2. 저장소 받기:
   ```
   git clone <이 저장소 주소>
   cd <저장소 폴더>
   ```
3. 모델 받기 (최초 1회, 용량이 커서 시간이 걸릴 수 있음):
   ```
   ollama pull gemma4:e4b
   ```
4. 의존성 설치:
   ```
   npm install
   ```
5. 서버 실행:
   ```
   npm start
   ```
6. 브라우저에서 `http://localhost:3000` 접속.

**주의**: Ollama는 설치하면 보통 백그라운드에서 자동 실행되지만, 안 되어 있다면 서버 실행 전에 Ollama 앱(또는 `ollama serve`)이 켜져 있는지 먼저 확인할 것. 첫 응답은 모델을 메모리에 올리는 과정 때문에 평소보다 느릴 수 있음.

## 테스트

```
npm test
```

Ollama 서버 없이 실행 가능한 회귀 테스트 모음 (`tests/`). 프롬프트/코드 수정 후 기존에 고친 버그가 재발하지 않았는지 빠르게 확인할 때 사용.

## 환경 변수 (선택)

- `OLLAMA_MODEL` — 사용할 Ollama 모델 (기본값 `gemma4:e4b`)
- `OLLAMA_URL` — Ollama API 주소 (기본값 `http://localhost:11434`)
- `PORT` — 서버 포트 (기본값 `3000`)
- `DEBUG_RAW=1` — LLM 원본 응답을 서버 콘솔에 출력
- `FORCE_JSON_MODE=false` — Ollama의 `format:"json"` 강제 옵션 끄기
- `GEMINI_API_KEY` — Gemini API 키. 타이틀 화면의 "엔진: 로컬/Gemini" 토글로 Gemini를 선택했을 때만 필요 ([Google AI Studio](https://aistudio.google.com/)에서 무료 발급 가능)
- `GEMINI_MODEL` — 서버 기본 Gemini 모델 (기본값 `gemini-2.5-flash`). 타이틀 화면에서 직접 모델을 고르면 그 값이 우선 적용되고, 이 환경변수는 그 선택이 없을 때만 쓰이는 폴백. 무료 일일 요청 한도(RPD)가 계정/모델별로 크게 다를 수 있어([Google AI Studio의 Rate Limits 페이지](https://aistudio.google.com/)에서 확인), 타이틀 화면에서 `Gemini 3.1 Flash Lite`(RPD 500) / `Gemma 4 26B`(RPD 14.4k) / `Gemma 4 31B`(RPD 14.4k) 중 선택 가능

## 프로젝트 구조

- `server/` — Express 서버, Ollama 연동, 프롬프트 조립, 선물/주사위 판정
- `public/` — 프론트엔드 (바닐라 HTML/JS/CSS)
- `data/scenario.json` — 세계관·룰·로어
- `data/characters/` — 캐릭터 카드
- `data/items.json` — 선물 아이템 카탈로그
- `data/conversation.json`, `memory.json`, `state.json` — 플레이 진행 상태 (git에는 포함 안 됨, 로컬에서 자동 생성)
- `planning.md` — 기획 문서 (현재 단계 + 이전 단계 히스토리 + 배포 로드맵 논의 포함)
- `issues.md` — 플레이테스트로 발견한 결함/개선 이력 추적
- `story-detective.md` — 신규 시나리오(탐정 미스터리) 스토리 콘텐츠 초안 (구현 전 설계 문서)
- `tests/` — `npm test`로 실행하는 회귀 테스트

## 알려진 제약

- 로컬 소형 모델 특성상 가끔 JSON 형식 오류나 언어 혼입이 발생할 수 있음 (재시도·폴백 안전장치 있음)
- 캐릭터는 현재 1명(이유나)만 지원
