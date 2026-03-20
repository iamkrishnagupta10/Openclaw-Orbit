import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'

const cwd = process.cwd()
const hasSpacesInPath = /\s/.test(cwd)

function run(command, args, options = {}) {
  execFileSync(command, args, {
    stdio: 'inherit',
    cwd,
    ...options,
  })
}

const electronBuilderBin = process.platform === 'win32'
  ? join(cwd, 'node_modules', '.bin', 'electron-builder.cmd')
  : join(cwd, 'node_modules', '.bin', 'electron-builder')

if (existsSync(electronBuilderBin)) {
  if (hasSpacesInPath) {
    console.warn('[postinstall] Skipping electron-builder install-app-deps because native rebuilds can fail in paths with spaces.')
  } else {
    run(electronBuilderBin, ['install-app-deps'])
  }
} else {
  console.warn('[postinstall] electron-builder not found, skipping native dependency rebuild.')
}

run('bash', [join(cwd, 'scripts', 'patch-dev-icon.sh')])
