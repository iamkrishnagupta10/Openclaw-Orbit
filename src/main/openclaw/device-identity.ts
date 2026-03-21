import { app } from 'electron'
import crypto from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { homedir } from 'node:os'

export interface DeviceIdentity {
  deviceId: string
  publicKeyPem: string
  privateKeyPem: string
}

type StoredIdentity = DeviceIdentity & {
  version: 1
  createdAtMs: number
}

const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex')

function resolveIdentityPath(): string {
  return join(app.getPath('userData'), 'openclaw-device-identity.json')
}

/**
 * Try to load the device identity from the main OpenClaw desktop app.
 * This ensures Orbit shares the same paired device as the OpenClaw app,
 * so the gateway recognizes us without needing separate pairing.
 */
function tryLoadOpenClawAppIdentity(): DeviceIdentity | null {
  // OpenClaw stores its identity at ~/Library/Application Support/OpenClaw/identity/device.json
  const candidates = [
    join(homedir(), 'Library', 'Application Support', 'OpenClaw', 'identity', 'device.json'),
    join(homedir(), '.openclaw', 'identity', 'device.json'),
    join(homedir(), '.config', 'openclaw', 'identity', 'device.json'),
  ]

  for (const candidate of candidates) {
    try {
      if (!existsSync(candidate)) continue
      const parsed = JSON.parse(readFileSync(candidate, 'utf8')) as StoredIdentity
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
    } catch {
      // try next candidate
    }
  }
  return null
}

function ensureDir(filePath: string): void {
  mkdirSync(dirname(filePath), { recursive: true })
}

function base64UrlEncode(buf: Buffer): string {
  return buf.toString('base64').replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/g, '')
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
  return crypto.createHash('sha256').update(derivePublicKeyRaw(publicKeyPem)).digest('hex')
}

function generateIdentity(): DeviceIdentity {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519')
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString()
  const privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
  return {
    deviceId: fingerprintPublicKey(publicKeyPem),
    publicKeyPem,
    privateKeyPem,
  }
}

export function loadOrCreateDeviceIdentity(): DeviceIdentity {
  const filePath = resolveIdentityPath()

  // 1. Try loading our own saved identity first
  try {
    if (existsSync(filePath)) {
      const parsed = JSON.parse(readFileSync(filePath, 'utf8')) as StoredIdentity
      if (
        parsed?.version === 1
        && typeof parsed.deviceId === 'string'
        && typeof parsed.publicKeyPem === 'string'
        && typeof parsed.privateKeyPem === 'string'
      ) {
        const deviceId = fingerprintPublicKey(parsed.publicKeyPem)
        if (deviceId !== parsed.deviceId) {
          const updated: StoredIdentity = { ...parsed, deviceId }
          writeFileSync(filePath, `${JSON.stringify(updated, null, 2)}\n`, { mode: 0o600 })
          return { deviceId, publicKeyPem: parsed.publicKeyPem, privateKeyPem: parsed.privateKeyPem }
        }
        return { deviceId: parsed.deviceId, publicKeyPem: parsed.publicKeyPem, privateKeyPem: parsed.privateKeyPem }
      }
    }
  } catch {
    // fall through
  }

  // 2. Try sharing the OpenClaw desktop app's already-paired identity
  //    This avoids requiring a separate device pairing step for Orbit.
  const shared = tryLoadOpenClawAppIdentity()
  if (shared) {
    ensureDir(filePath)
    const payload: StoredIdentity = {
      version: 1,
      createdAtMs: Date.now(),
      ...shared,
    }
    writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, { mode: 0o600 })
    return shared
  }

  // 3. Generate a brand-new identity (will need gateway pairing)
  const identity = generateIdentity()
  ensureDir(filePath)
  const payload: StoredIdentity = {
    version: 1,
    createdAtMs: Date.now(),
    ...identity,
  }
  writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, { mode: 0o600 })
  return identity
}

export function signDevicePayload(privateKeyPem: string, payload: string): string {
  const key = crypto.createPrivateKey(privateKeyPem)
  return base64UrlEncode(crypto.sign(null, Buffer.from(payload, 'utf8'), key))
}

export function publicKeyRawBase64UrlFromPem(publicKeyPem: string): string {
  return base64UrlEncode(derivePublicKeyRaw(publicKeyPem))
}
