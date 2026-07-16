$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$MODEL = if ($env:OLLAMA_MODEL) { $env:OLLAMA_MODEL } else { "gemma4:e4b" }

function Test-Command($name) {
    return [bool](Get-Command $name -ErrorAction SilentlyContinue)
}

Write-Host "=== 안녕, 책방 - 자동 설치/실행 ===" -ForegroundColor Cyan

# 1) winget 확인
if (-not (Test-Command "winget")) {
    Write-Host "winget이 없어서 자동 설치를 진행할 수 없어요." -ForegroundColor Red
    Write-Host "Node.js(https://nodejs.org)와 Ollama(https://ollama.com)를 직접 설치한 뒤 이 파일을 다시 실행해주세요."
    Read-Host "엔터를 누르면 종료합니다"
    exit 1
}

# 2) Node.js 확인/설치
$needsRestart = $false
if (-not (Test-Command "node")) {
    Write-Host "Node.js가 없어서 설치를 시작합니다..." -ForegroundColor Yellow
    winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
    $needsRestart = $true
} else {
    Write-Host "Node.js 확인됨: $(node --version)" -ForegroundColor Green
}

# 3) Ollama 확인/설치
if (-not (Test-Command "ollama")) {
    Write-Host "Ollama가 없어서 설치를 시작합니다..." -ForegroundColor Yellow
    winget install -e --id Ollama.Ollama --accept-source-agreements --accept-package-agreements
    $needsRestart = $true
} else {
    Write-Host "Ollama 확인됨" -ForegroundColor Green
}

if ($needsRestart) {
    Write-Host ""
    Write-Host "방금 새로 설치된 프로그램이 있어서, 이 창에서는 바로 인식이 안 될 수 있어요." -ForegroundColor Yellow
    Write-Host "이 창을 닫고 start.bat 파일을 한 번 더 실행해주세요."
    Read-Host "엔터를 누르면 종료합니다"
    exit 0
}

# 4) Ollama 모델 확인/다운로드
Write-Host ""
Write-Host "모델 확인 중: $MODEL"
$modelList = & ollama list 2>$null
if ($LASTEXITCODE -ne 0 -or -not $modelList) {
    Write-Host "Ollama 서비스에 연결할 수 없어요. Ollama 앱이 실행 중인지 확인해주세요 (시스템 트레이 아이콘)." -ForegroundColor Red
    Read-Host "Ollama를 켠 뒤 엔터를 누르면 계속합니다"
    $modelList = & ollama list 2>$null
}
$modelFound = $modelList | Select-String -SimpleMatch $MODEL
if (-not $modelFound) {
    Write-Host "모델을 받는 중입니다 (용량이 커서 시간이 걸릴 수 있어요): $MODEL" -ForegroundColor Yellow
    ollama pull $MODEL
} else {
    Write-Host "모델 이미 준비됨: $MODEL" -ForegroundColor Green
}

# 5) npm install
if (-not (Test-Path (Join-Path $root "node_modules"))) {
    Write-Host ""
    Write-Host "필요한 패키지를 설치합니다 (npm install)..." -ForegroundColor Yellow
    npm install
} else {
    Write-Host "패키지 이미 설치됨" -ForegroundColor Green
}

# 6) 서버 실행 + 브라우저 열기
Write-Host ""
Write-Host "서버를 시작합니다... (이 창을 닫으면 서버도 종료돼요)" -ForegroundColor Cyan

Start-Job -ScriptBlock {
    Start-Sleep -Seconds 3
    Start-Process "http://localhost:3000"
} | Out-Null

npm start
