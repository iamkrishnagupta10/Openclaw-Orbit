import crypto from 'crypto'
import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'

export interface DeviceIdentity {
  deviceId: string
  publicKeyPem: string
  privateKeyPem: string
}

type StoredIdentity = {
  version: 1
  deviceId: string
  publicKeyPem: string
  privateKeyPem: string
  createdAtMs: number
}

type DeviceTokenStore = {
  version: 1
  deviceId: string
  tokens: Record<string, { token: string; scopes?: string[]; updatedAtMs: number }>
}

const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex')

function base64UrlEncode(buf: Buffer): string {
  return buf.toString('base64').replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/g, '')
}

function base64UrlDecode(input: string): Buffer {
  const normalized = input.replaceAll('-', '+').replaceAll('_', '/')
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
  return Buffer.from(padded, 'base64')
}

function ensureDir(filePath: string): void {
  mkdirSync(dirname(filePath), { recursive: true })
}

function resolveIdentityPath(): string {
  return join(app.getPath('userData'), 'identity', 'device.json')
}

function resolveDeviceTokenPath(): string {
  return join(app.getPath('userData'), 'identity', 'device-auth.json')
}

function derivePublicKeyRaw(publicKeyPem: string): Buffer {
  const key = crypto.createPublicKey(publicKeyPem)
  const spki = key.export({ type: 'spki', format: 'der' }) as Buffer
  if (
    spki.length === ED25519_SPKI_PREFIX.length + 32
    && spki.subarray(0, ED25519_SPKI_PREFIX.length).equals(ED25519_SPKI_PREFIX)
  ) {
    return spki.subarray(ED25519_SPKI_PREFIX.length)
  }
  return spki
}

function fingerprintPublicKey(publicKeyPem: string): string {
  const raw = derivePublicKeyRaw(publicKeyPem)
  return crypto.createHash('sha256').update(raw).digest('hex')
}

function generateIdentity(): DeviceIdentity {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519')
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString()
  const privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
  const deviceId = fingerprintPublicKey(publicKeyPem)
  return { deviceId, publicKeyPem, privateKeyPem }
}

function encryptValue(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64')
}

function isLikelyTextSecret(value: string): boolean {
  if (!value.trim()) return false
  if (value.includes('\u0000')) return false
  return /^[\x09\x0a\x0d\x20-\x7e]+$/.test(value)
}

function decryptValue(value: string): string | null {
  try {
    const decoded = Buffer.from(value, 'base64').toString('utf8')
    return isLikelyTextSecret(decoded) ? decoded : null
  } catch {
    return null
  }
}

export function loadOrCreateDeviceIdentity(): DeviceIdentity {
  const filePath = resolveIdentityPath()
  try {
    if (existsSync(filePath)) {
      const parsed = JSON.parse(readFileSync(filePath, 'utf8')) as StoredIdentity
      if (
        parsed?.version === 1
        && typeof parsed.deviceId === 'string'
        && typeof parsed.publicKeyPem === 'string'
        && typeof parsed.privateKeyPem === 'string'
      ) {
        return {
          deviceId: parsed.deviceId,
          publicKeyPem: parsed.publicKeyPem,
          privateKeyPem: parsed.privateKeyPem,
        }
      }
    }
  } catch {
    // regenerate below
  }

  const identity = generateIdentity()
  ensureDir(filePath)
  const stored: StoredIdentity = {
    version: 1,
    deviceId: identity.deviceId,
    publicKeyPem: identity.publicKeyPem,
    privateKeyPem: identity.privateKeyPem,
    createdAtMs: Date.now(),
  }
  writeFileSync(filePath, `${JSON.stringify(stored, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
  return identity
}

export function signDevicePayload(privateKeyPem: string, payload: string): string {
  const key = crypto.createPrivateKey(privateKeyPem)
  const sig = crypto.sign(null, Buffer.from(payload, 'utf8'), key)
  return base64UrlEncode(sig)
}

export function publicKeyRawBase64UrlFromPem(publicKeyPem: string): string {
  return base64UrlEncode(derivePublicKeyRaw(publicKeyPem))
}

function readDeviceTokenStore(): DeviceTokenStore | null {
  const filePath = resolveDeviceTokenPath()
  try {
    if (!existsSync(filePath)) return null
    const parsed = JSON.parse(readFileSync(filePath, 'utf8')) as DeviceTokenStore
    if (parsed?.version !== 1 || typeof parsed.deviceId !== 'string' || typeof parsed.tokens !== 'object') {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

function writeDeviceTokenStore(store: DeviceTokenStore): void {
  const filePath = resolveDeviceTokenPath()
  ensureDir(filePath)
  writeFileSync(filePath, `${JSON.stringify(store, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
}

export function loadDeviceAuthToken(params: {
  deviceId: string
  role: string
}): { token: string; scopes?: string[] } | null {
  const store = readDeviceTokenStore()
  if (!store || store.deviceId !== params.deviceId) return null
  const entry = store.tokens[params.role]
  if (!entry?.token) return null
  const decrypted = decryptValue(entry.token)
  if (!decrypted) return null
  return { token: decrypted, scopes: entry.scopes }
}

export function storeDeviceAuthToken(params: {
  deviceId: string
  role: string
  token: string
  scopes?: string[]
}): void {
  const store = readDeviceTokenStore() ?? {
    version: 1,
    deviceId: params.deviceId,
    tokens: {},
  }
  store.deviceId = params.deviceId
  store.tokens[params.role] = {
    token: encryptValue(params.token),
    scopes: params.scopes,
    updatedAtMs: Date.now(),
  }
  writeDeviceTokenStore(store)
}

export function clearDeviceAuthToken(params: {
  deviceId: string
  role: string
}): void {
  const store = readDeviceTokenStore()
  if (!store || store.deviceId !== params.deviceId) return
  delete store.tokens[params.role]
  writeDeviceTokenStore(store)
}

export function buildDeviceAuthPayload(params: {
  deviceId: string
  clientId: string
  clientMode: string
  role: string
  scopes: string[]
  signedAtMs: number
  token?: string | null
  nonce: string
  platform?: string | null
  deviceFamily?: string | null
}): string {
  const scopes = params.scopes.join(',')
  const token = params.token ?? ''
  const platform = (params.platform ?? '').trim()
  const deviceFamily = (params.deviceFamily ?? '').trim()
  return [
    'v3',
    params.deviceId,
    params.clientId,
    params.clientMode,
    params.role,
    scopes,
    String(params.signedAtMs),
    token,
    params.nonce,
    platform,
    deviceFamily,
  ].join('|')
}

export function decodeBase64Url(input: string): Buffer {
  return base64UrlDecode(input)
}
