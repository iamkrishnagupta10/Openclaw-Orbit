#!/bin/bash
echo "Stopping OpenClaw Orbit..."
pkill -f "electron.*openclaw-orbit" 2>/dev/null || true
pkill -f "openclaw-orbit" 2>/dev/null || true
echo "Done."
