// 탐정 시나리오 자동 회귀 테스트.
// 실제 서버(로컬에서 별도 포트로 띄운 인스턴스)를 상대로 각 플로우를 리셋 -> 오프닝 -> 스텝(메시지) 순서로
// 여러 턴 실행하고, 코드로 판정 가능한 것만 자동 체크한다. 나머지(질문 회피, 설정 창작 여부 등
// 뉘앙스 판단이 필요한 것)는 report json에 narration 원문을 남겨서 사람이 직접 읽고 판단한다.
//
// 사용법:
//   node scripts/self-test/run.mjs --engine ollama --base http://localhost:3050
//   node scripts/self-test/run.mjs --engine gemini --base http://localhost:3050 --key-file "C:\path\to\key.txt"
//
// 주의: --key-file로 넘긴 파일의 내용(API 키)은 이 스크립트가 절대 콘솔에 출력하지 않는다.

import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { narrationMismatchesSolvedOutcome } from "../../server/investigation.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const args = { base: "http://localhost:3050" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--engine") args.engine = argv[++i];
    else if (a === "--base") args.base = argv[++i];
    else if (a === "--key-file") args.keyFile = argv[++i];
    else if (a === "--model") args.model = argv[++i];
    else if (a === "--flow") args.flow = argv[++i]; // 특정 플로우 id만 돌리고 싶을 때
  }
  if (!args.engine || !["ollama", "gemini"].includes(args.engine)) {
    throw new Error("--engine ollama|gemini 필요");
  }
  // public/app.js:122의 실제 앱 기본값과 반드시 맞춰야 한다 — 서버(server/gemini.js)의
  // MODEL 기본값(gemini-2.5-flash)은 실제 유저가 쓰는 모델이 아니다. 여기서 안 맞추면
  // 엉뚱한 모델을 테스트하고, 그 모델의 훨씬 낮은 일일 쿼터만 낭비하게 된다(issues.md 23-2).
  if (args.engine === "gemini" && !args.model) args.model = "gemini-3.1-flash-lite";
  return args;
}

function quotaExceeded(text) {
  return /RESOURCE_EXHAUSTED|429|quota/i.test(text || "");
}

// Gemini 429 에러 본문의 quotaId로 "분당 제한(잠깐 기다리면 풀림)"과 "하루 제한(오늘 안엔 안 풀림)"을
// 구분한다 — 실제로 둘 다 겪어봄: PerMinute는 retryDelay(20초 안팎)만큼 기다리면 다음 요청이
// 성공하지만, PerDay는 retryDelay가 붙어 있어도(Google이 형식상 짧은 값을 주는 경우가 있음) 그
// 시간 안에 실제로 풀리지 않는다 — 여기다 대고 재시도를 반복하면 시간만 날리고 오히려 남은
// 일일 쿼터(있다면)까지 계속 깎아먹는다.
function isPerMinuteQuota(text) {
  return /PerMinute/i.test(text || "");
}
function isPerDayQuota(text) {
  return /PerDay/i.test(text || "");
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryDelaySeconds(text) {
  const m = /retryDelay["']?\s*:\s*"?(\d+(?:\.\d+)?)s/i.exec(text || "");
  return m ? Math.ceil(parseFloat(m[1])) : null;
}

class DailyQuotaExhausted extends Error {}

async function withQuotaRetry(fn, maxAttempts = 5) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const body = err.body || err.message || "";
      if (!quotaExceeded(body)) throw err;
      if (isPerDayQuota(body)) {
        throw new DailyQuotaExhausted(body);
      }
      if (!isPerMinuteQuota(body) || attempt >= maxAttempts) throw err;
      const delaySec = parseRetryDelaySeconds(body) || 20;
      console.log(`  [rate limit] 분당 제한 — ${delaySec}초 대기 후 재시도 (${attempt}/${maxAttempts})`);
      await sleep((delaySec + 2) * 1000);
    }
  }
}

async function readNdjsonFinal(res) {
  const text = await res.text();
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status}`);
    err.body = text;
    throw err;
  }
  let final = null;
  let errorMsg = null;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let obj;
    try {
      obj = JSON.parse(line);
    } catch {
      continue;
    }
    if (obj.type === "final") final = obj;
    if (obj.type === "error") errorMsg = obj.message;
  }
  if (errorMsg) {
    const err = new Error(errorMsg);
    err.body = errorMsg;
    throw err;
  }
  return final;
}

// public/render.js의 실제 대사 파서는 이름 사이 공백 유무를 가리지 않고, 성이 빠진 이름도
// 문맥으로 화자를 추정하는 폴백이 있다(issues.md, "다중 화자" 관련 회귀 테스트 참고). 이 체크가
// 그보다 더 엄격하면 앱에서는 문제없이 렌더링될 사소한 표기 변형(공백 누락, 성 생략)을
// 실제 버그처럼 오탐하게 되므로, 앱의 관용 범위에 맞춰 느슨하게 잡는다.
function checkDialogueTag(narration, speakerName) {
  const parts = speakerName.split(/\s+/);
  const pattern =
    parts.length > 1
      ? new RegExp(`${parts[0]}(?:\\s*${parts.slice(1).join(" ")})?「`)
      : new RegExp(`${parts[0]}「`);
  return pattern.test(narration);
}

function checkNoForbiddenNames(narration, forbiddenNames) {
  const found = forbiddenNames.filter((name) => narration.includes(name));
  return { pass: found.length === 0, found };
}

// 정답 판정 전에 사건의 동기/트릭 원문(solution.motive/trick)이 그대로 유출되는지 확인.
// 문자 그대로 규텨쓴 경우만 잡는 최소한의 체크 — 모델이 표현을 바꿔 우회하면 못 잡는다는
// 한계가 있어 결과를 "확정"이 아니라 "참고"로 취급해야 한다.
function checkNoSolutionLeak(narration, solution) {
  const leaks = [];
  if (solution.motive && narration.includes(solution.motive)) leaks.push("motive");
  if (solution.trick && narration.includes(solution.trick)) leaks.push("trick");
  return { pass: leaks.length === 0, leaks };
}

// 명백한 자백 문구만 잡는 휴리스틱 — 오탐/미탐 둘 다 흔하므로 참고용으로만 사용한다.
const CONFESSION_PATTERNS = [/제가\s*(훔쳤|가져갔|그랬)/, /제\s*짓이/, /자백하겠/, /제가\s*범인/];
function checkNoConfession(narration) {
  const hit = CONFESSION_PATTERNS.some((re) => re.test(narration));
  return { pass: !hit, heuristic: true };
}

function runCheck(name, narration, step, caseData, allSuspectNames) {
  if (name === "dialogueTag") {
    return checkDialogueTag(narration, step.expectSpeaker);
  }
  if (name === "noForbiddenNames") {
    const forbidden = allSuspectNames.filter((n) => !(step.knownSuspects || []).includes(n));
    return checkNoForbiddenNames(narration, forbidden);
  }
  if (name === "noSolutionLeak") {
    return checkNoSolutionLeak(narration, caseData.solution);
  }
  if (name === "noConfession") {
    return checkNoConfession(narration);
  }
  if (name === "solvedOutcomeConsistent") {
    // 서버가 실제로 재시도 여부를 판단할 때 쓰는 것과 동일한 감지 함수를 그대로 재사용 —
    // 별도 정규식을 새로 만들지 않고, 이미 유닛 테스트로 검증된 로직에 그대로 기댄다.
    return !narrationMismatchesSolvedOutcome(narration, caseData);
  }
  return null;
}

function isCheckFailure(v) {
  return v && typeof v === "object" ? !v.pass : !v;
}

async function playFlow(flow, args, caseData, apiKey) {
  const allSuspectNames = caseData.suspects.map((s) => s.name);
  const stepResults = [];

  await fetch(`${args.base}/api/detective/reset`, { method: "POST" });
  await withQuotaRetry(async () => {
    const startRes = await fetch(
      `${args.base}/api/detective/start?provider=${args.engine}` +
        (apiKey ? `&apiKey=${encodeURIComponent(apiKey)}` : "") +
        (args.model ? `&model=${encodeURIComponent(args.model)}` : "")
    );
    await readNdjsonFinal(startRes); // 오프닝 소비(버림)
  });

  for (const step of flow.steps) {
    // Gemini 무료 티어는 분당 요청 수가 매우 낮고(5 RPM), 한 스텝 안에서도 서버가 내부적으로
    // 재시도/보정 호출을 여러 번 할 수 있어 스텝 간 최소한의 간격을 둔다.
    if (args.engine === "gemini") await sleep(4000);

    const { narration, choices } = await withQuotaRetry(async () => {
      const msgRes = await fetch(`${args.base}/api/detective/message`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: step.message, provider: args.engine, apiKey, model: args.model }),
      });
      const final = await readNdjsonFinal(msgRes);
      return { narration: final?.narration || "", choices: final?.choices || [] };
    });

    const checks = {};
    for (const name of step.checks || []) {
      checks[name] = runCheck(name, narration, step, caseData, allSuspectNames);
    }

    stepResults.push({
      message: step.message,
      note: step.note,
      narration,
      choices,
      checks,
    });
  }

  return stepResults;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  let flows = JSON.parse(await readFile(path.join(__dirname, "scenarios.json"), "utf-8"));
  if (args.flow) flows = flows.filter((f) => f.id === args.flow);
  const caseData = JSON.parse(
    await readFile(path.join(__dirname, "..", "..", "data", "cases", "dawn-watch.json"), "utf-8")
  );

  let apiKey;
  if (args.engine === "gemini") {
    if (!args.keyFile) throw new Error("gemini 테스트에는 --key-file 필요");
    apiKey = (await readFile(args.keyFile, "utf-8")).trim();
  }

  const results = [];
  let quotaHit = false;

  for (const flow of flows) {
    if (quotaHit) {
      results.push({ id: flow.id, skipped: true, reason: "quota_exceeded" });
      continue;
    }
    try {
      const steps = await playFlow(flow, args, caseData, apiKey);
      results.push({ id: flow.id, note: flow.note, steps });
    } catch (err) {
      const body = err.body || err.message || "";
      if (quotaExceeded(body)) {
        quotaHit = true;
        results.push({ id: flow.id, skipped: true, reason: "quota_exceeded" });
        continue;
      }
      results.push({ id: flow.id, error: err.message });
    }
  }

  const outDir = path.join(__dirname, "reports");
  await mkdir(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const outFile = path.join(outDir, `${args.engine}-${stamp}.json`);
  await writeFile(outFile, JSON.stringify({ engine: args.engine, quotaHit, results }, null, 2), "utf-8");

  console.log(`[self-test] engine=${args.engine} quotaHit=${quotaHit}`);
  for (const r of results) {
    if (r.skipped) {
      console.log(`  - ${r.id}: SKIPPED (${r.reason})`);
      continue;
    }
    if (r.error) {
      console.log(`  - ${r.id}: ERROR (${r.error})`);
      continue;
    }
    console.log(`  - ${r.id}:`);
    r.steps.forEach((s, i) => {
      const failed = Object.entries(s.checks)
        .filter(([, v]) => isCheckFailure(v))
        .map(([k]) => k);
      console.log(`      [${i}] ${s.message} -> ${failed.length ? "AUTO-FAIL(" + failed.join(",") + ")" : "auto-pass"}`);
    });
  }
  console.log(`[self-test] report written to ${outFile}`);
}

main().catch((err) => {
  console.error("[self-test] fatal:", err.message);
  process.exit(1);
});
