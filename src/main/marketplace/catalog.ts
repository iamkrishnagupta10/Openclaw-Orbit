/**
 * OpenClaw Orbit — Marketplace catalog
 *
 * Fetches skills and plugins from the OpenClaw ecosystem.
 *
 * Data sources (tried in order):
 *   1. Gateway RPC `skills.status` — richest data, live eligibility
 *   2. OpenClaw CLI  `openclaw skills list --json` + `openclaw plugins list --json`
 *   3. ClawHub HTTP catalog (future — currently just links out)
 *
 * The gateway path is handled by control-plane.ts → gateway-adapter.ts.
 * This module handles the CLI fallback and dependency installation.
 */

import { execFile } from 'child_process'
import { readdir } from 'fs/promises'
import { join } from 'path'
import { homedir } from 'os'
import type { CatalogPlugin } from '../../shared/types'
import { log as _log } from '../logger'
import { getShellEnv } from '../openclaw/shell-env'

function log(msg: string): void {
  _log('marketplace', msg)
}

// ─── TTL Cache ───

let cachedPlugins: CatalogPlugin[] | null = null
let cacheTimestamp = 0
const CACHE_TTL = 2 * 60 * 1000 // 2 minutes

// ─── CLI-based skill/plugin fetching ───

interface CLISkill {
  name: string
  description?: string
  emoji?: string
  eligible?: boolean
  disabled?: boolean
  blockedByAllowlist?: boolean
  source?: string
  homepage?: string
  bundled?: boolean
  missing?: {
    bins?: string[]
    anyBins?: string[]
    env?: string[]
    config?: string[]
    os?: string[]
  }
  install?: Array<{ id: string; kind: string; label: string; bins?: string[] }>
}

interface CLIPlugin {
  id: string
  name: string
  description?: string
  version?: string
  origin?: string
  enabled?: boolean
  status?: string
  toolNames?: string[]
  channelIds?: string[]
  error?: string
}

function findCliPath(): string {
  // Common install locations — try absolute paths first, fall back to PATH lookup
  const { existsSync } = require('fs')
  const candidates = [
    '/opt/homebrew/bin/openclaw',
    '/usr/local/bin/openclaw',
    join(homedir(), '.local', 'bin', 'openclaw'),
  ]
  for (const c of candidates) {
    try { if (existsSync(c)) return c } catch {}
  }
  return 'openclaw' // Let the shell env PATH resolve it
}

function execAsync(cmd: string, args: string[], timeout: number): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout, env: getShellEnv() }, (err, stdout, stderr) => {
      resolve({
        exitCode: err ? 1 : 0,
        stdout: stdout || '',
        stderr: stderr || '',
      })
    })
  })
}

function flattenMissing(missing?: CLISkill['missing']): string[] {
  if (!missing) return []
  const out: string[] = []
  if (missing.bins?.length) out.push(...missing.bins.map((b) => `Binary needed: ${b}`))
  if (missing.anyBins?.length) out.push(`Need one of: ${missing.anyBins.join(', ')}`)
  if (missing.env?.length) out.push(...missing.env.map((e) => `Env var needed: ${e}`))
  if (missing.config?.length) out.push(...missing.config.map((c) => `Config needed: ${c}`))
  if (missing.os?.length) out.push(`Required OS: ${missing.os.join(', ')}`)
  return out
}

function hasMissing(missing?: CLISkill['missing']): boolean {
  if (!missing) return false
  return (missing.bins?.length || 0) > 0
    || (missing.anyBins?.length || 0) > 0
    || (missing.env?.length || 0) > 0
    || (missing.config?.length || 0) > 0
    || (missing.os?.length || 0) > 0
}

function skillToEntry(skill: CLISkill): CatalogPlugin {
  const missingRequirements = flattenMissing(skill.missing)
  const installed = !hasMissing(skill.missing) && skill.eligible !== false
  const installActions = skill.install || []

  // For skills with missing bins, generate install suggestions
  const missingBins = skill.missing?.bins || []
  const installEntries = installActions.length > 0
    ? installActions.map((a, i) => ({ id: a.id || `install-${i}`, kind: a.kind || 'install', label: a.label || 'Install', bins: a.bins || [] }))
    : missingBins.length > 0
      ? [{ id: `brew-${skill.name}`, kind: 'brew', label: `Install ${missingBins.join(', ')}`, bins: missingBins }]
      : []

  return {
    id: `openclaw-skill:${skill.name}`,
    key: skill.name,
    skillKey: skill.name,
    name: skill.name,
    description: skill.description || 'No description provided.',
    enabled: !skill.disabled,
    installed,
    eligible: skill.eligible !== false,
    installable: installEntries.length > 0 || missingBins.length > 0,
    installId: installEntries[0]?.id,
    author: 'OpenClaw',
    category: skill.source === 'openclaw-bundled' ? 'Bundled Skill' : 'Community Skill',
    source: skill.source,
    homepage: skill.homepage,
    bundled: skill.bundled || skill.source === 'openclaw-bundled',
    blockedByAllowlist: skill.blockedByAllowlist,
    disabled: skill.disabled,
    missingRequirements,
    install: installEntries,
    tags: [
      ...(skill.source === 'openclaw-bundled' ? ['Bundled'] : []),
      ...(missingRequirements.length > 0 ? ['Setup needed'] : []),
      ...deriveSemanticTags(skill.name, skill.description || '', ''),
    ],
  }
}

function pluginToEntry(plugin: CLIPlugin): CatalogPlugin {
  const isEnabled = plugin.enabled === true
  const isChannel = (plugin.channelIds?.length || 0) > 0

  return {
    id: `openclaw-plugin:${plugin.id}`,
    key: plugin.id,
    skillKey: plugin.id,
    name: plugin.name?.replace(/^@openclaw\//, '') || plugin.id,
    description: plugin.description || 'OpenClaw extension plugin.',
    enabled: isEnabled,
    installed: true, // Plugins are always installed (bundled), just may be disabled
    eligible: true,
    installable: false,
    author: 'OpenClaw',
    category: isChannel ? 'Channel' : 'Plugin',
    source: plugin.origin,
    bundled: plugin.origin === 'bundled',
    disabled: !isEnabled,
    missingRequirements: [],
    install: [],
    tags: [
      ...(isChannel ? ['Channel'] : ['Extension']),
      ...(isEnabled ? ['Active'] : []),
      ...deriveSemanticTags(plugin.name || plugin.id, plugin.description || '', ''),
    ],
  }
}

// ─── fetchCatalog ───
// Falls back to CLI when gateway data is unavailable.

export async function fetchCatalog(forceRefresh?: boolean): Promise<{ plugins: CatalogPlugin[]; error: string | null }> {
  if (!forceRefresh && cachedPlugins && Date.now() - cacheTimestamp < CACHE_TTL) {
    return { plugins: cachedPlugins, error: null }
  }

  const allEntries: CatalogPlugin[] = []
  const errors: string[] = []

  // 1. Fetch skills from CLI
  try {
    log('Fetching skills via openclaw CLI')
    const skillsResult = await execAsync('openclaw', ['skills', 'list', '--json'], 15_000)
    if (skillsResult.exitCode === 0 && skillsResult.stdout.trim()) {
      const data = JSON.parse(skillsResult.stdout) as { skills?: CLISkill[] }
      if (data.skills) {
        for (const skill of data.skills) {
          allEntries.push(skillToEntry(skill))
        }
        log(`Loaded ${data.skills.length} skills from CLI`)
      }
    } else {
      errors.push('Could not list skills from OpenClaw CLI')
      log(`Skills CLI failed: ${skillsResult.stderr}`)
    }
  } catch (err) {
    errors.push('OpenClaw CLI not available')
    log(`Skills CLI error: ${err}`)
  }

  // 2. Fetch plugins from CLI
  try {
    log('Fetching plugins via openclaw CLI')
    const pluginsResult = await execAsync('openclaw', ['plugins', 'list', '--json'], 15_000)
    if (pluginsResult.exitCode === 0 && pluginsResult.stdout.trim()) {
      const data = JSON.parse(pluginsResult.stdout) as { plugins?: CLIPlugin[] }
      if (data.plugins) {
        for (const plugin of data.plugins) {
          allEntries.push(pluginToEntry(plugin))
        }
        log(`Loaded ${data.plugins.length} plugins from CLI`)
      }
    } else {
      log(`Plugins CLI returned no data: ${pluginsResult.stderr}`)
    }
  } catch (err) {
    log(`Plugins CLI error: ${err}`)
  }

  if (allEntries.length === 0 && errors.length > 0) {
    return { plugins: [], error: errors.join('; ') }
  }

  // Sort: eligible/installed first, then alphabetical
  allEntries.sort((a, b) => {
    if (a.eligible && !b.eligible) return -1
    if (!a.eligible && b.eligible) return 1
    return a.name.localeCompare(b.name)
  })

  cachedPlugins = allEntries
  cacheTimestamp = Date.now()

  return { plugins: allEntries, error: null }
}

// ─── listInstalled ───

export async function listInstalled(): Promise<string[]> {
  const openclawDir = join(homedir(), '.openclaw')
  const names: string[] = []

  // Skills from ~/.openclaw/skills/
  try {
    const entries = await readdir(join(openclawDir, 'skills'), { withFileTypes: true })
    for (const entry of entries) {
      if (entry.isDirectory()) names.push(entry.name)
    }
  } catch {
    log('listInstalled: no skills dir')
  }

  // Also check ~/.claude/skills/ (legacy path)
  try {
    const entries = await readdir(join(homedir(), '.claude', 'skills'), { withFileTypes: true })
    for (const entry of entries) {
      if (entry.isDirectory()) names.push(entry.name)
    }
  } catch {
    // Not an error — just no legacy skills
  }

  return [...new Set(names)]
}

// ─── installDependency ───
// Installs missing binary dependencies via Homebrew or npm.

export async function installDependency(
  skillName: string,
  bins: string[],
): Promise<{ ok: boolean; error?: string }> {
  if (bins.length === 0) return { ok: true }

  log(`installDependency: Installing deps for ${skillName}: ${bins.join(', ')}`)

  // Try brew first (most macOS tools are there)
  for (const bin of bins) {
    // Check if already available
    const checkResult = await execAsync('which', [bin], 5_000)
    if (checkResult.exitCode === 0) {
      log(`installDependency: ${bin} already available`)
      continue
    }

    // Try brew install
    const brewResult = await execAsync('brew', ['install', bin], 120_000)
    if (brewResult.exitCode === 0) {
      log(`installDependency: Installed ${bin} via brew`)
      continue
    }

    // Try npm install -g as fallback
    const npmResult = await execAsync('npm', ['install', '-g', bin], 60_000)
    if (npmResult.exitCode === 0) {
      log(`installDependency: Installed ${bin} via npm`)
      continue
    }

    return {
      ok: false,
      error: `Could not install ${bin}. Try running: brew install ${bin}`,
    }
  }

  return { ok: true }
}

// ─── enablePlugin ───
// Enables/disables an OpenClaw plugin via CLI.

export async function enablePlugin(
  pluginId: string,
  enable: boolean,
): Promise<{ ok: boolean; error?: string }> {
  const action = enable ? 'enable' : 'disable'
  log(`${action} plugin: ${pluginId}`)

  const result = await execAsync('openclaw', ['plugins', action, pluginId], 15_000)
  if (result.exitCode !== 0) {
    return { ok: false, error: result.stderr || `Failed to ${action} plugin` }
  }

  // Invalidate cache so next fetch reflects the change
  cachedPlugins = null
  return { ok: true }
}

// ─── installPlugin ───
// Installs a plugin via `openclaw plugins install <spec>`.

export async function installPluginViaCLI(
  pluginId: string,
): Promise<{ ok: boolean; error?: string }> {
  log(`installPlugin via CLI: ${pluginId}`)

  // First try enabling it (it might already be discovered but disabled)
  const enableResult = await execAsync('openclaw', ['plugins', 'enable', pluginId], 15_000)
  if (enableResult.exitCode === 0) {
    cachedPlugins = null
    return { ok: true }
  }

  // If enable failed, try installing it
  const installResult = await execAsync('openclaw', ['plugins', 'install', pluginId], 60_000)
  if (installResult.exitCode !== 0) {
    return { ok: false, error: installResult.stderr || `Failed to install plugin ${pluginId}` }
  }

  // Enable after install
  await execAsync('openclaw', ['plugins', 'enable', pluginId], 15_000)
  cachedPlugins = null
  return { ok: true }
}

// ─── installSkillViaCLI ───
// For skills that need binary deps or gateway install — handles both via CLI.

export async function installSkillViaCLI(
  skillName: string,
): Promise<{ ok: boolean; error?: string }> {
  log(`installSkill via CLI: ${skillName}`)

  // Skills are managed by the gateway — try restarting the gateway to pick up changes
  // after installing dependencies. The skill itself doesn't need explicit install.
  const checkResult = await execAsync('openclaw', ['skills', 'check', '--json'], 15_000)
  if (checkResult.exitCode === 0) {
    try {
      const skills = JSON.parse(checkResult.stdout) as CLISkill[]
      const skill = skills.find((s) => s.name === skillName)
      if (skill?.eligible) {
        cachedPlugins = null
        return { ok: true }
      }
      if (skill?.missing) {
        const bins = flattenMissing(skill.missing)
        if (bins.length > 0) {
          const depResult = await installDependency(skillName, bins)
          if (!depResult.ok) return depResult
          cachedPlugins = null
          return { ok: true }
        }
      }
    } catch {
      // JSON parse failed, fall through
    }
  }

  cachedPlugins = null
  return { ok: true }
}

// ─── Semantic tag derivation ───

const TAG_RULES: Array<{ tag: string; patterns: RegExp }> = [
  { tag: 'Notes',       patterns: /\b(note|notes|memo|journal|diary|obsidian|bear)\b/i },
  { tag: 'Social',      patterns: /\b(twitter|x\.com|discord|slack|telegram|social|messaging|chat|imessage|whatsapp)\b/i },
  { tag: 'Media',       patterns: /\b(image|video|audio|photo|camera|gif|music|spotify|youtube|screen)\b/i },
  { tag: 'Productivity', patterns: /\b(task|remind|calendar|schedule|todo|things|notion|trello)\b/i },
  { tag: 'Research',    patterns: /\b(research|search|web|browse|blog|rss|feed|monitor)\b/i },
  { tag: 'Docs',        patterns: /\b(doc|pdf|markdown|writing|summariz|content)\b/i },
  { tag: 'Code',        patterns: /\b(code|coding|github|git|repo|develop|debug|terminal|tmux)\b/i },
  { tag: 'AI/ML',       patterns: /\b(ai|ml|model|openai|gemini|whisper|tts|speech|voice)\b/i },
  { tag: 'Smart Home',  patterns: /\b(hue|home|iot|light|smart|sonos|device)\b/i },
  { tag: 'Security',    patterns: /\b(password|1password|secret|vault|encrypt|auth)\b/i },
  { tag: 'Location',    patterns: /\b(place|location|map|weather|food|order|delivery)\b/i },
  { tag: 'Automation',  patterns: /\b(automat|workflow|cron|schedul|script|pipeline)\b/i },
]

function deriveSemanticTags(name: string, description: string, skillPath: string): string[] {
  const text = `${name} ${description} ${skillPath}`.toLowerCase()
  const matched: string[] = []
  for (const rule of TAG_RULES) {
    if (rule.patterns.test(text)) {
      matched.push(rule.tag)
    }
    if (matched.length >= 2) break
  }
  return matched
}
