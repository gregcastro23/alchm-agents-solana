#!/usr/bin/env bun
/**
 * Idempotent Database Rebuild CLI for Canonical `esms-v2.0` Cutover.
 *
 * Strictly defaults to read-only `--dry-run`; refuses any DB mutations unless
 * `--apply` is explicitly supplied. Must run with `TZ=UTC`.
 *
 * Usage:
 *   TZ=UTC bun --env-file=.env.development.local run scripts/backfillEsmsV2.ts --dry-run
 *   TZ=UTC bun --env-file=.env.development.local run scripts/backfillEsmsV2.ts --dry-run --limit=100
 *   TZ=UTC bun --env-file=.env.development.local run scripts/backfillEsmsV2.ts --apply
 */

import { PrismaClient, type Prisma } from '@prisma/client'
import {
  BACKFILL_TABLES,
  TARGET_PHYSICS_VERSION,
  assertUtcTimezone,
  computeMoverRecord,
  extractExistingEsmsVector,
  extractV2PositionsFromChartJson,
  isAlreadyV2AndAligned,
  isRecord,
  parseCliArgs,
  readStoredPhysicsVersion,
  recomputeEsmsV2State,
  resolveBirthSectFromRow,
  summarizeDeltas,
  type BackfillCliOptions,
  type BackfillTableName,
  type MoverRecord,
  type RecomputedEsmsV2State,
  type TableAuditSummary,
} from './lib/backfillEsmsV2Helpers'

const prisma = new PrismaClient()

function emptySummary(table: BackfillTableName): TableAuditSummary {
  return {
    table,
    scanned: 0,
    needsUpdate: 0,
    alreadyV2Skipped: 0,
    unparseable: 0,
    malformedSamples: [],
  }
}

function recordMalformed(summary: TableAuditSummary, sample: string): void {
  summary.unparseable += 1
  if (summary.malformedSamples.length < 5) {
    summary.malformedSamples.push(sample)
  }
}

function stampChartJsonV2(rawChart: unknown, state: RecomputedEsmsV2State): Prisma.InputJsonValue {
  const base: Record<string, unknown> = isRecord(rawChart) ? { ...rawChart } : {}
  base.physicsVersion = TARGET_PHYSICS_VERSION
  base.esmsResidual = {
    Spirit: state.residual.spirit,
    Essence: state.residual.essence,
    Matter: state.residual.matter,
    Substance: state.residual.substance,
  }
  base.esms = {
    Spirit: state.esms.spirit,
    Essence: state.esms.essence,
    Matter: state.esms.matter,
    Substance: state.esms.substance,
  }
  base['Alchemy Effects'] = {
    ...(isRecord(base['Alchemy Effects']) ? base['Alchemy Effects'] : {}),
    'Total Spirit': state.esms.spirit,
    'Total Essence': state.esms.essence,
    'Total Matter': state.esms.matter,
    'Total Substance': state.esms.substance,
    'A #':
      state.esms.spirit + state.esms.essence + state.esms.matter + state.esms.substance,
  }
  return base as Prisma.InputJsonValue
}

async function processUserNatalCharts(
  opts: BackfillCliOptions,
  movers: MoverRecord[]
): Promise<TableAuditSummary> {
  const summary = emptySummary('user_natal_charts')
  const rows = await prisma.user_natal_charts.findMany({
    ...(opts.limit ? { take: opts.limit } : {}),
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      userId: true,
      chartName: true,
      birthDate: true,
      birthTime: true,
      planets: true,
      spiritScore: true,
      essenceScore: true,
      matterScore: true,
      substanceScore: true,
      monicaConstant: true,
      dominantElement: true,
      preferences: true,
    },
  })

  for (const row of rows) {
    summary.scanned += 1
    const positions = extractV2PositionsFromChartJson({ planets: row.planets }, row.planets)
    if (!positions) {
      recordMalformed(summary, `${row.id} (${row.chartName}): missing/unparseable planets`)
      continue
    }

    const diurnal = resolveBirthSectFromRow(row.birthDate, row.birthTime)
    const state = recomputeEsmsV2State(positions, diurnal)
    const oldVersion = readStoredPhysicsVersion(row.preferences)
    const before = extractExistingEsmsVector(row as unknown as Record<string, unknown>)

    if (isAlreadyV2AndAligned(oldVersion, before, state.esms)) {
      summary.alreadyV2Skipped += 1
      continue
    }

    summary.needsUpdate += 1
    movers.push(
      computeMoverRecord(
        'user_natal_charts',
        row.id,
        `${row.chartName} [${row.userId}]`,
        oldVersion,
        before,
        state.esms
      )
    )

    if (opts.apply) {
      const nextPrefs = {
        ...(isRecord(row.preferences) ? row.preferences : {}),
        physicsVersion: TARGET_PHYSICS_VERSION,
        esmsResidual: state.residual,
      }
      await prisma.user_natal_charts.update({
        where: { id: row.id },
        data: {
          spiritScore: state.esms.spirit,
          essenceScore: state.esms.essence,
          matterScore: state.esms.matter,
          substanceScore: state.esms.substance,
          dominantElement: state.dominantElement,
          ...(state.monica !== null && Number.isFinite(state.monica)
            ? { monicaConstant: state.monica }
            : {}),
          preferences: nextPrefs as Prisma.InputJsonValue,
        },
      })
    }
  }

  return summary
}

async function processHistoricalAgents(
  opts: BackfillCliOptions,
  movers: MoverRecord[]
): Promise<TableAuditSummary> {
  const summary = emptySummary('historical_agents')
  const rows = await prisma.historical_agents.findMany({
    ...(opts.limit ? { take: opts.limit } : {}),
    orderBy: { agentId: 'asc' },
    select: {
      id: true,
      agentId: true,
      name: true,
      birthDate: true,
      birthTime: true,
      natalChart: true,
      spiritScore: true,
      essenceScore: true,
      matterScore: true,
      substanceScore: true,
      kalchmConstant: true,
      monicaConstant: true,
      dominantElement: true,
    },
  })

  for (const row of rows) {
    summary.scanned += 1
    const positions = extractV2PositionsFromChartJson(row.natalChart)
    if (!positions) {
      recordMalformed(summary, `${row.agentId}: missing/unparseable natalChart planets`)
      continue
    }

    const diurnal = resolveBirthSectFromRow(row.birthDate, row.birthTime, row.natalChart)
    const state = recomputeEsmsV2State(positions, diurnal)
    const oldVersion = readStoredPhysicsVersion(row.natalChart)
    const before = extractExistingEsmsVector(
      row as unknown as Record<string, unknown>,
      row.natalChart
    )

    if (isAlreadyV2AndAligned(oldVersion, before, state.esms)) {
      summary.alreadyV2Skipped += 1
      continue
    }

    summary.needsUpdate += 1
    movers.push(
      computeMoverRecord(
        'historical_agents',
        row.id,
        `${row.agentId} (${row.name})`,
        oldVersion,
        before,
        state.esms
      )
    )

    if (opts.apply) {
      await prisma.historical_agents.update({
        where: { id: row.id },
        data: {
          spiritScore: state.esms.spirit,
          essenceScore: state.esms.essence,
          matterScore: state.esms.matter,
          substanceScore: state.esms.substance,
          kalchmConstant: state.kalchm,
          ...(state.monica !== null && Number.isFinite(state.monica)
            ? { monicaConstant: state.monica }
            : {}),
          dominantElement: state.dominantElement,
          natalChart: stampChartJsonV2(row.natalChart, state),
        },
      })
    }
  }

  return summary
}

async function processUserProfiles(
  opts: BackfillCliOptions,
  movers: MoverRecord[]
): Promise<TableAuditSummary> {
  const summary = emptySummary('user_profiles')
  const rows = await prisma.user_profiles.findMany({
    ...(opts.limit ? { take: opts.limit } : {}),
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      userId: true,
      birthDate: true,
      birthTime: true,
      natalChart: true,
      natalPositions: true,
      monicaConstant: true,
      dominantElement: true,
    },
  })

  for (const row of rows) {
    summary.scanned += 1
    const positions = extractV2PositionsFromChartJson(row.natalChart, row.natalPositions)
    if (!positions) {
      recordMalformed(summary, `${row.userId}: missing natalChart/natalPositions`)
      continue
    }

    const diurnal = resolveBirthSectFromRow(row.birthDate, row.birthTime, row.natalChart)
    const state = recomputeEsmsV2State(positions, diurnal)
    const oldVersion = readStoredPhysicsVersion(row.natalChart)
    const before = extractExistingEsmsVector(row.natalChart)

    if (isAlreadyV2AndAligned(oldVersion, before, state.esms)) {
      summary.alreadyV2Skipped += 1
      continue
    }

    summary.needsUpdate += 1
    movers.push(
      computeMoverRecord('user_profiles', row.id, `user:${row.userId}`, oldVersion, before, state.esms)
    )

    if (opts.apply) {
      await prisma.user_profiles.update({
        where: { id: row.id },
        data: {
          natalChart: stampChartJsonV2(row.natalChart, state),
          dominantElement: state.dominantElement,
          ...(state.monica !== null && Number.isFinite(state.monica)
            ? { monicaConstant: state.monica }
            : {}),
        },
      })
    }
  }

  return summary
}

async function processCreatedAgents(
  opts: BackfillCliOptions,
  movers: MoverRecord[]
): Promise<TableAuditSummary> {
  const summary = emptySummary('created_agents')
  const rows = await prisma.created_agents.findMany({
    ...(opts.limit ? { take: opts.limit } : {}),
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      creatorId: true,
      sourceType: true,
      birthChart: true,
      momentChart: true,
      monicaConstant: true,
    },
  })

  for (const row of rows) {
    summary.scanned += 1
    const chartSource = isRecord(row.birthChart) ? row.birthChart : row.momentChart
    const positions = extractV2PositionsFromChartJson(chartSource)
    if (!positions) {
      recordMalformed(summary, `${row.id} (${row.sourceType}): missing birthChart/momentChart planets`)
      continue
    }

    const diurnal = resolveBirthSectFromRow(null, null, chartSource)
    const state = recomputeEsmsV2State(positions, diurnal)
    const oldVersion = readStoredPhysicsVersion(row.birthChart, row.momentChart)
    const before = extractExistingEsmsVector(row.birthChart, row.momentChart)

    if (isAlreadyV2AndAligned(oldVersion, before, state.esms)) {
      summary.alreadyV2Skipped += 1
      continue
    }

    summary.needsUpdate += 1
    movers.push(
      computeMoverRecord(
        'created_agents',
        row.id,
        `${row.sourceType}:${row.id}`,
        oldVersion,
        before,
        state.esms
      )
    )

    if (opts.apply) {
      const nextMoment = isRecord(row.momentChart)
        ? stampChartJsonV2(row.momentChart, state)
        : (row.momentChart as Prisma.InputJsonValue)
      const nextBirth = isRecord(row.birthChart)
        ? stampChartJsonV2(row.birthChart, state)
        : undefined
      await prisma.created_agents.update({
        where: { id: row.id },
        data: {
          ...(nextBirth ? { birthChart: nextBirth } : {}),
          momentChart: nextMoment,
          ...(state.monica !== null && Number.isFinite(state.monica)
            ? { monicaConstant: state.monica }
            : {}),
        },
      })
    }
  }

  return summary
}

async function processAgentAttachments(
  opts: BackfillCliOptions,
  movers: MoverRecord[]
): Promise<TableAuditSummary> {
  const summary = emptySummary('agent_attachments')
  const rows = await prisma.agent_attachments.findMany({
    ...(opts.limit ? { take: opts.limit } : {}),
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      agentId: true,
      name: true,
      birthDate: true,
      birthTime: true,
      natalChart: true,
      planetaryPositions: true,
      alchmData: true,
    },
  })

  for (const row of rows) {
    summary.scanned += 1
    const positions = extractV2PositionsFromChartJson(row.natalChart, row.planetaryPositions)
    if (!positions) {
      recordMalformed(summary, `${row.id} (${row.agentId}/${row.name}): no planetary positions`)
      continue
    }

    const diurnal = resolveBirthSectFromRow(row.birthDate, row.birthTime, row.natalChart)
    const state = recomputeEsmsV2State(positions, diurnal)
    const oldVersion = readStoredPhysicsVersion(row.alchmData, row.natalChart)
    const before = extractExistingEsmsVector(row.alchmData, row.natalChart)

    if (isAlreadyV2AndAligned(oldVersion, before, state.esms)) {
      summary.alreadyV2Skipped += 1
      continue
    }

    summary.needsUpdate += 1
    movers.push(
      computeMoverRecord(
        'agent_attachments',
        row.id,
        `${row.agentId}:${row.name}`,
        oldVersion,
        before,
        state.esms
      )
    )

    if (opts.apply) {
      await prisma.agent_attachments.update({
        where: { id: row.id },
        data: {
          alchmData: stampChartJsonV2(row.alchmData, state),
          ...(isRecord(row.natalChart) ? { natalChart: stampChartJsonV2(row.natalChart, state) } : {}),
        },
      })
    }
  }

  return summary
}

async function processTemporalAnalysisCache(opts: BackfillCliOptions): Promise<TableAuditSummary> {
  const summary = emptySummary('temporal_analysis_cache')
  const now = new Date()
  const rows = await prisma.temporal_analysis_cache.findMany({
    ...(opts.limit ? { take: opts.limit } : {}),
    where: { expiresAt: { gt: now } },
    select: { id: true, queryHash: true, resultData: true },
  })

  for (const row of rows) {
    summary.scanned += 1
    const ver = readStoredPhysicsVersion(row.resultData)
    if (ver === TARGET_PHYSICS_VERSION) {
      summary.alreadyV2Skipped += 1
      continue
    }
    summary.needsUpdate += 1
    if (opts.apply) {
      await prisma.temporal_analysis_cache.update({
        where: { id: row.id },
        data: { expiresAt: new Date(0) },
      })
    }
  }

  return summary
}

async function auditConsciousnessSnapshots(opts: BackfillCliOptions): Promise<TableAuditSummary> {
  const summary = emptySummary('consciousness_snapshots')
  // Historical telemetry snapshots remain immutable; audit count only
  const rows = await prisma.consciousness_snapshots.findMany({
    ...(opts.limit ? { take: opts.limit } : {}),
    orderBy: { timestamp: 'desc' },
    select: { id: true, activeModifiers: true },
  })
  summary.scanned = rows.length
  for (const row of rows) {
    if (row.activeModifiers.includes(TARGET_PHYSICS_VERSION)) {
      summary.alreadyV2Skipped += 1
    } else {
      summary.needsUpdate += 1
    }
  }
  return summary
}

function fmtNum(n: number): string {
  return (n >= 0 ? '+' : '') + n.toFixed(4)
}

async function main() {
  assertUtcTimezone()
  const opts = parseCliArgs(process.argv.slice(2))

  console.log(
    `=== esms-v2.0 DB Backfill (${opts.dryRun ? 'DRY-RUN — READ-ONLY' : 'APPLY — WRITING CHANGES'}) ===`
  )
  console.log(
    `TZ=UTC | Target physicsVersion=${TARGET_PHYSICS_VERSION} | limit=${opts.limit ?? 'none'} | table=${opts.table ?? 'all'}\n`
  )

  const selectedTables = opts.table ? [opts.table] : [...BACKFILL_TABLES]
  const summaries: TableAuditSummary[] = []
  const movers: MoverRecord[] = []

  for (const table of selectedTables) {
    if (table === 'user_natal_charts') summaries.push(await processUserNatalCharts(opts, movers))
    else if (table === 'historical_agents') summaries.push(await processHistoricalAgents(opts, movers))
    else if (table === 'user_profiles') summaries.push(await processUserProfiles(opts, movers))
    else if (table === 'created_agents') summaries.push(await processCreatedAgents(opts, movers))
    else if (table === 'agent_attachments') summaries.push(await processAgentAttachments(opts, movers))
    else if (table === 'temporal_analysis_cache') {
      summaries.push(await processTemporalAnalysisCache(opts))
    } else if (table === 'consciousness_snapshots') {
      summaries.push(await auditConsciousnessSnapshots(opts))
    }
  }

  const totals = summaries.reduce(
    (acc, s) => ({
      scanned: acc.scanned + s.scanned,
      needsUpdate: acc.needsUpdate + s.needsUpdate,
      alreadyV2Skipped: acc.alreadyV2Skipped + s.alreadyV2Skipped,
      unparseable: acc.unparseable + s.unparseable,
    }),
    { scanned: 0, needsUpdate: 0, alreadyV2Skipped: 0, unparseable: 0 }
  )

  console.log('--- Table Audit Summary ---')
  for (const s of summaries) {
    console.log(
      `${s.table.padEnd(25)} scanned=${s.scanned} needsUpdate=${s.needsUpdate} alreadyV2Skipped=${s.alreadyV2Skipped} unparseable=${s.unparseable}`
    )
    for (const err of s.malformedSamples) {
      console.log(`  [malformed sample] ${err}`)
    }
  }
  console.log(
    `TOTAL                     scanned=${totals.scanned} needsUpdate=${totals.needsUpdate} alreadyV2Skipped=${totals.alreadyV2Skipped} unparseable=${totals.unparseable}\n`
  )

  const deltaStats = summarizeDeltas(movers)
  console.log(`--- Per-Axis ESMS Deltas (${deltaStats.comparableCount} comparable rows) ---`)
  for (const axis of ['spirit', 'essence', 'matter', 'substance', 'l1'] as const) {
    const st = deltaStats.perAxis[axis]
    console.log(
      `${axis.padEnd(10)} min=${fmtNum(st.min)}  median=${fmtNum(st.median)}  max=${fmtNum(st.max)}`
    )
  }

  console.log('\n--- Top 5 Largest Movers (by L1 delta) ---')
  if (deltaStats.top5Movers.length === 0) {
    console.log('(no comparable rows needing recompute)')
  } else {
    deltaStats.top5Movers.forEach((m, idx) => {
      console.log(
        `${idx + 1}. [${m.table}] ${m.label} (${m.oldVersion ?? 'unstamped'} -> ${TARGET_PHYSICS_VERSION}) L1=${m.l1Delta.toFixed(4)} | dS=${fmtNum(m.deltas.spirit)} dE=${fmtNum(m.deltas.essence)} dM=${fmtNum(m.deltas.matter)} dSu=${fmtNum(m.deltas.substance)}`
      )
    })
  }

  if (opts.dryRun) {
    console.log('\nDRY-RUN COMPLETE: 0 database writes executed. Pass --apply only after review.')
  }
}

main()
  .catch(err => {
    console.error('Backfill failed:', err)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
