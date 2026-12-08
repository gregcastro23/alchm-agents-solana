/** Shared section names and destinations for the header and landing footer. */
export const SITE_SECTIONS = {
  agents: { label: 'Agents', href: '/gallery' },
  create: { label: 'Create & Play', href: '/philosophers-stone' },
  sky: { label: 'Sky & Oracles', href: '/chart-of-the-moment' },
  labs: { label: 'Labs & Economy', href: '/labs' },
} as const

/** Keep the parent section highlighted while viewing an agent or a legacy URL. */
export function isNavigationLinkActive(pathname: string | null, href: string): boolean {
  if (!pathname || !href.startsWith('/')) return false
  const path = pathname
    .replace(/^\/vault(?=\/|$)/, '/gallery')
    .replace(/^\/agent\//, '/gallery/')
    .replace(/^\/agents\//, '/planetary-agents/')
    .replace(/^\/personalized-ai\/chat\//, '/philosophers-stone/')
  const destination = href.split(/[?#]/)[0]
  return path === destination || (destination !== '/' && path.startsWith(`${destination}/`))
}
