import type { PublicActivityAction } from '@/lib/agents/agent-profile.server'

interface AgentConsciousnessDetailsProps {
  monicaConstant: number | null
  actions: PublicActivityAction[]
}

const actionDateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
})

export function AgentConsciousnessDetails({
  monicaConstant,
  actions,
}: AgentConsciousnessDetailsProps) {
  const radius = 40
  const circumference = 2 * Math.PI * radius
  const progress = monicaConstant === null ? null : Math.min(1, Math.max(0, monicaConstant / 10))

  return (
    <>
      <div className="relative mx-auto my-4 flex h-40 w-40 items-center justify-center">
        <svg aria-hidden="true" className="-rotate-90" viewBox="0 0 100 100">
          <circle
            className="stroke-[#272936]"
            strokeWidth="6"
            fill="none"
            r={radius}
            cx="50"
            cy="50"
          />
          {progress !== null && (
            <circle
              className="stroke-primary-gold"
              strokeWidth="6"
              strokeLinecap="round"
              fill="none"
              r={radius}
              cx="50"
              cy="50"
              strokeDasharray={circumference}
              strokeDashoffset={circumference * (1 - progress)}
            />
          )}
        </svg>
        <div className="absolute flex flex-col items-center gap-1">
          <span className="font-mono-data text-2xl font-bold text-bright-gold">
            {monicaConstant?.toFixed(2) ?? 'Not computed'}
          </span>
          <span className="font-mono-label text-[10px] uppercase tracking-wider text-muted-text">
            Monica Constant
          </span>
        </div>
      </div>

      {actions.length > 0 && (
        <div className="border-t border-border-gold pt-3">
          <h3 className="text-sm font-semibold text-bright-gold">Recent actions</h3>
          <ul className="mt-2 space-y-2 text-sm text-muted-text">
            {actions.slice(0, 3).map(action => (
              <li key={action.id} className="flex justify-between gap-3">
                <span className="capitalize">{action.type.replace(/_/g, ' ')}</span>
                <time className="shrink-0" dateTime={action.createdAt}>
                  {actionDateFormat.format(new Date(action.createdAt))}
                </time>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}
