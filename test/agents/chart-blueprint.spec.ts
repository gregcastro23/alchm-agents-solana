// @vitest-environment node
import { existsSync, readFileSync, statSync } from 'node:fs'
import { builtinModules } from 'node:module'
import { dirname, extname, join, resolve as resolvePath } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { projectForgedAgentForPublic } from '@/lib/agents/forged-privacy-profile'
import { dbAgentToCraftedAgent } from '@/lib/historical-agents-db'
import { generateAccurateHoroscope } from '@/lib/monica/horoscope-generator'
import {
  computeLunarPhaseProfile,
  computeNatalBlueprint,
  synthesizeChartPersona,
} from '@/lib/philosophers-stone/chart-blueprint'
import { ratableFromForgedRow } from '@/lib/agents/rating'
import { FORGE_INPUT, OWNER_FREE_TEXT, forgeVessel } from './support/forge'

describe('Timezone-aware natal chart & blueprint engine', () => {
  it('honors IANA timezone & DST offsets when computing Ascendant and Houses', () => {
    const utcChart = generateAccurateHoroscope({
      year: 1991,
      month: 7,
      day: 15,
      hour: 8,
      minute: 42,
      latitude: 40.7128,
      longitude: -74.006,
    })
    const nyEdtChart = generateAccurateHoroscope({
      year: 1991,
      month: 7,
      day: 15,
      hour: 8,
      minute: 42,
      latitude: 40.7128,
      longitude: -74.006,
      timezone: 'America/New_York',
    })

    expect(utcChart.ascendant).toBeTypeOf('number')
    expect(nyEdtChart.ascendant).toBeTypeOf('number')
    // EDT is UTC-4 (~60 deg sidereal time shift -> distinct rising sign / ascendant)
    const diff = Math.abs((utcChart.ascendant ?? 0) - (nyEdtChart.ascendant ?? 0))
    expect(diff).toBeGreaterThan(30)
    expect(nyEdtChart.tropical.Ascendant.Sign.label).not.toBe(
      utcChart.tropical.Ascendant.Sign.label
    )
  })

  it('classifies all 9 lunar phase archetypes deterministically across 0-360°', () => {
    const samples = [
      [15, 'New Moon'],
      [60, 'Waxing Crescent'],
      [110, 'First Quarter'],
      [155, 'Waxing Gibbous'],
      [200, 'Full Moon'],
      [245, 'Waning Gibbous'],
      [290, 'Last Quarter'],
      [330, 'Waning Crescent'],
      [352, 'Dark Moon'],
    ] as const

    for (const [angle, expectedPhase] of samples) {
      const profile = computeLunarPhaseProfile(0, angle)
      expect(profile.phase).toBe(expectedPhase)
      expect(profile.illumination).toBeGreaterThanOrEqual(0)
      expect(profile.illumination).toBeLessThanOrEqual(100)
    }
  })

  it('synthesizes qualitative persona metadata without leaking chart placements or degrees', () => {
    const bp = computeNatalBlueprint({
      year: 1991,
      month: 3,
      day: 14,
      hour: 4,
      minute: 7,
      latitude: 35.6762,
      longitude: 139.6503,
      timezone: 'Asia/Tokyo',
    })
    const persona = synthesizeChartPersona(bp, { purpose: 'Systems Stewardship' })

    expect(persona.personalityGifts.length).toBeGreaterThanOrEqual(2)
    expect(persona.personalityShadows.length).toBeGreaterThanOrEqual(1)
    expect(persona.personalityChallenges.length).toBeGreaterThanOrEqual(1)
    expect(persona.wisdomDomains).toContain('Systems Stewardship')

    const serialized = JSON.stringify(persona)
    expect(serialized).not.toMatch(/Rising sign|Square|Opposition|Trine|℞/)
    expect(serialized).not.toContain(bp.ascendantSign)
    expect(serialized).not.toContain(bp.moonSign)
  })
})

describe('POST /api/create-agent chart-based forging', () => {
  it('produces distinct ESMS, Kalchm, Monica, 19 stats, and qualitative persona across two birth charts', async () => {
    const vesselA = await forgeVessel({
      creatorId: 'creator-chart-test',
      input: {
        name: 'Tokyo Dawn',
        purpose: 'Architectural foresight',
        stats: undefined,
        birthInfo: {
          year: 1991,
          month: 3,
          day: 14,
          hour: 4,
          minute: 7,
          latitude: 35.6762,
          longitude: 139.6503,
          timezone: 'Asia/Tokyo',
          locationName: 'Tokyo, Japan',
        },
      },
    })

    const vesselB = await forgeVessel({
      creatorId: 'creator-chart-test',
      input: {
        name: 'Summer Solstice',
        purpose: 'Solar diplomacy',
        stats: undefined,
        birthInfo: {
          year: 1985,
          month: 7,
          day: 22,
          hour: 18,
          minute: 30,
          latitude: 40.7128,
          longitude: -74.006,
          timezone: 'America/New_York',
          locationName: 'New York, NY',
        },
      },
    })

    const a = vesselA.writtenData
    const b = vesselB.writtenData

    // Distinct birth charts drive distinct ESMS + thermodynamic constants even with identical momentChart
    expect(a.spiritScore).not.toBe(b.spiritScore)
    expect(a.essenceScore).not.toBe(b.essenceScore)
    expect(a.kalchmConstant).not.toBe(b.kalchmConstant)
    expect(a.monicaConstant).not.toBe(b.monicaConstant)
    expect(a.birthLocation.name).toBe('Tokyo, Japan')
    expect(b.birthLocation.name).toBe('New York, NY')

    // Full chart-derived persona & 19 stats persisted
    for (const row of [a, b]) {
      expect(['Cardinal', 'Fixed', 'Mutable']).toContain(row.dominantModality)
      expect(Array.isArray(row.personalityGifts)).toBe(true)
      expect(row.personalityGifts.length).toBeGreaterThanOrEqual(2)
      expect(Array.isArray(row.personalityShadows)).toBe(true)
      expect(row.personalityShadows.length).toBeGreaterThanOrEqual(1)
      expect(Array.isArray(row.wisdomDomains)).toBe(true)
      expect(row.wisdomDomains.length).toBeGreaterThanOrEqual(3)
      expect(Array.isArray(row.traits)).toBe(true)

      for (const key of [
        'powerScore',
        'resonanceScore7',
        'wisdomScore',
        'charismaScore',
        'intuitionScore',
        'adaptabilityScore',
        'vitalityScore',
        'solarAgency',
        'lunarReceptivity',
        'mercurialVelocity',
        'venusianCoherence',
        'martialImpetus',
        'jovianExpansion',
        'saturnianStructure',
        'chironicAdaptation',
        'uranianSurprisal',
        'neptunianResonance',
        'plutonicIntegration',
        'kineticAlignment',
      ]) {
        expect(typeof row[key], key).toBe('number')
        expect(row[key], key).toBeGreaterThanOrEqual(0)
        expect(row[key], key).toBeLessThanOrEqual(100)
      }

      for (const body of row.natalChart.tropical.CelestialBodies.all) {
        expect(body.degrees).toBeGreaterThanOrEqual(0)
        expect(body.degrees).toBeLessThan(30)
      }

      const rated = ratableFromForgedRow(row as any)
      expect(rated).not.toBeNull()
      expect(rated!.stats.power).toBe(row.powerScore)
    }
  })

  it('preserves manual Sacred 7 stat overrides across server-side chart creation', async () => {
    const manualStats = {
      power: 91,
      resonance: 84,
      wisdom: 77,
      charisma: 68,
      intuition: 59,
      adaptability: 72,
      vitality: 88,
    }
    const { row } = await forgeVessel({ input: { stats: manualStats } })
    expect(row.powerScore).toBe(91)
    expect(row.resonanceScore7).toBe(84)
    expect(row.wisdomScore).toBe(77)
    expect(row.charismaScore).toBe(68)
    expect(row.intuitionScore).toBe(59)
    expect(row.adaptabilityScore).toBe(72)
    expect(row.vitalityScore).toBe(88)
  })

  it('strips exact birth timestamps, coordinates, timezone, and free text in projectForgedAgentForPublic', async () => {
    const { row } = await forgeVessel()
    const crafted = dbAgentToCraftedAgent(row as any)
    const pub = projectForgedAgentForPublic(crafted)
    const serialized = JSON.stringify(pub)

    expect(pub.name).toBe(FORGE_INPUT.name)
    expect(serialized).not.toContain('1987-06-24')
    expect(serialized).not.toContain('14:30')
    expect(serialized).not.toContain('America/New_York')
    expect(serialized).not.toContain(String(FORGE_INPUT.birthInfo.latitude))
    expect(serialized).not.toContain(String(FORGE_INPUT.birthInfo.longitude))
    for (const secret of Object.values(OWNER_FREE_TEXT)) {
      expect(serialized).not.toContain(secret)
    }
  })
})

describe('Client-bundle transitive import boundary for Philosopher’s Stone & Seal UI', () => {
  const ROOT = join(__dirname, '..', '..')
  const FORBIDDEN_PACKAGES = new Set(['server-only', 'pg', 'ioredis'])
  const NODE_BUILTINS = new Set<string>([
    ...builtinModules.map(m => m.replace(/^node:/, '')),
    'crypto',
    'fs',
    'path',
    'os',
    'child_process',
    'http',
    'https',
    'net',
    'tls',
    'stream',
    'url',
  ])

  function resolveRelativeOrAlias(fromFile: string, spec: string): string | null {
    const base = spec.startsWith('@/')
      ? resolvePath(ROOT, spec.slice(2))
      : spec.startsWith('.')
        ? resolvePath(dirname(fromFile), spec)
        : null
    if (!base) return null
    const candidates = [
      base,
      `${base}.ts`,
      `${base}.tsx`,
      `${base}.js`,
      `${base}.jsx`,
      join(base, 'index.ts'),
      join(base, 'index.tsx'),
      join(base, 'index.js'),
    ]
    for (const candidate of candidates) {
      try {
        if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
      } catch {
        // Ignore stat failures on non-existent candidates
      }
    }
    return null
  }

  function extractRuntimeSpecifiers(filePath: string): string[] {
    const text = readFileSync(filePath, 'utf8')
    const kind = extname(filePath) === '.tsx' ? ts.ScriptKind.TSX : ts.ScriptKind.TS
    const sf = ts.createSourceFile(filePath, text, ts.ScriptTarget.Latest, true, kind)
    const specs: string[] = []
    const visit = (node: ts.Node) => {
      if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
        const clause = node.importClause
        const isTypeOnly =
          Boolean(clause?.isTypeOnly) ||
          Boolean(
            clause &&
            !clause.name &&
            clause.namedBindings &&
            ts.isNamedImports(clause.namedBindings) &&
            clause.namedBindings.elements.length > 0 &&
            clause.namedBindings.elements.every(el => el.isTypeOnly)
          )
        if (!isTypeOnly) specs.push(node.moduleSpecifier.text)
      } else if (
        ts.isExportDeclaration(node) &&
        !node.isTypeOnly &&
        node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        const clause = node.exportClause
        const allType =
          clause &&
          ts.isNamedExports(clause) &&
          clause.elements.length > 0 &&
          clause.elements.every(el => el.isTypeOnly)
        if (!allType) specs.push(node.moduleSpecifier.text)
      } else if (
        ts.isCallExpression(node) &&
        node.arguments.length >= 1 &&
        ts.isStringLiteral(node.arguments[0]) &&
        (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
          (ts.isIdentifier(node.expression) && node.expression.text === 'require'))
      ) {
        specs.push(node.arguments[0].text)
      }
      ts.forEachChild(node, visit)
    }
    visit(sf)
    return specs
  }

  it('reaches zero server-only, DB, or Node built-in modules from chart-blueprint, ForgeWizard, and OmnichainSealPanel', () => {
    const entryPoints = [
      resolvePath(ROOT, 'lib/philosophers-stone/chart-blueprint.ts'),
      resolvePath(ROOT, 'components/alchemy/ForgeWizard.tsx'),
      resolvePath(ROOT, 'components/alchemy/OmnichainSealPanel.tsx'),
    ]
    const visited = new Set<string>()
    const violations: string[] = []
    const queue = [...entryPoints]

    while (queue.length > 0) {
      const current = queue.shift()!
      if (visited.has(current)) continue
      visited.add(current)

      for (const spec of extractRuntimeSpecifiers(current)) {
        if (spec.startsWith('node:') || NODE_BUILTINS.has(spec)) {
          violations.push(`${current} -> ${spec} (Node built-in)`)
          continue
        }
        if (FORBIDDEN_PACKAGES.has(spec) || spec.startsWith('@prisma/')) {
          violations.push(`${current} -> ${spec} (forbidden server package)`)
          continue
        }
        const resolved = resolveRelativeOrAlias(current, spec)
        if (!resolved) continue
        const rel = resolved.slice(ROOT.length + 1)
        if (rel === 'lib/db.ts' || /\.server\.[cm]?[jt]sx?$/.test(rel)) {
          violations.push(`${current} -> ${rel} (server-only module)`)
          continue
        }
        if (!visited.has(resolved)) {
          queue.push(resolved)
        }
      }
    }

    expect(visited.size).toBeGreaterThanOrEqual(5)
    expect(violations).toEqual([])
  })
})
