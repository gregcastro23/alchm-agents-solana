import { generateText } from 'ai'
import { openai } from '@ai-sdk/openai'
import { NextResponse } from 'next/server'
import { ChartInterpretationRequestSchema } from '@/lib/astrology/chart-contract'

export async function POST(req: Request) {
  try {
    let rawBody: unknown
    try {
      rawBody = await req.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }
    const parsed = ChartInterpretationRequestSchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid chart data' }, { status: 400 })
    }
    const { chartData } = parsed.data

    const systemPrompt = `You are an expert astrologer specializing in natal chart interpretation.
Analyze the provided chart data and give insightful interpretations based on:
- Planetary positions by sign and house
- Major aspects between planets
- Overall chart patterns and dominant elements
Your analysis should be thorough but accessible to someone with basic astrological knowledge.`

    const { text } = await generateText({
      model: openai('gpt-4o'),
      system: systemPrompt,
      prompt: `Please interpret this natal chart data: ${JSON.stringify(chartData)}`,
    })

    return NextResponse.json({ interpretation: text })
  } catch (error) {
    console.error('Error in chart interpretation:', error)
    return NextResponse.json({ error: 'Failed to interpret chart' }, { status: 500 })
  }
}
