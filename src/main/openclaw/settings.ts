import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type { BackendMode, GatewayConnectionSettings } from '../../shared/types'

type StoredSettings = {
  version: 1
  gatewayUrl: string
  backendMode: BackendMode
  deviceId?: string
  encryptedToken?: string
  encryptedDeviceToken?: string
}

const DEFAULT_SETTINGS: GatewayConnectionSettings = {
  gatewayUrl: 'ws://127.0.0.1:18789',
  backendMode: 'auto',
}

let sessionPassword: string | undefined

function resolveSettingsPath(): string {
  return join(app.getPath('userData'), 'openclaw-ui-settings.json')
}

function ensureParentDir(filePath: string): void {
  mkdirSync(dirname(filePath), { recursive: true })
}

function encryptToken(token: string | undefined): string | undefined {
  if (!token) return undefined
  return Buffer.from(token, 'utf8').toString('base64')
}

function isLikelyTextSecret(value: string): boolean {
  if (!value.trim()) return false
  if (value.includes('\u0000')) return false
  return /^[\x09\x0a\x0d\x20-\x7e]+$/.test(value)
}

function decryptToken(encrypted: string | undefined): string | undefined {
  if (!encrypted) return undefined
  try {
    const decoded = Buffer.from(encrypted, 'base64').toString('utf8')
    return isLikelyTextSecret(decoded) ? decoded : undefined
  } catch {
    return undefined
  }
}

function readStored(): StoredSettings | null {
  const filePath = resolveSettingsPath()
  try {
    if (!existsSync(filePath)) return null
    const parsed = JSON.parse(readFileSync(filePath, 'utf8')) as StoredSettings
    if (parsed?.version !== 1) return null
    if (typeof parsed.gatewayUrl !== 'string' || typeof parsed.backendMode !== 'string') return null
    return parsed
  } catch {
    return null
  }
}

function writeStored(next: StoredSettings): void {
  const filePath = resolveSettingsPath()
  ensureParentDir(filePath)
  writeFileSync(filePath, `${JSON.stringify(next, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
}

export function getConnectionSettings(options: { includeToken?: boolean } = {}): GatewayConnectionSettings {
  const stored = readStored()
  if (!stored) {
    return { ...DEFAULT_SETTINGS, password: sessionPassword }
  }
  return {
    gatewayUrl: stored.gatewayUrl || DEFAULT_SETTINGS.gatewayUrl,
    backendMode: stored.backendMode || DEFAULT_SETTINGS.backendMode,
    token: options.includeToken ? decryptToken(stored.encryptedToken) : undefined,
    password: sessionPassword,
    deviceId: stored.deviceId,
  }
}

export function getConnectionSettingsWithSecrets(): GatewayConnectionSettings {
  return getConnectionSettings({ includeToken: true })
}

export function saveConnectionSettings(next: GatewayConnectionSettings): GatewayConnectionSettings {
  const current = readStored()
  const nextToken = next.token?.trim()
  const normalized: GatewayConnectionSettings = {
    gatewayUrl: next.gatewayUrl?.trim() || DEFAULT_SETTINGS.gatewayUrl,
    backendMode: next.backendMode || DEFAULT_SETTINGS.backendMode,
    token: nextToken || undefined,
    password: next.password?.trim() || undefined,
    deviceId: next.deviceId || current?.deviceId,
  }

  sessionPassword = normalized.password

  writeStored({
    version: 1,
    gatewayUrl: normalized.gatewayUrl,
    backendMode: normalized.backendMode,
    deviceId: normalized.deviceId,
    encryptedToken: nextToken ? encryptToken(nextToken) : current?.encryptedToken,
    encryptedDeviceToken: current?.encryptedDeviceToken,
  })

  return normalized
}

export function clearSessionPassword(): void {
  sessionPassword = undefined
}

export function getStoredDeviceToken(): string | undefined {
  return decryptToken(readStored()?.encryptedDeviceToken)
}

export function saveStoredDeviceIdentity(deviceId: string, deviceToken?: string): void {
  const current = readStored()
  writeStored({
    version: 1,
    gatewayUrl: current?.gatewayUrl || DEFAULT_SETTINGS.gatewayUrl,
    backendMode: current?.backendMode || DEFAULT_SETTINGS.backendMode,
    deviceId,
    encryptedToken: current?.encryptedToken,
    encryptedDeviceToken: encryptToken(deviceToken),
  })
}
