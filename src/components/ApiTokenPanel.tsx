/**
 * ApiTokenPanel — enter the JARVIS API token (JARVIS_API_TOKEN) for this browser.
 *
 * The backend needs it for every write and for ENSOBlue data. It is kept in this
 * browser's localStorage and sent as `Authorization: Bearer …`; see api/token.ts.
 */

import { useState } from 'react'
import { KeyRound } from 'lucide-react'
import { api } from '../api/client'
import { clearApiToken, getApiToken, setApiToken } from '../api/token'
import { Panel } from './ui/shared'

type Check = { ok: boolean; text: string } | null

export default function ApiTokenPanel() {
  const [hasToken, setHasToken] = useState(() => !!getApiToken())
  const [value, setValue] = useState('')
  const [check, setCheck] = useState<Check>(null)

  // A rejected token on a protected read gives 401; any other answer means it was accepted.
  const test = async () => {
    try {
      await api.get('/ensoblue/status')
      setCheck({ ok: true, text: 'Token accepted.' })
    } catch (e: unknown) {
      const status = (e as { response?: { status?: number } }).response?.status
      setCheck(status === 401
        ? { ok: false, text: 'JARVIS rejected the token.' }
        : { ok: false, text: status ? `Could not check (JARVIS returned ${status}).` : 'JARVIS is not reachable.' })
    }
  }

  const save = async () => {
    if (!value.trim()) return
    setApiToken(value)
    setValue('')
    setHasToken(true)
    await test()
  }

  const clear = () => {
    clearApiToken()
    setHasToken(false)
    setCheck(null)
  }

  return (
    <Panel title="API Token" icon={KeyRound}>
      <div className="panel-body space-y-3 text-xs font-mono">
        <p className="text-jarvis-textDim font-sans text-sm">
          JARVIS needs its API token (<span className="text-jarvis-cyan">JARVIS_API_TOKEN</span> in JARVIS-Core's .env)
          for commands that change anything and for ENSOBlue data. It is stored in this browser only.
        </p>
        <div className="flex items-center gap-2">
          <span className="text-jarvis-textDim">This browser:</span>
          <span className={hasToken ? 'text-jarvis-green' : 'text-jarvis-amber'}>{hasToken ? 'token saved' : 'no token'}</span>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); void save() }} className="flex gap-2">
          <input
            type="password"
            autoComplete="off"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={hasToken ? 'Replace token' : 'Paste token'}
            className="flex-1 bg-jarvis-bg border border-jarvis-border rounded px-3 py-1.5 text-jarvis-text placeholder:text-jarvis-textMuted focus:outline-none focus:border-jarvis-cyan/60"
          />
          <button type="submit" disabled={!value.trim()}
                  className="px-3 rounded border border-jarvis-cyan/40 text-jarvis-cyan hover:bg-jarvis-cyan/10 disabled:opacity-40">
            Save
          </button>
        </form>
        {hasToken && (
          <div className="flex gap-2">
            <button onClick={() => void test()} className="px-3 py-1 rounded border border-jarvis-border text-jarvis-textDim hover:text-jarvis-cyan">
              Test
            </button>
            <button onClick={clear} className="px-3 py-1 rounded border border-jarvis-border text-jarvis-textDim hover:text-jarvis-red">
              Remove from this browser
            </button>
          </div>
        )}
        {check && <div className={check.ok ? 'text-jarvis-green' : 'text-jarvis-red'}>{check.text}</div>}
      </div>
    </Panel>
  )
}
