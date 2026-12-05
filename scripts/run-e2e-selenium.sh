#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

export PATH="$HOME/.local/bin:$PATH"

export NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true
export NEXT_PUBLIC_FIREBASE_API_KEY="demo-budgetly-key"
export NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN="localhost"
export NEXT_PUBLIC_FIREBASE_PROJECT_ID="budgetly-test"
export NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET="budgetly-test.appspot.com"
export NEXT_PUBLIC_FIREBASE_APP_ID="1:000000000000:web:budgetlytest"
export NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL="http://127.0.0.1:9099"
export NEXT_PUBLIC_FIRESTORE_EMULATOR_HOST="127.0.0.1"
export NEXT_PUBLIC_FIRESTORE_EMULATOR_PORT="8080"

PORT="${SELENIUM_APP_PORT:-3099}"
APP_URL="http://127.0.0.1:${PORT}"
export NEXT_DIST_DIR="${NEXT_DIST_DIR:-.next-e2e}"

if [[ "${SKIP_NEXT_BUILD:-0}" != "1" || ! -f "${NEXT_DIST_DIR}/BUILD_ID" ]]; then
  echo "==> 1/5 Building Next.js test bundle (${NEXT_DIST_DIR}) with Emulator environment..."
  rm -rf "${NEXT_DIST_DIR}"
  ./node_modules/.bin/next build --webpack
else
  echo "==> 1/5 Skipping Next.js build (SKIP_NEXT_BUILD=1 & ${NEXT_DIST_DIR}/BUILD_ID exists)"
fi

cleanup() {
  echo "==> Cleaning up background Next.js & Firebase Emulator processes..."
  if [[ -n "${NEXT_PID:-}" ]]; then
    pkill -P "$NEXT_PID" 2>/dev/null || true
    kill "$NEXT_PID" 2>/dev/null || true
  fi
  pkill -f "[n]ext-server" 2>/dev/null || true
  pkill -f "[n]ext start -p ${PORT}" 2>/dev/null || true
  if [[ -n "${EMU_PID:-}" ]]; then
    pkill -P "$EMU_PID" 2>/dev/null || true
    kill "$EMU_PID" 2>/dev/null || true
  fi
  pkill -f "[c]loud-firestore-emulator" 2>/dev/null || true
  pkill -f "[f]irebase emulators" 2>/dev/null || true
}
trap cleanup EXIT

echo "==> Ensuring no stale test servers or emulators are running..."
pkill -f "[n]ext-server" 2>/dev/null || true
pkill -f "[n]ext start -p ${PORT}" 2>/dev/null || true
pkill -f "[c]loud-firestore-emulator" 2>/dev/null || true
pkill -f "[f]irebase emulators" 2>/dev/null || true
command -v fuser >/dev/null 2>&1 && fuser -k "${PORT}/tcp" >/dev/null 2>&1 || true
for _ in $(seq 1 10); do
  if ! ss -tln 2>/dev/null | grep -q ":${PORT} "; then
    break
  fi
  sleep 0.5
done

echo "==> 2/5 Starting Firebase Auth & Firestore Emulators (project=${NEXT_PUBLIC_FIREBASE_PROJECT_ID})..."
pkill -f "[c]loud-firestore-emulator" 2>/dev/null || true
FIREBASE_BIN="$(command -v firebase || echo 'npx firebase')"
JAVA_TOOL_OPTIONS="-Xmx768m" $FIREBASE_BIN emulators:start --only auth,firestore --project "$NEXT_PUBLIC_FIREBASE_PROJECT_ID" > /tmp/budgetly-emulators.log 2>&1 &
EMU_PID=$!

READY=0
for i in $(seq 1 60); do
  if grep -q "All emulators ready!" /tmp/budgetly-emulators.log 2>/dev/null \
     && curl -sSf http://127.0.0.1:9099/ >/dev/null 2>&1 \
     && curl -sSf http://127.0.0.1:8080/ >/dev/null 2>&1; then
    READY=1
    sleep 1
    break
  fi
  sleep 1
done
if [[ "$READY" -ne 1 ]]; then
  echo "ERROR: Firebase Emulators failed to start. Log:"
  cat /tmp/budgetly-emulators.log || true
  exit 1
fi

echo "==> 3/5 Seeding synthetic QA users & financial fixtures..."
node scripts/seed-emulator.mjs

echo "==> 4/5 Starting Next.js test server on ${APP_URL}..."
NODE_OPTIONS="--max-old-space-size=384" ./node_modules/.bin/next start -p "$PORT" -H 127.0.0.1 > /tmp/budgetly-next-e2e.log 2>&1 &
NEXT_PID=$!

NEXT_READY=0
for i in $(seq 1 30); do
  if kill -0 "$NEXT_PID" 2>/dev/null && curl -sSf "${APP_URL}/login" >/dev/null 2>&1; then
    NEXT_READY=1
    break
  fi
  sleep 1
done
if [[ "$NEXT_READY" -ne 1 ]]; then
  echo "ERROR: Next.js failed to start on ${APP_URL}. Log:"
  cat /tmp/budgetly-next-e2e.log || true
  exit 1
fi

echo "==> 5/5 Executing Java Selenium QA Suite..."
mvn -f tests/selenium-java/pom.xml test -Dbase.url="$APP_URL" -Dheadless=true "$@"
