// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { POST } from '@/app/api/generate-image/route'

const request = (body: unknown) =>
  new NextRequest('http://localhost/api/generate-image', {
    method: 'POST',
    body: JSON.stringify(body),
  })

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('image request validation', () => {
  it.each([
    null,
    [],
    { prompt: 1 },
    { prompt: ' ' },
    { prompt: 'x', steps: '30' },
    { prompt: 'x', width: -1 },
    { prompt: 'x', negative_prompt: {} },
  ])('rejects invalid input before fetching (%j)', async body => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    expect((await POST(request(body))).status).toBe(400)
    expect(fetch).not.toHaveBeenCalled()
  })
  it('preserves a valid provider request and returns the image data', async () => {
    vi.stubEnv('CLOUDFLARE_API_TOKEN', 'test')
    vi.stubEnv('CLOUDFLARE_ACCOUNT_ID', 'test')
    const fetch = vi.fn(
      async () => new Response('image', { headers: { 'Content-Type': 'image/png' } })
    )
    vi.stubGlobal('fetch', fetch)
    const response = await POST(request({ prompt: 'A landscape', steps: 12 }))
    expect(response.status).toBe(200)
    expect(fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ body: expect.stringContaining('"num_steps":12') })
    )
    expect(await response.json()).toMatchObject({ imageUrl: 'data:image/png;base64,aW1hZ2U=' })
  })
})
