/**
 * Skill manifest — defines which skills Orbit auto-installs.
 *
 * OpenClaw manages its own bundled skills natively (49+ skills in the
 * `openclaw-bundled` source). Orbit does not need to duplicate this
 * — the gateway + CLI expose the full catalog.
 *
 * This manifest is kept for future Orbit-specific skills (e.g. a
 * "skill-creator" that walks users through building custom helpers).
 */

export interface SkillEntry {
  name: string
  source:
    | { type: 'github'; repo: string; path: string; commitSha: string }
    | { type: 'bundled' }
  version: string
  /** Files that must exist after install for validation */
  requiredFiles: string[]
}

/**
 * OpenClaw manages all bundled skills via its own skill system.
 * Orbit auto-installs nothing — the marketplace panel handles
 * discovery and installation through the gateway or CLI.
 */
export const SKILLS: SkillEntry[] = []
