import { spawn } from 'node:child_process'
import { accessSync, constants, realpathSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export function resolveNodeRuntime(pathValue, bunExecutable) {
  const bun = realpathSync(bunExecutable)
  const executableName = process.platform === 'win32' ? 'node.exe' : 'node'
  const directories = pathValue.split(delimiter).filter(Boolean)
  const usableDirectories = directories.filter(directory => {
    try {
      // `bun --bun run` inserts a node symlink to Bun at the front of PATH.
      return realpathSync(join(directory, executableName)) !== bun
    } catch {
      return true
    }
  })

  for (const directory of usableDirectories) {
    const candidate = join(directory, executableName)
    try {
      accessSync(candidate, constants.X_OK)
      return { executable: candidate, path: usableDirectories.join(delimiter) }
    } catch {
      // Continue searching for the real Node installation.
    }
  }

  throw new Error('A Node.js installation on PATH is required for the Next.js development server.')
}

if (import.meta.main) {
  const runtime = resolveNodeRuntime(process.env.PATH ?? '', process.execPath)
  const nextCli = fileURLToPath(new URL('../node_modules/next/dist/bin/next', import.meta.url))
  const child = spawn(
    runtime.executable,
    ['--max-old-space-size=4096', nextCli, 'dev', '--turbopack', ...process.argv.slice(2)],
    {
      stdio: 'inherit',
      env: { ...process.env, PATH: runtime.path, npm_node_execpath: runtime.executable },
    }
  )

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => child.kill(signal))
  }
  child.on('error', error => {
    console.error(error.message)
    process.exitCode = 1
  })
  child.on('exit', (code, signal) => {
    process.exitCode = code ?? (signal === 'SIGINT' ? 130 : signal === 'SIGTERM' ? 143 : 1)
  })
}
