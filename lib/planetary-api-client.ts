/**
 * Planetary API Client
 *
 * Alchemical Principle: This service acts as the "channel" through which
 * elemental energies (astronomical data) flow from the Earth vessel (backend)
 * to the Air vessel (frontend).
 *
 * All planetary calculations are performed on the backend using Swiss Ephemeris,
 * ensuring proper separation of native compilation (Earth) from distributed
 * visualization (Air).
 */

import {
  PlanetaryPositionsSchema,
  BatchPositionsSchema,
  HouseSystemSchema,
  ConsciousnessParametersSchema,
  AvailablePlanetsSchema,
  readPlanetaryResponse,
  type PlanetaryPosition,
  type PlanetaryPositions,
  type HouseSystem,
  type ConsciousnessParameters,
} from './planetary-api-contract'
export type {
  PlanetaryPosition,
  PlanetaryPositions,
  HouseSystem,
  ConsciousnessParameters,
} from './planetary-api-contract'

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8000'

export interface BackendResponse<T> {
  success: boolean
  data: T
  metadata?: {
    computeTime?: number
    requestDate?: string
    totalPlanets?: number
    coordinates?: { latitude: number; longitude: number } | null
    [key: string]: unknown
  }
  error?: string
}

export class PlanetaryAPIClient {
  private baseUrl: string

  constructor(baseUrl: string = BACKEND_URL) {
    this.baseUrl = baseUrl
  }

  /**
   * Get planetary positions for a given moment in time
   * Traditional correspondence: Queries the celestial sphere positions
   */
  async getPlanetaryPositions(
    date: Date,
    latitude?: number,
    longitude?: number,
    planets?: string[]
  ): Promise<PlanetaryPositions> {
    try {
      const response = await fetch(`${this.baseUrl}/api/planets/positions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: date.toISOString(),
          latitude,
          longitude,
          planets: planets || [
            'sun',
            'moon',
            'mercury',
            'venus',
            'mars',
            'jupiter',
            'saturn',
            'uranus',
            'neptune',
            'pluto',
          ],
        }),
      })

      return await readPlanetaryResponse(response, PlanetaryPositionsSchema, 'planetary positions')
    } catch (error) {
      // Callers can select their existing fallback when the backend is unavailable.
      console.warn(
        '[PlanetaryAPIClient] backend positions unavailable; caller will fall back to the local calculator:',
        error instanceof Error ? error.message : String(error)
      )
      throw error
    }
  }

  /**
   * Get planetary positions in batch
   */
  async getBatchPlanetaryPositions(
    requests: { date: Date; planet: string }[]
  ): Promise<Array<{ date: string; planet: string; position: PlanetaryPosition | null }>> {
    try {
      const response = await fetch(`${this.baseUrl}/api/planets/batch-positions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requests: requests.map(req => ({
            date: req.date.toISOString(),
            planet: req.planet,
          })),
        }),
      })

      const positions = await readPlanetaryResponse(
        response,
        BatchPositionsSchema,
        'batch planetary positions'
      )
      if (
        positions.length !== requests.length ||
        positions.some(
          (item, index) =>
            item.date !== requests[index].date.toISOString() ||
            item.planet !== requests[index].planet
        )
      ) {
        throw new Error('Batch planetary positions response does not match the requested samples')
      }
      return positions
    } catch (error) {
      console.error('[PlanetaryAPIClient] getBatchPlanetaryPositions error:', error)
      throw error
    }
  }

  /**
   * Calculate house system for a birth chart
   * Traditional correspondence: Divides the celestial sphere into 12 houses
   */
  async getHouseSystem(
    date: Date,
    latitude: number,
    longitude: number,
    houseSystem: string = 'P' // Placidus
  ): Promise<HouseSystem> {
    try {
      const response = await fetch(`${this.baseUrl}/api/planets/houses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: date.toISOString(),
          latitude,
          longitude,
          houseSystem,
        }),
      })

      return await readPlanetaryResponse(response, HouseSystemSchema, 'house system')
    } catch (error) {
      console.error('[PlanetaryAPIClient] getHouseSystem error:', error)
      throw error
    }
  }

  /**
   * Calculate consciousness parameters from birth data and current transits
   * Traditional correspondence: Synthesizes elemental energies from planetary configurations
   */
  async calculateConsciousness(
    birthDate: Date,
    birthLatitude?: number,
    birthLongitude?: number,
    currentDate?: Date
  ): Promise<ConsciousnessParameters> {
    try {
      const response = await fetch(`${this.baseUrl}/api/planets/calculate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          birthData: {
            date: birthDate.toISOString(),
            latitude: birthLatitude,
            longitude: birthLongitude,
          },
          currentDate: (currentDate || new Date()).toISOString(),
        }),
      })

      return await readPlanetaryResponse(response, ConsciousnessParametersSchema, 'consciousness')
    } catch (error) {
      console.error('[PlanetaryAPIClient] calculateConsciousness error:', error)
      throw error
    }
  }

  /**
   * Get available planets for calculation
   */
  async getAvailablePlanets(): Promise<
    Array<{
      id: string
      name: string
      element: string
      alchemy: { spirit: number; essence: number; matter: number; substance: number }
    }>
  > {
    try {
      const response = await fetch(`${this.baseUrl}/api/planets/available`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
      })

      return await readPlanetaryResponse(response, AvailablePlanetsSchema, 'available planets')
    } catch (error) {
      console.error('[PlanetaryAPIClient] getAvailablePlanets error:', error)
      throw error
    }
  }

  /**
   * Health check for backend connection
   */
  async healthCheck(): Promise<boolean> {
    try {
      const response = await fetch(`${this.baseUrl}/api/health`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
      })

      return response.ok
    } catch (error) {
      console.error('[PlanetaryAPIClient] Health check failed:', error)
      return false
    }
  }
}

// Export singleton instance
export const planetaryAPI = new PlanetaryAPIClient()
