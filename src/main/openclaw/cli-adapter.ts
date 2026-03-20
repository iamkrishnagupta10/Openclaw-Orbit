import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import type { UsageData } from '../../shared/types'
import { getShellEnv } from './shell-env'

export type CliSendResult = {
  text: string
  durationMs: number
  usage: UsageData
}

type RunningProcess = {
  child: ChildProcessWithoutNullStreams
  startedAt: number
}

function parseJsonPayload(stdout: string): CliSendResult | null {
  try {
    const parsed = JSON.parse(stdout) as {
      payloads?: Array<{ text?: string | null }>
      meta?: { durationMs?: number }
    }
    const text = Array.isArray(parsed.payloads)
      ? parsed.payloads.map((payload) => payload?.text || '').join('\n').trim()
      : ''
    return {
      text,
      durationMs: typeof parsed.meta?.durationMs === 'number' ? parsed.meta.durationMs : 0,
      usage: {},
    }
  } catch {
    return null
  }
}

export class CliAdapter {
  private readonly running = new Map<string, RunningProcess>()

  async send(params: {
    requestId: string
    message: string
    agentId?: string
    model?: string
    thinkingLevel?: string | null
    verboseLevel?: string | null
  }): Promise<CliSendResult> {
    const args = ['agent', '--local', '--json', '--message', params.message]

    args.push('--agent', params.agentId || 'main')
    if (params.thinkingLevel && params.thinkingLevel !== 'adaptive') {
      args.push('--thinking', params.thinkingLevel)
    }
    if (params.verboseLevel === 'on' || params.verboseLevel === 'off') {
      args.push('--verbose', params.verboseLevel)
    }

    return await new Promise<CliSendResult>((resolve, reject) => {
      const child = spawn('openclaw', args, {
        env: getShellEnv(),
        stdio: 'pipe',
      })
      const startedAt = Date.now()
      let stdout = ''
      let stderr = ''

      this.running.set(params.requestId, { child, startedAt })

      child.stdout.on('data', (chunk) => {
        stdout += chunk.toString('utf8')
      })
      child.stderr.on('data', (chunk) => {
        stderr += chunk.toString('utf8')
      })
      child.on('error', (error) => {
        this.running.delete(params.requestId)
        reject(error)
      })
      child.on('close', (code, signal) => {
        this.running.delete(params.requestId)
        if (signal === 'SIGINT' || signal === 'SIGTERM') {
          reject(new Error('CLI run aborted.'))
          return
        }
        if (code !== 0) {
          reject(new Error(stderr.trim() || `OpenClaw CLI exited with code ${code}`))
          return
        }

        const parsed = parseJsonPayload(stdout.trim())
        if (parsed) {
          resolve(parsed.durationMs > 0 ? parsed : { ...parsed, durationMs: Date.now() - startedAt })
          return
        }

        resolve({
          text: stdout.trim(),
          durationMs: Date.now() - startedAt,
          usage: {},
        })
      })
    })
  }

  abort(requestId: string): boolean {
    const running = this.running.get(requestId)
    if (!running) return false
    running.child.kill('SIGTERM')
    this.running.delete(requestId)
    return true
  }
}
