// @vitest-environment node
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import nextConfig from '../../next.config.mjs'
import { resolveNodeRuntime } from '../../scripts/next-dev.mjs'

describe('Next development server memory configuration', () => {
  it('uses Node and the incremental Turbopack graph for the normal dev command', () => {
    const manifest = JSON.parse(
      readFileSync(new URL('../../package.json', import.meta.url), 'utf8')
    )
    expect(manifest.scripts.dev).toBe('bun scripts/next-dev.mjs')
    const launcher = readFileSync(new URL('../../scripts/next-dev.mjs', import.meta.url), 'utf8')
    expect(launcher).toContain("'--max-old-space-size=4096'")
    expect(launcher).toContain("'dev', '--turbopack'")
    expect(nextConfig.experimental.turbopackMemoryLimit).toBe(3 * 1024 ** 3)
    expect(manifest.scripts.build).toBe('next build')
  })

  it('skips the Node executable that bun --bun inserts before the real Node', () => {
    const folder = mkdtempSync(join(tmpdir(), 'alchm-node-runtime-'))
    try {
      const shim = join(folder, 'shim')
      const bin = join(folder, 'bin')
      const bun = join(folder, 'bun')
      const nodeName = process.platform === 'win32' ? 'node.exe' : 'node'
      mkdirSync(shim)
      mkdirSync(bin)
      writeFileSync(bun, '', { mode: 0o755 })
      symlinkSync(bun, join(shim, nodeName))
      writeFileSync(join(bin, nodeName), '', { mode: 0o755 })

      expect(resolveNodeRuntime([shim, bin].join(delimiter), bun)).toEqual({
        executable: join(bin, nodeName),
        path: bin,
      })
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })
})
