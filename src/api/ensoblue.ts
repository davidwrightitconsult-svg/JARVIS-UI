/**
 * ENSOBlue connector (JARVIS-Core /api/ensoblue/*): the affiliate-marketing platform.
 *
 * Every call needs the JARVIS API token (see api/token.ts). Jarvis never changes
 * anything in ENSOBlue by itself: actions it proposes wait in /pending until the
 * owner approves them here.
 */

import axios from 'axios'
import { api } from './client'

export interface EnsoBlueStatus {
  configured: boolean
  url: string | null
  claude_available: boolean
  model: string
  pending_approvals: number
  reachable?: boolean
  error?: string
  ensoblue?: {
    ensoblue: string | null
    ai_service_online: boolean | null
    ai_keys: Record<string, boolean> | null
    marketplaces?: MarketplaceStatus[]
  }
  token_budget?: Record<string, number | string>
}

export interface MarketplaceStatus {
  key: string
  name: string
  set_up: boolean
  missing_settings?: string[]
  accounts?: string[]
  sync_every_hours?: number
  last_sync?: { at: string | null; ok: boolean | null; message: string | null }
  last_successful_sync?: string
}

// One marketplace's results; a missing figure is one the marketplace doesn't report
export interface MarketplaceRow {
  key: string
  name: string
  set_up: boolean
  product_earnings?: number
  product_sales?: number
  products_with_activity?: number
  tracked_campaigns?: number
  campaign_clicks?: number
  campaign_revenue?: number
  clicks_are?: string
  last_sync?: { at: string | null; ok: boolean | null }
}

export interface CampaignView {
  id: number | string
  name: string
  status: string
  product: string | null
  tracking_id: string | null
  results_from: string | null
  tracked_by?: string[]
  clicks: number | null
  conversions?: number | null
  revenue?: number | null
  spend?: number | null
  roi_percent?: number | null
}

export interface ProductView {
  id: number
  product_id: string
  name: string
  vendor: string | null
  profitability_score: number | null
  data_is_stale: boolean
  your_results?: { marketplace?: string; clicks?: number; net_sales?: number; net_earnings?: number } | null
}

export interface EnsoBlueSummary {
  campaigns: {
    count: number
    by_status: Record<string, number>
    tracked_by_a_marketplace: number
    revenue: number
    spend: number
    roi_percent: number | null
    clicks: number
    conversions: number
    top_by_revenue: CampaignView[]
  }
  products: {
    count: number
    stale_over_14_days: number
    with_your_marketplace_activity: number
    top_by_your_earnings: ProductView[]
  }
  marketplaces?: MarketplaceRow[] | null
}

export type PendingStatus = 'pending' | 'done' | 'failed' | 'unknown' | 'rejected' | 'expired'

export interface PendingAction {
  id: number
  created_at: string
  skill: string
  params: Record<string, unknown>
  summary: string
  reason: string
  requested_by: string
  status: PendingStatus
  decided_at: string | null
  result: unknown
  error: string | null
}

export interface AskReply {
  reply: string
  ok: boolean
  tool_calls: { name: string; input?: unknown }[]
  pending_actions: PendingAction[]
  model: string
  input_tokens: number
  output_tokens: number
  stop_reason: string | null
}

export async function getStatus(): Promise<EnsoBlueStatus> {
  return (await api.get<EnsoBlueStatus>('/ensoblue/status')).data
}

export async function getSummary(): Promise<EnsoBlueSummary> {
  return (await api.get<EnsoBlueSummary>('/ensoblue/summary')).data
}

export async function getPending(limit = 30): Promise<PendingAction[]> {
  return (await api.get<{ actions: PendingAction[] }>('/ensoblue/pending', { params: { limit } })).data.actions
}

// Asking can take a while: Claude may look things up in ENSOBlue several times.
export async function ask(question: string): Promise<AskReply> {
  return (await api.post<AskReply>('/ensoblue/ask', { question, source: 'jarvis-ui' }, { timeout: 180000 })).data
}

// Approving runs the action; a marketplace sync or ad copy can take up to ~3 minutes.
export async function decide(id: number, approve: boolean): Promise<PendingAction> {
  const verb = approve ? 'approve' : 'reject'
  return (await api.post<PendingAction>(`/ensoblue/pending/${id}/${verb}`, null, { timeout: 240000 })).data
}

/** A short, readable message for a failed call; `needsToken` when the API token is missing or wrong. */
export function describeError(e: unknown): { message: string; needsToken: boolean } {
  if (axios.isAxiosError(e)) {
    const status = e.response?.status
    const detail = (e.response?.data as { detail?: unknown } | undefined)?.detail
    if (status === 401) return { message: 'JARVIS needs its API token for ENSOBlue.', needsToken: true }
    if (e.code === 'ECONNABORTED') return { message: 'Timed out waiting for JARVIS.', needsToken: false }
    if (!e.response) return { message: 'JARVIS is not reachable.', needsToken: false }
    return { message: typeof detail === 'string' ? detail : `JARVIS returned ${status}.`, needsToken: false }
  }
  return { message: e instanceof Error ? e.message : 'Unknown error', needsToken: false }
}
