'use client'

import { useState } from 'react'

export function AgentPortrait({
  src,
  fallback,
  name,
  className,
  alt = '',
  eager = false,
}: {
  src?: string
  fallback?: string
  name: string
  className?: string
  alt?: string
  eager?: boolean
}) {
  const [failedUrls, setFailedUrls] = useState<readonly string[]>([])
  const url = [src, fallback].find(candidate => candidate && !failedUrls.includes(candidate))

  return url ? (
    <img
      src={url}
      alt={alt}
      className={className}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailedUrls(failed => [...failed, url])}
    />
  ) : (
    <span
      role={alt ? 'img' : undefined}
      aria-label={alt || undefined}
      aria-hidden={!alt}
      className={`grid place-items-center bg-violet-950 text-violet-200 ${className ?? ''}`}
    >
      {Array.from(name.trim())[0]?.toUpperCase() || '✦'}
    </span>
  )
}
