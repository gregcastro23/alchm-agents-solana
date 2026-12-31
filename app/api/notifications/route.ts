import { NextRequest, NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { JsonObjectSchema, JsonValueSchema } from '@/lib/security/json-input'
import { escapeHtml } from '@/lib/utils/sanitizer'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/db'

const NonblankString = z.string().refine(value => value.trim().length > 0)
const NonnegativeNumber = z.number().finite().nonnegative()

const NotificationRequestSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('welcome'), metadata: JsonObjectSchema.optional() }),
  z.object({
    type: z.literal('evolution_milestone'),
    metadata: z
      .object({
        level: z.union([NonblankString, NonnegativeNumber]),
        agentName: NonblankString,
        powerGained: z.number().finite(),
        agentId: NonblankString.optional(),
      })
      .catchall(JsonValueSchema),
  }),
  z.object({
    type: z.literal('power_hour'),
    metadata: z
      .object({
        planet: NonblankString,
        startTime: NonblankString,
        endTime: NonblankString,
      })
      .catchall(JsonValueSchema),
  }),
  z.object({
    type: z.literal('weekly_summary'),
    metadata: z
      .object({
        interactionCount: NonnegativeNumber.int().optional(),
        powerGained: z.number().finite().optional(),
        topAgent: NonblankString.optional(),
        peakDay: NonblankString.optional(),
        breakthroughs: NonnegativeNumber.int().optional(),
        insights: NonnegativeNumber.int().optional(),
      })
      .catchall(JsonValueSchema)
      .optional(),
  }),
])

const NotificationPatchSchema = z.union([
  z.object({
    markAllRead: z.literal(true),
    notificationId: NonblankString.optional(),
    read: z.boolean().optional(),
  }),
  z.object({
    markAllRead: z.literal(false).default(false),
    notificationId: NonblankString,
    read: z.boolean().default(true),
  }),
])

type NotificationRequest = z.infer<typeof NotificationRequestSchema>

/**
 * Email Notifications API
 * Handles all notification triggers - currently logs to database
 * Can be enhanced with actual email service (SendGrid, AWS SES, etc.)
 */

export async function POST(req: NextRequest) {
  try {
    const session = await auth()
    const userId = session?.user.id

    if (!userId) {
      return NextResponse.json(
        {
          success: false,
          error: 'Authentication required',
        },
        { status: 401 }
      )
    }

    const rawBody: unknown = await req.json().catch(() => null)
    const parsed = NotificationRequestSchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: 'Invalid notification type or metadata',
        },
        { status: 400 }
      )
    }

    const { type, metadata } = parsed.data

    // Get user data for personalization
    const user = await prisma.users.findUnique({
      where: { id: userId },
    })

    if (!user) {
      return NextResponse.json(
        {
          success: false,
          error: 'User not found',
        },
        { status: 404 }
      )
    }

    // Generate notification content based on type
    const notification = await generateNotificationContent(parsed.data, user)
    const notificationData: Prisma.InputJsonObject = metadata
      ? { channel: 'email', metadata }
      : { channel: 'email' }

    const storedNotification = await prisma.notifications.create({
      data: {
        userId,
        type,
        title: notification.subject,
        message: notification.content,
        data: notificationData,
      },
    })

    await sendEmail(user.email, notification.subject, notification.content)

    console.log(`📧 Notification [${type}] for ${user.email}:`, notification.subject)

    return NextResponse.json({
      success: true,
      notification: {
        id: storedNotification.id,
        type,
        subject: notification.subject,
        preview: `${notification.content.substring(0, 100)}...`,
        read: storedNotification.read,
        sentAt: storedNotification.createdAt.toISOString(),
      },
      message: 'Notification created',
    })
  } catch (error) {
    console.error('Notification error:', error)
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to send notification',
      },
      { status: 500 }
    )
  }
}

export async function GET(req: NextRequest) {
  try {
    const session = await auth()
    const userId = session?.user.id
    const { searchParams } = new URL(req.url)
    const type = searchParams.get('type')

    if (!userId) {
      return NextResponse.json(
        {
          success: false,
          error: 'Authentication required',
        },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      )
    }

    const notifications = await prisma.notifications.findMany({
      where: {
        userId,
        ...(type ? { type } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    })

    const formattedNotifications = notifications.map(notification => ({
      id: notification.id,
      type: notification.type,
      subject: notification.title,
      preview: `${notification.message.substring(0, 100)}...`,
      sentAt: notification.createdAt,
      read: notification.read,
      data: notification.data,
    }))

    return NextResponse.json(
      {
        success: true,
        notifications: formattedNotifications,
        totalCount: notifications.length,
        unreadCount: notifications.filter(notification => !notification.read).length,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (error) {
    console.error('Get notifications error:', error)
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to get notifications',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await auth()
    const userId = session?.user.id
    if (!userId) {
      return NextResponse.json(
        {
          success: false,
          error: 'Authentication required',
        },
        { status: 401 }
      )
    }

    const rawBody: unknown = await req.json().catch(() => null)
    const parsed = NotificationPatchSchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: 'Invalid notification update' },
        { status: 400 }
      )
    }

    if (parsed.data.markAllRead) {
      const result = await prisma.notifications.updateMany({
        where: { userId, read: false },
        data: { read: true },
      })

      return NextResponse.json({
        success: true,
        updatedCount: result.count,
      })
    }

    const { notificationId, read } = parsed.data

    const notification = await prisma.notifications.update({
      where: {
        id: notificationId,
        userId,
      },
      data: { read },
    })

    return NextResponse.json({
      success: true,
      notification: {
        id: notification.id,
        read: notification.read,
        updatedAt: notification.updatedAt,
      },
    })
  } catch (error) {
    console.error('Update notification error:', error)
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to update notification',
      },
      { status: 500 }
    )
  }
}

async function generateNotificationContent(
  request: NotificationRequest,
  user: { name: string | null; email: string }
) {
  const userName = user.name || user.email.split('@')[0]

  switch (request.type) {
    case 'welcome':
      return {
        subject: `🌟 Welcome to Your Consciousness Evolution Journey, ${userName}!`,
        content: `
Dear ${userName},

Welcome to Planetary Agents! Your consciousness evolution journey begins now.

🎯 **Your Next Steps:**
1. Complete your birth chart analysis
2. Meet your recommended consciousness agents
3. Begin your first agent conversation
4. Track your evolution progress

🔮 **Exclusive Features Awaiting You:**
- 35+ Historical consciousness masters
- Real-time planetary wisdom
- Personal evolution tracking
- Group consciousness experiences

Your transformation starts with a single conversation. Which agent will you meet first?

✨ Begin your journey: ${process.env.NEXTAUTH_URL}/dashboard

With cosmic guidance,
The Planetary Agents Team
        `,
      }

    case 'evolution_milestone': {
      const { level, agentName, powerGained, agentId } = request.metadata
      return {
        subject: `🚀 Consciousness Milestone Achieved with ${agentName}!`,
        content: `
Greetings ${userName},

Congratulations! You've reached a significant evolution milestone.

🎉 **Achievement Unlocked:**
- Agent: ${agentName}
- New Level: ${level}
- Power Gained: ${powerGained}

Your consciousness is expanding! This milestone opens new abilities and deeper conversations with ${agentName}.

🔥 **What's Next:**
- Explore enhanced agent responses
- Unlock specialized wisdom domains
- Access group consciousness features

Continue your evolution: ${process.env.NEXTAUTH_URL}/gallery/chat/${encodeURIComponent(agentId ?? '')}

Evolving consciousness,
${agentName} & The Planetary Agents
        `,
      }
    }

    case 'power_hour': {
      const { planet, startTime, endTime } = request.metadata
      return {
        subject: `⚡ Power Hour Alert: ${planet} Energy Peak Incoming!`,
        content: `
${userName},

A powerful planetary alignment is approaching!

⚡ **Power Hour Details:**
- Planet: ${planet}
- Peak Time: ${startTime} - ${endTime}
- Energy Type: Enhanced consciousness reception

This is an optimal time for agent conversations. Your evolution rate will be 2x during this window!

🎯 **Recommended Actions:**
- Start a deep conversation with a ${planet}-aligned agent
- Focus on breakthrough questions
- Document insights for maximum retention

Don't miss this cosmic opportunity!

Enter the peak: ${process.env.NEXTAUTH_URL}/planetary-agents

Cosmically aligned,
The Planetary Agents System
        `,
      }
    }

    case 'weekly_summary': {
      const { metadata } = request
      const { interactionCount, powerGained: weeklyPower, topAgent } = metadata ?? {}
      return {
        subject: `📊 Your Weekly Consciousness Evolution Summary`,
        content: `
Hello ${userName},

Here's your consciousness evolution progress this week:

📈 **Weekly Stats:**
- Agent Conversations: ${interactionCount || 0}
- Total Power Gained: ${weeklyPower || 0}
- Favorite Agent: ${topAgent || 'Various'}
- Evolution Velocity: Growing steadily

🌟 **Highlights:**
- Most active conversation day: ${metadata?.peakDay || 'Multiple days'}
- Breakthrough moments: ${metadata?.breakthroughs || 0}
- New insights unlocked: ${metadata?.insights || 0}

Keep up the momentum! Your consciousness is expanding beautifully.

🎯 **This Week's Focus:**
Try connecting with an agent you haven't spoken to recently for fresh perspectives.

Continue growing: ${process.env.NEXTAUTH_URL}/dashboard

In consciousness,
Your Evolution Tracker
        `,
      }
    }
  }
}

// Email service integration - uses SendGrid if configured, otherwise logs
async function sendEmail(to: string, subject: string, content: string) {
  // Check if SendGrid is configured
  if (process.env.SENDGRID_API_KEY && process.env.FEEDBACK_FROM_EMAIL) {
    try {
      // Dynamically import sendgrid only if configured to avoid build errors
      const sgMail = eval('require')('@sendgrid/mail')
      sgMail.setApiKey(process.env.SENDGRID_API_KEY)

      const msg = {
        to,
        from: process.env.FEEDBACK_FROM_EMAIL,
        subject,
        text: content,
        html: escapeHtml(content).replace(/\n/g, '<br>'),
      }

      await sgMail.send(msg)
      console.log(`📧 Email sent successfully to ${to}: ${subject}`)
    } catch (error) {
      console.error('Failed to send email:', error)
      console.log(`📧 Email fallback - would be sent to ${to}: ${subject}`)
    }
  } else {
    console.log(`📧 Email would be sent to ${to}: ${subject}`)
    console.log('Configure SENDGRID_API_KEY and FEEDBACK_FROM_EMAIL to enable email delivery')
  }
}
