// POST /api/consciousness-survey - Process consciousness survey and create enhanced AI

import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { requireUserOrService, resolveScopedUserId } from '@/lib/security/privileged-api-auth'
import { processSurveyResponses } from '@/lib/consciousness-survey/survey-processor'
import { ConsciousnessSurveyRequestSchema } from '@/lib/consciousness-survey/request-contract'
import { initializeConsciousnessState } from '@/lib/consciousness-survey/consciousness-initializer'
import { createDualChartSystem } from '@/lib/personalized-ai/dual-chart'
import { calculateLevel } from '@/lib/personalized-ai/level-system'
import type {
  CreatePersonalizedAIResponse,
  PersonalizedAIConfig,
  BirthChartData,
  TrainingScores,
} from '@/lib/types/personalized-ai'
import type { ConsciousnessSurvey, SurveyAnalysis } from '@/lib/types/consciousness-survey'

export async function POST(request: NextRequest) {
  const access = await requireUserOrService(request)
  if (!access.ok) return access.response

  try {
    const rawBody: unknown = await request.json().catch(() => null)
    const parsed = ConsciousnessSurveyRequestSchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: 'Invalid consciousness survey, birth information, or horoscope data',
        },
        { status: 400 }
      )
    }
    const body = parsed.data

    const scoped = resolveScopedUserId(access, body.userId)
    if (!scoped.ok) return scoped.response
    const userId = scoped.userId

    const { birthInfo, surveyResponses, timeSpent, horoscopeData } = body

    console.log('Processing consciousness survey for user:', userId)

    try {
      // Resolve the chart before any survey rows are written.
      const dualChartSystem = await createDualChartSystem(birthInfo, horoscopeData)

      // 1. Save survey responses to database
      const survey = await prisma.consciousnessSurvey.create({
        data: {
          userId,
          responses: surveyResponses,
          timeSpent,
          version: '1.0.0',
        },
      })

      console.log('Survey saved with ID:', survey.id)

      // 2. Process survey responses into consciousness profile
      const surveyData: ConsciousnessSurvey = {
        userId,
        responses: surveyResponses,
        completedAt: survey.completedAt.toISOString(),
        timeSpent: survey.timeSpent,
        version: survey.version,
      }

      const surveyAnalysis = await processSurveyResponses(surveyData)
      console.log('Survey analysis completed, archetype:', surveyAnalysis.insights.archetype)

      // 3. Save consciousness profile
      const consciousnessProfile = await prisma.consciousnessProfile.create({
        data: {
          userId,
          surveyId: survey.id,
          profileData: surveyAnalysis.profile as any,
          insights: surveyAnalysis.insights as any,
          compatibilityScore: surveyAnalysis.compatibility_score,
          trainingFocus: surveyAnalysis.recommended_training_focus as any,
          conversationStarters: surveyAnalysis.initial_conversation_starters as any,
          personalitySummary: surveyAnalysis.personality_summary,
          updatedAt: new Date(),
        },
      })

      console.log('Consciousness profile saved with ID:', consciousnessProfile.id)

      // 5. Initialize consciousness state (enhanced personality)
      console.log('Initializing consciousness state...')
      const consciousnessState = await initializeConsciousnessState(
        surveyAnalysis,
        dualChartSystem,
        birthInfo
      )

      // 6. Generate unique personality ID
      const personalityId = `conscious-ai-${userId}-${Date.now()}`

      // 7. Create enhanced AI personality in database
      console.log('Creating enhanced AI personality...')
      const trainingScores = generateEnhancedTrainingScores(
        surveyAnalysis,
        dualChartSystem.birthChart
      )
      const aiPersonality = await prisma.aIPersonality.create({
        data: {
          userId,
          personalityId,
          birthChartData: dualChartSystem.birthChart as any,
          currentMomentChart: dualChartSystem.currentChart as any,
          basePersonality: consciousnessState.enhanced_personality as any,
          trainingScores: { ...trainingScores },
          totalXp: 0,
          level: 1,
          surveyId: survey.id,
          consciousnessProfileId: consciousnessProfile.id,
          updatedAt: new Date(),
        },
      })

      // 8. Save consciousness state
      await prisma.consciousnessState.create({
        data: {
          personalityId: aiPersonality.personalityId,
          unifiedArchetype: consciousnessState.unified_archetype,
          consciousnessSignature: consciousnessState.consciousness_signature,
          enhancedPersonality: consciousnessState.enhanced_personality as any,
          trainingPlan: consciousnessState.personalized_training_plan as any,
          behavioralMatrix: consciousnessState.ai_behavioral_matrix as any,
          growthTrajectory: consciousnessState.growth_trajectory as any,
          updatedAt: new Date(),
        },
      })

      console.log('Consciousness-enhanced AI created successfully!')

      // 9. Prepare response
      const aiConfig: PersonalizedAIConfig = {
        personalityId: aiPersonality.personalityId,
        userId: aiPersonality.userId,
        birthChart: dualChartSystem.birthChart,
        currentMomentChart: dualChartSystem.currentChart,
        basePersonality: consciousnessState.enhanced_personality,
        trainingScores,
        totalXp: aiPersonality.totalXp,
        level: aiPersonality.level,
        achievements: [],
        createdAt: aiPersonality.createdAt.toISOString(),
        updatedAt: aiPersonality.updatedAt.toISOString(),
      }

      const response: CreatePersonalizedAIResponse = {
        success: true,
        aiConfig,
        message: `Successfully created consciousness-enhanced AI: ${consciousnessState.unified_archetype}`,
      }

      return NextResponse.json(
        {
          ...response,
          consciousnessInsights: {
            archetype: consciousnessState.unified_archetype,
            signature: consciousnessState.consciousness_signature,
            compatibilityScore: surveyAnalysis.compatibility_score,
            personalitySummary: surveyAnalysis.personality_summary,
            conversationStarters: surveyAnalysis.initial_conversation_starters,
            trainingFocus: surveyAnalysis.recommended_training_focus,
          },
        },
        { status: 201 }
      )
    } catch (dbError) {
      console.error('Database error:', dbError)

      if (dbError && typeof dbError === 'object' && 'code' in dbError && dbError.code === 'P2002') {
        return NextResponse.json(
          { success: false, message: 'A consciousness profile already exists for this user' },
          { status: 409 }
        )
      }

      throw dbError
    }
  } catch (error) {
    console.error('Error processing consciousness survey:', error)

    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : 'Failed to process consciousness survey',
      },
      { status: 500 }
    )
  }
}

/**
 * Generate enhanced training scores that incorporate both survey and astrological data
 */
function generateEnhancedTrainingScores(
  surveyAnalysis: SurveyAnalysis,
  birthChart: BirthChartData
): TrainingScores {
  const surveyProfile = surveyAnalysis.profile

  // Start with consciousness-based scores
  const enhancedScores = {
    communication_style: Math.min(75, 30 + surveyProfile.communication.directness * 0.45),
    knowledge_depth: Math.min(
      75,
      25 +
        (surveyProfile.learning.depth_breadth < 40 ? 35 : 15) +
        surveyProfile.meta_cognition.self_awareness * 0.15
    ),
    emotional_intelligence: Math.min(
      75,
      20 + surveyProfile.meta_cognition.emotional_intelligence * 0.55
    ),
    creativity: Math.min(75, 25 + surveyProfile.creativity.artistic_logical * 0.5),
    memory_integration: Math.min(75, 30 + surveyProfile.meta_cognition.reflection_tendency * 0.45),
    personality_alignment: 50, // Always starts at 50%, grows with interaction
  }

  // Apply astrological modifiers (small but meaningful adjustments)
  const mercurySign = birthChart.planets?.Mercury?.sign
  const moonSign = birthChart.planets?.Moon?.sign

  if (mercurySign === 'Gemini' || mercurySign === 'Virgo') {
    enhancedScores.communication_style = Math.min(80, enhancedScores.communication_style + 5)
  }

  if (moonSign === 'Cancer' || moonSign === 'Pisces') {
    enhancedScores.emotional_intelligence = Math.min(80, enhancedScores.emotional_intelligence + 5)
  }

  return enhancedScores
}

// GET /api/consciousness-survey/[userId] - Retrieve user's consciousness data
export async function GET(request: NextRequest) {
  const access = await requireUserOrService(request)
  if (!access.ok) return access.response

  try {
    const url = new URL(request.url)

    const scoped = resolveScopedUserId(access, url.searchParams.get('userId'))
    if (!scoped.ok) return scoped.response
    const userId = scoped.userId

    // Fetch user's consciousness data
    const consciousnessProfile = await prisma.consciousnessProfile.findFirst({
      where: { userId },
      include: {
        ConsciousnessSurvey: true,
        AIPersonality: {
          include: {
            ConsciousnessState: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    })

    if (!consciousnessProfile) {
      return NextResponse.json(
        { success: false, message: 'No consciousness profile found for this user' },
        { status: 404 }
      )
    }

    return NextResponse.json({
      success: true,
      consciousnessProfile: {
        id: consciousnessProfile.id,
        profileData: consciousnessProfile.profileData,
        insights: consciousnessProfile.insights,
        compatibilityScore: consciousnessProfile.compatibilityScore,
        personalitySummary: consciousnessProfile.personalitySummary,
        conversationStarters: consciousnessProfile.conversationStarters,
        trainingFocus: consciousnessProfile.trainingFocus,
        survey: consciousnessProfile.ConsciousnessSurvey,
        aiPersonalities: consciousnessProfile.AIPersonality,
      },
    })
  } catch (error) {
    console.error('Error fetching consciousness data:', error)

    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : 'Failed to fetch consciousness data',
      },
      { status: 500 }
    )
  }
}
