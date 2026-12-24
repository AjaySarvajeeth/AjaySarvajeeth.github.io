import { profile } from '@/data/profile'

export function Footer() {
  return (
    <footer className="border-t border-white/10 py-8">
      <div className="site-container flex items-center gap-6">
        <a className="text-sm text-white/60 transition hover:text-white" href={profile.links.github}>
          GitHub
        </a>
        <a className="text-sm text-white/60 transition hover:text-white" href={profile.links.linkedin}>
          LinkedIn
        </a>
        <a className="text-sm text-white/60 transition hover:text-white" href={`mailto:${profile.email}`}>
          Email
        </a>
      </div>
    </footer>
  )
}
