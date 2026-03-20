import { execFile } from 'child_process'
import type { RunOptions } from '../../shared/types'
import { getShellEnv } from './shell-env'

export interface CliFallbackResult {
  text: string
  durationMs: number
}

export function runOpenClawCliFallback(options: RunOptions): Promise<CliFallbackResult> {
  const startedAt = Date.now()
  const args = ['agent', '--message', options.prompt]
  args.push('--agent', options.agentId || 'main')
  if (options.sessionKey || options.sessionId) {
    args.push('--session-id', options.sessionKey ?? options.sessionId!)
  }
  if (options.thinkingLevel) {
    args.push('--thinking', options.thinkingLevel)
  }
  if (options.deliver) {
    args.push('--deliver')
  }

  return new Promise((resolve, reject) => {
    execFile('openclaw', args, {
      cwd: options.projectPath,
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024,
      timeout: 10 * 60 * 1000,
      env: getShellEnv(),
    }, (err, stdout, stderr) => {
      if (err) {
        reject(new Error(stderr?.trim() || err.message))
        return
      }
      resolve({
        text: stdout.trim(),
        durationMs: Date.now() - startedAt,
      })
    })
  })
}
