import type { Metadata } from 'next'
import './globals.css'
import { AgentPanel } from '@/components/agent/AgentPanel'
import { BackgroundLayer } from '@/components/BackgroundLayer'
import { BootOverlay } from '@/components/boot/BootOverlay'
import { Navbar } from '@/components/Navbar'
import { CursorGlow } from '@/components/motion/CursorGlow'
import { ScrollProgress } from '@/components/motion/ScrollProgress'
import { SmoothScroll } from '@/components/motion/SmoothScroll'
import { profile } from '@/data/profile'
import { Space_Grotesk, JetBrains_Mono } from 'next/font/google'

const fontSans = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap'
})

const fontMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap'
})

export const metadata: Metadata = {
  title: `${profile.name} — ${profile.role}`,
  description: profile.headline,
  metadataBase: new URL('https://ajaysarvajeeth.github.io'),
  openGraph: {
    title: `${profile.name} — ${profile.role}`,
    description: profile.headline,
    type: 'website',
    url: '/',
    images: [{ url: '/og.jpg', width: 1200, height: 630, alt: `${profile.name} — ${profile.role}` }]
  },
  twitter: {
    card: 'summary_large_image',
    title: `${profile.name} — ${profile.role}`,
    description: profile.headline,
    images: ['/og.jpg']
  }
}

// Runs before first paint: decides whether the boot overlay plays (first home visit this session,
// motion allowed, a mouse/trackpad device, WebGL available). Phones get content straight away.
// Without JS the overlay stays hidden.
const bootScript = `(function(){try{var d=document.documentElement;if(sessionStorage.getItem('boot'))return;if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;if(matchMedia('(pointer: coarse)').matches)return;if(!window.WebGLRenderingContext)return;if(!/^(\\/[^/]+)?\\/?$/.test(location.pathname))return;d.dataset.boot='on'}catch(e){}})()`

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    // data-boot / data-webgl / data-warp are set on <html> by scripts before and after hydration
    <html lang="en" className={`${fontSans.variable} ${fontMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: bootScript }} />
      </head>
      <body className="min-h-screen bg-black text-white antialiased">
        <BootOverlay />
        <SmoothScroll />
        <ScrollProgress />
        <BackgroundLayer />
        <Navbar name={profile.shortName} />
        {children}
        <AgentPanel />
        <CursorGlow />
      </body>
    </html>
  )
}
