import { NextResponse } from 'next/server'
import { AgentAttachmentsService } from '@/lib/agent-attachments-service'
import {
  CreateAgentAttachmentSchema,
  UpdateAgentAttachmentSchema,
} from '@/lib/agents/agent-attachment-contract'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    const agentId = searchParams.get('agentId')
    const type = searchParams.get('type')
    const activeOnly = searchParams.get('activeOnly') !== 'false'

    if (!agentId) {
      return NextResponse.json(
        {
          error: 'agentId parameter is required',
        },
        { status: 400 }
      )
    }

    const attachments = await AgentAttachmentsService.getAgentAttachments(
      agentId,
      type || undefined,
      activeOnly
    )

    return NextResponse.json({
      success: true,
      attachments,
      count: attachments.length,
    })
  } catch (error) {
    console.error('Error fetching agent attachments:', error)
    return NextResponse.json(
      {
        error: 'Failed to fetch attachments',
        details: error instanceof Error ? error.message : String(error),
      },
      { status: 500 }
    )
  }
}

export async function POST(req: Request) {
  try {
    let rawBody: unknown
    try {
      rawBody = await req.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }
    const parsed = CreateAgentAttachmentSchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid attachment data' }, { status: 400 })
    }
    const body = parsed.data
    const { agentId, type, name, description } = body
    let attachment

    switch (body.type) {
      case 'birth_chart':
        attachment = await AgentAttachmentsService.addBirthChart(
          agentId,
          { date: body.birthDate, time: body.birthTime, location: body.birthLocation, name },
          description
        )
        break
      case 'moment_chart':
        attachment = await AgentAttachmentsService.addMomentChart(
          agentId,
          { date: body.momentDate, time: body.momentTime, location: body.momentLocation, name },
          body.momentName,
          description
        )
        break
      case 'rune':
        attachment = await AgentAttachmentsService.addRune(
          agentId,
          {
            runeType: body.runeType,
            runePower: body.runePower,
            runeEffects: body.runeEffects,
            runeCost: body.runeCost,
          },
          name || `${body.runeType} Rune`,
          description
        )
        break
    }

    return NextResponse.json({
      success: true,
      attachment,
      message: `${type} attachment created successfully`,
    })
  } catch (error) {
    console.error('Error creating agent attachment:', error)
    return NextResponse.json(
      {
        error: 'Failed to create attachment',
        details: error instanceof Error ? error.message : String(error),
      },
      { status: 500 }
    )
  }
}

export async function PUT(req: Request) {
  try {
    let rawBody: unknown
    try {
      rawBody = await req.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }
    const parsed = UpdateAgentAttachmentSchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid attachment update' }, { status: 400 })
    }
    const { attachmentId, ...updates } = parsed.data

    const attachment = await AgentAttachmentsService.updateAttachment(attachmentId, updates)

    return NextResponse.json({
      success: true,
      attachment,
      message: 'Attachment updated successfully',
    })
  } catch (error) {
    console.error('Error updating agent attachment:', error)
    return NextResponse.json(
      {
        error: 'Failed to update attachment',
        details: error instanceof Error ? error.message : String(error),
      },
      { status: 500 }
    )
  }
}

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    const attachmentId = searchParams.get('attachmentId')

    if (!attachmentId) {
      return NextResponse.json(
        {
          error: 'attachmentId parameter is required',
        },
        { status: 400 }
      )
    }

    await AgentAttachmentsService.deleteAttachment(attachmentId)

    return NextResponse.json({
      success: true,
      message: 'Attachment deleted successfully',
    })
  } catch (error) {
    console.error('Error deleting agent attachment:', error)
    return NextResponse.json(
      {
        error: 'Failed to delete attachment',
        details: error instanceof Error ? error.message : String(error),
      },
      { status: 500 }
    )
  }
}
