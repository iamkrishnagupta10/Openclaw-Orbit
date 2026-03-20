#!/bin/bash
# ═══════════════════════════════════════════════════════════════════════════
#  OpenClaw Orbit — One-click installer for macOS
#  By Krishna Gupta · Misty Interactive Studios Inc
#
#  Double-click this file to install and launch OpenClaw Orbit.
#  No terminal knowledge required.
# ═══════════════════════════════════════════════════════════════════════════
set -e
cd "$(dirname "$0")"

# ── Colors ──
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
BOLD='\033[1m'
DIM='\033[2m'
NC='\033[0m'

clear

echo ""
echo -e "${CYAN}${BOLD}  ╔═══════════════════════════════════════════╗${NC}"
echo -e "${CYAN}${BOLD}  ║                                           ║${NC}"
echo -e "${CYAN}${BOLD}  ║         🌀  OpenClaw Orbit  🌀            ║${NC}"
echo -e "${CYAN}${BOLD}  ║                                           ║${NC}"
echo -e "${CYAN}${BOLD}  ║   Your personal AI command center         ║${NC}"
echo -e "${CYAN}${BOLD}  ║                                           ║${NC}"
echo -e "${CYAN}${BOLD}  ╚═══════════════════════════════════════════╝${NC}"
echo ""
echo -e "  ${DIM}By Krishna Gupta · Misty Interactive Studios Inc${NC}"
echo -e "  ${DIM}Open Source · MIT License${NC}"
echo ""

# ── Helpers ──
ok() {
  echo -e "  ${GREEN}✓${NC} $1"
}

warn() {
  echo -e "  ${YELLOW}!${NC} $1"
}

fail() {
  echo -e "  ${RED}✗${NC} $1"
}

step() {
  echo ""
  echo -e "  ${BOLD}$1${NC}"
}

version_gte() {
  [ "$(printf '%s\n%s' "$1" "$2" | sort -V | head -1)" = "$2" ]
}

# ── Check macOS ──
step "Checking your Mac..."

if [ "$(uname)" != "Darwin" ]; then
  fail "OpenClaw Orbit requires macOS 13+."
  exit 1
fi

macos_ver=$(sw_vers -productVersion 2>/dev/null || echo "0")
if version_gte "$macos_ver" "13.0"; then
  ok "macOS $macos_ver"
else
  fail "macOS $macos_ver is too old. You need macOS 13 or newer."
  echo ""
  echo "  Update macOS in System Settings > General > Software Update."
  exit 1
fi

# ── Check/install Node.js ──
if command -v node &>/dev/null; then
  node_ver=$(node --version | sed 's/^v//')
  if version_gte "$node_ver" "18.0.0"; then
    ok "Node.js v$node_ver"
  else
    warn "Node.js v$node_ver is too old. Upgrading..."
    if command -v brew &>/dev/null; then
      brew install node 2>/dev/null || true
      ok "Node.js updated"
    else
      fail "Please update Node.js to v18+ manually: https://nodejs.org"
      exit 1
    fi
  fi
else
  step "Installing Node.js (required)..."
  if command -v brew &>/dev/null; then
    brew install node 2>/dev/null
    ok "Node.js installed via Homebrew"
  else
    fail "Node.js is not installed."
    echo ""
    echo "  The easiest way to install it:"
    echo ""
    echo "  1. Open this link: ${CYAN}https://nodejs.org${NC}"
    echo "  2. Download the macOS installer"
    echo "  3. Run the installer"
    echo "  4. Come back and double-click this file again"
    echo ""
    exit 1
  fi
fi

# ── Check Xcode CLT ──
if xcode-select -p &>/dev/null; then
  ok "Xcode Command Line Tools"
else
  step "Installing Xcode Command Line Tools..."
  echo "  A system dialog will appear. Click Install and wait."
  xcode-select --install 2>/dev/null || true
  echo ""
  echo "  After the install finishes, double-click this file again."
  exit 0
fi

# ── Python check ──
if command -v python3 &>/dev/null; then
  ok "Python $(python3 --version 2>&1 | awk '{print $2}')"
  # Ensure setuptools
  python3 -c "import distutils" 2>/dev/null || python3 -m pip install --quiet setuptools 2>/dev/null || true
else
  warn "Python 3 not found. Some native modules may need it."
  if command -v brew &>/dev/null; then
    brew install python@3 2>/dev/null || true
  fi
fi

# ── Install dependencies ──
if [ ! -d "node_modules" ] || [ ! -f "node_modules/.package-lock.json" ]; then
  step "Installing dependencies (first time only)..."
  echo -e "  ${DIM}This may take a minute...${NC}"

  SDK_PATH=""
  if xcrun --sdk macosx --show-sdk-path &>/dev/null; then
    SDK_PATH=$(xcrun --sdk macosx --show-sdk-path)
    export SDKROOT="$SDK_PATH"
    export CXXFLAGS="-isysroot $SDKROOT -I$SDKROOT/usr/include/c++/v1 ${CXXFLAGS:-}"
  fi

  if npm install --no-fund --no-audit 2>&1 | tail -3; then
    ok "Dependencies installed"
  else
    fail "npm install failed."
    echo ""
    echo "  Try these fixes:"
    echo "  1. Run: xcode-select --install"
    echo "  2. Run: python3 -m pip install setuptools"
    echo "  3. Double-click this file again"
    exit 1
  fi
else
  ok "Dependencies ready"
fi

# ── Build ──
step "Building OpenClaw Orbit..."

if npx electron-vite build --mode production 2>&1 | tail -3; then
  ok "Build complete"
else
  fail "Build failed. Try: rm -rf node_modules && double-click install.command again"
  exit 1
fi

# ── Launch ──
echo ""
echo -e "  ${GREEN}${BOLD}═══════════════════════════════════════════${NC}"
echo -e "  ${GREEN}${BOLD}  OpenClaw Orbit is launching!${NC}"
echo -e "  ${GREEN}${BOLD}═══════════════════════════════════════════${NC}"
echo ""
echo -e "  ${DIM}Press ${BOLD}Alt+Space${NC}${DIM} anytime to toggle the overlay.${NC}"
echo -e "  ${DIM}Use the tray icon or ./stop.command to quit.${NC}"
echo ""

exec npx electron .
