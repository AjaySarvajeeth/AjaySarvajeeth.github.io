import type { Metadata } from 'next'
import { ExploreClient } from '@/components/explore/ExploreClient'
import { profile } from '@/data/profile'

export const metadata: Metadata = {
  title: `Explore · ${profile.name}`,
  description: `Walk around a 3D island and explore ${profile.name}'s projects, skills and career.`
}

export default function ExplorePage() {
  return <ExploreClient />
}
