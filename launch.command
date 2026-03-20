#!/bin/bash
# Quick launch — skips checks if already set up
cd "$(dirname "$0")"

if [ ! -d "node_modules" ]; then
  echo "First time? Run install.command instead."
  exit 1
fi

if [ ! -d "dist" ] || [ ! -f "dist/main/index.js" ]; then
  echo "Building..."
  npx electron-vite build --mode production 2>&1 | tail -2
fi

exec npx electron .
