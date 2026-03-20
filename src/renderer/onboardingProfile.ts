export type OrbitAutonomyLevel = 'careful' | 'balanced' | 'full'
export type OrbitBrowserPreference = 'safari' | 'chrome' | 'arc' | 'brave' | 'firefox' | 'edge' | 'any'

export type OrbitOnboardingProfile = {
  agentName: string
  autonomy: OrbitAutonomyLevel
  browser: OrbitBrowserPreference
  apps: string[]
}

const PROFILE_STORAGE_KEY = 'openclaw-orbit.profile.v1'

export function loadOrbitOnboardingProfile(): OrbitOnboardingProfile | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<OrbitOnboardingProfile>
    if (!parsed || typeof parsed !== 'object') return null
    if (typeof parsed.agentName !== 'string' || parsed.agentName.trim().length === 0) return null
    if (!Array.isArray(parsed.apps)) return null
    if (!parsed.autonomy || !parsed.browser) return null
    return {
      agentName: parsed.agentName.trim(),
      autonomy: parsed.autonomy,
      browser: parsed.browser,
      apps: parsed.apps.map((entry) => String(entry)).filter(Boolean),
    }
  } catch {
    return null
  }
}

export function saveOrbitOnboardingProfile(profile: OrbitOnboardingProfile): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile))
  } catch {
    // ignore
  }
}
