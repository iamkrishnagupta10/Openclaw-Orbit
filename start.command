#!/bin/bash
set -e
cd "$(dirname "$0")"

# ═══════════════════════════════════════════════════
#   OpenClaw Orbit — Start Script
#   By Krishna Gupta · Misty Interactive Studios Inc
# ═══════════════════════════════════════════════════

fail_flag=0

for arg in "$@"; do
  case "$arg" in
    --help|-h) echo "Usage: ./start.command [--with-voice]"; exit 0 ;;
    --with-voice) INSTALL_WHISPER=1 ;;
  esac
done

step() { echo; echo "── $1"; }
pass() { echo "  ✓ $1"; }
fail_check() { echo "  ✗ $1"; fail_flag=1; }
version_gte() { [ "$(printf '%s\n%s' "$1" "$2" | sort -V | head -1)" = "$2" ]; }

step "Checking environment"

[ "$(uname)" = "Darwin" ] && pass "macOS $(sw_vers -productVersion)" || fail_check "Requires macOS."
command -v node &>/dev/null && pass "Node.js $(node --version)" || fail_check "Node.js not found. Run: brew install node"
command -v npm &>/dev/null && pass "npm $(npm --version)" || fail_check "npm not found."
xcode-select -p &>/dev/null && pass "Xcode CLT" || fail_check "Run: xcode-select --install"
command -v openclaw &>/dev/null && pass "OpenClaw $(openclaw --version 2>/dev/null)" || echo "  ℹ OpenClaw not found — Orbit will install it during setup."

[ "$fail_flag" -ne 0 ] && { echo; echo "Fix the issues above, then rerun: ./start.command"; exit 1; }
echo; echo "All checks passed."

# Voice (optional)
[ "${INSTALL_WHISPER:-0}" -eq 1 ] && ! command -v whisper-cli &>/dev/null && { step "Installing Whisper"; brew install whisper-cli 2>/dev/null || true; }

# Install deps
if [ ! -d "node_modules" ]; then
  step "Installing dependencies (first run)"
  SDK_PATH=$(xcrun --sdk macosx --show-sdk-path 2>/dev/null || true)
  [ -n "$SDK_PATH" ] && export SDKROOT="$SDK_PATH" && export CXXFLAGS="-isysroot $SDKROOT -I$SDKROOT/usr/include/c++/v1 ${CXXFLAGS:-}"
  npm install || { echo "npm install failed. Try: xcode-select --install"; exit 1; }
fi

# Build
step "Building OpenClaw Orbit"
npx electron-vite build --mode production 2>/dev/null || { echo "Build failed."; exit 1; }

# Launch
step "Launching OpenClaw Orbit"
echo
echo "  🦞  Alt+Space to toggle the overlay"
echo "  🦞  Tray icon in menu bar > Quit to close"
echo
exec npx electron .
