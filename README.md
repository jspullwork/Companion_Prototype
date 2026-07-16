# 안녕, 책방

로컬 LLM(Ollama) 기반 AI 연애 시뮬 스토리 챗 프로토타입. 유저가 자유 텍스트로 행동을 지시하면 AI가 3인칭으로 서술하며 이야기를 이어간다.

## 실행 방법

1. [Ollama](https://ollama.com) 설치 후 모델 받기:
   ```
   ollama pull gemma4:e4b
   ```
2. 의존성 설치:
   ```
   npm install
   ```
3. 서버 실행:
   ```
   npm start
   ```
4. 브라우저에서 `http://localhost:3000` 접속.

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
