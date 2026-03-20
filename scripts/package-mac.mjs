import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, extname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const projectRoot = resolve(scriptDir, '..')
const stageRoot = join(tmpdir(), `openclaw-orbit-packaging-${Date.now()}-${process.pid}`)
const stageProjectRoot = join(stageRoot, 'app')
const releaseRoot = join(projectRoot, 'release')
const packageJson = JSON.parse(readFileSync(join(projectRoot, 'package.json'), 'utf8'))
const releaseVersion = packageJson.version || '0.0.0'
const versionedReleaseRoot = join(releaseRoot, `v${releaseVersion}`)
const stalePackagePaths = [
  join(projectRoot, 'dist', 'mac'),
  join(projectRoot, 'dist', 'mac-arm64'),
  join(projectRoot, 'dist', 'mac-universal'),
]

const EXCLUDED_ROOTS = new Set([
  '.git',
  'dist',
  'release',
  'node_modules',
])

function firstPathSegment(pathname) {
  const [segment] = pathname.split(/[\\/]/)
  return segment
}

function shouldCopy(sourcePath) {
  const rel = relative(projectRoot, sourcePath)
  if (!rel || rel === '') return true

  const first = firstPathSegment(rel)
  if (EXCLUDED_ROOTS.has(first)) return false

  if (rel === '.DS_Store') return false
  if (rel.startsWith('node_modules/.cache/')) return false
  if (rel.startsWith('node_modules/electron/dist/Electron.app/Contents/Frameworks/Electron Framework.framework/Versions/')) {
    return true
  }

  return true
}

function run(command, args, cwd) {
  const result = spawnSync(command, args, {
    cwd,
    stdio: 'inherit',
    env: {
      ...process.env,
      CSC_IDENTITY_AUTO_DISCOVERY: 'false',
    },
  })

  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}

function killRunningOrbitCopies() {
  spawnSync('pkill', ['-f', 'OpenClaw Orbit.app/Contents/MacOS/OpenClaw Orbit'], {
    cwd: projectRoot,
    stdio: 'ignore',
  })
}

function findAppBundle(rootDir) {
  const entries = readdirSync(rootDir, { withFileTypes: true })
  for (const entry of entries) {
    const fullPath = join(rootDir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name.endsWith('.app')) return fullPath
      const nested = findAppBundle(fullPath)
      if (nested) return nested
    }
  }
  return null
}

function copyAppBundle(sourcePath, targetPath) {
  rmSync(targetPath, { recursive: true, force: true })
  run('ditto', [sourcePath, targetPath], projectRoot)
}

function signAppBundle(appPath) {
  run('codesign', ['--force', '--deep', '--sign', '-', appPath], projectRoot)
  run('codesign', ['--verify', '--deep', '--strict', '--verbose=4', appPath], projectRoot)
}

function zipAppBundle(appPath, zipPath) {
  rmSync(zipPath, { force: true })
  run('ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', appPath, zipPath], dirname(appPath))
}

function sha256ForFile(pathname) {
  return createHash('sha256').update(readFileSync(pathname)).digest('hex')
}

function writeInstallGuide(destinationDir, copiedArtifacts) {
  const dmgName = copiedArtifacts.find((pathname) => extname(pathname).toLowerCase() === '.dmg')
  const zipName = copiedArtifacts.find((pathname) => extname(pathname).toLowerCase() === '.zip')
  const installSteps = dmgName
    ? `1. Open the .dmg file.
2. Drag OpenClaw Orbit into Applications.
3. Open OpenClaw Orbit from Applications.`
    : `1. Open the .zip file.
2. Move OpenClaw Orbit.app into Applications.
3. Open OpenClaw Orbit from Applications.`
  const guide = `OpenClaw Orbit for macOS
Version: ${releaseVersion}

Share this folder with users. It contains:
- OpenClaw Orbit.app
- ${dmgName ? basename(dmgName) : 'No DMG in this build'}
- ${zipName ? basename(zipName) : 'a .zip build'}

Recommended install steps for users:
${installSteps}
4. If macOS warns that the app was downloaded from the internet, right-click the app and choose Open once.
5. Follow the in-app setup. Orbit will guide OpenClaw install, account connection, and recommended helpers.

Best file to share:
- ${dmgName ? '.dmg for most users' : '.zip for most users in this build'}
- OpenClaw Orbit.app if the user wants the direct app bundle

Notes:
- This build is ad-hoc signed for stable local launch, but it is not notarized.
- On first launch, macOS Gatekeeper may still ask for confirmation.
`

  writeFileSync(join(destinationDir, 'INSTALL-OpenClaw-Orbit.txt'), guide)
}

for (const stalePath of stalePackagePaths) {
  rmSync(stalePath, { recursive: true, force: true })
}

killRunningOrbitCopies()
rmSync(stageRoot, { recursive: true, force: true })
rmSync(versionedReleaseRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
mkdirSync(stageProjectRoot, { recursive: true })
mkdirSync(releaseRoot, { recursive: true })
mkdirSync(versionedReleaseRoot, { recursive: true })

cpSync(projectRoot, stageProjectRoot, {
  recursive: true,
  filter: shouldCopy,
})

run('npm', ['ci'], stageProjectRoot)
run('npm', ['run', 'build'], stageProjectRoot)
run('npx', ['electron-builder', '--mac', 'dir'], stageProjectRoot)

const stageReleaseRoot = join(stageProjectRoot, 'release')
if (!existsSync(stageReleaseRoot) || !statSync(stageReleaseRoot).isDirectory()) {
  console.error('electron-builder did not produce a release directory.')
  process.exit(1)
}

const appBundle = findAppBundle(stageReleaseRoot)
if (!appBundle) {
  console.error('Could not find a built .app bundle in the release output.')
  process.exit(1)
}

const copiedArtifacts = []
const signedAppPath = join(versionedReleaseRoot, basename(appBundle))
copyAppBundle(appBundle, signedAppPath)
signAppBundle(signedAppPath)
copiedArtifacts.push(signedAppPath)

const zipArtifactPath = join(
  versionedReleaseRoot,
  `${packageJson.build.productName}-${releaseVersion}-${process.arch}.zip`,
)
zipAppBundle(signedAppPath, zipArtifactPath)
copiedArtifacts.push(zipArtifactPath)

const checksumTargets = copiedArtifacts.filter((pathname) => {
  const ext = extname(pathname).toLowerCase()
  return ext === '.dmg' || ext === '.zip'
})

if (checksumTargets.length > 0) {
  const checksumLines = checksumTargets
    .filter((pathname) => existsSync(pathname))
    .map((pathname) => `${sha256ForFile(pathname)}  ${basename(pathname)}`)
  writeFileSync(join(versionedReleaseRoot, 'SHA256SUMS.txt'), `${checksumLines.join('\n')}\n`)
}

writeInstallGuide(versionedReleaseRoot, copiedArtifacts)
writeFileSync(
  join(releaseRoot, 'LATEST.txt'),
  `Latest packaged release: v${releaseVersion}\nLocation: ${versionedReleaseRoot}\n`,
)

console.log('Packaged artifacts:')
for (const pathname of copiedArtifacts) {
  console.log(`- ${pathname}`)
}
