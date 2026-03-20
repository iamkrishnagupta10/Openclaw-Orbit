/**
 * Shared shell environment helper.
 *
 * macOS `.app` bundles don't inherit the user's login shell PATH, so Homebrew
 * binaries (`/opt/homebrew/bin/openclaw`, `/opt/homebrew/bin/node`, etc.) are
 * not found. This module resolves the full login shell PATH once and provides
 * enriched env objects for all child_process calls.
 */

import { execSync } from 'node:child_process'

let _cachedPath: string | null = null

/**
 * Returns the user's full login shell PATH by spawning a login zsh (or bash).
 * Cached after first call.
 */
export function getLoginShellPath(): string {
  if (_cachedPath) return _cachedPath

  // Common binary directories that must always be present
  const fallbackDirs = [
    '/opt/homebrew/bin',
    '/opt/homebrew/sbin',
    '/usr/local/bin',
    '/usr/local/sbin',
    '/usr/bin',
    '/usr/sbin',
    '/bin',
    '/sbin',
  ]

  try {
    _cachedPath = execSync('/bin/zsh -lc "echo $PATH"', {
      encoding: 'utf-8',
      timeout: 5000,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    try {
      _cachedPath = execSync('/bin/bash -lc "echo $PATH"', {
        encoding: 'utf-8',
        timeout: 5000,
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim()
    } catch {
      // Last resort: use process.env.PATH with fallback dirs prepended
      _cachedPath = [...fallbackDirs, process.env.PATH || ''].join(':')
    }
  }

  // Ensure common dirs are always present even if the shell didn't include them
  for (const dir of fallbackDirs) {
    if (!_cachedPath.includes(dir)) {
      _cachedPath = `${dir}:${_cachedPath}`
    }
  }

  return _cachedPath
}

/**
 * Returns a copy of process.env with the enriched login shell PATH.
 * Use this for all child_process.spawn / execFile / execSync calls.
 */
export function getShellEnv(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    PATH: getLoginShellPath(),
  }
}
