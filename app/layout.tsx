import type { Metadata } from 'next'
import './globals.css'
import { NeuralBackground } from '@/components/NeuralBackground'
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

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className={`${fontSans.variable} ${fontMono.variable}`}>
      <body className="min-h-screen bg-black text-white antialiased">
        <SmoothScroll />
        <ScrollProgress />
        <NeuralBackground />
        <Navbar name={profile.shortName} />
        {children}
        <CursorGlow />
      </body>
    </html>
  )
}
