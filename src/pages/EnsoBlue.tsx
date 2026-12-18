/**
 * ENSOBlue — the affiliate-marketing platform, through Jarvis.
 *
 * Data sources: /api/ensoblue/status, /summary, /pending; actions: /ask, /pending/{id}/approve|reject.
 * Jarvis only proposes changes (draft campaigns, marketplace syncs, ad copy); they run when
 * approved here. Everything needs the JARVIS API token (Settings).
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, ClipboardList, KeyRound, Megaphone, MessageSquare, RefreshCw, Send, X } from 'lucide-react'
import { Panel, Row, StatusDot } from '../components/ui/shared'
import {
  ask,
  decide,
  describeError,
  getPending,
  getStatus,
  getSummary,
  type AskReply,
  type EnsoBlueStatus,
  type EnsoBlueSummary,
  type PendingAction,
} from '../api/ensoblue'

const money = (n: number | null | undefined) =>
  n == null ? '—' : `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const count = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString())
const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString() : '—')

const SKILL_LABELS: Record<string, string> = {
  create_draft_campaign: 'Create draft campaign',
  run_marketplace_sync: 'Run marketplace sync',
  run_clickbank_sync: 'Run ClickBank sync',  // queued before the rename
  generate_ad_copy: 'Generate ad copy (uses Anthropic credits)',
}

const STATUS_STYLE: Record<string, string> = {
  pending: 'text-jarvis-amber',
  done: 'text-jarvis-green',
  failed: 'text-jarvis-red',
  unknown: 'text-jarvis-amber',
  rejected: 'text-jarvis-textMuted',
  expired: 'text-jarvis-textMuted',
}

const STATUS_NOTE: Record<string, string> = {
  unknown: 'timed out waiting for ENSOBlue: check there whether it ran',
}

interface ChatEntry {
  id: number
  question: string
  reply?: AskReply
  error?: string
}

export default function EnsoBlue() {
  const [status, setStatus] = useState<EnsoBlueStatus | null>(null)
  const [summary, setSummary] = useState<EnsoBlueSummary | null>(null)
  const [pending, setPending] = useState<PendingAction[]>([])
  const [error, setError] = useState<string | null>(null)
  const [needsToken, setNeedsToken] = useState(false)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      const st = await getStatus()
      setStatus(st)
      setNeedsToken(false)
      setError(null)
      setPending(await getPending())
      if (st.configured && st.reachable) setSummary(await getSummary())
    } catch (e) {
      const d = describeError(e)
      setError(d.message)
      setNeedsToken(d.needsToken)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    const tick = () => { if (active) void load() }
    tick()
    const interval = setInterval(tick, 30000)
    return () => {
      active = false
      clearInterval(interval)
    }
  }, [load])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full text-jarvis-cyan font-mono text-sm animate-pulse">
        Connecting to ENSOBlue…
      </div>
    )
  }

  if (needsToken) {
    return (
      <div className="panel max-w-xl mx-auto mt-12">
        <div className="panel-header text-jarvis-amber flex items-center gap-2">
          <KeyRound className="w-3.5 h-3.5" /> API token needed
        </div>
        <div className="panel-body text-sm space-y-3">
          <p className="text-jarvis-text">
            ENSOBlue earnings data and actions need the JARVIS API token. Enter it once in{' '}
            <Link to="/settings" className="text-jarvis-cyan underline">Settings</Link>; it stays in this browser.
          </p>
        </div>
      </div>
    )
  }

  if (error && !status) {
    return (
      <div className="panel max-w-lg mx-auto mt-12">
        <div className="panel-header text-jarvis-red">Error</div>
        <div className="panel-body text-sm font-mono">{error}</div>
      </div>
    )
  }

  if (status && !status.configured) {
    return (
      <div className="panel max-w-2xl mx-auto mt-12">
        <div className="panel-header text-jarvis-amber">ENSOBlue not connected</div>
        <div className="panel-body text-sm space-y-3">
          <p className="text-jarvis-text">
            Set <code className="text-jarvis-cyan">ENSOBLUE_URL</code> and{' '}
            <code className="text-jarvis-cyan">ENSOBLUE_API_TOKEN</code> in JARVIS-Core's <code>.env</code>, then
            restart JARVIS. See docs/integrations/ensoblue-connector.md.
          </p>
        </div>
      </div>
    )
  }

  const pendingNow = pending.filter((p) => p.status === 'pending')
  const decided = pending.filter((p) => p.status !== 'pending').slice(0, 10)

  return (
    <div className="h-full flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 font-mono text-sm text-jarvis-cyan">
          <Megaphone className="w-4 h-4" /> ENSOBLUE · AFFILIATE MARKETING
        </div>
        <button
          onClick={() => void load()}
          className="flex items-center gap-1.5 px-3 py-1 text-xs font-mono text-jarvis-textDim border border-jarvis-border rounded hover:text-jarvis-cyan hover:border-jarvis-cyan/40"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {error && (
        <div className="panel border-jarvis-red/50 px-4 py-2 text-xs font-mono text-jarvis-red">{error}</div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <ConnectionPanel status={status} />
        <SummaryPanel summary={summary} reachable={!!status?.reachable} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 flex-1 min-h-0">
        <AskPanel onPendingChange={load} claudeAvailable={!!status?.claude_available} />
        <ApprovalsPanel pendingNow={pendingNow} decided={decided} onChange={load} />
      </div>
    </div>
  )
}

function ConnectionPanel({ status }: { status: EnsoBlueStatus | null }) {
  const eb = status?.ensoblue
  const budget = status?.token_budget
  return (
    <Panel title="Connection" className="xl:col-span-1">
      <div className="panel-body space-y-2 text-xs font-mono">
        <div className="flex justify-between items-center">
          <span className="text-jarvis-textDim">ENSOBlue</span>
          <span className="flex items-center gap-2">
            <StatusDot status={status?.reachable ? 'ONLINE' : 'OFFLINE'} />
            <span className={status?.reachable ? 'text-jarvis-green' : 'text-jarvis-red'}>
              {status?.reachable ? 'Reachable' : 'Unreachable'}
            </span>
          </span>
        </div>
        {status?.error && <div className="text-jarvis-red">{status.error}</div>}
        <Row label="AI service" value={eb?.ai_service_online ? 'Online' : eb ? 'Offline' : '—'} />
        {(eb?.marketplaces ?? []).map((m) => (
          <Row key={m.key} label={m.name}
               value={!m.set_up ? 'Not set up'
                 : m.last_sync ? `${when(m.last_sync.at)} · ${m.last_sync.ok ? 'OK' : m.last_sync.ok === false ? 'failed' : 'running'}`
                 : 'Never synced'} />
        ))}
        <Row label="Ask (Claude)" value={status?.claude_available ? status.model : 'No Anthropic key'} />
        {typeof budget?.used === 'number' && typeof budget.daily_limit === 'number' && (
          <Row label="Tokens today" value={`${count(budget.used)} / ${count(budget.daily_limit)}`} />
        )}
      </div>
    </Panel>
  )
}

function SummaryPanel({ summary, reachable }: { summary: EnsoBlueSummary | null; reachable: boolean }) {
  if (!summary) {
    return (
      <Panel title="Performance" className="xl:col-span-2">
        <div className="panel-body text-xs font-mono text-jarvis-textMuted">
          {reachable ? 'Loading…' : 'Shown when ENSOBlue is reachable.'}
        </div>
      </Panel>
    )
  }
  const c = summary.campaigns
  const p = summary.products
  const tiles = [
    { label: 'Revenue', value: money(c.revenue) },
    { label: 'Ad spend', value: money(c.spend) },
    { label: 'ROI', value: c.roi_percent == null ? '—' : `${c.roi_percent}%`,
      tone: c.roi_percent == null ? '' : c.roi_percent >= 0 ? 'text-jarvis-green' : 'text-jarvis-red' },
    { label: 'Clicks', value: count(c.clicks) },
    { label: 'Conversions', value: count(c.conversions) },
    { label: 'Campaigns', value: `${c.count}`,
      note: Object.entries(c.by_status).map(([k, v]) => `${v} ${k.toLowerCase()}`).join(' · ') || 'none yet' },
  ]
  return (
    <Panel title="Performance (all time, all campaigns)" className="xl:col-span-2">
      <div className="panel-body space-y-4">
        <div className="grid grid-cols-3 md:grid-cols-6 gap-3">
          {tiles.map((t) => (
            <div key={t.label} className="bg-jarvis-bg border border-jarvis-border rounded p-2">
              <div className="text-[10px] uppercase tracking-wider text-jarvis-textMuted">{t.label}</div>
              <div className={`font-mono text-lg ${t.tone || 'text-jarvis-text'}`}>{t.value}</div>
              {t.note && <div className="text-[10px] text-jarvis-textDim">{t.note}</div>}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs font-mono">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-jarvis-textMuted mb-1">
              Top campaigns by revenue · {c.tracked_by_a_marketplace} tracked by a marketplace
            </div>
            {c.top_by_revenue.length === 0 ? (
              <div className="text-jarvis-textMuted">No campaigns yet.</div>
            ) : (
              <table className="w-full">
                <tbody>
                  {c.top_by_revenue.map((x) => (
                    <tr key={x.id} className="border-b border-jarvis-gridline last:border-0">
                      <td className="py-1 text-jarvis-text">{x.name} <span className="text-jarvis-textMuted">{x.status}</span></td>
                      <td className="py-1 text-right text-jarvis-textDim">{money(x.revenue)}</td>
                      <td className={`py-1 text-right ${x.roi_percent == null ? 'text-jarvis-textMuted' : x.roi_percent >= 0 ? 'text-jarvis-green' : 'text-jarvis-red'}`}>
                        {x.roi_percent == null ? '—' : `${x.roi_percent}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-jarvis-textMuted mb-1">
              Research products · {p.count} total · {p.stale_over_14_days} not updated in 14+ days
            </div>
            {p.top_by_your_earnings.length === 0 ? (
              <div className="text-jarvis-textMuted">No marketplace earnings matched to products yet.</div>
            ) : (
              <table className="w-full">
                <tbody>
                  {p.top_by_your_earnings.map((x) => (
                    <tr key={x.id} className="border-b border-jarvis-gridline last:border-0">
                      <td className="py-1 text-jarvis-text">{x.name}</td>
                      <td className="py-1 text-right text-jarvis-textDim">{x.your_results?.marketplace ?? ''}</td>
                      <td className="py-1 text-right text-jarvis-text">{money(x.your_results?.net_earnings)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
        {summary.marketplaces && summary.marketplaces.length > 0 && (
          <div className="text-xs font-mono">
            <div className="text-[10px] uppercase tracking-wider text-jarvis-textMuted mb-1">
              By marketplace · product earnings and campaign revenue overlap, so they are not added
            </div>
            <table className="w-full">
              <thead>
                <tr className="text-[10px] text-jarvis-textMuted text-left">
                  <th className="py-1 font-normal">Marketplace</th>
                  <th className="py-1 font-normal text-right">Product earnings</th>
                  <th className="py-1 font-normal text-right">Sales</th>
                  <th className="py-1 font-normal text-right">Tracked campaigns</th>
                  <th className="py-1 font-normal text-right">Campaign revenue</th>
                </tr>
              </thead>
              <tbody>
                {summary.marketplaces.map((m) => (
                  <tr key={m.key} className="border-b border-jarvis-gridline last:border-0">
                    <td className="py-1 text-jarvis-text">{m.name}</td>
                    {m.set_up ? (
                      <>
                        <td className="py-1 text-right text-jarvis-text">{money(m.product_earnings)}</td>
                        <td className="py-1 text-right text-jarvis-textDim">{count(m.product_sales)}</td>
                        <td className="py-1 text-right text-jarvis-textDim">{count(m.tracked_campaigns)}</td>
                        <td className="py-1 text-right text-jarvis-text">{money(m.campaign_revenue)}</td>
                      </>
                    ) : (
                      <td colSpan={4} className="py-1 text-right text-jarvis-textMuted">Not set up in ENSOBlue</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Panel>
  )
}

const EXAMPLES = [
  'How are my campaigns doing?',
  'Which marketplace earns me the most?',
  'Which research products have the best scores?',
  'Sync all marketplaces',
]

function AskPanel({ onPendingChange, claudeAvailable }: { onPendingChange: () => void; claudeAvailable: boolean }) {
  const [question, setQuestion] = useState('')
  const [entries, setEntries] = useState<ChatEntry[]>([])
  const [busy, setBusy] = useState(false)
  const nextId = useRef(0)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [entries])

  const submit = async (text: string) => {
    const q = text.trim()
    if (!q || busy) return
    const id = nextId.current++
    setEntries((prev) => [...prev, { id, question: q }])
    setQuestion('')
    setBusy(true)
    try {
      const reply = await ask(q)
      setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, reply } : e)))
      if (reply.pending_actions.length) onPendingChange()
    } catch (e) {
      setEntries((prev) => prev.map((x) => (x.id === id ? { ...x, error: describeError(e).message } : x)))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title="Ask Jarvis about ENSOBlue" icon={MessageSquare} className="min-h-[320px]">
      <div className="flex flex-col h-full">
        <div className="flex-1 overflow-auto p-4 space-y-4 text-sm">
          {!claudeAvailable && (
            <div className="text-xs font-mono text-jarvis-amber">
              JARVIS has no Anthropic key, so questions can't be answered yet.
            </div>
          )}
          {entries.length === 0 && claudeAvailable && (
            <div className="space-y-2">
              <div className="text-xs text-jarvis-textMuted">
                Jarvis can look up campaigns, products, marketplace results and activity. Anything that would change
                ENSOBlue is only proposed, and appears under Approvals.
              </div>
              <div className="flex flex-wrap gap-2">
                {EXAMPLES.map((ex) => (
                  <button key={ex} onClick={() => void submit(ex)}
                          className="px-2 py-1 text-xs font-mono border border-jarvis-border rounded text-jarvis-textDim hover:text-jarvis-cyan hover:border-jarvis-cyan/40">
                    {ex}
                  </button>
                ))}
              </div>
            </div>
          )}
          {entries.map((e) => (
            <div key={e.id} className="space-y-1 animate-fade-in">
              <div className="text-jarvis-cyan font-mono text-xs">› {e.question}</div>
              {!e.reply && !e.error && <div className="text-jarvis-textMuted text-xs animate-pulse">Thinking…</div>}
              {e.error && <div className="text-jarvis-red text-xs font-mono">{e.error}</div>}
              {e.reply && (
                <>
                  <div className={`whitespace-pre-wrap ${e.reply.ok ? 'text-jarvis-text' : 'text-jarvis-amber'}`}>
                    {e.reply.reply}
                  </div>
                  <div className="text-[10px] font-mono text-jarvis-textMuted">
                    {e.reply.tool_calls.length > 0 && `looked up: ${[...new Set(e.reply.tool_calls.map((t) => t.name))].join(', ')} · `}
                    {e.reply.pending_actions.length > 0 && (
                      <span className="text-jarvis-amber">{e.reply.pending_actions.length} action(s) waiting for approval · </span>
                    )}
                    {e.reply.input_tokens + e.reply.output_tokens} tokens
                  </div>
                </>
              )}
            </div>
          ))}
          <div ref={endRef} />
        </div>
        <form
          onSubmit={(ev) => { ev.preventDefault(); void submit(question) }}
          className="flex gap-2 p-3 border-t border-jarvis-border"
        >
          <input
            value={question}
            onChange={(ev) => setQuestion(ev.target.value)}
            disabled={busy || !claudeAvailable}
            maxLength={2000}
            placeholder={busy ? 'Waiting for Jarvis…' : 'Ask about campaigns, products, earnings…'}
            className="flex-1 bg-jarvis-bg border border-jarvis-border rounded px-3 py-2 text-sm text-jarvis-text placeholder:text-jarvis-textMuted focus:outline-none focus:border-jarvis-cyan/60 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={busy || !question.trim() || !claudeAvailable}
            className="px-3 rounded border border-jarvis-cyan/40 text-jarvis-cyan hover:bg-jarvis-cyan/10 disabled:opacity-40"
            title="Ask"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </Panel>
  )
}

function ApprovalsPanel({ pendingNow, decided, onChange }: {
  pendingNow: PendingAction[]
  decided: PendingAction[]
  onChange: () => void
}) {
  const [working, setWorking] = useState<number | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const act = async (item: PendingAction, approve: boolean) => {
    if (approve && !window.confirm(`Approve #${item.id}: ${item.summary}?`)) return
    setWorking(item.id)
    setMessage(null)
    try {
      const done = await decide(item.id, approve)
      const note = STATUS_NOTE[done.status]
      setMessage({
        ok: done.status === 'done' || done.status === 'rejected',
        text: `#${done.id} ${done.status}${done.error ? `: ${done.error}` : ''}${note ? ` (${note})` : ''}`,
      })
    } catch (e) {
      setMessage({ ok: false, text: describeError(e).message })
    } finally {
      setWorking(null)
      onChange()
    }
  }

  return (
    <Panel title={`Approvals · ${pendingNow.length} waiting`} icon={ClipboardList} className="min-h-[320px]">
      <div className="p-4 space-y-4 text-xs font-mono">
        {message && <div className={message.ok ? 'text-jarvis-green' : 'text-jarvis-red'}>{message.text}</div>}

        {pendingNow.length === 0 ? (
          <div className="text-jarvis-textMuted">Nothing waiting. Actions Jarvis proposes appear here and expire after 24 hours.</div>
        ) : (
          <ul className="space-y-3">
            {pendingNow.map((item) => (
              <li key={item.id} className="bg-jarvis-bg border border-jarvis-amber/40 rounded p-3 space-y-2">
                <div className="flex justify-between gap-2">
                  <span className="text-jarvis-amber">#{item.id} {SKILL_LABELS[item.skill] ?? item.skill}</span>
                  <span className="text-jarvis-textMuted">{when(item.created_at)}</span>
                </div>
                <div className="text-jarvis-text font-sans text-sm">{item.summary}</div>
                {item.reason && <div className="text-jarvis-textDim font-sans">Why: {item.reason}</div>}
                <details className="text-jarvis-textMuted">
                  <summary className="cursor-pointer">Details</summary>
                  <pre className="mt-1 whitespace-pre-wrap break-all">{JSON.stringify(item.params, null, 2)}</pre>
                </details>
                <div className="flex gap-2">
                  <button
                    onClick={() => void act(item, true)}
                    disabled={working !== null}
                    className="flex items-center gap-1 px-3 py-1 rounded border border-jarvis-green/50 text-jarvis-green hover:bg-jarvis-green/10 disabled:opacity-40"
                  >
                    <Check className="w-3.5 h-3.5" /> {working === item.id ? 'Running…' : 'Approve'}
                  </button>
                  <button
                    onClick={() => void act(item, false)}
                    disabled={working !== null}
                    className="flex items-center gap-1 px-3 py-1 rounded border border-jarvis-border text-jarvis-textDim hover:text-jarvis-red hover:border-jarvis-red/50 disabled:opacity-40"
                  >
                    <X className="w-3.5 h-3.5" /> Reject
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {decided.length > 0 && (
          <div>
            <div className="text-[10px] uppercase tracking-wider text-jarvis-textMuted mb-1">Recent decisions</div>
            <table className="w-full">
              <tbody>
                {decided.map((item) => (
                  <tr key={item.id} className="border-b border-jarvis-gridline last:border-0 align-top">
                    <td className="py-1 pr-2 text-jarvis-textMuted">#{item.id}</td>
                    <td className="py-1 pr-2 text-jarvis-text font-sans">
                      {item.summary}
                      {item.error && item.status !== 'unknown' && <div className="text-jarvis-red font-mono">{item.error}</div>}
                      {STATUS_NOTE[item.status] && <div className="text-jarvis-amber font-mono">{STATUS_NOTE[item.status]}</div>}
                    </td>
                    <td className={`py-1 text-right ${STATUS_STYLE[item.status] ?? ''}`}>{item.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Panel>
  )
}
