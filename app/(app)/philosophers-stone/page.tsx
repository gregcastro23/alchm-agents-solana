import { ForgeWizard } from '@/components/alchemy/ForgeWizard'
import { resolveAuth } from '@/lib/auth'

export default async function PhilosophersStone() {
  const { session, identityUnavailable } = await resolveAuth()
  return <ForgeWizard creatorId={session?.user.id} identityUnavailable={identityUnavailable} />
}
