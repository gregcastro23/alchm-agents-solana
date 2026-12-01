import { describe, expect, it } from 'bun:test'
import { POST as postRestTool } from '@/app/api/mcp/rest/[tool]/route'
import {
  buildBirthChartSoulMd,
  buildHistoricalAgentSoulMd,
  buildMuseConnectorSetupPrompt,
  decodeBirthChartToken,
} from '@/lib/mcp/museSoulGenerator'
import { invokePaTool } from '@/lib/mcp/tools'

describe('Phase 1 Meta Muse Birth Chart Agent MCP Tools & SOUL.md Exporter', () => {
  it('create_birth_chart_agent builds a stateless bc1_ token and compact Voice Packet (< 3.5 KB)', async () => {
    const res = await invokePaTool('create_birth_chart_agent', {
      name: 'Ada',
      birthDate: '1992-07-14',
      birthTime: '08:30',
      latitude: 40.71,
      longitude: -74.01,
    })

    expect(res.ok).toBe(true)
    const payload = res.payload as Record<string, any>
    expect(payload.ok).toBe(true)
    expect(String(payload.chartToken).startsWith('bc1_')).toBe(true)
    expect(String(payload.chartId).startsWith('bc_')).toBe(true)
    expect(payload.timeEstimated).toBe(false)
    expect(payload.ascendantEstimated).toBe(false)
    expect(payload.bigThree).toContain('Sun')
    expect(payload.bigThree).toContain('Moon')
    expect(payload.bigThree).toContain('Rising')
    expect(payload.liveTransits.topAspects.length).toBeLessThanOrEqual(3)
    expect(payload.voicePacket.toneRules.length).toBeGreaterThan(0)
    expect(payload.voicePacket.toneRules.length).toBeLessThanOrEqual(3)
    expect(payload.soulMd).toBeUndefined()

    const byteSize = new TextEncoder().encode(JSON.stringify(payload)).length
    expect(byteSize).toBeLessThan(3500)

    const decoded = decodeBirthChartToken(payload.chartToken)
    expect(decoded).not.toBeNull()
    expect(decoded?.n).toBe('Ada')
    expect(decoded?.d).toBe('1992-07-14')
  })

  it('create_birth_chart_agent includes SOUL.md when includeSoulMd is true and validates missing data', async () => {
    const withSoul = await invokePaTool('create_birth_chart_agent', {
      name: 'Kepler Twin',
      birthDate: '1988-03-21',
      includeSoulMd: true,
    })
    expect(withSoul.ok).toBe(true)
    const soulText = String(withSoul.payload.soulMd)
    expect(soulText).toContain('# SOUL — Kepler Twin')
    expect(soulText).toContain('https://agents.alchm.kitchen/api/mcp')
    expect(soulText).toContain('consult_birth_chart_agent')
    expect(soulText).toContain(String(withSoul.payload.chartToken))

    const missingRes = await invokePaTool('create_birth_chart_agent', {
      name: 'Empty',
    })
    expect(missingRes.ok).toBe(false)
    expect(missingRes.payload.errorCode).toBe('MISSING_BIRTH_DATA')
  })

  it('consult_birth_chart_agent supports stateless chartToken round-trips and REST bridge (< 3 KB)', async () => {
    const created = await invokePaTool('create_birth_chart_agent', {
      name: 'Nova',
      birthDate: '1995-11-08',
      birthTime: '14:15',
      latitude: 34.05,
      longitude: -118.24,
    })
    expect(created.ok).toBe(true)
    const chartToken = String(created.payload.chartToken)

    const restRes = await postRestTool(
      new Request('https://agents.alchm.kitchen/api/mcp/rest/consult_birth_chart_agent', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://platform.muse.ai',
        },
        body: JSON.stringify({
          chartToken,
          question: 'What should I prioritize in my morning work block today?',
          mode: 'daily_briefing',
        }),
      }),
      { params: Promise.resolve({ tool: 'consult_birth_chart_agent' }) }
    )

    expect(restRes.status).toBe(200)
    expect(restRes.headers.get('access-control-allow-origin')).toBe('https://platform.muse.ai')

    const consultBody = (await restRes.json()) as Record<string, any>
    expect(consultBody.ok).toBe(true)
    expect(consultBody.chartToken).toBe(chartToken)
    expect(consultBody.mode).toBe('daily_briefing')
    expect(consultBody.liveSky.topAspects.length).toBeLessThanOrEqual(3)
    expect(consultBody.allyMentor.slug).toBeTruthy()
    expect(consultBody.voicePacket.culinaryBridgeHint).toContain('https://alchm.kitchen/api/mcp')

    const consultBytes = new TextEncoder().encode(JSON.stringify(consultBody)).length
    expect(consultBytes).toBeLessThan(3000)

    // Direct placements fallback works without chartToken
    const placementsConsult = await invokePaTool('consult_birth_chart_agent', {
      question: 'Should I launch today?',
      mode: 'decision',
      placements: {
        Sun: { sign: 'Leo', degree: 12 },
        Moon: { sign: 'Scorpio', degree: 4 },
      },
    })
    expect(placementsConsult.ok).toBe(true)
    expect(placementsConsult.payload.mode).toBe('decision')
  })

  it('generates compact SOUL.md documents and Muse setup prompts without NaN/undefined', () => {
    const birthSoul = buildBirthChartSoulMd({
      name: 'Castro',
      chartToken: 'bc1_testtoken',
      birthDate: '1991-05-03',
      dominantElement: 'Earth',
      ovr: 86,
      archetype: 'The Earthbound Bastion',
      bigThree: 'Sun Taurus 12.5° · Moon Capricorn 8.0° · Rising Virgo 3.0°',
      placementsCompact: { Sun: 'Taurus 12.5°', Moon: 'Capricorn 8.0°' },
      toneRules: ['Speak calmly and practically.', 'Focus on long-term compounding.'],
    })

    expect(birthSoul.length).toBeLessThan(2500)
    expect(birthSoul).toContain('https://agents.alchm.kitchen/api/mcp')
    expect(birthSoul).toContain('https://agents.alchm.kitchen/api/mcp/openapi.json')
    expect(birthSoul).not.toContain('undefined')
    expect(birthSoul).not.toContain('NaN')

    const historicalSoul = buildHistoricalAgentSoulMd({
      id: 'johannes-kepler',
      slug: 'johannes-kepler',
      name: 'Johannes Kepler',
      title: 'Imperial Mathematician',
      era: '1571-1630',
      dominantElement: 'Earth',
      bigThree: 'Sun Capricorn 15.0° · Moon Aquarius 4.0° · Rising Gemini 20.0°',
      quote: 'Geometry is one and eternal.',
      toneRules: ['Reason from planetary harmonics and geometric proportion.'],
    })

    expect(historicalSoul.length).toBeLessThan(2500)
    expect(historicalSoul).toContain('simulate_agent_dialogue')
    expect(historicalSoul).toContain('johannes-kepler')
    expect(historicalSoul).not.toContain('undefined')

    const setupPrompt = buildMuseConnectorSetupPrompt({
      mode: 'birth_chart',
      name: 'Castro',
      chartToken: 'bc1_testtoken',
    })
    expect(setupPrompt).toContain('https://agents.alchm.kitchen/api/mcp')
    expect(setupPrompt).toContain('https://agents.alchm.kitchen/api/mcp/openapi.json')
    expect(setupPrompt).toContain('7:30 AM Daily Cosmic Briefing')
  })
})
