import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const APP_DIR = path.resolve(process.cwd(), 'app')
const ROUTE_OR_PAGE_RE = /^(route|page)\.(ts|tsx|js|jsx)$/
const ROUTE_GROUP_OR_SLOT_RE = /^(\(.+\)|@.+)$/
const DYNAMIC_SEGMENT_RE = /^\[.+\]$/

function collectRouteAndPageFiles(dir: string): string[] {
  const results: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...collectRouteAndPageFiles(fullPath))
    } else if (entry.isFile() && ROUTE_OR_PAGE_RE.test(entry.name)) {
      results.push(fullPath)
    }
  }
  return results
}

function normalizeAppSegments(filePath: string): string[] {
  const relDir = path.relative(APP_DIR, path.dirname(filePath))
  if (!relDir || relDir === '.') return []
  return relDir
    .split(path.sep)
    .filter(Boolean)
    .filter(seg => !ROUTE_GROUP_OR_SLOT_RE.test(seg))
}

describe('Next.js App Router dynamic segment consistency', () => {
  it('uses a single consistent dynamic parameter name per URL prefix across all routes and pages', () => {
    const files = collectRouteAndPageFiles(APP_DIR)
    expect(files.length).toBeGreaterThan(0)

    // Map: normalized parent prefix -> Map<dynamic segment name, relative file paths[]>
    const dynamicByPrefix = new Map<string, Map<string, string[]>>()

    for (const file of files) {
      const segments = normalizeAppSegments(file)
      const relFile = path.relative(process.cwd(), file)

      for (let i = 0; i < segments.length; i += 1) {
        const seg = segments[i]
        if (!DYNAMIC_SEGMENT_RE.test(seg)) continue

        const prefix = '/' + segments.slice(0, i).join('/')
        let bySlug = dynamicByPrefix.get(prefix)
        if (!bySlug) {
          bySlug = new Map()
          dynamicByPrefix.set(prefix, bySlug)
        }
        const list = bySlug.get(seg) ?? []
        list.push(relFile)
        bySlug.set(seg, list)
      }
    }

    const conflicts: string[] = []
    for (const [prefix, bySlug] of dynamicByPrefix.entries()) {
      if (bySlug.size > 1) {
        const details = Array.from(bySlug.entries())
          .map(([slugName, paths]) => `${slugName} (${paths.join(', ')})`)
          .join(' vs ')
        conflicts.push(`Prefix "${prefix}" has conflicting dynamic segments: ${details}`)
      }
    }

    expect(conflicts, conflicts.join('\n')).toEqual([])
  })
})
