/**
 * voiceCommands — Alfred's situational awareness engine.
 * Includes Directive Command Center voice controls.
 */

import type { DashboardResponse } from './client'
import { api } from './client'
import { ask as askEnsoBlue, describeError } from './ensoblue'

export interface CommandContext {
  navigate: (path: string) => void
  refreshDashboard: () => Promise<void>
  dashboard: DashboardResponse | null
}

export interface CommandResult {
  reply: string
  refresh?: boolean
}

interface ParsedCommand {
  intent: string
  matches: (text: string) => boolean
  handle: (ctx: CommandContext, transcript: string) => Promise<CommandResult>
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// ---- Number-to-words helpers ----

function numberToWords(n: number): string {
  if (n === 0) return 'zero'
  const negative = n < 0
  const abs = Math.abs(n)
  const ones = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
    'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
  const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']

  const integerPart = Math.floor(abs)
  const decimalPart = Math.round((abs - integerPart) * 100)

  let words = ''
  if (integerPart >= 1000) {
    const thousands = Math.floor(integerPart / 1000)
    if (thousands > 0) words += numberToWords(thousands) + ' thousand '
  }
  const hundreds = Math.floor((integerPart % 1000) / 100)
  if (hundreds > 0) words += ones[hundreds] + ' hundred '
  const remainder = integerPart % 100
  if (remainder > 0) {
    if (remainder < 20) words += ones[remainder]
    else {
      const t = Math.floor(remainder / 10)
      const o = remainder % 10
      words += tens[t] + (o > 0 ? '-' + ones[o] : '')
    }
  }
  words = words.trim()
  if (decimalPart > 0) {
    words += ' point '
    if (decimalPart < 20) words += ones[decimalPart]
    else {
      const t = Math.floor(decimalPart / 10)
      const o = decimalPart % 10
      words += tens[t] + (o > 0 ? ' ' + ones[o] : '')
    }
  }
  return (negative ? 'minus ' : '') + words
}

function dollarsToWords(n: number): string {
  if (n === 0) return 'zero dollars'
  const negative = n < 0
  const abs = Math.abs(n)
  const dollars = Math.floor(abs)
  const cents = Math.round((abs - dollars) * 100)
  let result = numberToWords(dollars) + ' dollar' + (dollars === 1 ? '' : 's')
  if (cents > 0) {
    result += ' and ' + numberToWords(cents) + ' cent' + (cents === 1 ? '' : 's')
  }
  return (negative ? 'minus ' : '') + result
}

function percentToWords(n: number): string {
  return numberToWords(n) + ' percent'
}

// ---- ENSOBlue (affiliate platform) ----

// Speech recognition rarely spells the name the same way twice.
const ENSOBLUE_WORD = /\b(?:ensoblue|enso blue|enzo blue|ensa blue|enso blu|enzo blu)\b/

function isEnsoBlue(text: string): boolean {
  return ENSOBLUE_WORD.test(normalize(text))
}

/** The question without the trigger word and filler: "hey Alfred, ask ENSOBlue how ..." -> "how ...". */
export function ensoBlueQuestion(transcript: string): string {
  return normalize(transcript)
    .replace(ENSOBLUE_WORD, ' ')
    .replace(/^\s*(?:(?:hey|ok|okay|alfred|jarvis|please|ask|tell me|on|about|in|to|for)\b\s*)+/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Replies are read aloud: no markdown, no tables. */
function forSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[*_`#>|]/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const SPOKEN_STYLE = ' (Answer for speech: two or three short sentences, plain words, no lists or tables.)'

async function handleEnsoBlue(ctx: CommandContext, transcript: string): Promise<CommandResult> {
  const question = ensoBlueQuestion(transcript)
  if (!question || /^(?:open|show|go to|display)\b/.test(question)) {
    ctx.navigate('/ensoblue')
    return { reply: 'Opening ENSOBlue, sir.' }
  }
  try {
    const answer = await askEnsoBlue(question + SPOKEN_STYLE)
    let reply = forSpeech(answer.reply) || 'ENSOBlue had nothing to say, sir.'
    const waiting = answer.pending_actions.length
    if (waiting > 0) {
      reply += waiting === 1
        ? ' I have proposed one action; it awaits your approval on the ENSOBlue page.'
        : ` I have proposed ${numberToWords(waiting)} actions; they await your approval on the ENSOBlue page.`
    }
    return { reply }
  } catch (e) {
    const { message, needsToken } = describeError(e)
    if (needsToken) return { reply: 'I need the JARVIS API token for ENSOBlue, sir. You can add it in Settings.' }
    return { reply: `ENSOBlue could not answer, sir. ${message}` }
  }
}

// ---- Command registry ----

const COMMANDS: ParsedCommand[] = [
  // ---- ENSOBlue: first, so "hey ENSOBlue ..." is not taken for a greeting ----
  { intent: 'ensoblue', matches: isEnsoBlue, handle: handleEnsoBlue },

  // ---- Conversational ----
  { intent: 'greeting',
    matches: (t) => /\b(hello|hi|hey|good (morning|afternoon|evening)|greetings)\b/.test(normalize(t)),
    handle: async () => {
      const hour = new Date().getHours()
      if (hour < 12) return { reply: 'Good morning, sir. The markets are already restless, I see.' }
      if (hour < 18) return { reply: 'Good afternoon, sir. I hope the day has treated you kindly.' }
      return { reply: 'Good evening, sir. Shall we see if we can make a profit before the night is out?' }
    } },
  { intent: 'who_are_you',
    matches: (t) => /\b(who are you|what are you|what is your name|introduce yourself|tell me about yourself)\b/.test(normalize(t)),
    handle: async () => {
      return { reply: 'I am A.L.F.R.E.D., sir. Autonomous Logic and Financial Risk Evaluation Director. I monitor the markets, manage the risk, and offer commentary whether you ask for it or not.' }
    } },
  { intent: 'thanks',
    matches: (t) => /\b(thanks|thank you|cheers|appreciate it)\b/.test(normalize(t)),
    handle: async () => {
      return { reply: 'It is, as ever, my pleasure, sir. Though a word of caution: gratitude does not pay the bills.' }
    } },

  // ---- Navigation ----
  { intent: 'go_home',
    matches: (t) => /\b(go home|home|dashboard|main screen|back to home)\b/.test(normalize(t)),
    handle: async (ctx) => { ctx.navigate('/'); return { reply: 'Returning to the primary dashboard, sir.' } } },
  { intent: 'go_markets',
    matches: (t) => /\b(show markets|go to markets|open markets|markets page|market scanner)\b/.test(normalize(t)),
    handle: async (ctx) => { ctx.navigate('/markets'); return { reply: 'Opening the market scanner, sir. Do try to spot the good ones.' } } },
  { intent: 'go_trades',
    matches: (t) => /\b(show trades|go to trades|open trades|trades page|trade history|my trades)\b/.test(normalize(t)),
    handle: async (ctx) => { ctx.navigate('/trades'); return { reply: 'Opening the trade history. I do hope the losses are not too embarrassing.' } } },
  { intent: 'go_strategies',
    matches: (t) => /\b(show strategies|go to strategies|open strategies|strategies page|strategy library)\b/.test(normalize(t)),
    handle: async (ctx) => { ctx.navigate('/strategies'); return { reply: 'The strategy registry, sir. Twelve sophisticated approaches, none of which have yet been proven to work.' } } },
  { intent: 'go_research',
    matches: (t) => /\b(show research|go to research|open research|research page|books)\b/.test(normalize(t)),
    handle: async (ctx) => { ctx.navigate('/research'); return { reply: 'Opening the research library. Eleven volumes of collective human wisdom.' } } },
  { intent: 'go_settings',
    matches: (t) => /\b(show settings|go to settings|open settings|settings page|configuration)\b/.test(normalize(t)),
    handle: async (ctx) => { ctx.navigate('/settings'); return { reply: 'Opening the settings panel, sir. Please do resist the temptation to press anything alarming.' } } },

  // ---- Portfolio & Financial Awareness (Extensive) ----
  { intent: 'query_balance',
    matches: (t) => /\b(balance|equity|how much money|account value|net worth|account balance|total cash|how much do i have|what do i have)\b/.test(normalize(t)),
    handle: async (ctx) => {
      if (!ctx.dashboard) return { reply: 'Dashboard data not loaded yet, sir.' }
      const equity = ctx.dashboard.portfolio.equity ?? 0
      const cash = ctx.dashboard.portfolio.cash ?? 0
      const atRisk = ctx.dashboard.portfolio.at_risk ?? 0
      const bankroll = ctx.dashboard.portfolio.bankroll ?? 0
      const ret = ((equity - bankroll) / bankroll) * 100

      let reply = `Your current equity stands at ${dollarsToWords(equity)}, sir. `
      reply += `Of that, ${dollarsToWords(cash)} is in cash, and ${dollarsToWords(atRisk)} is currently at risk. `
      reply += `This represents a ${percentToWords(ret)} change from your starting bankroll. `
      if (ret < -5) reply += `I am sure it is nothing a bit of patience and a strong cup of tea cannot fix.`
      return { reply }
    } },

  { intent: 'query_pnl',
    matches: (t) => /\b(p and l|pnl|profit|profits|profitability|loss|losses|how am i doing|how am i|performance|doing|am i winning|losing|making money|earning)\b/.test(normalize(t)),
    handle: async (ctx) => {
      if (!ctx.dashboard) return { reply: 'Dashboard data not loaded yet, sir.' }
      const total = ctx.dashboard.portfolio.total_pnl ?? 0
      const daily = ctx.dashboard.portfolio.daily_pnl ?? 0
      const overall = total >= 0 ? 'up ' : 'down '
      const today = daily >= 0 ? 'up ' : 'down '
      
      if (total >= 0) {
        return { reply: `Total profit and loss is ${overall}${dollarsToWords(Math.abs(total))}. Today you are ${today}${dollarsToWords(Math.abs(daily))}, sir. A rare occasion for celebration.` }
      }
      return { reply: `Total profit and loss is ${overall}${dollarsToWords(Math.abs(total))}. Today you are ${today}${dollarsToWords(Math.abs(daily))}, sir. It could always be worse, though admittedly not by much.` }
    } },

  { intent: 'query_positions',
    matches: (t) => /\b(open positions|running trades|what.*trading|current trades|open trades|holdings|portfolio|exposure|what am i holding)\b/.test(normalize(t)),
    handle: async (ctx) => {
      if (!ctx.dashboard) return { reply: 'Dashboard data not loaded yet, sir.' }
      const open = ctx.dashboard.portfolio.open_positions ?? 0
      const closed = ctx.dashboard.portfolio.closed_trades ?? 0
      const exposure = ctx.dashboard.portfolio.at_risk ?? 0

      if (open === 0) return { reply: `You have no open positions at present, sir. Your total exposure is zero. A clean slate, as it were.` }

      let reply = `You currently hold ${numberToWords(open)} open position${open === 1 ? '' : 's'} with a total of ${dollarsToWords(exposure)} at risk. `
      reply += `To date, you have closed ${numberToWords(closed)} trade${closed === 1 ? '' : 's'}. `
      if (closed > 0 && (ctx.dashboard.portfolio.win_rate ?? 0) < 0.3) {
        reply += `I would suggest reviewing the strategy performance. The win rate is looking rather thin.`
      }
      return { reply }
    } },

  { intent: 'query_drawdown',
    matches: (t) => /\b(drawdown|max drawdown|worst loss|biggest loss|how bad|down bad)\b/.test(normalize(t)),
    handle: async (ctx) => {
      if (!ctx.dashboard) return { reply: 'Dashboard data not loaded yet, sir.' }
      const dd = (ctx.dashboard.portfolio.max_drawdown ?? 0) * 100
      if (dd < 1) return { reply: `Maximum drawdown is a trifling ${percentToWords(dd)}, sir. Practically a rounding error.` }
      if (dd < 5) return { reply: `Maximum drawdown is ${percentToWords(dd)}, sir. Not ideal, but not catastrophic.` }
      return { reply: `Maximum drawdown is ${percentToWords(dd)}, sir. I would suggest a stiff drink, though I appreciate that is not strictly within my remit.` }
    } },

  // ---- Market Awareness (Extensive) ----
  { intent: 'query_markets',
    matches: (t) => /\b(market status|what.*market|how many markets|market update|watch list|watchlist|what.*watching|scanning|tracking|how many.*tracking)\b/.test(normalize(t)),
    handle: async (ctx) => {
      if (!ctx.dashboard || !ctx.dashboard.scanner.rows) return { reply: 'Dashboard data not loaded yet, sir.' }
      const rows = ctx.dashboard.scanner.rows
      const total = rows.length
      const withSignals = rows.filter(r => r.signals && r.signals.length > 0).length

      let reply = `I am currently tracking ${numberToWords(total)} markets, sir. `
      if (withSignals > 0) {
        reply += `${numberToWords(withSignals)} of them are showing active algorithmic signals. `
        reply += `Would you like me to read out the top signals?`
      } else {
        reply += `The markets are relatively quiet at present. No actionable signals.`
      }
      return { reply }
    } },

  // ---- Knowledge Vault & Research ----
  { intent: 'query_research',
    matches: (t) => /\b(search (the )?library|what do (the )?books say|search (the )?research|what is in (the )?library|check (the )?books|look up)\b/.test(normalize(t)),
    handle: async (_ctx, transcript) => {
      const query = transcript.replace(/\b(search|the|library|books|say|research|what|do|is|in|check|look|up)\b/gi, '').trim()
      if (!query) return { reply: 'What would you like me to search for in the library, sir?' }
      
      try {
        const res = await api.get(`/research/search?q=${encodeURIComponent(query)}&limit=1`)
        if (res.data && res.data.results && res.data.results.length > 0) {
          const hit = res.data.results[0]
          const snippet = (hit.text || '').substring(0, 250).trim()
          return { reply: `According to the library, sir: "${snippet}..."` }
        }
        return { reply: `I searched the library for "${query}", sir, but found nothing of relevance.` }
      } catch {
        return { reply: 'I am afraid the research library is offline, sir.' }
      }
    } },

  { intent: 'query_vault',
    matches: (t) => /\b(check (the )?vault|what is in (the )?vault|recall from vault|knowledge vault)\b/.test(normalize(t)),
    handle: async (ctx) => {
      if (!ctx.dashboard || !ctx.dashboard.library) return { reply: 'Dashboard data not loaded yet, sir.' }
      const lib = ctx.dashboard.library
      if (lib.error) return { reply: 'The knowledge vault is currently disabled, sir.' }
      return { reply: `The knowledge vault is active. Your notes are safe.` }
    } },

  // ---- System Status ----
  { intent: 'query_status',
    matches: (t) => /\b(status|system|health|are you (alive|ok|online)|are we ready|can we trade|ready to trade)\b/.test(normalize(t)),
    handle: async (ctx) => {
      if (!ctx.dashboard) return { reply: 'Dashboard data not loaded yet, sir.' }
      const status = ctx.dashboard.system.status
      const mode = ctx.dashboard.system.mode
      const gate = ctx.dashboard.gate

      let reply = `The system is ${status} and running in ${mode} mode, sir. `
      if (gate && gate.approved_for_paper && gate.approved_for_paper.length > 0) {
        reply += `We have ${numberToWords(gate.approved_for_paper.length)} strategies currently approved for paper trading. `
      } else {
        reply += `Currently, no strategies are approved for live trading. We are strictly in the research phase. `
      }
      return { reply }
    } },

  // ---- Directive Command Center ----
  { intent: 'set_directive',
    matches: (t) => /\b(do not lose|lose more than|consecutive losses|close down|survival mode|set (a )?directive|shut down if|lose.*in a row)\b/.test(normalize(t)),
    handle: async (_ctx, transcript) => {
      try {
        const res = await api.post('/directives/directive', { text: transcript })
        return { reply: res.data.reply || 'Directive applied, sir.' }
      } catch {
        return { reply: 'I could not record that directive, sir. The platform may be offline.' }
      }
    } },

  { intent: 'resume_platform',
    matches: (t) => /\b(resume trading|resume the platform|restart trading|unterminate|start trading again|wake up)\b/.test(normalize(t)),
    handle: async () => {
      try {
        await api.post('/directives/resume', { confirm: 'RESUME' })
        return { reply: 'Trading resumed, sir. Do try not to make me regret it.' }
      } catch {
        return { reply: 'I could not resume, sir. The directive engine is unavailable.' }
      }
    } },

  { intent: 'query_directives',
    matches: (t) => /\b(what are (my|the) directives|check directives|show directives|platform rules|survival mode|current rules)\b/.test(normalize(t)),
    handle: async () => {
      try {
        const res = await api.get('/directives/state')
        const rules = res.data.rules
        const streak = res.data.streak
        const term = res.data.terminated
        let reply = `Directives in force: maximum ${numberToWords(rules.max_consecutive_losses)} consecutive losses. `
        reply += `Survival mode is ${rules.survival_mode ? 'active' : 'inactive'}. `
        reply += `Current streak: ${numberToWords(streak.consecutive_losses)} losses, ${numberToWords(streak.consecutive_wins)} wins. `
        if (term.terminated) reply += `The platform is currently terminated, sir. You may say "resume trading" to revive it. `
        return { reply }
      } catch {
        return { reply: 'I cannot read the directive state, sir.' }
      }
    } },

  { intent: 'query_leaderboard',
    matches: (t) => /\b(who is (the )?top trader|leaderboard|best traders|copy trade|top performing|best performing)\b/.test(normalize(t)),
    handle: async () => {
      try {
        const res = await api.get('/directives/leaderboard')
        const traders = res.data.traders || []
        if (traders.length === 0) return { reply: 'The leaderboard is unavailable, sir.' }
        const top = traders[0]
        return { reply: `The top trader is ${top.username || top.address.slice(0, 8)}, with ${dollarsToWords(top.pnl_usd)} in profit.` }
      } catch {
        return { reply: 'I cannot reach the leaderboard, sir.' }
      }
    } },

  // ---- Actions with Rich Synopsis ----
  { intent: 'scan_markets',
    matches: (t) => /\b(scan markets|run a scan|scan the markets|refresh markets|check markets|do a scan|scan now)\b/.test(normalize(t)),
    handle: async (ctx) => {
      ctx.navigate('/markets')
      try {
        await api.post('/command', { command: 'scan' })
        await new Promise((resolve) => setTimeout(resolve, 3000))
        await ctx.refreshDashboard()

        if (!ctx.dashboard || !ctx.dashboard.scanner.rows) {
          return { reply: 'Scan complete, but I could not retrieve the fresh data.' }
        }

        const rows = ctx.dashboard.scanner.rows
        const topVol = [...rows].sort((a, b) => b.volume_24h - a.volume_24h)[0]
        const withSignals = rows.filter(r => r.signals && r.signals.length > 0)
        
        let reply = `Scan complete, sir. I have navigated to the markets page. `
        if (topVol) reply += `The most active market by volume is "${topVol.question}". `
        
        if (withSignals.length > 0) {
          reply += `I am detecting active signals on ${numberToWords(withSignals.length)} markets. `
        } else {
          reply += `No actionable signals detected. `
        }
        return { reply, refresh: true }
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'unknown error'
        return { reply: 'The market scan has failed, sir. ' + msg }
      }
    } },
]

export async function dispatchVoiceCommand(
  transcript: string,
  context: CommandContext,
): Promise<CommandResult | null> {
  if (!transcript || !transcript.trim()) return null
  for (const cmd of COMMANDS) {
    if (cmd.matches(transcript)) {
      return cmd.handle(context, transcript)
    }
  }
  return null
}

export function unknownCommandReply(transcript: string): string {
  return 'I did not understand "' + transcript + '", sir. Perhaps try again with clearer diction.'
}
