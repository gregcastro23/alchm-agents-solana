import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useChatStore } from '@/lib/store/chat-store'
import type { AnchorHTMLAttributes } from 'react'

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), requestSidecar: vi.fn(), fetch: vi.fn() }))
vi.mock('next/link', () => ({
  default: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} />,
}))
vi.mock('@/components/philosophers-stone', () => ({ default: () => null }))
vi.mock('@/components/mcp/McpX402Playground', () => ({ McpX402Playground: () => null }))
vi.mock('@/components/vessel/pentacle-rating-display', () => ({ VesselRatingRibbon: () => null }))
vi.mock('@/lib/desktop-sidecar', () => ({
  hasTauriInvokeRuntime: () => true,
  requestDesktopSidecar: mocks.requestSidecar,
}))
vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.invoke }))
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn(async () => () => {}) }))
import Desktop from '@/app/desktop/page'
import { GET as modelCatalog } from '@/app/api/models/catalog/route'
import {
  DesktopModelCatalogSchema,
  DesktopModelCheckSchema,
  readDesktopResponse,
} from '@/lib/desktop-response-contract'

const balances = { spirit: 0, essence: 20, matter: 30, substance: 40 }
const account = {
  site: 'agents',
  label: 'Alchm Agents',
  homeUrl: 'https://agents.alchm.kitchen',
  balances,
  canClaimDaily: true,
  streak: 0,
  lastDailyClaimAt: null,
  status: 'linked',
}
const session = {
  mode: 'authenticated',
  userId: 'owner',
  apiKey: null,
  balances,
  accounts: [
    account,
    { ...account, site: 'kitchen', label: 'Alchm Kitchen', homeUrl: 'https://alchm.kitchen' },
  ],
}
const telemetry = {
  online: true,
  activeModel: null,
  activeProfile: {
    name: 'balanced',
    label: 'Balanced Local Inference',
    element: 'Aether',
    contextPolicy: 'Ready',
    threads: 4,
    contextSize: 4096,
  },
  llamaHot: false,
  cpu: { percent: 0, logicalThreads: 4, loadAverage: [0, 0, 0] },
  memory: { totalBytes: 1000, usedBytes: 0, freeBytes: 1000, usedPercent: 0 },
  gpu: null,
  timestamp: '2026-12-27T00:00:00Z',
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal('fetch', mocks.fetch)
  mocks.invoke.mockResolvedValue('nonce')
  useChatStore.setState({
    balances: { spirit: 0, essence: 0, matter: 0, substance: 0 },
    messages: [],
    streamingText: '',
    isGenerating: false,
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('desktop response boundaries', () => {
  it('uses the real authenticated session with a nullable Desktop token and zero balance', async () => {
    mocks.fetch.mockResolvedValueOnce(Response.json(session))
    render(<Desktop />)
    await waitFor(() => expect(screen.getByText('Session: AUTH')).toBeVisible())
    expect(useChatStore.getState().balances).toEqual(balances)
  })
  it.each([
    Response.json({ mode: 'authenticated', balances: { spirit: 999 } }),
    Response.json({ error: 'Authentication required' }, { status: 401 }),
    new Response('broken'),
  ])('marks invalid or unavailable sessions unavailable and clears balances', async response => {
    mocks.fetch.mockResolvedValueOnce(response)
    useChatStore.setState({ balances: { spirit: 99, essence: 99, matter: 99, substance: 99 } })
    render(<Desktop />)
    await waitFor(() => expect(screen.getByText('Session: UNAVAILABLE')).toBeVisible())
    expect(useChatStore.getState().balances).toEqual({
      spirit: 0,
      essence: 0,
      matter: 0,
      substance: 0,
    })
  })
  it('keeps premium controls disabled while the session is unverified, even with a stale funded ledger', async () => {
    mocks.fetch.mockImplementationOnce(() => new Promise(() => {}))
    useChatStore.setState({ balances: { spirit: 200, essence: 200, matter: 200, substance: 200 } })
    render(<Desktop />)
    fireEvent.click(screen.getByRole('button', { name: 'Unlock Featured Agent' }))
    expect(screen.getByRole('button', { name: 'Gated: Verifying Session' })).toBeDisabled()
    expect(mocks.requestSidecar).not.toHaveBeenCalled()
  })

  it('validates the actual model catalog and rejects malformed download metadata before use', async () => {
    const models = await readDesktopResponse(
      await modelCatalog(),
      DesktopModelCatalogSchema,
      'model catalog'
    )
    expect(models).toHaveLength(2)
    for (const invalid of [
      { ...models[0], sha256: 'bad' },
      { ...models[0], size: '100' },
      { ...models[0], url: 'http://localhost/weights' },
      { ...models[0], tier: 'unknown' },
    ]) {
      await expect(
        readDesktopResponse(Response.json([invalid]), DesktopModelCatalogSchema, 'model catalog')
      ).rejects.toThrow('Invalid model catalog response')
    }
    expect(
      await readDesktopResponse(
        Response.json([{ id: 'model', present: true, verified: true, size: 123 }]),
        DesktopModelCheckSchema,
        'verification'
      )
    ).toEqual([{ id: 'model', present: true, verified: true, size: 123 }])
    await expect(
      readDesktopResponse(
        Response.json([{ id: 'model', present: true, verified: 'true', size: 123 }]),
        DesktopModelCheckSchema,
        'verification'
      )
    ).rejects.toThrow('Invalid verification response')
  })

  it('renders valid zero telemetry and marks an invalid sample offline', async () => {
    mocks.fetch.mockResolvedValueOnce(Response.json(session))
    mocks.requestSidecar
      .mockResolvedValueOnce(Response.json(telemetry))
      .mockResolvedValueOnce(Response.json({ ...telemetry, cpu: { percent: '0' } }))
    render(<Desktop />)
    await waitFor(() => expect(screen.getByText('Session: AUTH')).toBeVisible())
    fireEvent.click(screen.getByRole('button', { name: 'Tray Diagnostics' }))
    await waitFor(() => expect(screen.getByText('RUNNING')).toBeVisible())
    expect(screen.getByText('0.0%')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Chat' }))
    fireEvent.click(screen.getByRole('button', { name: 'Tray Diagnostics' }))
    await waitFor(() => expect(screen.getByText('OFFLINE')).toBeVisible())
    expect(screen.getAllByText('UNAVAILABLE').length).toBeGreaterThan(0)
  })
})
