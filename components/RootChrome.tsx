'use client'

import { usePathname } from 'next/navigation'

import { Navigation } from '@/components/Navigation'
import { TokenHUD } from '@/components/TokenHUD'

export function RootChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const isLandingSurface = pathname === '/'
  const isDesktopSurface = pathname?.startsWith('/desktop')
  // /yield and /economy are dedicated ESMS treasury surfaces — hide bottom-right HUD duplication.
  const isTreasurySurface =
    pathname === '/yield' ||
    pathname?.startsWith('/yield/') ||
    pathname === '/economy' ||
    pathname?.startsWith('/economy/')
  const hideHud = isLandingSurface || isDesktopSurface || isTreasurySurface

  return (
    <>
      <a
        href={isLandingSurface ? '#landing-content' : '#main-content'}
        className="fixed left-4 top-4 z-[100] -translate-y-24 rounded-lg bg-primary px-4 py-3 font-semibold text-primary-foreground focus:translate-y-0"
      >
        Skip to content
      </a>
      {!isLandingSurface && !isDesktopSurface && <Navigation />}
      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 min-h-[calc(100vh-4rem)] scroll-mt-28 outline-none"
      >
        {children}
      </main>
      {!hideHud && <TokenHUD />}
    </>
  )
}
