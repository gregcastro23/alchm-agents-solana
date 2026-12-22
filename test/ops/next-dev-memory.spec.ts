// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import nextConfig from '../../next.config.mjs'

describe('Next development server memory configuration', () => {
  it('uses Node and the incremental Turbopack graph for the normal dev command', () => {
    const manifest = JSON.parse(
      readFileSync(new URL('../../package.json', import.meta.url), 'utf8')
    )
    expect(manifest.scripts.dev).toMatch(/^node --max-old-space-size=4096 /)
    expect(manifest.scripts.dev).toContain('next dev --turbopack')
    expect(nextConfig.experimental.turbopackMemoryLimit).toBe(3 * 1024 ** 3)
    expect(manifest.scripts.build).toBe('next build')
  })
})
