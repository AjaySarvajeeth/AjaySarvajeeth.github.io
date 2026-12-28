/** Full-screen routes (explore mode) that hide the site chrome: navbar, scroll bar, cursor ring, agent launcher. */
export function isImmersive(pathname: string | null) {
  return !!pathname && /^\/explore\/?$/.test(pathname)
}
