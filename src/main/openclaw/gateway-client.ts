import { randomUUID } from 'crypto'
import WebSocket from 'ws'
import {
  buildDeviceAuthPayload,
  clearDeviceAuthToken,
  loadDeviceAuthToken,
  loadOrCreateDeviceIdentity,
  publicKeyRawBase64UrlFromPem,
  signDevicePayload,
  storeDeviceAuthToken,
} from './device-auth'

export interface GatewayEventFrame {
  type: 'event'
  event: string
  payload?: unknown
  seq?: number
  stateVersion?: { presence?: number; health?: number }
}

export interface GatewayResponseFrame {
  type: 'res'
  id: string
  ok: boolean
  payload?: unknown
  error?: { code?: string; message?: string; details?: unknown }
}

export interface GatewayHelloOk {
  type: 'hello-ok'
  protocol: number
  server?: { version?: string; connId?: string }
  features?: { methods?: string[]; events?: string[] }
  snapshot?: unknown
  auth?: {
    deviceToken?: string
    role?: string
    scopes?: string[]
    issuedAtMs?: number
  }
  policy?: { tickIntervalMs?: number }
}

export interface GatewayClientOptions {
  url: string
  token?: string
  password?: string
  clientId?: string
  clientVersion?: string
  platform?: string
  mode?: string
  role?: string
  scopes?: string[]
  caps?: string[]
  onHello?: (hello: GatewayHelloOk) => void
  onEvent?: (evt: GatewayEventFrame) => void
  onClose?: (info: { code: number; reason: string; error?: GatewayRequestError | Error }) => void
  onGap?: (info: { expected: number; received: number }) => void
  onConnectError?: (err: Error) => void
}

type Pending = {
  resolve: (value: unknown) => void
  reject: (err: unknown) => void
  timeout: NodeJS.Timeout
}

export class GatewayRequestError extends Error {
  readonly gatewayCode: string
  readonly details?: unknown

  constructor(error: { code?: string; message?: string; details?: unknown }) {
    super(error.message ?? 'gateway request failed')
    this.name = 'GatewayRequestError'
    this.gatewayCode = error.code ?? 'UNAVAILABLE'
    this.details = error.details
  }
}

export class OpenClawGatewayClient {
  private ws: WebSocket | null = null
  private readonly pending = new Map<string, Pending>()
  private closed = false
  private backoffMs = 1000
  private connectNonce: string | null = null
  private connectSent = false
  private connectTimer: NodeJS.Timeout | null = null
  private ready = false
  private readyPromise: Promise<void> = Promise.resolve()
  private resolveReady: (() => void) | null = null
  private lastSeq: number | null = null
  private pendingConnectError: GatewayRequestError | Error | undefined

  constructor(private readonly opts: GatewayClientOptions) {}

  start(): void {
    this.closed = false
    this.resetReadyPromise()
    this.connect()
  }

  stop(): void {
    this.closed = true
    if (this.connectTimer) {
      clearTimeout(this.connectTimer)
      this.connectTimer = null
    }
    this.flushPending(new Error('gateway client stopped'))
    this.ws?.close()
    this.ws = null
  }

  get connected(): boolean {
    return this.ready && this.ws?.readyState === WebSocket.OPEN
  }

  async waitUntilReady(timeoutMs = 10_000): Promise<void> {
    if (this.connected) return
    await Promise.race([
      this.readyPromise,
      new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error(`gateway did not become ready within ${timeoutMs}ms`)), timeoutMs)
      }),
    ])
  }

  async request<T = unknown>(method: string, params?: unknown, timeoutMs = 30_000): Promise<T> {
    const ws = this.ws
    if (!ws || ws.readyState !== WebSocket.OPEN || !this.ready) {
      throw new Error('gateway is not connected')
    }
    const id = randomUUID()
    const frame = {
      type: 'req',
      id,
      method,
      params,
    }
    return await new Promise<T>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`timeout waiting for ${method}`))
      }, timeoutMs)
      this.pending.set(id, { resolve, reject, timeout })
      ws.send(JSON.stringify(frame))
    })
  }

  private connect(): void {
    if (this.closed) return

    this.ready = false
    this.resetReadyPromise()
    this.connectSent = false
    this.connectNonce = null
    this.pendingConnectError = undefined

    const ws = new WebSocket(this.opts.url, {
      maxPayload: 25 * 1024 * 1024,
    })
    this.ws = ws

    ws.on('open', () => {
      this.connectTimer = setTimeout(() => {
        if (!this.connectSent) {
          this.sendConnect()
        }
      }, 1200)
    })

    ws.on('message', (data) => {
      const text = typeof data === 'string' ? data : Buffer.from(data as Buffer).toString('utf8')
      this.handleMessage(text)
    })

    ws.on('close', (code, reason) => {
      const reasonText = Buffer.isBuffer(reason) ? reason.toString('utf8') : String(reason ?? '')
      this.ready = false
      this.resetReadyPromise()
      if (this.connectTimer) {
        clearTimeout(this.connectTimer)
        this.connectTimer = null
      }
      this.ws = null
      this.flushPending(new Error(`gateway closed (${code}): ${reasonText}`))
      this.opts.onClose?.({ code, reason: reasonText, error: this.pendingConnectError })
      if (!this.closed && !this.isFatalConnectError(this.pendingConnectError)) {
        this.scheduleReconnect()
      }
    })

    ws.on('error', (err) => {
      if (!this.connectSent) {
        this.opts.onConnectError?.(err instanceof Error ? err : new Error(String(err)))
      }
    })
  }

  private scheduleReconnect(): void {
    if (this.closed) return
    const delay = this.backoffMs
    this.backoffMs = Math.min(Math.round(this.backoffMs * 1.7), 15_000)
    setTimeout(() => this.connect(), delay)
  }

  private flushPending(err: Error): void {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timeout)
      pending.reject(err)
    }
    this.pending.clear()
  }

  private async sendConnect(): Promise<void> {
    if (this.connectSent || !this.ws || this.ws.readyState !== WebSocket.OPEN) return
    this.connectSent = true
    if (this.connectTimer) {
      clearTimeout(this.connectTimer)
      this.connectTimer = null
    }

    try {
      const identity = loadOrCreateDeviceIdentity()
      const role = this.opts.role ?? 'operator'
      const scopes = this.opts.scopes ?? ['operator.admin', 'operator.approvals', 'operator.pairing']
      const sharedToken = this.opts.token?.trim() || undefined
      const password = this.opts.password?.trim() || undefined
      const deviceEntry = loadDeviceAuthToken({ deviceId: identity.deviceId, role })
      const signedAt = Date.now()
      const payloadForSignature = buildDeviceAuthPayload({
        deviceId: identity.deviceId,
        clientId: this.opts.clientId ?? 'openclaw-ui',
        clientMode: this.opts.mode ?? 'ui',
        role,
        scopes,
        signedAtMs: signedAt,
        token: sharedToken ?? deviceEntry?.token ?? null,
        nonce: this.connectNonce ?? '',
        platform: this.opts.platform ?? process.platform,
        deviceFamily: 'desktop',
      })

      const connectFrame = {
        type: 'req',
        id: randomUUID(),
        method: 'connect',
        params: {
          minProtocol: 3,
          maxProtocol: 3,
          client: {
            id: this.opts.clientId ?? 'openclaw-ui',
            displayName: 'OpenClaw Orbit',
            version: this.opts.clientVersion ?? '0.1.0',
            platform: this.opts.platform ?? process.platform,
            mode: this.opts.mode ?? 'ui',
            instanceId: randomUUID(),
          },
          role,
          scopes,
          caps: this.opts.caps ?? ['tool-events'],
          commands: [],
          permissions: {},
          auth: {
            token: sharedToken,
            deviceToken: deviceEntry?.token,
            password,
          },
          locale: 'en-US',
          userAgent: `openclaw-ui/${this.opts.clientVersion ?? '0.1.0'}`,
          device: {
            id: identity.deviceId,
            publicKey: publicKeyRawBase64UrlFromPem(identity.publicKeyPem),
            signature: signDevicePayload(identity.privateKeyPem, payloadForSignature),
            signedAt,
            nonce: this.connectNonce ?? '',
          },
        },
      }

      this.ws.send(JSON.stringify(connectFrame))
    } catch (err) {
      this.pendingConnectError = err instanceof Error ? err : new Error(String(err))
      this.opts.onConnectError?.(this.pendingConnectError as Error)
      this.ws?.close()
    }
  }

  private handleMessage(text: string): void {
    let frame: GatewayEventFrame | GatewayResponseFrame | null = null
    try {
      frame = JSON.parse(text) as GatewayEventFrame | GatewayResponseFrame
    } catch {
      return
    }
    if (!frame || typeof frame !== 'object' || !('type' in frame)) return

    if (frame.type === 'event') {
      if (frame.event === 'connect.challenge') {
        const payload = (frame.payload ?? {}) as { nonce?: unknown }
        this.connectNonce = typeof payload.nonce === 'string' ? payload.nonce : null
        void this.sendConnect()
        return
      }
      if (typeof frame.seq === 'number' && this.lastSeq !== null && frame.seq !== this.lastSeq + 1) {
        this.opts.onGap?.({ expected: this.lastSeq + 1, received: frame.seq })
      }
      if (typeof frame.seq === 'number') {
        this.lastSeq = frame.seq
      }
      this.opts.onEvent?.(frame)
      return
    }

    const waiter = this.pending.get(frame.id)
    if (waiter) {
      this.pending.delete(frame.id)
      clearTimeout(waiter.timeout)
      if (frame.ok) {
        waiter.resolve(frame.payload)
      } else {
        const err = new GatewayRequestError(frame.error ?? { message: 'request failed' })
        waiter.reject(err)
      }
      return
    }

    if (!frame.ok) {
      this.pendingConnectError = new GatewayRequestError(frame.error ?? { message: 'connect failed' })
      return
    }

    const payload = frame.payload as GatewayHelloOk | undefined
    if (payload?.type === 'hello-ok') {
      this.ready = true
      this.resolveReady?.()
      this.backoffMs = 1000
      const identity = loadOrCreateDeviceIdentity()
      if (payload.auth?.deviceToken) {
        storeDeviceAuthToken({
          deviceId: identity.deviceId,
          role: payload.auth.role ?? this.opts.role ?? 'operator',
          token: payload.auth.deviceToken,
          scopes: payload.auth.scopes,
        })
      }
      this.opts.onHello?.(payload)
    }
  }

  private resetReadyPromise(): void {
    this.readyPromise = new Promise((resolve) => {
      this.resolveReady = resolve
    })
  }

  private isFatalConnectError(error: GatewayRequestError | Error | undefined): boolean {
    if (!error) return false
    const code = error instanceof GatewayRequestError
      ? String((error.details as { code?: unknown } | undefined)?.code ?? '')
      : ''
    if (!code) return false
    return new Set([
      'AUTH_TOKEN_MISSING',
      'AUTH_BOOTSTRAP_TOKEN_INVALID',
      'AUTH_PASSWORD_MISSING',
      'AUTH_PASSWORD_MISMATCH',
      'AUTH_RATE_LIMITED',
      'PAIRING_REQUIRED',
      'CONTROL_UI_DEVICE_IDENTITY_REQUIRED',
      'DEVICE_IDENTITY_REQUIRED',
    ]).has(code)
  }

  clearStoredDeviceToken(): void {
    const identity = loadOrCreateDeviceIdentity()
    clearDeviceAuthToken({ deviceId: identity.deviceId, role: this.opts.role ?? 'operator' })
  }
}
