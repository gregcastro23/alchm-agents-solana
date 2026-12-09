'use client'

import { Suspense, type ComponentProps } from 'react'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'

type SignInLinkProps = Omit<ComponentProps<typeof Link>, 'href'>

function DestinationSignInLink(props: SignInLinkProps) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const query = searchParams.toString()
  const callbackUrl = pathname?.startsWith('/auth/')
    ? '/profile'
    : `${pathname || '/'}${query ? `?${query}` : ''}`

  return <Link {...props} href={`/auth/signin?callbackUrl=${encodeURIComponent(callbackUrl)}`} />
}

/** Reading the current query is isolated so static pages keep their server-rendered shell. */
export function SignInLink(props: SignInLinkProps) {
  return (
    <Suspense fallback={<Link {...props} href="/auth/signin" />}>
      <DestinationSignInLink {...props} />
    </Suspense>
  )
}
