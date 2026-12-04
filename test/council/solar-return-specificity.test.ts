/** @vitest-environment node */
import { describe, expect, it } from 'vitest'
import { containsForbiddenTelemetry } from '@/lib/agents/council/council-schema'
import { createSolarReturnBriefingEdition } from '@/lib/agents/council/solar-return-episode'
import { SolarReturnCouncilEditionSchema } from '@/lib/agents/council/solar-return-edition-schema'
import { fetchSolarReturnSky } from '@/lib/agents/council/solar-return-sky'
import { COUNCIL_PLANETS } from '@/lib/agents/council/solar-return-types'

function extractWordNgrams(text: string, n: number): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
  const grams = new Set<string>()
  for (let i = 0; i <= words.length - n; i++) {
    grams.add(words.slice(i, i + n).join(' '))
  }
  return grams
}

describe('Solar Return Placement Specificity & Dual-Sky Synthesis', () => {
  it('generates a 13-turn full-roster edition with zero shared planetary boilerplate and no forbidden telemetry', async () => {
    const telemetry = await fetchSolarReturnSky(new Date('2026-10-27T12:00:00Z'), {
      preferSwiss: false,
      yearsAgo: 1,
    })

    expect(telemetry.returnAspects?.length).toBeGreaterThan(0)
    expect(telemetry.referenceAspects?.length).toBeGreaterThan(0)
    expect(telemetry.returnLunar?.phase).toBeTruthy()
    expect(telemetry.referenceLunar?.phase).toBeTruthy()

    const edition = createSolarReturnBriefingEdition(telemetry, '2026-10-27', 1)
    expect(SolarReturnCouncilEditionSchema.safeParse(edition).success).toBe(true)
    expect(edition.turns).toHaveLength(13)

    const planetaryTurns = edition.turns.filter(t => t.role === 'planetary-reading')
    expect(planetaryTurns).toHaveLength(10)
    expect(planetaryTurns.map(t => t.speakerName)).toEqual([...COUNCIL_PLANETS])

    for (const turn of edition.turns) {
      expect(containsForbiddenTelemetry(turn.text)).toBe(false)
      expect(containsForbiddenTelemetry(turn.newClaim)).toBe(false)
      expect(turn.text).not.toMatch(/operates with distinct symbolic depth/i)
      expect(turn.text).not.toMatch(/prepares the heart for its subsequent awakening/i)
      expect(turn.text).not.toMatch(/Speaking from my return station, While/i)
    }

    for (const pTurn of planetaryTurns) {
      expect(pTurn.placementContext).toBeDefined()
      expect(pTurn.placementContext?.returnSign).toBeTruthy()
      expect(pTurn.placementContext?.referenceSign).toBeTruthy()
    }

    // Verify no two planetary turns share any 10-word sequence
    const gramSets = planetaryTurns.map(t => ({
      planet: t.speakerName,
      grams: extractWordNgrams(t.text, 10),
    }))
    for (let i = 0; i < gramSets.length; i++) {
      for (let j = i + 1; j < gramSets.length; j++) {
        for (const gram of gramSets[i].grams) {
          expect(
            gramSets[j].grams.has(gram),
            `Shared 10-word boilerplate between ${gramSets[i].planet} and ${gramSets[j].planet}: "${gram}"`
          ).toBe(false)
        }
      }
    }
  })

  it('adapts seasonal framing and cycle horizon for spring dates and multi-year jumps (12Y, 29Y)', async () => {
    const spring12Y = await fetchSolarReturnSky(new Date('2026-04-15T12:00:00Z'), {
      preferSwiss: false,
      yearsAgo: 12,
    })
    const edition12 = createSolarReturnBriefingEdition(spring12Y, '2026-04-15', 12)
    const combinedText12 = edition12.turns.map(t => t.text).join(' ')

    expect(combinedText12).not.toMatch(/last autumn/i)
    expect(combinedText12).not.toMatch(/one full tropical year ago/i)
    expect(combinedText12).toMatch(/twelve years|Jovian/i)
    expect(combinedText12).toMatch(/vernal emergence/i)

    const cycle29Y = await fetchSolarReturnSky(new Date('2026-07-20T12:00:00Z'), {
      preferSwiss: false,
      yearsAgo: 29,
    })
    const edition29 = createSolarReturnBriefingEdition(cycle29Y, '2026-07-20', 29)
    const saturnTurn = edition29.turns.find(t => t.speakerKey === 'saturn')
    expect(saturnTurn?.text).toMatch(/twenty-nine years|Saturn return/i)
    expect(edition29.turns.every(t => !containsForbiddenTelemetry(t.text))).toBe(true)
  })
})
