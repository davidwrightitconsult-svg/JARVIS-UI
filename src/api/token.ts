/**
 * The JARVIS API token (JARVIS_API_TOKEN on the backend), as entered by the owner in Settings.
 *
 * The backend requires it for every write, and for ENSOBlue data. It is stored in this
 * browser's localStorage only: it is never built into the app, and the dev server does
 * not add it to requests (that would let any page in the browser act with it).
 */

const KEY = 'jarvis.apiToken'

export function getApiToken(): string | null {
  try {
    return localStorage.getItem(KEY) || null
  } catch {
    return null
  }
}

export function setApiToken(token: string): void {
  localStorage.setItem(KEY, token.trim())
}

export function clearApiToken(): void {
  localStorage.removeItem(KEY)
}

/** Headers for code that uses fetch() rather than the axios client. */
export function authHeaders(): Record<string, string> {
  const token = getApiToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}
