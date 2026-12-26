import { describe, expect, it } from 'vitest'
import { HISTORICAL_AGENTS } from '@/lib/agents/historical'
import { buildComputedBirthChartRequests } from '@/lib/consciousness/agent-birth-chart'

describe('gallery consciousness birth instants', () => {
  it('uses the documented Swiss Ephemeris UTC instant for eligible historical charts', () => {
    const requests = buildComputedBirthChartRequests(HISTORICAL_AGENTS)
    expect(requests).toHaveLength(55)
    expect(requests.find(request => request.name === 'Nikola Tesla')).toEqual({
      name: 'Nikola Tesla',
      birthDate: '1856-07-09',
      birthTime: '22:59',
    })
    expect(requests.find(request => request.name === 'Eleanor Roosevelt')).toEqual({
      name: 'Eleanor Roosevelt',
      birthDate: '1884-10-11',
      birthTime: '16:00',
    })
    expect(requests.some(request => request.name === 'Plato')).toBe(false)
    expect(requests.some(request => request.name === 'Cleopatra VII')).toBe(false)
    expect(requests.some(request => request.birthDate === '1970-01-01')).toBe(false)
  })

  it('leaves duplicate display names and missing computed instants unbound', () => {
    const tesla = HISTORICAL_AGENTS.find(agent => agent.id === 'nikola-tesla-1856')!
    expect(buildComputedBirthChartRequests([tesla, { ...tesla, id: 'namesake' }])).toEqual([])
    expect(
      buildComputedBirthChartRequests([
        {
          ...tesla,
          consciousness: {
            ...tesla.consciousness,
            natalChart: { ...tesla.consciousness.natalChart, provenanceNote: undefined },
          },
        },
      ])
    ).toEqual([])
  })
})
