import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { AcctMachine, AcctView, BusLine, Ask, AskView, Card, DecisionOption, DecisionTag, Evidence, FileRef, FileView, KeyRange, MapItem, Mode, SessionMap, Snippet, Spent, TokenRow, WorkMap } from '../types'

// lens: makes a Claude Code session watchable.
//   guide — narrated cards written by a small model from the session's own reasoning and tool
//           results: headline, insight, evidence (verified / inferred / guess), a highlighted
//           snippet, a domain concept; plus a periodic intent check.
//   watch — a timed step log: ✓/✗ per tool call with clock time and duration, and a live
//           status-line timer for anything still running.
//   both  — guide + watch.   off — nothing.
// Rows are drawn by this mod; the model never reads them and spends no tokens on them.

const cards = atom({ plugin: 'lens', key: 'cards' } as const, [] as Card[], { shape: 'cards-1' })
const modeAtom = atom({ plugin: 'lens', key: 'mode' } as const, 'guide' as Mode)
const filesAtom = atom({ plugin: 'lens', key: 'files' } as const, [] as FileRef[], { shape: 'files-1' })
const viewAtom = atom({ plugin: 'lens', key: 'fileView' } as const, { path: null, view: 'key', offset: 0 } as FileView, { shape: 'view-1' })
const keyAtom = atom({ plugin: 'lens', key: 'keyParts' } as const, {} as Record<string, KeyRange[]>, { shape: 'key-1' })
const textAtom = atom({ plugin: 'lens', key: 'fileText' } as const, {} as Record<string, string>, { shape: 'text-1' })
const FILES_PANE = 'lens-files'
const ASKS_PANE = 'lens-asks'
const promptsAtom = atom({ plugin: 'lens', key: 'prompts' } as const, { first: '', latest: '' }, { shape: 'prompts-1' })
const pulseAtom = atom({ plugin: 'lens', key: 'pulse' } as const, [] as number[], { shape: 'pulse-1' })
const SPARK = '▁▂▃▄▅▆▇█'
const spark = (xs: number[]) => {
  if (!xs.length) return ''
  const ls = xs.map(x => Math.log10(Math.max(100, x)))
  const lo = Math.min(...ls), hi = Math.max(...ls)
  return ls.map(v => SPARK[hi - lo < 0.01 ? 0 : Math.round(((v - lo) / (hi - lo)) * 7)]).join('')
}
const asksAtom = atom({ plugin: 'lens', key: 'asks' } as const, [] as Ask[], { shape: 'asks-1' })
const askViewAtom = atom({ plugin: 'lens', key: 'askView' } as const, { selected: null } as AskView, { shape: 'askview-1' })
const acctAtom = atom({ plugin: 'lens', key: 'accounts' } as const, { at: 0, machines: [], missing: false } as AcctView, { shape: 'accounts-1' })
const busAtom = atom({ plugin: 'lens', key: 'bus' } as const, { at: 0, buses: [] } as { at: number; buses: BusLine[] }, { shape: 'bus-1' })
const spentAtom = atom({ plugin: 'lens', key: 'spent' } as const, { calls: 0, input: 0, output: 0 } as Spent, { shape: 'spent-1' })

const NARRATOR_MODEL = 'haiku'
const DEFAULT_PERSONA =
  'An experienced engineer with wide experience across languages and systems who is out of practice. ' +
  'Skip basics; explain the non-obvious mechanism, failure mode or rule of thumb.'
const NARRATE_EVERY_MS = 35_000 // at most one narrated card per this interval
const INTENT_EVERY_BEATS = 6 // an intent check after this many cards
const REMIND_EVERY_CARDS = 12 // a "you are in lens mode" reminder needs this many cards…
const REMIND_MIN_MS = 10 * 60_000 // …and this much time since the last one

type Ev =
  | { kind: 'think'; text: string }
  | { kind: 'say'; text: string }
  | { kind: 'tool'; tool: string; label: string; input: string; ok: boolean; ms: number; out: string }

// Module state (resets on reload; durable values live in atoms / $.store).
const pending: Ev[] = []
const running = new Map<string, { tool: string; label: string; start: number }>()
let lastNarration = 0
let beatsSinceIntent = 0
let cardsSinceReminder = 0
let lastReminder = Date.now()
let firstPrompt = ''
let latestPrompt = ''
let lastIntent = ''
let narrating = false
let slowest = { ms: 0, label: '' }
const steps = { n: 0, failed: 0 }
const sources = new Map<string, string>() // card id -> the events digest it was written from
let offeredWatch = false
let tallyQueue: Spent[] = []
const tally = (res: any) => {
  const u = res?.usage || {}
  tallyQueue.push({ calls: 1, input: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0), output: u.output_tokens || 0 })
}
async function flushTally($: any) {
  if (!tallyQueue.length) return
  const q = tallyQueue; tallyQueue = []
  await update($, spentAtom, s => q.reduce((a, b) => ({ calls: a.calls + b.calls, input: a.input + b.input, output: a.output + b.output }), s))
}
// Card style, from "cards" in ~/.claude/lens/config.json: compact (default) prints one line per card with its
// details behind /lens more <code>; full prints the old bordered boxes.
let cardStyle: 'compact' | 'full' = 'compact'
let termCols = 80 // the terminal's width at the last draw: /lens list cuts its lines to it
let lastSaid = '' // the agent's most recent visible reply: a card that repeats it is not printed
const DIGEST_EVERY_MS = 60 * 60_000 // compact style: the work map, time and token lines at most this often unasked
let lastDigestAt = Date.now()
const DAY_MS = 24 * 3600_000

// Terminal columns a string takes: emoji and other wide glyphs take two.
const colsOf = (s: string) => [...s].reduce((a, ch) => a + (/\p{Extended_Pictographic}/u.test(ch) ? 2 : 1), 0)
// Cut a string to w columns, ending in … when cut.
function cut(s: string, w: number): string {
  if (colsOf(s) <= w) return s
  let out = '', n = 0
  for (const ch of s) {
    const c = colsOf(ch)
    if (n + c > w - 1) break
    out += ch; n += c
  }
  return out + '…'
}

// Does the reply already carry the card's point? A fixed word-overlap test, never a model call: most of the
// headline's content words appear in the reply, or its key numbers do along with some of its words.
const STOP = new Set('the and for with from into than then that this these those was were are been has have had will would can could should after before over under via per about which what when where who not but its out all now one two new'.split(' '))
const stem = (w: string) => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w)
const words = (s: string) => (s.toLowerCase().match(/[a-z0-9][a-z0-9._/#-]*[a-z0-9]/g) ?? []).filter(w => w.length >= 3 && !STOP.has(w)).map(stem)
const keyNums = (s: string) => (s.match(/\d[\d.,:]*\d%?|\d%?/g) ?? []).filter(n => n.replace(/\D/g, '').length >= 2)
function alreadySaid(headline: string, reply: string): boolean {
  if (!reply.trim()) return false
  const h = [...new Set(words(headline))]
  if (h.length < 3) return false
  const r = new Set(words(reply))
  const overlap = h.filter(w => r.has(w)).length / h.length
  if (overlap >= 0.6) return true
  const ns = keyNums(headline)
  return ns.length > 0 && ns.every(n => reply.includes(n)) && overlap >= 0.3
}

// Map items not touched in a day are stale: they leave the map and the narrator's view of it.
const fresh = (items: MapItem[], now = Date.now()) => items.filter(i => now - (i.touched ?? now) < DAY_MS)

let seq = 0
// Card ids must stay unique across reloads (seq restarts on every reload; a reused id redraws the old row).
const uid = () => `${Date.now().toString(36)}${(++seq).toString(36)}`

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) + ' …' : s)
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()
const hhmmss = (ms: number) => new Date(ms).toTimeString().slice(0, 8)
const dur = (ms: number) => {
  const s = Math.round(ms / 1000)
  if (s < 60) return ms < 1000 ? `${ms}ms` : `${s}s`
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`
}

const tok = (n: number) => {
  const a = Math.abs(n)
  if (a >= 1e9) return `${(n / 1e9).toFixed(a >= 1e10 ? 0 : 1)}G`
  if (a >= 1e6) return `${(n / 1e6).toFixed(a >= 1e7 ? 0 : 1)}M`
  if (a >= 1e3) return `${(n / 1e3).toFixed(a >= 1e4 ? 0 : 1)}k`
  return String(Math.round(n))
}

function labelFor(tool: string, e: Record<string, unknown>): string {
  const pick = (k: string) => (typeof e[k] === 'string' ? (e[k] as string) : '')
  const desc = pick('description')
  switch (tool) {
    case 'Bash':
      return desc || clip(oneLine(pick('command')), 70)
    case 'Read':
    case 'Write':
    case 'Edit':
      return pick('file_path').replace(/^.*\/(src|repo|github\.com)\//, '')
    case 'Grep':
    case 'Glob':
      return `${pick('pattern')} ${pick('path')}`.trim()
    case 'Agent':
      return desc || clip(oneLine(pick('prompt')), 60)
    default:
      return desc || clip(oneLine(JSON.stringify(e).slice(0, 200)), 60)
  }
}

function inputFor(tool: string, e: Record<string, unknown>): string {
  const { tool: _t, tool_use_id: _id, ...rest } = e as Record<string, unknown>
  if (tool === 'Bash' && typeof rest.command === 'string') return rest.command as string
  if (tool === 'Edit') return `--- ${rest.file_path}\n- ${clip(String(rest.old_string ?? ''), 600)}\n+ ${clip(String(rest.new_string ?? ''), 600)}`
  return clip(JSON.stringify(rest), 800)
}

// Two-character code per card (36 x 36), shown on the card and accepted by /lens more|doc <code>.
const codeOf = (id: string) => {
  let h = 0
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return (h % 1296).toString(36).padStart(2, '0')
}
async function byCode($: any, code: string, kinds: string[]) {
  const list = (await read($, cards)).filter(c => kinds.includes(c.kind))
  const want = code.toLowerCase()
  return list.find(c => codeOf(c.id) === want) ?? (/^\d+$/.test(want) && Number(want) <= 9 ? list[list.length - Number(want)] : undefined)
}
// Cards with a code that /lens list shows and /lens more prints in full.
const LISTED: Card['kind'][] = ['beat', 'decision', 'intent', 'map', 'time', 'tokens']
const WHERE = 'lens lives in dfarrel1/dots claude/plugins/lens (hooks/register.tsx draws everything; README "Changing lens"). To change it, tell any session: "change lens: <what you want>".'

let lastPlace: any = null
async function addCard($: any, card: Card) {
  await update($, cards, list => [...list, card].slice(-300))
  lastPlace = await $.ui.place({ id: card.id })
  cardsSinceReminder += 1
  // Remind only when BOTH enough cards and enough minutes have passed (whichever comes last).
  if (cardsSinceReminder >= REMIND_EVERY_CARDS && Date.now() - lastReminder >= REMIND_MIN_MS) {
    cardsSinceReminder = 0
    lastReminder = Date.now()
    const mode = await read($, modeAtom)
    const note: Card = {
      id: `n${uid()}`,
      kind: 'note',
      at: Date.now(),
      text: `Mode: ${mode} mode · /lens guide · /lens watch · /lens both · /lens off · /lens persona <who is watching>`,
    }
    await update($, cards, list => [...list, note].slice(-300))
    await $.ui.place({ id: note.id })
  }
}

const SYSTEM = (persona: string) => `You narrate a coding agent's work for a person watching the session.
Reader: ${persona}
From the agent's recent reasoning, messages and tool calls, write ONE card about the most important thing that happened.
Return ONLY JSON, no prose, with these keys:
{"headline": one plain sentence naming the specific file/command/host/PR and what was found, changed or decided (max 110 chars),
 "insight": ONE sentence, max 30 words: why it matters or the mechanism behind it,
 "evidence": {"level": "verified" | "inferred" | "guess", "basis": max 15 words},
   verified = shown by a command's output, a test, a measurement, or an external source of truth named in the events;
   inferred = reasoned from partial evidence, not yet checked;
   guess = the agent is proceeding on an assumption to get through the work,
 "snippet": {"language": highlighter id (bash, python, rust, go, ts, yaml, json, diff, sql, text), "code": the 5-15 most important real lines copied verbatim from the events, "ref": "path:START-END" (absolute or repo-relative path and the 1-based line range the code came from) or "command" when the lines are a command the agent ran, or "command output" when they are what a command printed} or null,
 "concept": one sentence teaching the domain concept this rests on, or null if nothing non-obvious,
 "decision": null unless an AGENT SAID event asks the operator a question. Then:
   {"class": "design" (a significant design or architecture choice) | "accountability" (a choice a human must own: people, money, access, production, legal, irreversible or outward-facing actions) | "default" (has a clear best-practice answer; the agent proceeds with it unless the operator objects),
    The operator's rule: "if something like this is trivial and will eventually converge on the same outcome eitherway, we need it to progress without me". So a choice whose options all end in the same place, or that is cheap to change later, is never "accountability" and never asks the operator: merging the agent's own PR with green checks in a private or pre-launch repo, the order of work, settling minor review questions, naming of internal files, or anything a later commit can undo. Those are "default" (or null). "accountability" is only for things a later commit cannot undo or that reach people or production: publishing, sending, deleting data, credentials and access, money, live systems.
    "title": the choice as a short question (max 90 chars),
    "why": one sentence on what hinges on it,
    "options": 2-4 of the options the agent's reply itself offers, each {"name": max 8 words, "reply_words": the words of the AGENT SAID text that name this option, copied exactly, "consequence": one sentence on what choosing it leads to, "tags": any of ["shortcut" (faster now, not the best end state), "durable" (best lasting outcome, costs more time or effort), "risk-live" (risk to a live or production environment), "risk-deps" (risk to interdependent components or services)], "tag_why": {"<tag>": one line naming the concrete mechanism behind that tag}, "tag_fix": {"<risk tag>": one line naming the obvious mitigation or fix, or "none known"}.
       Tags are OPTIONAL; most options get none. Use "risk-live" ONLY when the option acts on a running or production system (a deploy, a live host or device, production data) — never for git commits, branches or pull requests. Use "risk-deps" ONLY when you can name a specific running component that would break. If you cannot name the mechanism, leave the tag out,
     "tradeoffs": 0-2 short free-text trade-offs that the tags do not capture (e.g. "faster reads vs a second system to run")}.
       A yes/no question offers no options: give "options": [].
    "recommendation_quote": the sentence of the AGENT SAID text that states which option the agent recommends, copied exactly, or null when the reply states no recommendation. Never pick one yourself,
    "asks_operator": true ONLY if an AGENT SAID event explicitly asks the operator to choose; else false,
    A decision card exists ONLY for a question the agent's reply (AGENT SAID) puts to the operator. Never make a card for something the agent already did or finished, and never offer "keep what was done" as an option. Use the agent's own question as the title, in plain words, and only the options the agent named; do not invent wording, options or recommendations the agent did not state.
    "if_silent_quote": the words of the AGENT SAID text that state what happens if the operator says nothing, copied exactly, or null when the reply does not say}}
Never invent code or output that is not in the events. Prefer the deciding lines over boilerplate.
Be terse: no restating the obvious, no hedging words, no meta commentary about the agent.
A "decision" must be a question the agent explicitly asks the operator in an AGENT SAID event; a choice seen only in REASONING is not one. Never infer a problem or a choice the agent did not state; when unsure, "decision" is null.`

const INTENT_SYSTEM = (persona: string) => `You check a coding agent's work against the operator's intent for a person watching.
Reader: ${persona}
Return ONLY JSON, each value at most 25 words, plain and terse:
{"intent": the operator's goal, from their prompts,
 "realization": how the recent work serves it, naming the steps,
 "gaps": at most two things unverified, drifting or missing, separated by "; " — or "none seen"}`

function parseJson(text: string): any | null {
  const m = text.match(/\{[\s\S]*\}/)
  if (!m) return null
  try {
    return JSON.parse(m[0])
  } catch {
    return null
  }
}

// A decision card carries only what the agent's reply says. No card unless the reply asks something. An option
// stays only if the words that name it are in the reply; with fewer than two such options the ask is a yes/no.
// The star goes to the option the reply's own recommendation sentence backs (that sentence must be in the reply):
// the option sharing the most words with it, counting words in a rejected clause ("not wait for ...") against
// the option, and only when one option leads outright. No recommendation sentence, no star. "If silent" appears
// only when the reply says it.
const norm = (s: string) => s.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/\s+/g, ' ').trim()
const inReply = (q: unknown, reply: string): q is string => typeof q === 'string' && norm(q).length >= 3 && norm(reply).includes(norm(q))
function asksSomething(reply: string): boolean {
  const prose = reply.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`]*`/g, ' ')
  return /\?(\s|$)|\b(your call|do you want|which (one|option)|should i|shall i|let me know)\b/i.test(prose)
}
const REJECT = /\b(not|never|don't|do not|rather than|instead of|without)\b([^.,;:!?]*)/gi
const sameWord = (a: string, b: string) => a === b || (a.length >= 3 && b.length >= 3 && (a.startsWith(b) || b.startsWith(a)))
function starIndex(rec: string, options: { name: string; replyWords: string }[]): number {
  const rejected = [...rec.matchAll(REJECT)].flatMap(m => words(m[2] ?? ''))
  const backed = words(rec.replace(REJECT, ' '))
  const own = options.map(o => [...new Set(words(`${o.name} ${o.replyWords}`))])
  const everywhere = own[0]!.filter(w => own.every(ws => ws.includes(w)))
  const scores = own.map(ws => ws.filter(w => !everywhere.includes(w)).reduce((n, w) => n + (backed.some(b => sameWord(w, b)) ? 1 : 0) - (rejected.some(r => sameWord(w, r)) ? 1 : 0), 0))
  const best = Math.max(...scores)
  return best > 0 && scores.filter(x => x === best).length === 1 ? scores.indexOf(best) : -1
}
function groundDecision(dz: any, reply: string): { options: any[]; ifSilent: string } | null {
  if (!reply.trim() || !asksSomething(reply)) return null
  let options = (Array.isArray(dz.options) ? dz.options : [])
    .filter((o: any) => o && typeof o.name === 'string' && inReply(o.reply_words, reply))
    .slice(0, 4)
    .map((o: any) => ({ ...o, replyWords: String(o.reply_words), recommended: false }))
  if (options.length < 2) options = [{ name: 'Yes', consequence: '', recommended: false }, { name: 'No', consequence: '', recommended: false }]
  else if (inReply(dz.recommendation_quote, reply)) {
    const i = starIndex(dz.recommendation_quote, options)
    if (i >= 0) options[i].recommended = true
  }
  return { options, ifSilent: inReply(dz.if_silent_quote, reply) ? String(dz.if_silent_quote) : '' }
}

function eventsDigest(evs: Ev[]): string {
  return evs
    .map(ev => {
      if (ev.kind === 'think') return `REASONING: ${clip(ev.text, 1500)}`
      // the whole reply, up to a long one: its recommendation is often in the last paragraph
      if (ev.kind === 'say') return `AGENT SAID: ${clip(ev.text, 4000)}`
      return `TOOL ${ev.tool} (${ev.ok ? 'ok' : 'FAILED'}, ${dur(ev.ms)}): ${clip(ev.input, 900)}\nOUTPUT: ${clip(ev.out, 1500)}`
    })
    .join('\n\n')
    .slice(-12000)
}

async function narrate($: any) {
  if (narrating || pending.length === 0) return
  const mode = await read($, modeAtom)
  if (mode !== 'guide' && mode !== 'both') {
    pending.length = 0
    return
  }
  const now = Date.now()
  if (now - lastNarration < NARRATE_EVERY_MS) return
  // Narrate only when there is something beyond plumbing: a tool result or reasoning.
  if (!pending.some(ev => ev.kind === 'tool' || ev.kind === 'think')) return
  narrating = true
  const batch = pending.splice(0, pending.length)
  try {
    const persona = ((await $.store.get('persona')) as string) || DEFAULT_PERSONA
    const res = await $.model.complete({
      model: NARRATOR_MODEL,
      system: SYSTEM(persona),
      prompt: `Operator's request: ${clip(latestPrompt || firstPrompt, 1200)}\n\nRecent events:\n${eventsDigest(batch)}`,
      maxTokens: 1100,
      timeoutMs: 30_000,
    })
    lastNarration = Date.now()
    tally(res)
    if (!res.isAnswered) return
    const j = parseJson(res.text)
    if (!j || typeof j.headline !== 'string') return
    const ev: Evidence | null =
      j.evidence && ['verified', 'inferred', 'guess'].includes(j.evidence.level)
        ? { level: j.evidence.level, basis: String(j.evidence.basis ?? '') }
        : null
    let sn: Snippet | null =
      j.snippet && typeof j.snippet.code === 'string' && j.snippet.code.trim()
        ? { language: String(j.snippet.language || 'text'), code: clip(j.snippet.code, 1600), ref: String(j.snippet.ref ?? '') }
        : null
    if (sn) sn = await realLines($, sn)
    const beatId = `b${uid()}`
    sources.set(beatId, eventsDigest(batch))
    if (sources.size > 80) sources.delete(sources.keys().next().value as string)
    const beat: Card = {
      id: beatId,
      kind: 'beat',
      at: Date.now(),
      headline: clip(String(j.headline), 140),
      insight: clip(String(j.insight ?? ''), 260),
      evidence: ev,
      snippet: sn,
      concept: j.concept ? clip(String(j.concept), 300) : null,
    }
    const reply = [lastSaid, ...batch.filter(x => x.kind === 'say').map(x => (x as any).text)].join('\n')
    // kept for /lens list and /lens more, but not printed: the reply already said it
    if (alreadySaid(beat.headline, reply)) await update($, cards, list => [...list, { ...beat, suppressed: true }].slice(-300))
    else await addCard($, beat)
    const dz = j.decision
    const said = batch.filter(x => x.kind === 'say').map(x => (x as any).text).join('\n')
    const grounded = dz && typeof dz.title === 'string' ? groundDecision(dz, said) : null
    if (grounded) {
      const TAGS: DecisionTag[] = ['shortcut', 'durable', 'risk-live', 'risk-deps']
      const opts: DecisionOption[] = grounded.options.map((o: any) => ({
        name: clip(String(o?.name ?? ''), 80),
        consequence: clip(String(o?.consequence ?? ''), 220),
        tags: Array.isArray(o?.tags) ? o.tags.filter((x: any) => TAGS.includes(x)) : [],
        tradeoffs: Array.isArray(o?.tradeoffs) ? o.tradeoffs.slice(0, 2).map((x: any) => clip(String(x), 90)) : [],
        tagWhy: o?.tag_why && typeof o.tag_why === 'object' ? Object.fromEntries(Object.entries(o.tag_why).filter(([k]) => TAGS.includes(k as DecisionTag)).map(([k, v]) => [k, clip(String(v), 110)])) : {},
        tagFix: o?.tag_fix && typeof o.tag_fix === 'object' ? Object.fromEntries(Object.entries(o.tag_fix).filter(([k]) => TAGS.includes(k as DecisionTag)).map(([k, v]) => [k, clip(String(v), 110)])) : {},
        recommended: !!o?.recommended,
      }))
      for (const o of opts) o.tags = o.tags.filter(tg => !tg.startsWith('risk') || (!!o.tagWhy?.[tg] && !(tg === 'risk-live' && /\b(commit|branch|pull request|PR|merge|push)\b/i.test(o.name) && !/deploy|prod|live|host|device|router/i.test(o.tagWhy?.[tg] ?? ''))))
      const cls = ['design', 'accountability', 'default'].includes(dz.class) ? dz.class : 'design'
      const decId = `x${uid()}`
      sources.set(decId, eventsDigest(batch))
      let askId: string | undefined
      const ifSilent = clip(grounded.ifSilent, 160)
      if (dz.asks_operator && cls !== 'default') askId = await postAsk($, { cls, title: clip(dz.title, 120), why: clip(String(dz.why ?? ''), 220), options: opts, ifSilent })
      await addCard($, { id: decId, kind: 'decision', at: Date.now(), cls, title: clip(dz.title, 120), why: clip(String(dz.why ?? ''), 220), options: opts, ifSilent, askId })
    }
    cardsSinceMap += 1
    const before = lastMap
    const m = await updateMap($)
    // full style: map, time and tokens after every map update; compact: at most once an hour unasked
    if (m && (cardStyle === 'full' || Date.now() - lastDigestAt >= DIGEST_EVERY_MS)) {
      lastDigestAt = Date.now()
      await addCard($, { id: `m${uid()}`, kind: 'map', at: Date.now(), map: m })
      await timeCard($)
      await tokenCard($)
    }
    if (m) {
      const newlyDone = m.mainline.find(i => i.state === 'done' && before && before.mainline.some(b => b.name === i.name && b.state !== 'done'))
      if (newlyDone) await maybeArt($, newlyDone.name)
    }
    await maybeArt($)
    if (((await $.store.get('notifier')) as string | undefined) === me.sessionId) {
      if (Date.now() - lastFleet >= 30 * 60_000) { lastFleet = Date.now(); await fleetCard($, false) }
      if (Date.now() - lastInactive >= 60 * 60_000) { lastInactive = Date.now(); await fleetCard($, true) }
    }
    beatsSinceIntent += 1
    if (beatsSinceIntent >= INTENT_EVERY_BEATS) {
      beatsSinceIntent = 0
      const ir = await $.model.complete({
        model: NARRATOR_MODEL,
        system: INTENT_SYSTEM(persona),
        prompt: `First request: ${clip(firstPrompt, 1500)}\nLatest request: ${clip(latestPrompt, 1500)}\nPrevious intent statement: ${lastIntent || '(none)'}\n\nRecent work:\n${eventsDigest(batch)}`,
        maxTokens: 400,
        timeoutMs: 30_000,
      })
      tally(ir)
      const k = ir.isAnswered ? parseJson(ir.text) : null
      if (k && typeof k.intent === 'string') {
        lastIntent = k.intent
        const gaps = oneLine(String(k.gaps ?? ''))
        // compact style: an intent check prints only when something is unverified or missing
        if (cardStyle === 'compact' && (!gaps || /^(none|none seen|nothing)\.?$/i.test(gaps))) return
        await addCard($, {
          id: `i${uid()}`,
          kind: 'intent',
          at: Date.now(),
          intent: clip(k.intent, 220),
          realization: clip(String(k.realization ?? ''), 220),
          gaps: clip(String(k.gaps ?? ''), 220),
        })
      }
    }
  } finally {
    narrating = false
  }
}

const MORE_SYSTEM = (persona: string) => `You expand one card that narrates a coding agent's work, for the person watching.
Reader: ${persona}
Go deeper than the card: explain the mechanism step by step, why it behaves this way, how to check it yourself
(the exact command or file to look at), and the common pitfalls. Where a picture helps, include a small diagram
drawn with plain characters inside a fenced code block. Plain text and markdown only, at most about 350 words.
Use only facts in the card and its source events; mark anything you infer beyond them as inferred.`

async function explainMore($: any, id: string) {
  const list = await read($, cards)
  const card = list.find(c => c.id === id)
  if (!card || card.kind !== 'beat') return 'No card to expand.'
  if (card.more) return 'Already expanded.'
  await update($, cards, l => l.map(c => (c.id === id && c.kind === 'beat' ? { ...c, more: '…writing a deeper explanation' } : c)))
  const persona = ((await $.store.get('persona')) as string) || DEFAULT_PERSONA
  const res = await $.model.complete({
    model: NARRATOR_MODEL,
    system: MORE_SYSTEM(persona),
    prompt: `Card:\n${card.headline}\n${card.insight}\nEvidence: ${card.evidence ? card.evidence.level + ' — ' + card.evidence.basis : 'none'}\nConcept: ${card.concept ?? ''}\n\nSource events:\n${sources.get(id) ?? '(not kept: the mod reloaded since this card)'}`,
    maxTokens: 900,
    timeoutMs: 45_000,
  })
  tally(res)
  const text = res.isAnswered ? res.text.trim() : `Could not expand (${res.reason}).`
  await update($, cards, l => l.map(c => (c.id === id && c.kind === 'beat' ? { ...c, more: text } : c)))
  return 'Expanded.'
}

// Pull the snippet from the actual file when the card names one: true text, true line numbers, a little context.
async function realLines($: any, sn: Snippet): Promise<Snippet> {
  const m = sn.ref.match(/^(\S+?\.[A-Za-z0-9]+):(\d+)(?:\s*[-–]\s*(\d+))?/)
  if (!m) return sn
  const path = m[1] ?? ''
  const a = Number(m[2] ?? '1')
  const b = m[3] ? Number(m[3]) : a + Math.max(0, sn.code.split('\n').length - 1)
  try {
    const text: string = await $.fs.read(path)
    const lines = text.split('\n')
    const start = Math.max(1, Math.min(a, b) - 2)
    const end = Math.min(lines.length, Math.max(a, b) + 2, start + 24)
    if (start > lines.length) return sn
    return { ...sn, path, startLine: start, code: lines.slice(start - 1, end).join('\n'), language: langOf(path) || sn.language, ref: `${path}:${start}-${end}` }
  } catch {
    return { ...sn, path, startLine: a }
  }
}

// A unified diff for an Edit call, numbered from where the new text now sits in the file.
async function editDiff($: any, path: string, oldS: string, newS: string): Promise<{ diff: string; added: number; removed: number } | null> {
  if (typeof oldS !== 'string' || typeof newS !== 'string') return null
  let at = 1
  try {
    const text: string = await $.fs.read(path)
    const idx = text.indexOf(newS)
    if (idx >= 0) at = text.slice(0, idx).split('\n').length
  } catch {}
  const o = oldS.split('\n')
  const n = newS.split('\n')
  // trim shared leading/trailing lines so the hunk shows only what changed, with up to 2 lines of context
  let pre = 0
  while (pre < o.length - 1 && pre < n.length - 1 && o[pre] === n[pre]) pre++
  let suf = 0
  while (suf < o.length - pre - 1 && suf < n.length - pre - 1 && o[o.length - 1 - suf] === n[n.length - 1 - suf]) suf++
  const ctxPre = Math.min(pre, 2), ctxSuf = Math.min(suf, 2)
  const oMid = o.slice(pre, o.length - suf), nMid = n.slice(pre, n.length - suf)
  const head = o.slice(pre - ctxPre, pre), tail = o.slice(o.length - suf, o.length - suf + ctxSuf)
  const startO = at + pre - ctxPre, startN = startO
  const body = [...head.map(l => ' ' + l), ...oMid.map(l => '-' + l), ...nMid.map(l => '+' + l), ...tail.map(l => ' ' + l)]
  const cut = body.length > 60 ? [...body.slice(0, 60)] : body
  const hdr = `@@ -${startO},${head.length + oMid.length + tail.length} +${startN},${head.length + nMid.length + tail.length} @@`
  return { diff: [hdr, ...cut].join('\n'), added: nMid.length, removed: oMid.length }
}

// ── needs-you queue: one folder of asks per machine (~/.claude/lens/asks), mirrored to the agent bus when present ──
let asksDir = ''
let me = { sessionId: '', session: '', machine: '' }
async function sh($: any, argv: string[], stdin?: string) {
  try { return await $.process.run(argv, { timeoutMs: 8000, stdin }) } catch { return { exitCode: 1, stdout: '', stderr: '' } as any }
}
async function initQueue($: any) {
  const info = await $.session.info().catch(() => ({} as any))
  const root = info?.configRoot || ((await sh($, ['printenv', 'HOME'])).stdout.trim() + '/.claude')
  asksDir = `${root}/lens/asks`
  await sh($, ['mkdir', '-p', asksDir, `${root}/lens/decisions`])
  try { cardStyle = JSON.parse(await $.fs.read(`${root}/lens/config.json`)).cards === 'full' ? 'full' : 'compact' } catch {}
  const sid = await $.session.id()
  let label = ''
  try { label = JSON.parse(await $.fs.read(`${root}/session-recover/tab-names.json`))[sid] || '' } catch {}
  const cwd = await $.session.cwd()
  me = { sessionId: sid, session: label || `${cwd.split('/').pop()} · ${clip(oneLine(firstPrompt || ''), 40) || sid.slice(0, 8)}`, machine: (await sh($, ['hostname', '-s'])).stdout.trim() }
}
async function postAsk($: any, d: { cls: any; title: string; why: string; options: DecisionOption[]; ifSilent: string }): Promise<string> {
  await initQueue($) // refresh the label: prompts and tab names exist by now
  // one open ask per session: a newer decision replaces the one still waiting
  const mine = (await loadAsks($)).filter(x => x.sessionId === me.sessionId && x.status === 'open')
  for (const old of mine) await sh($, ['rm', '-f', `${asksDir}/${old.id}.json`])
  const id = `${Date.now().toString(36)}-${me.sessionId.slice(0, 8)}`
  const ask: Ask = { id, sessionId: me.sessionId, session: me.session, machine: me.machine, at: Date.now(), status: 'open', ...d }
  await $.fs.write(`${asksDir}/${id}.json`, JSON.stringify(ask, null, 1))
  await busPost($, 'needs-you', ask) // cross-machine mirror; ignored where no bus
  return id
}
// One JSON object per file; each file is read and parsed on its own (a file that fails to parse is skipped).
async function readJsonDir($: any, dir: string): Promise<any[]> {
  let entries: any[] = []
  try { entries = await $.fs.list(dir) } catch { return [] }
  const out: any[] = []
  for (const e of entries) {
    if (!String(e.name).endsWith('.json')) continue
    try { out.push(JSON.parse(await $.fs.read(`${dir}/${e.name}`))) } catch {}
  }
  return out
}
// Re-show an open ask as the newest card in this session's stream, so it is the last thing on screen.
// n counts open asks oldest first. The card keeps the ask id, so answering it answers the ask.
async function showAsk($: any, n: string): Promise<{ text: string }> {
  await refreshAsks($)
  const open = (await read($, asksAtom)).filter(a => a.status === 'open').sort((a, b) => a.at - b.at)
  if (!open.length) return { text: 'Nothing needs you right now.' }
  const i = Math.max(1, Math.min(open.length, parseInt(n, 10) || 1)) - 1
  const a = open[i]!
  await addCard($, { id: `d${uid()}`, kind: 'decision', at: Date.now(), cls: a.cls, title: a.title, why: a.why,
    options: a.options, ifSilent: a.ifSilent, askId: a.id })
  const more = open.length > 1 ? ` ${open.length - 1} more: /needs ${i + 2 <= open.length ? i + 2 : 1}.` : ''
  return { text: `Shown above: ask ${i + 1} of ${open.length}, from ${a.session} on ${a.machine}.${more}` }
}
async function loadAsks($: any): Promise<Ask[]> {
  if (!asksDir) await initQueue($)
  return (await readJsonDir($, asksDir)).filter(a => a && a.id)
}
async function saveAsk($: any, a: Ask) { await $.fs.write(`${asksDir}/${a.id}.json`, JSON.stringify(a, null, 1)) }
const askRank = (a: Ask) => (a.cls === 'accountability' ? 0 : 1) * 1e13 + a.at
const seenAsks = new Set<string>()
let seededSeen = false
async function refreshAsks($: any) {
  const all = await loadAsks($)
  const open = all.filter(a => a.status === 'open').sort((x, y) => askRank(x) - askRank(y))
  await update($, asksAtom, () => open)
  // one session notifies: the one that last opened /lens asks
  const notifier = (await $.store.get('notifier')) as string | undefined
  if (!seededSeen) { open.forEach(a => seenAsks.add(a.id)); seededSeen = true }
  else if (notifier && notifier === me.sessionId) {
    for (const a of open) {
      if (seenAsks.has(a.id)) continue
      seenAsks.add(a.id)
      void $.ui.notify(`${a.cls === 'accountability' ? 'Your call' : 'Design decision'}: ${a.title}`, { title: `Needs you · ${a.session}` })
    }
  } else open.forEach(a => seenAsks.add(a.id))
  // deliver answers addressed to this session as its next prompt
  for (const a of all) {
    if (a.sessionId === me.sessionId && a.status === 'answered' && !a.delivered) {
      a.delivered = true
      await saveAsk($, a)
      await $.prompt.submit({ text: `Operator decision from the needs-you queue: "${a.title}" → ${a.answer}. Proceed on that basis.`, asUser: true })
    }
  }
}
async function answerAsk($: any, a: Ask, answer: string) {
  await saveAsk($, { ...a, status: answer === 'dismiss' ? 'dismissed' : 'answered', answer, answeredAt: Date.now() })
  await update($, askViewAtom, () => ({ selected: null }))
  await refreshAsks($)
}

const DOC_SYSTEM = `You write a one-page HTML explainer of a decision for the person who must make it.
Write for a generally intelligent reader with no context: plain, concrete, cold-readable. Return ONLY a complete
self-contained HTML document (inline CSS, no external resources, light and dark via prefers-color-scheme).
Sections: the decision in one sentence; why it matters now; each option as a card with what happens, costs, risks
and who is affected; a comparison table; the recommendation and why, which is only the option marked recommended
(when none is, say the agent stated no recommendation; never pick one); what happens if nobody decides, only as
if_silent states it (when it is empty, leave that section out).
Include one simple inline SVG diagram if a picture helps (flows, dependencies, before/after); keep text in the SVG
legible. Never invent facts beyond the decision given; mark inferences as inferred. No marketing tone.`

async function decisionDoc($: any, card: any): Promise<string> {
  if (!asksDir) await initQueue($)
  await update($, cards, l => l.map(c => (c.id === card.id && c.kind === 'decision' ? { ...c, doc: 'writing…' } : c)))
  const res = await $.model.complete({ model: 'sonnet', system: DOC_SYSTEM, prompt: JSON.stringify({ class: card.cls, title: card.title, why: card.why, options: card.options, if_silent: card.ifSilent, context: clip(sources.get(card.id) ?? eventsDigest(pending.slice(-20)), 8000) }), maxTokens: 6000, timeoutMs: 120_000 })
  tally(res)
  if (!res.isAnswered) { await update($, cards, l => l.map(c => (c.id === card.id && c.kind === 'decision' ? { ...c, doc: `failed (${res.reason})` } : c))); return 'Could not write the page.' }
  const html = (res.text.match(/<!doctype[\s\S]*<\/html>/i) || res.text.match(/<html[\s\S]*<\/html>/i) || [res.text])[0]
  const slug = card.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50).replace(/-+$/, '')
  const path = `${asksDir.replace(/\/asks$/, '')}/decisions/${new Date().toISOString().slice(0, 10)}-${slug}.html`
  await $.fs.write(path, html)
  await sh($, ['open', path])
  await update($, cards, l => l.map(c => (c.id === card.id && c.kind === 'decision' ? { ...c, doc: path } : c)))
  return `Opened ${path}`
}

// ── work maps: this session's lines of effort, and every session's, as ASCII ──
const MAP_EVERY_MS = 10 * 60_000
const MAP_EVERY_CARDS = 8
let lastMapAt = 0
let cardsSinceMap = 0
let lastMap: WorkMap | null = null
let lastActive = Date.now()
const MAP_SYSTEM = `You keep a work map of one coding-agent session for the person watching it.
From the operator's prompts, the previous map and recent events, return ONLY JSON:
{"mainline": [{"name": max 6 words, "state": "done"|"active"|"todo"|"blocked"}],   // the operator's main goal broken into its steps, in order
 "offshoots": [...same shape],   // related work that cropped up while doing the mainline
 "sidequests": [...same shape],  // parallel, unrelated tasks the operator added
 "eta": "e.g. ~40 min" or "unknown", "eta_basis": max 15 words, say what the estimate rests on}
Keep names and order stable from the previous map; change only states and add items. At most 8 mainline, 5 offshoots, 5 sidequests.`
const mapsDir = () => asksDir.replace(/\/asks$/, '/maps')
async function updateMap($: any, force = false): Promise<WorkMap | null> {
  if (!force && Date.now() - lastMapAt < MAP_EVERY_MS && cardsSinceMap < MAP_EVERY_CARDS) return null
  if (!asksDir || !me.sessionId) await initQueue($)
  lastMapAt = Date.now(); cardsSinceMap = 0
  if (!lastMap) {
    try {
      const f = JSON.parse(await $.fs.read(`${mapsDir()}/${me.sessionId}.json`)) as SessionMap
      const at = f.updatedAt || Date.now() // maps written before items carried a stamp: the file's time
      const st = (xs: MapItem[]) => (xs ?? []).map(i => ({ ...i, touched: i.touched ?? at }))
      lastMap = { ...f, mainline: st(f.mainline), offshoots: st(f.offshoots), sidequests: st(f.sidequests) }
    } catch {}
  }
  const prev = lastMap
  // the narrator sees the previous map without stale items, so it stops carrying them forward
  const prevShown = prev ? { mainline: fresh(prev.mainline), offshoots: fresh(prev.offshoots), sidequests: fresh(prev.sidequests), eta: prev.eta } : null
  const res = await $.model.complete({ model: NARRATOR_MODEL, system: MAP_SYSTEM, prompt: `First request: ${clip(firstPrompt, 1500)}\nLatest request: ${clip(latestPrompt, 1500)}\nPrevious map: ${prevShown ? JSON.stringify(prevShown, (k, v) => (k === 'touched' ? undefined : v)) : '(none)'}\n\nRecent events:\n${eventsDigest(pending.slice(-30))}`, maxTokens: 700, timeoutMs: 30_000 })
  tally(res)
  const j = res.isAnswered ? parseJson(res.text) : null
  if (!j || !Array.isArray(j.mainline)) return null
  const items = (xs: any): MapItem[] => (Array.isArray(xs) ? xs : []).slice(0, 8).map((x: any) => ({ name: clip(String(x?.name ?? ''), 48), state: ['done', 'active', 'todo', 'blocked'].includes(x?.state) ? x.state : 'todo' }))
  // an item is touched when it is new or its state changed; otherwise it keeps its old stamp, so a stale item the
  // narrator names again unchanged stays stale
  const now = Date.now()
  const before = prev ? [...prev.mainline, ...prev.offshoots, ...prev.sidequests] : []
  const stamp = (xs: MapItem[]) => xs.map(i => { const p = before.find(b => b.name === i.name); return { ...i, touched: p && p.state === i.state ? (p.touched ?? now) : now } })
  const map: WorkMap = { mainline: stamp(items(j.mainline)), offshoots: stamp(items(j.offshoots).slice(0, 5)), sidequests: stamp(items(j.sidequests).slice(0, 5)), eta: clip(String(j.eta ?? 'unknown'), 30), etaBasis: clip(String(j.eta_basis ?? ''), 120) }
  lastMap = map
  await sh($, ['mkdir', '-p', mapsDir()])
  const sm: SessionMap = { ...map, sessionId: me.sessionId, session: me.session, machine: me.machine, updatedAt: Date.now(), lastActive }
  await $.fs.write(`${mapsDir()}/${me.sessionId}.json`, JSON.stringify(sm, null, 1))
  await busPost($, 'lens-map', sm)
  return map
}
async function loadMaps($: any): Promise<SessionMap[]> {
  if (!asksDir) await initQueue($)
  return (await readJsonDir($, mapsDir())).filter(m => m && m.sessionId)
}
// Cross-machine: maps and asks also travel on an agent bus (abus) when one is configured with /lens bus <name>.
async function busArgs($: any): Promise<string[]> {
  let b = (await $.store.get('bus')) as string | undefined
  if (!b) {
    try { b = JSON.parse(await $.fs.read(asksDir.replace(/\/asks$/, '/config.json'))).bus } catch {}
  }
  return b ? ['--bus', b] : []
}
async function busSessions($: any): Promise<(SessionMap & { host: string })[]> {
  const r = await sh($, ['abus', 'tail', ...(await busArgs($)), '--format', 'json', '--topic', 'lens-session'])
  const latest = new Map<string, SessionMap & { host: string }>()
  for (const line of r.stdout.split('\n')) {
    try {
      const env = JSON.parse(line)
      const d = JSON.parse(env.msg)
      if (!d?.sessionId) continue
      const prev = latest.get(d.sessionId)
      if (prev && prev.lastActive >= d.lastActive) continue
      const junk = /^(another claude session sent a message|unattended check|<|this session is being continued)/i
      const limited = /hit your (weekly|monthly|daily)? ?(usage |spend )?limit/i.test(`${d.lastSaid} ${d.lastPrompt}`)
      const said = String(d.lastSaid || '').split(/(?<=[.!?])\s/)[0] ?? ''
      const text = limited ? 'stopped: usage limit' : (said && !junk.test(said) ? said : (!junk.test(d.lastPrompt || '') ? d.lastPrompt : '')) || 'no readable activity'
      const now: MapItem = { name: clip(text, 60), state: limited ? 'blocked' : 'active' }
      latest.set(d.sessionId, { mainline: [now], offshoots: [], sidequests: [], eta: '—', etaBasis: 'basic report (no work map yet)', sessionId: d.sessionId, session: d.session, machine: d.machine, updatedAt: d.lastActive, lastActive: d.lastActive, host: String(env.host || d.machine || '?') })
    } catch {}
  }
  return [...latest.values()].filter(m => Date.now() - m.lastActive < 7 * 24 * 3600_000)
}
async function busPost($: any, topic: string, payload: unknown) {
  void sh($, ['abus', 'post', ...(await busArgs($)), '--topic', topic, '--level', 'info', JSON.stringify(payload)])
}
async function busMaps($: any): Promise<(SessionMap & { host: string })[]> {
  const r = await sh($, ['abus', 'tail', ...(await busArgs($)), '--format', 'json', '--topic', 'lens-map'])
  const latest = new Map<string, SessionMap & { host: string }>()
  for (const line of r.stdout.split('\n')) {
    try {
      const env = JSON.parse(line)
      const m = JSON.parse(env.msg)
      if (m && m.sessionId) {
        const prev = latest.get(m.sessionId)
        if (!prev || (m.updatedAt ?? 0) > (prev.updatedAt ?? 0)) latest.set(m.sessionId, { ...m, host: String(env.host || m.machine || '?') })
      }
    } catch {}
  }
  return [...latest.values()]
}

const OVERVIEW_SYSTEM = `You summarise all of one person's coding-agent sessions across their computers.
From the work maps (each: computer, session, mainline/offshoots/sidequests with states, ETA, last activity) and the
count of decisions waiting on the operator, reply with JSON only:
{"needs": [...], "moving": [...], "stuck": [...], "dupes": [...]}
Each list holds at most 4 items {"session": "<session name as given>", "what": "<at most 8 plain words>"}:
needs = waiting on the operator's decision or approval; moving = actively progressing; stuck = idle or blocked with work
unfinished (say on what); dupes = the same work in two sessions (session = both names joined by " + ").
Most important first. Empty lists are fine. No other text.`
type Digest = Record<'needs' | 'moving' | 'stuck' | 'dupes', { session: string; what: string }[]>
const DIGEST_LABEL: Record<keyof Digest, string> = { needs: 'Needs you', moving: 'Moving', stuck: 'Stuck', dupes: 'Duplicated' }
function parseDigest(text: string): Digest | null {
  try {
    const o = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1))
    const out = {} as Digest
    for (const k of Object.keys(DIGEST_LABEL) as (keyof Digest)[]) {
      out[k] = (Array.isArray(o[k]) ? o[k] : []).slice(0, 4).map((x: any) => ({ session: clip(String(x?.session ?? ''), 40), what: clip(String(x?.what ?? ''), 60) }))
    }
    return out
  } catch { return null }
}
// the same digest as markdown, for the overview card
const digestText = (d: Digest) => (Object.keys(DIGEST_LABEL) as (keyof Digest)[])
  .filter(k => d[k].length).map(k => `- **${DIGEST_LABEL[k]}:** ${d[k].map(x => `\`${x.session}\` ${x.what}`).join('; ')}`).join('\n')

// On request, build a map for every live session on this computer that has none, from the tail of its transcript.
async function fillMissingMaps($: any) {
  const root = asksDir.replace(/\/lens\/asks$/, '')
  const reg = await sh($, ['sh', '-c', `for f in "${root}"/sessions/*.json; do p=$(sed -n 's/.*"pid":\\([0-9]*\\).*/\\1/p' "$f"); kill -0 "$p" 2>/dev/null && cat "$f" && echo; done`])
  const live: { sessionId: string; cwd: string; name?: string }[] = []
  for (const line of reg.stdout.split('\n')) { try { const d = JSON.parse(line); if (d.sessionId) live.push(d) } catch {} }
  let names: Record<string, string> = {}
  try { names = JSON.parse(await $.fs.read(`${root}/session-recover/tab-names.json`)) } catch {}
  const have = new Map((await loadMaps($)).map(m => [m.sessionId, m.updatedAt]))
  const todo = live.filter(d => d.sessionId !== me.sessionId && Date.now() - (have.get(d.sessionId) ?? 0) > ACTIVE_MS).slice(0, 20)
  await Promise.all(todo.map(async d => {
    const t = await sh($, ['sh', '-c', `f=$(ls "${root}"/projects/*/${d.sessionId}.jsonl 2>/dev/null | head -1); [ -n "$f" ] && tail -c 400000 "$f"; [ -n "$f" ] && stat -f %m "$f"`])
    const lines = t.stdout.split('\n')
    const mtime = Number(lines[lines.length - 1] || lines[lines.length - 2] || 0) * 1000
    const prompts: string[] = []
    let lastSaid = ''
    for (const line of lines) {
      try {
        const r = JSON.parse(line)
        if (r.isSidechain) continue
        const c = r.message?.content
        if (r.type === 'user' && !r.isMeta) {
          const tx = typeof c === 'string' ? c : Array.isArray(c) ? c.filter((x: any) => x?.type === 'text').map((x: any) => x.text).join(' ') : ''
          if (tx && !tx.startsWith('<') && !tx.startsWith('This session is being continued')) prompts.push(oneLine(tx).slice(0, 400))
        } else if (r.type === 'assistant' && Array.isArray(c)) {
          const tx = c.filter((x: any) => x?.type === 'text').map((x: any) => x.text).join(' ')
          if (tx.trim()) lastSaid = tx
        }
      } catch {}
    }
    if (!prompts.length && !lastSaid) return
    const res = await $.model.complete({ model: NARRATOR_MODEL, system: MAP_SYSTEM, prompt: `Operator prompts (oldest to newest):\n${prompts.slice(-8).join('\n')}\n\nThe session's latest reply:\n${clip(lastSaid, 3000)}`, maxTokens: 600, timeoutMs: 45_000 })
    tally(res)
    const j = res.isAnswered ? parseJson(res.text) : null
    if (!j || !Array.isArray(j.mainline)) return
    const items = (xs: any): MapItem[] => (Array.isArray(xs) ? xs : []).slice(0, 8).map((x: any) => ({ name: clip(String(x?.name ?? ''), 48), state: ['done', 'active', 'todo', 'blocked'].includes(x?.state) ? x.state : 'todo' }))
    const label = names[d.sessionId] || (d.name && !/^[a-z]+-[0-9a-f]{2}$/.test(d.name) ? d.name : '') || `${d.cwd.split('/').pop()} · ${clip(prompts[prompts.length - 1] ?? '', 30)}`
    const sm: SessionMap = { mainline: items(j.mainline), offshoots: items(j.offshoots).slice(0, 5), sidequests: items(j.sidequests).slice(0, 5), eta: clip(String(j.eta ?? 'unknown'), 30), etaBasis: clip(String(j.eta_basis ?? ''), 120), sessionId: d.sessionId, session: label, machine: me.machine, updatedAt: Date.now(), lastActive: mtime || Date.now() }
    await $.fs.write(`${mapsDir()}/${d.sessionId}.json`, JSON.stringify(sm, null, 1))
    await busPost($, 'lens-map', sm)
  }))
}

// The overview without drawing it: maps from every computer, merged, and a plain-words summary. It is also saved to
// ~/.claude/lens/overview.json, which the live terminal view (session-top) shows at its top.
// The scheduled overview skips its model call when nothing it summarizes has changed: same asks count and,
// per session, the same map and the same last activity (idle minutes alone do not count as a change).
let lastOverviewInputs = ''
let lastOverviewResult: { sessions: any[], asks: number, summary: string } | null = null
function overviewInputs(asks: number, sessions: any[]): string {
  const key = JSON.stringify({ asks, sessions: sessions.map(m => [m.sessionId, m.host, m.session, m.lastActive, m.eta, m.mainline, m.offshoots, m.sidequests]) })
  let h = 0x811c9dc5 // FNV-1a, 32-bit: a small fingerprint instead of keeping a 30 KB string
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
  return `${key.length}:${h.toString(16)}`
}

async function buildOverview($: any, fill: boolean, skipIfUnchanged = false) {
  if (!asksDir) await initQueue($)
  await sh($, ['mkdir', '-p', mapsDir()])
  if (fill) await fillMissingMaps($)
  const local = (await loadMaps($)).map(m => ({ ...m, host: m.machine || 'this computer' }))
  const remote = [...(await busSessions($)), ...(await busMaps($))]
  const byId = new Map<string, SessionMap & { host: string }>()
  const basic = (m: SessionMap) => m.etaBasis === 'basic report (no work map yet)'
  for (const m of [...remote, ...local]) {
    const prev = byId.get(m.sessionId)
    if (!prev) { byId.set(m.sessionId, m); continue }
    const lastActive = Math.max(prev.lastActive, m.lastActive)
    // a full work map beats a basic report; between two of a kind, the newer wins
    const keep = basic(prev) !== basic(m) ? (basic(m) ? prev : m) : (m.updatedAt > prev.updatedAt ? m : prev)
    byId.set(m.sessionId, { ...keep, lastActive })
  }
  const sessions = [...byId.values()].sort((a, b) => a.host.localeCompare(b.host) || b.lastActive - a.lastActive)
  const asks = (await read($, asksAtom)).length
  const inputs = overviewInputs(asks, sessions)
  if (skipIfUnchanged && lastOverviewResult && inputs === lastOverviewInputs) return lastOverviewResult
  // the file carries the fingerprint of its inputs, so any session can tell nothing changed and skip the model call
  const file = asksDir.replace(/\/asks$/, '/overview.json')
  if (skipIfUnchanged) {
    try {
      const prev = JSON.parse(await $.fs.read(file))
      if (prev.inputs === inputs && prev.summary) { await sh($, ['touch', file]); return { sessions, asks, summary: prev.summary } }
    } catch {}
  }
  const res = await $.model.complete({ model: NARRATOR_MODEL, system: OVERVIEW_SYSTEM, prompt: JSON.stringify({ asks, sessions: sessions.map(m => ({ computer: m.host, session: m.session, idleMin: Math.round((Date.now() - m.lastActive) / 60000), eta: m.eta, mainline: m.mainline, offshoots: m.offshoots, sidequests: m.sidequests })) }).slice(0, 30000), maxTokens: 500, timeoutMs: 45_000 })
  tally(res)
  const digest = res.isAnswered ? parseDigest(res.text) : null
  const summary = digest ? digestText(digest) : ''
  if (summary) try { await $.fs.write(file, JSON.stringify({ at: Date.now(), asks, summary, digest, inputs, sessions })) } catch {}
  if (summary) { lastOverviewInputs = inputs; lastOverviewResult = { sessions, asks, summary } }
  return { sessions, asks, summary }
}

async function overviewCard($: any) {
  const o = await buildOverview($, true)
  const bus = await refreshBus($)
  await addCard($, { id: `o${uid()}`, kind: 'overview', at: Date.now(), ...o, bus })
}
async function overviewDue($: any): Promise<boolean> {
  if (!asksDir) await initQueue($)
  const dir = asksDir.replace(/\/asks$/, '')
  const age = async (f: string) => {
    const r = await sh($, ['sh', '-c', `[ -f "${f}" ] && echo $(( $(date +%s) - $(stat -f %m "${f}" 2>/dev/null || stat -c %Y "${f}") ))`])
    const n = parseInt(r.stdout.trim(), 10)
    return isNaN(n) ? Infinity : n
  }
  if ((await age(`${dir}/overview.json`)) < 15 * 60) return false
  if ((await age(`${dir}/overview.lock`)) < 3 * 60) return false
  await $.fs.write(`${dir}/overview.lock`, String(Date.now()))
  return true
}

const ACTIVE_MS = 30 * 60_000
const unfinished = (m: WorkMap) => [...m.mainline, ...m.offshoots, ...m.sidequests].some(i => i.state !== 'done')
async function fleetCard($: any, inactive: boolean) {
  const maps = (await loadMaps($)).filter(m => (inactive ? Date.now() - m.lastActive >= ACTIVE_MS && unfinished(m) : Date.now() - m.lastActive < ACTIVE_MS))
  await addCard($, { id: `f${uid()}`, kind: 'fleet', at: Date.now(), sessions: maps.sort((a, b) => a.session.localeCompare(b.session)), inactive })
}
let lastFleet = Date.now(), lastInactive = Date.now()
const bar = (items: MapItem[], width = 20) => {
  if (!items.length) return ''
  const done = items.filter(i => i.state === 'done').length
  const act = items.filter(i => i.state === 'active').length
  const d = Math.round((done / items.length) * width), a = Math.min(width - d, Math.max(act ? 1 : 0, Math.round((act / items.length) * width)))
  return '█'.repeat(d) + '▓'.repeat(a) + '░'.repeat(width - d - a)
}
const MARK: Record<string, string> = { done: '✓', active: '●', todo: '○', blocked: '✗' }

// ── accounts: which Claude accounts each computer has, the sessions on them, usage limits and resets ──
// All of it comes from `claude-accounts` (dfarrel1/dots agent-workflow/bin). Its collector runs `claude -p /usage`
// per account at most every 10 minutes under a lock and writes ~/.claude/lens/accounts/<computer>.json (other
// computers' copies arrive there over ssh). lens never runs /usage and never calls anything from a draw: the clock
// starts the collector (it exits at once when nothing is due) and reads the cache into an atom; draws read the atom.
// Off: CLAUDE_ACCOUNTS=off or "accounts": false in ~/.claude/lens/config.json (claude-accounts honours both).
const ACCT_STALE_MS = 30 * 60_000
async function kickAccounts($: any) {
  await sh($, ['sh', '-c', 'command -v claude-accounts >/dev/null 2>&1 && { nohup claude-accounts collect >/dev/null 2>&1 & }; true'])
}
async function refreshAccounts($: any) {
  const r = await sh($, ['claude-accounts', '--json'])
  if (r.exitCode !== 0) { await update($, acctAtom, v => ({ ...v, missing: true })); return }
  try {
    const machines = JSON.parse(r.stdout)
    if (Array.isArray(machines)) await update($, acctAtom, () => ({ at: Date.now(), machines: machines as AcctMachine[], missing: false }))
  } catch {}
}
const localTime = (sec: number) => {
  const d = new Date(sec * 1000), now = new Date()
  const hm = d.toTimeString().slice(0, 5)
  return d.toDateString() === now.toDateString() ? hm : `${d.toDateString().slice(0, 3)} ${hm}`
}
const untilTxt = (sec: number) => {
  const s = Math.max(0, Math.round(sec - Date.now() / 1000))
  return s >= 86400 ? `${Math.floor(s / 86400)}d${Math.floor((s % 86400) / 3600)}h` : `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`
}
// The accounts block, shared by the Overwatch pane and the /lens accounts card.
function accountsBlock(Box: any, Text: any, machines: AcctMachine[], key: string) {
  if (!machines.length) return <Text dimColor>No account data yet: claude-accounts writes it within a minute or two.</Text>
  const width = Math.min(44, Math.max(10, ...machines.flatMap(m => m.accounts.map(a => `${a.name}  ${a.email}`.trim().length))))
  return (
    <Box flexDirection="column">
      {machines.map((m, mi) => {
        const ageMs = m.at ? Date.now() - m.at * 1000 : Infinity
        const by = new Map<string, string[]>()
        for (const s of m.sessions ?? []) by.set(s.account, [...(by.get(s.account) ?? []), s.session])
        return (
          <Box key={`${key}m${mi}`} flexDirection="column">
            <Text><Text bold>▌{m.machine}</Text><Text dimColor>  usage {m.at ? `${Math.floor(ageMs / 60_000)}m ago` : 'not collected yet'}</Text>{ageMs > ACCT_STALE_MS && m.at ? <Text color="yellow"> stale</Text> : null}{m.fetchError ? <Text dimColor>  (copy failed: {clip(m.fetchError, 50)})</Text> : null}</Text>
            {m.accounts.map((a, ai) => {
              const u = a.usage || { ok: false }
              const limits = u.ok ? u.limits ?? [] : []
              const maxed = limits.filter(l => l.pct >= 100)
              const ss = by.get(a.name) ?? []
              return (
                <Box key={`${key}m${mi}a${ai}`} flexDirection="column">
                  <Text>
                    <Text color={maxed.length ? 'yellow' : undefined} bold={!!maxed.length} dimColor={!maxed.length && !ss.length}>  {maxed.length ? '⏸' : ' '} {clip(`${a.name}  ${a.email}`.trim(), width).padEnd(width + 2)}</Text>
                    {u.ok ? limits.map((l, li) => <Text key={`l${li}`} color={l.pct >= 100 ? 'yellow' : l.pct >= 80 ? 'cyan' : undefined}>{li ? '  ·  ' : ''}{l.short} {Math.round(l.pct)}%{l.resetAt ? <Text dimColor> ↻{localTime(l.resetAt)}</Text> : null}</Text>) : <Text dimColor>usage unknown</Text>}
                    {u.stale ? <Text dimColor>  (last good reading)</Text> : null}
                    <Text dimColor>   {ss.length ? `${ss.length} session${ss.length === 1 ? '' : 's'}: ${clip(ss.join(', '), 60)}` : 'no sessions'}</Text>
                  </Text>
                  {maxed.map((l, li) => <Text key={`x${li}`} color="yellow" bold>{'      '}MAXED {l.short} · {l.resetAt ? `resets ${localTime(l.resetAt)} (in ${untilTxt(l.resetAt)})` : l.resetText || 'reset time unknown'}</Text>)}
                </Box>
              )
            })}
          </Box>
        )
      })}
    </Box>
  )
}
// Agent bus health, one line per bus, from `claude-accounts bus --json`: it reads a cache that `abus health --json`
// refreshes in the background at most every 2 minutes. Called from the clock and on request, never from a draw.
// No claude-accounts or no abus: an empty list, and nothing is shown.
async function refreshBus($: any): Promise<BusLine[]> {
  const r = await sh($, ['claude-accounts', 'bus', '--json'])
  let buses: BusLine[] = []
  if (r.exitCode === 0) try { const j = JSON.parse(r.stdout); if (Array.isArray(j)) buses = j } catch {}
  await update($, busAtom, () => ({ at: Date.now(), buses }))
  return buses
}
const busColor = (b: BusLine) => (b.level === 'alert' ? 'red' : b.level === 'warn' ? 'yellow' : undefined)
function busLines(Text: any, buses: BusLine[], key: string, cols = 80) {
  return buses.map((b, i) => <Text key={`${key}b${i}`} wrap="truncate-end" color={busColor(b)} bold={b.level === 'alert'} dimColor={b.level === 'ok'}>{cut(`  ${b.line}`, cols - 2)}</Text>)
}

async function accountsCard($: any) {
  await refreshAccounts($)
  const v = await read($, acctAtom)
  await addCard($, { id: `u${uid()}`, kind: 'accounts', at: Date.now(), machines: v.machines })
  return v
}


// ── The break rotation: one dotted-frame card at most every 15 minutes, never about the work ──
// Decks: `mind` (real quotes with a visualization), `fresh` (made now by the model, never a quote),
// and any pack in <plugin>/packs or ~/.config/fun/packs: {"kind": "mind"|"goat"|"card", "items": [...]}.
// Odds, not order: weights in the store (`/lens art weights`); each deck is dealt without repeats.
type Deck = 'mind' | 'fresh' | 'goat' | 'card'
const DECKS: Deck[] = ['mind', 'fresh', 'goat', 'card']
const DEFAULT_WEIGHTS: Record<Deck, number> = { mind: 4, fresh: 1, goat: 1, card: 1 }
const BREAK_EVERY_MS = 15 * 60_000
let packs: Record<string, any[]> | null = null
let lastArtAt = 0
// Shared with the `fun` command for any terminal: same packs dir, same off switch.
let funConf = ''
async function funDir($: any): Promise<string> {
  if (!funConf) funConf = `${(await sh($, ['printenv', 'HOME'])).stdout.trim()}/.config/fun`
  return funConf
}
async function funOff($: any): Promise<boolean> {
  try { return await $.fs.exists(`${await funDir($)}/off`) } catch { return false }
}

async function loadPacks($: any): Promise<Record<string, any[]>> {
  if (packs) return packs
  const out: Record<string, any[]> = { mind: [], goat: [], card: [] }
  for (const dir of [`${$.plugin.root}/packs`, `${await funDir($)}/packs`]) {
    let entries: any[] = []
    try { entries = await $.fs.list(dir) } catch { continue }
    for (const e of entries) {
      if (!String(e.name).endsWith('.json')) continue
      try {
        const p = JSON.parse(await $.fs.read(`${dir}/${e.name}`))
        if (p && Array.isArray(p.items) && out[p.kind]) out[p.kind]!.push(...p.items)
      } catch {}
    }
  }
  packs = out
  return out
}

async function deal($: any, deck: string, n: number): Promise<number> {
  const key = `deal:${deck}`
  let st = (await $.store.get(key)) as { n: number; order: number[] } | undefined
  if (!st || st.n !== n || !st.order?.length) {
    const order = [...Array(n).keys()]
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j]!, order[i]!] }
    st = { n, order }
  }
  const i = st.order.pop()!
  await $.store.set(key, st)
  return i
}

async function weights($: any): Promise<Record<Deck, number>> {
  return { ...DEFAULT_WEIGHTS, ...(((await $.store.get('artWeights')) as Partial<Record<Deck, number>>) ?? {}) }
}

const ARTW = 56
function wrap(s: string, w = ARTW): string[] {
  const out: string[] = []
  let line = ''
  for (const word of s.split(/\s+/).filter(Boolean)) {
    if (line && (line + ' ' + word).length > w) { out.push(line); line = word } else line = line ? line + ' ' + word : word
  }
  if (line) out.push(line)
  return out
}
// a path has no spaces to wrap at: cut it into lines of the card width
const chop = (s: string, w = ARTW) => s.length <= w ? [s] : (s.match(new RegExp(`.{1,${w}}`, 'g')) ?? [s])
const artOf = (a: unknown) => (Array.isArray(a) ? a : typeof a === 'string' ? a.split('\n') : []).map(l => String(l).replace(/\t/g, '  ').slice(0, 60)).join('\n')
// every fun card says how to stop them; information cards never carry this
const OFF_HINT = ' · /nofun stops these'
const STATUS: Record<string, string> = { built: 'built', 'partly built': 'partly built', designed: 'designed, not built' }
const RARITY: Record<string, string> = { common: '●', uncommon: '◆', rare: '★', mythic: '✶' }

function mindCard(m: any): Card {
  const isTitle = m.verdict === 'title'
  const text = [...wrap(`“${m.quote}”`), ...(m.english ? wrap(`(${m.english})`) : [])]
  const foot = wrap(isTitle ? `— title of ${m.who}'s ${m.source}` : `— ${m.who}, ${m.source}`)
  const tier = m.tier && m.tier !== 'classic' ? `${m.tier} · ` : ''
  return { id: `a${uid()}`, kind: 'art', at: Date.now(), deck: 'mind', art: artOf(m.art), text, foot,
    caption: `✦ for fun · ${tier}${isTitle ? 'a title, not a quote · ' : ''}${m.concept ?? m.field ?? ''}${OFF_HINT}` }
}
function goatCard(g: any): Card {
  const stats = Object.entries(g.stats ?? {}).slice(0, 4).map(([k, v]) => [String(k), Math.max(0, Math.min(10, Number(v) || 0))] as [string, number])
  return { id: `a${uid()}`, kind: 'art', at: Date.now(), deck: 'goat', art: artOf(g.art),
    title: `${g.name}${g.rarity ? '  ' + (RARITY[g.rarity] ?? '') + ' ' + g.rarity : ''}`, sub: g.type ?? 'Goat',
    stats, text: wrap(g.ability ?? g.caper ?? ''), foot: g.flavor ? wrap(g.flavor) : [],
    caption: `✦ for fun · goat card${OFF_HINT}` }
}
function flashCard(c: any): Card {
  return { id: `a${uid()}`, kind: 'art', at: Date.now(), deck: 'card', art: artOf(c.art),
    title: `◇ ${c.title}`, text: (Array.isArray(c.idea) ? c.idea : [String(c.idea ?? '')]).flatMap((l: string) => wrap(l)),
    foot: c.source ? chop(c.repo ? `${String(c.repo).split('/').pop()}: ${c.source}` : String(c.source)) : [],
    caption: `◇ flashcard · ${STATUS[c.status] ?? 'real concept'}${c.checked ? ` · checked ${c.checked}` : ''}${OFF_HINT}` }
}

const FRESH_SYSTEM = `You make one small, original, nerdy terminal card about a real idea from mathematics, physics, computer science, information theory, complexity theory, dynamical systems, game theory, network theory, biology or philosophy. Prefer surprising, little-known, true ideas over famous ones. Reply with JSON only:
{"concept": "<1-5 words>", "who": "<the person or field the idea comes from>", "line": "<one or two sentences in your own words explaining the idea. NOT a quotation: never put words in anyone's mouth>", "art": ["<2 to 7 lines, each at most 56 monospace characters, plain ASCII only (space to ~: no box-drawing, arrows, bullets, Greek or emoji), every vertical stroke in one column across lines, labels never touching a | , visualizing the idea>"]}`

async function freshCard($: any): Promise<Card | null> {
  const recent = ((await $.store.get('freshRecent')) as string[] | undefined) ?? []
  const res = await $.model.complete({ model: NARRATOR_MODEL, system: FRESH_SYSTEM,
    prompt: `Recent concepts, do not repeat: ${recent.join('; ') || 'none'}`, maxTokens: 500, timeoutMs: 30_000 })
  tally(res)
  if (!res.isAnswered) return null
  let o: any
  try { o = JSON.parse(res.text.slice(res.text.indexOf('{'), res.text.lastIndexOf('}') + 1)) } catch { return null }
  if (!o?.line || !Array.isArray(o.art)) return null
  // Art that is not one column per character everywhere renders misaligned in some terminals: no card.
  if (o.art.some((l: unknown) => !/^[\x20-\x7e]{0,56}$/.test(String(l)))) return null
  await $.store.set('freshRecent', [...recent, String(o.concept)].slice(-50))
  return { id: `a${uid()}`, kind: 'art', at: Date.now(), deck: 'fresh', art: artOf(o.art.slice(0, 7)),
    text: wrap(String(o.line)), foot: o.who ? [`after ${o.who}`] : [], caption: `✦ for fun · made fresh, not a quote · ${o.concept ?? ''}${OFF_HINT}` }
}

// A flashcard names the doc it was checked against (repo, source, blob). If that doc has changed or gone
// since, the card is withheld until someone re-checks it, so a card never teaches a superseded design.
// A card whose repo is not cloned on this computer cannot be checked here and is shown as checked.
let srcRoot = ''
async function cardIsCurrent($: any, c: any): Promise<boolean> {
  if (!c?.repo || !c?.source || !c?.blob) return true
  if (!srcRoot) srcRoot = (await sh($, ['printenv', 'FUN_SRC'])).stdout.trim() || `${(await sh($, ['printenv', 'HOME'])).stdout.trim()}/src/github.com`
  const dir = `${srcRoot}/${c.repo}`
  if (!(await $.fs.exists(`${dir}/.git`).catch(() => false))) return true
  const r = await sh($, ['git', '-C', dir, 'rev-parse', `origin/main:${c.source}`])
  return r.exitCode === 0 && r.stdout.trim() === c.blob
}

async function drawFrom($: any, deck: Deck): Promise<Card | null> {
  if (deck === 'fresh') return freshCard($)
  const p = await loadPacks($)
  const items = p[deck] ?? []
  if (!items.length) return null
  for (let tries = 0; tries < Math.min(items.length, 12); tries++) {
    const it = items[await deal($, deck, items.length)]
    if (deck === 'card' && !(await cardIsCurrent($, it))) continue
    return deck === 'mind' ? mindCard(it) : deck === 'goat' ? goatCard(it) : flashCard(it)
  }
  return null
}

async function breakCard($: any, only?: Deck): Promise<Card | null> {
  if (only) return drawFrom($, only)
  const p = await loadPacks($)
  const w = await weights($)
  const live = DECKS.filter(d => (w[d] ?? 0) > 0 && (d === 'fresh' || (p[d]?.length ?? 0) > 0))
  let r = Math.random() * live.reduce((a, d) => a + w[d], 0)
  const pick = live.find(d => (r -= w[d]) < 0) ?? live[0]
  return pick ? drawFrom($, pick) : null
}

async function maybeArt($: any, milestone?: string) {
  if (Date.now() - lastArtAt < BREAK_EVERY_MS || (await funOff($))) return
  lastArtAt = Date.now()
  const c = await breakCard($)
  if (c) await addCard($, milestone && c.kind === 'art' ? { ...c, caption: `${c.caption} · ✓ milestone: ${milestone}` } : c)
}

async function artCommand($: any, args: string[]): Promise<{ text: string }> {
  const [sub, ...more] = args
  if (sub === 'off') {
    await sh($, ['mkdir', '-p', await funDir($)])
    await $.fs.write(`${await funDir($)}/off`, '')
    return { text: 'Fun rotation off here and in the `fun` terminal command. /fun turns it back on.' }
  }
  if (sub === 'weights') {
    const w = await weights($)
    for (const kv of more) { const [k, v] = kv.split('='); if (DECKS.includes(k as Deck) && !isNaN(Number(v))) w[k as Deck] = Math.max(0, Number(v)) }
    if (more.length) await $.store.set('artWeights', w)
    return { text: `Odds: ${DECKS.map(d => `${d}=${w[d]}`).join(' ')}. Change with /lens art weights mind=4 fresh=1 goat=1 card=1` }
  }
  if (sub === 'stats') {
    const p = await loadPacks($)
    const rows = await Promise.all(['mind', 'goat', 'card'].map(async d => {
      const st = (await $.store.get(`deal:${d}`)) as { order: number[] } | undefined
      return `${d}: ${p[d]?.length ?? 0} (${st?.order?.length ?? p[d]?.length ?? 0} not yet shown)`
    }))
    return { text: `${rows.join(' · ')} · fresh: made on demand. Packs: ${$.plugin.root}/packs and ${await funDir($)}/packs` }
  }
  const only = DECKS.includes(sub as Deck) ? (sub as Deck) : undefined
  const wasOff = await funOff($)
  if (sub === 'on' || wasOff) await sh($, ['rm', '-f', `${await funDir($)}/off`])
  lastArtAt = Date.now()
  const c = await breakCard($, only)
  if (!c) return { text: only ? `No ${only} cards: that pack is empty or the model did not answer.` : 'No cards available.' }
  await addCard($, c)
  return { text: `${wasOff ? 'Fun rotation on. ' : ''}One every 15 minutes at most; /nofun turns it off.` }
}

// ── where the time went: time per kind of work, as horizontal bars ──
const timeBy = new Map<string, { ms: number; n: number }>()
// One classifier for the time card and the token card: foremAIn's activity rule (its design 24.4, usage.rs
// `Activity::of_shell` / `of_message`), copied as text. A shell command is classed by its first real program.
const isAssignment = (w: string) => { const i = w.indexOf('='); return i > 0 && /^[A-Za-z0-9_]+$/.test(w.slice(0, i)) }
function shellKind(cmd: string): string {
  const first = cmd.split('&&').flatMap(p => p.split(';')).map(p => p.trim())
    .find(p => p && !p.startsWith('cd ') && !p.startsWith('export ') && !p.split(/\s+/).every(isAssignment)) ?? ''
  // wrappers run the command after them: `timeout 900 cargo test` is a test
  const ws = first.split(/\s+/).filter(Boolean)
  let i = 0
  while (i < ws.length) {
    const w = ws[i]!
    if (w === 'timeout') { i++; if (/^\d/.test(ws[i] ?? '')) i++ }
    else if (['nohup', 'time', 'env', 'nice', 'sudo', 'exec'].includes(w) || isAssignment(w)) i++
    else break
  }
  const word = ws[i] ?? ''
  const has = (x: string) => first.includes(x)
  if (['sleep', 'until', 'wait', 'while'].includes(word)) return 'wait'
  if (['ssh', 'scp', 'rsync', 'curl', 'wget'].includes(word)) return 'remote'
  if (word === 'abus' || (word === 'foremain' && has(' bus '))) return 'messaging'
  if (word === 'gh' && (has('pr checks') || has('run ') || has('pr view') || has('--watch'))) return 'ci-poll'
  if (word === 'git' || word === 'gh') return 'git-pr'
  if (['cat', 'grep', 'rg', 'head', 'tail', 'ls', 'wc'].includes(word)) return 'read'
  if (word === 'sed' && has(' -n') && !has(' -i')) return 'read'
  if (word === 'find' && !has('-exec') && !has('-delete')) return 'read'
  if (['cargo', 'npm', 'pnpm', 'yarn', 'make', 'pytest', 'go', 'tsc', 'rustc', 'node', 'deno', 'bun', 'mvn', 'gradle', 'just'].includes(word)) return 'build-test'
  return 'shell-unclassified'
}
// input: the command for Bash, the call's JSON otherwise
function workKind(tool: string, input: string): string {
  if (['Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(tool)) return 'edit'
  if (['Read', 'Grep', 'Glob', 'LS', 'WebFetch', 'WebSearch'].includes(tool)) return 'read'
  if (tool === 'Bash') return shellKind(input)
  if (['Monitor', 'TaskOutput', 'BashOutput', 'TaskStop', 'KillShell'].includes(tool)) return 'wait'
  if (['SendMessage', 'Agent', 'Task'].includes(tool)) return 'messaging'
  if (tool === 'TodoWrite') return 'status'
  return 'tooling'
}
const WORK = ['edit', 'read', 'build-test']
const OVERHEAD = ['git-pr', 'ci-poll', 'wait', 'messaging', 'status', 'tooling']
const OTHER = ['remote', 'shell-unclassified'] // shown, never counted as work
async function timeCard($: any) {
  const rows = [...timeBy.entries()].map(([label, v]) => ({ label, ms: v.ms, n: v.n })).sort((a, b) => b.ms - a.ms)
  if (rows.length) await addCard($, { id: `t${uid()}`, kind: 'time', at: Date.now(), rows })
}

// ── where the tokens went: the transcript's per-turn usage, attributed to the turn's tool calls ──
// Each transcript is read forward from a byte cursor; a render never re-reads what was already read.
// One assistant message spans several transcript lines (one per content block) that repeat its usage,
// so a message is keyed by its id: the latest usage wins and its tool calls accumulate.
type TokRec = { u: [number, number, number, number]; tools: string[]; kinds: string[] } // input, cache write, cache read, output
type TokScan = { offset: number; skipping: boolean; recs: Map<string, TokRec>; side: Map<string, TokRec>; busy: Promise<void> | null }
const tokScans = new Map<string, TokScan>()
const TOK_CHUNK = 4 * 1024 * 1024
const weighted = (u: [number, number, number, number]) => u[0] + 1.25 * u[1] + 0.1 * u[2] + 5 * u[3]
const fromB64 = (b: string): Uint8Array => {
  const U = Uint8Array as any
  if (typeof U.fromBase64 === 'function') return U.fromBase64(b)
  const bin: string = (globalThis as any).atob(b)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}
function tokLine(sc: TokScan, line: string) {
  let d: any
  try { d = JSON.parse(line) } catch { return }
  const m = d?.message
  if (d?.type !== 'assistant' || !m?.usage) return
  const id = String(m.id ?? d.uuid ?? '')
  if (!id) return
  const map = d.isSidechain ? sc.side : sc.recs
  const rec = map.get(id) ?? { u: [0, 0, 0, 0], tools: [], kinds: [] }
  const u = m.usage
  rec.u = [u.input_tokens || 0, u.cache_creation_input_tokens || 0, u.cache_read_input_tokens || 0, u.output_tokens || 0]
  for (const c of Array.isArray(m.content) ? m.content : []) {
    if (c?.type !== 'tool_use' || rec.tools.includes(String(c.id))) continue
    rec.tools.push(String(c.id))
    const inp = c.input ?? {}
    rec.kinds.push(workKind(String(c.name), c.name === 'Bash' && typeof inp.command === 'string' ? inp.command : clip(JSON.stringify(inp), 400)))
  }
  map.set(id, rec)
}
async function tokScanFile($: any, path: string): Promise<TokScan> {
  let sc = tokScans.get(path)
  if (!sc) { sc = { offset: 0, skipping: false, recs: new Map(), side: new Map(), busy: null }; tokScans.set(path, sc) }
  if (sc.busy) { await sc.busy; return sc }
  const s = sc
  s.busy = (async () => {
    let size = 0
    try { size = (await $.fs.stat(path)).size } catch { return }
    if (size < s.offset) { s.offset = 0; s.skipping = false; s.recs.clear(); s.side.clear() } // rewritten: start over
    const dec = new TextDecoder()
    while (s.offset < size) {
      const r = await $.fs.read(path, { as: 'bytes', offset: s.offset, length: Math.min(TOK_CHUNK, size - s.offset) })
      const bytes = fromB64(String(r?.base64 ?? ''))
      if (!bytes.length) break
      const end = bytes.lastIndexOf(10)
      if (end < 0) {
        if (bytes.length < TOK_CHUNK) break // a line still being written: wait for its newline
        s.offset += bytes.length; s.skipping = true // one line over 4 MiB (a large blob, never usage): skip it
        continue
      }
      let from = 0
      if (s.skipping) { from = bytes.indexOf(10) + 1; s.skipping = false }
      for (const line of dec.decode(bytes.subarray(from, end + 1)).split('\n')) if (line.includes('"usage"')) tokLine(s, line)
      s.offset += end + 1
    }
  })()
  try { await s.busy } finally { s.busy = null }
  return s
}
const emptyRow = (label: string): TokenRow => ({ label, read: 0, fresh: 0, out: 0, w: 0, n: 0 })
function tokAdd(row: TokenRow, u: [number, number, number, number], f: number) {
  row.read += u[2] * f; row.fresh += (u[0] + u[1]) * f; row.out += u[3] * f; row.w += weighted(u) * f; row.n += 1
}
// What the card shows for one transcript: its own turns by kind of work, its subagents' transcripts as one row.
async function tokenTally($: any, path: string): Promise<{ rows: TokenRow[]; sub: TokenRow | null; reread: number; work: number; overhead: number; other: number; files: number }> {
  const main = await tokScanFile($, path)
  const by = new Map<string, TokenRow>()
  for (const r of main.recs.values()) {
    const k = r.kinds[0] ?? 'status' // a model call is classed by its first tool call; a call with none is a reply
    const row = by.get(k) ?? emptyRow(k); tokAdd(row, r.u, 1); by.set(k, row)
  }
  const sub = emptyRow('subagent transcripts')
  for (const r of main.side.values()) tokAdd(sub, r.u, 1)
  const dir = path.replace(/\.jsonl$/, '') + '/subagents'
  const ls = await sh($, ['sh', '-c', `ls "${dir}"/*.jsonl 2>/dev/null`])
  const files = ls.stdout.split('\n').map((x: string) => x.trim()).filter(Boolean)
  for (const f of files) {
    const sc = await tokScanFile($, f) // a subagent's own transcript marks its lines as sidechain
    for (const r of [...sc.recs.values(), ...sc.side.values()]) tokAdd(sub, r.u, 1)
  }
  const rows = [...by.values()].sort((a, b) => b.w - a.w)
  const total = rows.reduce((a, r) => a + r.w, 0) || 1
  // Context re-read (0.1 x cache read, paid again on every call) is its own share of the headline; the classes
  // share the rest, so a session that coordinates is not shown as mostly overhead when its cost is re-read.
  const pct = (set: string[]) => Math.round((rows.filter(r => set.includes(r.label)).reduce((a, r) => a + r.w - 0.1 * r.read, 0) / total) * 100)
  const reread = Math.round((rows.reduce((a, r) => a + 0.1 * r.read, 0) / total) * 100)
  return { rows, sub: sub.n ? sub : null, reread, work: pct(WORK), overhead: pct(OVERHEAD), other: pct(OTHER), files: files.length }
}
async function sessionTranscript($: any, arg?: string): Promise<string> {
  if (arg && arg.endsWith('.jsonl')) return arg
  if (arg) {
    const home = (await sh($, ['printenv', 'HOME'])).stdout.trim()
    const f = (await sh($, ['sh', '-c', `ls "${home}"/.claude/projects/*/"${arg.replace(/[^A-Za-z0-9-]/g, '')}".jsonl 2>/dev/null | head -1`])).stdout.trim()
    return f
  }
  const info = await $.session.info().catch(() => ({} as any))
  return String(info?.transcriptPath ?? '')
}
async function tokenCard($: any, arg?: string): Promise<string> {
  const path = await sessionTranscript($, arg)
  if (!path) return arg ? `No transcript found for ${arg}.` : 'This session keeps no transcript on this computer, so there are no token counts to show.'
  const t = await tokenTally($, path)
  if (!t.rows.length && !t.sub) return 'No model turns in the transcript yet.'
  const source = arg ? `transcript ${(path.split('/').pop() ?? '').slice(0, 8)}…` : "this session's transcript"
  await addCard($, { id: `k${uid()}`, kind: 'tokens', at: Date.now(), source: t.files ? `${source} + ${t.files} subagent file${t.files === 1 ? '' : 's'}` : source, rows: t.rows, sub: t.sub, reread: t.reread, work: t.work, overhead: t.overhead, other: t.other })
  return ''
}

const LANG: Record<string, string> = { ts: 'ts', tsx: 'tsx', js: 'js', py: 'python', rs: 'rust', go: 'go', sh: 'bash', yml: 'yaml', yaml: 'yaml', json: 'json', md: 'markdown', sql: 'sql', toml: 'toml', html: 'html', css: 'css', tf: 'hcl' }
const langOf = (path: string) => LANG[(path.split('.').pop() || '').toLowerCase()] || ''

const KEY_SYSTEM = (persona: string) => `You pick the most important parts of a source file for a person reading it.
Reader: ${persona}
The file is given with line numbers. Return ONLY JSON: {"ranges": [{"start": n, "end": n, "why": "one short phrase"}]}
2 to 7 ranges, in file order, together at most about 40% of the file; prefer the core logic, the decisions and the
non-obvious mechanisms; skip imports, boilerplate, simple getters and repetitive tables.`

async function openFile($: any, path: string) {
  let text = ''
  try {
    text = await $.fs.read(path)
  } catch (err) {
    text = `(could not read ${path}: ${String(err)})`
  }
  text = text.length > 200_000 ? text.slice(0, 200_000) + '\n… (truncated at 200 KB)' : text
  await update($, textAtom, m => {
    const keep = Object.fromEntries(Object.entries(m).slice(-4))
    return { ...keep, [path]: text }
  })
  await update($, viewAtom, v => ({ ...v, path, offset: 0 }))
  const known = (await read($, keyAtom))[path]
  if (known) return
  const lines = text.split('\n')
  const numbered = lines.slice(0, 1500).map((l, i) => `${i + 1}: ${l}`).join('\n').slice(0, 60_000)
  const persona = ((await $.store.get('persona')) as string) || DEFAULT_PERSONA
  const res = await $.model.complete({ model: NARRATOR_MODEL, system: KEY_SYSTEM(persona), prompt: `File: ${path}\n\n${numbered}`, maxTokens: 600, timeoutMs: 30_000 })
  tally(res)
  const j = res.isAnswered ? parseJson(res.text) : null
  const ranges: KeyRange[] = Array.isArray(j?.ranges)
    ? j.ranges
        .map((r: any) => ({ start: Math.max(1, Number(r.start) | 0), end: Math.min(lines.length, Number(r.end) | 0), why: String(r.why ?? '') }))
        .filter((r: KeyRange) => r.end >= r.start)
        .sort((a: KeyRange, b: KeyRange) => a.start - b.start)
    : []
  await update($, keyAtom, m => ({ ...m, [path]: ranges.length ? ranges : [{ start: 1, end: Math.min(lines.length, 60), why: 'no key parts found; showing the top' }] }))
}

const EXAMPLE: Card[] = [
  {
    id: 'ex1', kind: 'beat', at: 0,
    headline: '`deploy.sh` refuses to run from a plain checkout; it requires the `.built` marker the build step writes',
    insight: 'A plain checkout lacks the generated config, so deploying it would ship defaults that were never tested. The marker file is the guard.',
    evidence: { level: 'verified', basis: 'read at scripts/deploy.sh:41' },
    snippet: { language: 'bash', code: '[ -f "$ROOT/.built" ] || { echo "refusing: run make build first" >&2; exit 2; }', ref: 'scripts/deploy.sh:41' },
    concept: 'A marker written by the build step is a cheap, explicit precondition: the deploy cannot run on a tree the build never produced.',
  },
  {
    id: 'ex2', kind: 'beat', at: 0,
    headline: 'The database host is unreachable on 5432/tcp from the app server',
    insight: 'SSH works, so the host is up; the failure is specific to the Postgres port, which points at a firewall rule or a listen_addresses setting.',
    evidence: { level: 'inferred', basis: 'error text names the port; neither the firewall nor postgresql.conf has been read yet' },
    snippet: { language: 'text', code: 'psql: error: connection to server at "db-1" (10.0.0.5), port 5432 failed: Connection timed out', ref: 'command output' },
    concept: null,
  },
  {
    id: 'exd1', kind: 'decision', at: 0, cls: 'design',
    title: 'Cache session tokens in Redis or keep them in the database?',
    why: 'Every API request reads the token, so this sets latency and what breaks if the cache is lost.',
    options: [
      { name: 'Database table with an index', consequence: 'One store to run and back up; adds about 2 ms per request.', tags: ['durable'], recommended: true },
      { name: 'Redis with database fallback', consequence: 'Fastest reads, but a second system to run and a cache-invalidation path to get right.', tags: ['risk-deps'], tagWhy: { 'risk-deps': 'if Redis and the database disagree, every service reading tokens sees stale sessions' }, tagFix: { 'risk-deps': 'short TTLs and write-through to the database' }, tradeoffs: ['~1 ms reads vs a second system to run and back up'], recommended: false },
      { name: 'In-process memory cache', consequence: 'Ships today; tokens disagree across instances and vanish on restart.', tags: ['shortcut'], recommended: false },
    ],
    ifSilent: 'Proceeds with the indexed database table.',
  },
  {
    id: 'exd2', kind: 'decision', at: 0, cls: 'accountability',
    title: 'Run the schema migration on production tonight?',
    why: 'It locks the orders table for about 40 seconds.',
    options: [
      { name: 'Wait for the maintenance window', consequence: 'No customer impact; the fix ships Thursday.', tags: ['durable'], tradeoffs: ['two more days of the bug vs zero checkout failures'], recommended: true },
      { name: 'Run it now', consequence: 'Fix ships tonight; checkout fails for anyone ordering during the lock.', tags: ['risk-live'], tagWhy: { 'risk-live': 'the migration locks the orders table on production for ~40 s' }, tagFix: { 'risk-live': 'an online migration tool avoids the lock' }, recommended: false },
    ],
    ifSilent: 'Waits. Nothing touches production without your yes.',
  },
  {
    id: 'exd3', kind: 'decision', at: 0, cls: 'default',
    title: 'Pin the new dependency to an exact version?',
    why: 'Floating versions let an upstream release change the build without a commit.',
    options: [
      { name: 'Pin exactly, update by PR', consequence: 'Reproducible builds; updates are deliberate.', tags: ['durable'], recommended: true },
      { name: 'Allow minor updates', consequence: 'Fewer update PRs; an upstream release can break CI unannounced.', tags: ['shortcut'], recommended: false },
    ],
    ifSilent: 'Pins exactly. Say so to choose otherwise.',
  },
  {
    id: 'exm1', kind: 'map', at: 0,
    map: {
      mainline: [{ name: 'reproduce the 401 on refresh', state: 'done' }, { name: 'write the failing test', state: 'done' }, { name: 'fix token refresh', state: 'active' }, { name: 'run the full suite', state: 'todo' }, { name: 'open the pull request', state: 'todo' }],
      offshoots: [{ name: 'flaky clock in auth tests', state: 'done' }],
      sidequests: [{ name: 'update the README badge', state: 'todo' }],
      eta: '~35 min', etaBasis: 'three steps left; the suite takes ~12 min',
    },
  },
  { id: 'exa1', kind: 'art', at: 0, deck: 'mind', art: ' source ──► [encoder] ──► channel ──► [decoder] ──► dest\n                            ▲\n                          noise',
    text: ['“The fundamental problem of communication is that of', 'reproducing at one point either exactly or approximately', 'a message selected at another point.”'], foot: ['— Claude Shannon, A Mathematical Theory of Communication (1948)'], caption: '✦ for fun · channel model' },
  { id: 'ext1', kind: 'time', at: 0, rows: [
    { label: 'build-test', ms: 1_260_000, n: 6 }, { label: 'read', ms: 540_000, n: 31 }, { label: 'edit', ms: 300_000, n: 12 },
    { label: 'git-pr', ms: 180_000, n: 9 }, { label: 'wait', ms: 120_000, n: 2 },
  ] },
  { id: 'ex3', kind: 'step', at: 0, ok: true, tool: 'Bash', label: 'npm run build', ms: 165_000, detail: '' },
  { id: 'ex4', kind: 'step', at: 0, ok: false, tool: 'Bash', label: 'npm test -- auth', ms: 18_000, detail: '3 failing: token refresh returns 401 after expiry' },
  {
    id: 'ex5', kind: 'intent', at: 0,
    intent: 'Fix the login regression so expired sessions refresh silently, with a test that proves it.',
    realization: 'The build passes; the new auth test reproduces the 401 on refresh.',
    gaps: 'The fix itself is not written yet; the refresh path in the mobile client is untested.',
  },
]

async function showExample($: any, mode: Mode) {
  const intro: Card = { id: `n${uid()}`, kind: 'note', at: Date.now(), text: `lens ${mode} mode is on. NOTIONAL examples of what you will see (not from this session):` }
  const show = EXAMPLE.filter(c =>
    mode === 'watch' ? c.kind === 'step' : mode === 'guide' ? c.kind !== 'step' : true,
  ).map(c => ({ ...c, id: `${c.id}-${uid()}`, at: Date.now() }))
  await update($, cards, list => [...list, intro, ...show].slice(-300))
  for (const c of [intro, ...show]) await $.ui.place({ id: c.id })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'lens',
      description: 'Watch this session: /lens guide | watch | both | off | list | more <code> | map | time | tokens | cards compact|full | persona <who is watching>',
    })
    await $.command.register({ name: 'fun', description: 'Turn the fun rotation on and show one now (dotted-frame quotes, goat cards, flashcards)' })
    await $.command.register({ name: 'nofun', description: 'Turn the fun rotation off (/fun turns it back on)' })
    await $.command.register({ name: 'needs', description: 'Show what needs you as the newest card (oldest open ask first; /needs 2 for the next)' })
    const pr = await read($, promptsAtom)
    if (pr.first && !firstPrompt) firstPrompt = pr.first
    if (pr.latest && !latestPrompt) latestPrompt = pr.latest
    const saved = (await $.store.get('mode')) as Mode | undefined
    if (saved) await update($, modeAtom, () => saved)
    // Background worker: narration and the running-step timer outlive any one dispatch.
    $.clock.every(4000, () => {
      void narrate($).then(() => flushTally($))
    })
    void initQueue($)
    $.clock.every(5000, () => {
      void refreshAsks($)
    })
    $.clock.every(60_000, () => {
      void (async () => {
        // keep the live view's summary fresh from whichever session gets there first: one small model call per
        // 15 minutes across all sessions on this computer (file age + a 3-minute lock), none when nothing changed
        if (await overviewDue($)) await buildOverview($, false, true)
        // accounts: any session starts the collector (it exits at once unless its 10-minute cache is due);
        // only the Overwatch tab, which draws the accounts block, reads the cache every minute
        await kickAccounts($)
        if (((await $.store.get('notifier')) as string | undefined) === me.sessionId) { await refreshAccounts($); await refreshBus($) }
        if (((await $.store.get('notifier')) as string | undefined) !== me.sessionId) return
        if (Date.now() - lastFleet >= 30 * 60_000) { lastFleet = Date.now(); await fleetCard($, false) }
        if (Date.now() - lastInactive >= 60 * 60_000) { lastInactive = Date.now(); await fleetCard($, true) }
      })()
    })
    $.clock.every(1000, () => {
      void (async () => {
        const mode = await read($, modeAtom)
        if (mode !== 'watch' && mode !== 'both') return
        const now = Date.now()
        const long = [...running.values()].filter(r => now - r.start > 3000)
        $.ui.status(long.length ? long.map(r => `⏳ ${r.tool} · ${clip(r.label, 40)} ${dur(now - r.start)}`).join('  ') : undefined)
      })()
    })
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    const text = typeof (e as any).text === 'string' ? (e as any).text : ''
    if (text && !text.startsWith('/') && !text.startsWith('Operator decision from the needs-you queue')) {
      if (!firstPrompt) firstPrompt = text
      latestPrompt = text
      await update($, promptsAtom, p => ({ first: p.first || text, latest: text }))
      // the operator spoke in this session: its open asks are answered here
      if (asksDir) for (const a of (await loadAsks($)).filter(x => x.sessionId === me.sessionId && x.status === 'open')) await saveAsk($, { ...a, status: 'answered', answer: 'answered in the session', answeredAt: Date.now(), delivered: true })
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'fun' }, async ($, e) => {
    const args = String(e.args || '').trim().split(/\s+/).filter(Boolean)
    return artCommand($, args.length ? args : ['on'])
  })
  on('command.run', { command: 'nofun' }, async $ => artCommand($, ['off']))
  on('command.run', { command: 'needs' }, async ($, e) => showAsk($, String(e.args || '').trim().split(/\s+/)[0] || '1'))

  on('command.run', { command: 'lens' }, async ($, e) => {
    const parts = String(e.args || '').trim().split(/\s+/)
    const verb = parts[0] ?? ''
    const rest = parts.slice(1)
    if (verb === 'persona') {
      const who = rest.join(' ').trim()
      if (!who) return { text: `Persona: ${((await $.store.get('persona')) as string) || DEFAULT_PERSONA}` }
      await $.store.set('persona', who)
      return { text: `lens persona set: ${who}` }
    }
    if (verb === 'files') {
      await update($, viewAtom, v => ({ ...v, path: null, offset: 0 }))
      await $.ui.open({ id: FILES_PANE, title: 'lens · files this session touched', focus: true, closeOnEscape: true })
      return { text: 'Files pane opened: pick a file by its number; m = key parts / full, j/k = scroll, b = back, Esc = close.' }
    }
    if (verb === 'default') {
      const d = rest[0] as Mode
      if (!['guide', 'watch', 'both', 'off'].includes(d)) return { text: `New sessions start in: ${((await $.store.get('mode')) as string) || 'guide'}. Set with /lens default guide|watch|both|off` }
      await $.store.set('mode', d)
      return { text: `new sessions start in ${d} mode (this session unchanged; /lens ${d} switches it).` }
    }
    if (verb === 'overwatch') {
      if (!asksDir) await initQueue($)
      if (rest[0] === 'close') {
        const r = await sh($, ['sh', '-c', 'command -v session-recover >/dev/null && session-recover overwatch close || ~/.claude/session-recover/session-recover overwatch close'])
        await $.store.delete('notifier')
        void $.prompt.submit({ text: '/exit' })
        return { text: `${r.stdout.trim() || 'Overwatch closed on purpose.'} This session now exits.` }
      }
      await $.store.set('notifier', me.sessionId)
      await $.store.set('overwatch', me.sessionId)
      await refreshAsks($)
      void refreshBus($)
      await update($, askViewAtom, () => ({ selected: null }))
      await $.ui.open({ id: ASKS_PANE, title: '◉ overwatch · needs you across sessions', focus: true })
      lastFleet = 0
      await fleetCard($, false)
      return { text: 'Overwatch is on: this tab holds the needs-you queue, raises a notification per new ask, shows every active session\'s map every 30 min and inactive unfinished work every hour. Close it only with /lens overwatch close; closing the tab makes it come back.' }
    }
    if (verb === 'bus') {
      if (!rest[0]) return { text: `Agent bus for maps and asks: ${((await $.store.get('bus')) as string) || 'none (local machine only)'}. Set with /lens bus <name>, clear with /lens bus none.` }
      if (rest[0] === 'none') await $.store.delete('bus')
      else await $.store.set('bus', rest[0])
      return { text: rest[0] === 'none' ? 'Maps and asks stay on this computer.' : `Maps and asks now travel on the ${rest[0]} bus.` }
    }
    if (verb === 'overview') {
      await overviewCard($)
      const ok = lastPlace?.isPlaced
      return { text: ok ? 'Overview of every session on every computer, above (maps built on request for sessions that had none).' : `The overview card was not drawn: ${lastPlace?.reason ?? 'no answer from the engine'}` }
    }
    if (verb === 'accounts') {
      const v = await accountsCard($)
      if (v.missing) return { text: 'claude-accounts is not on PATH here (dfarrel1/dots claude/plugins/agent-workflow/bin), so there is no account data to show.' }
      return { text: 'Claude accounts on every computer, above: the sessions on each, usage limits with reset times, MAXED when a limit is at 100%.' }
    }
    if (verb === 'art') return artCommand($, rest)
    if (verb === 'time') {
      await timeCard($)
      return { text: timeBy.size ? 'Where the time went, above.' : 'No steps timed yet in this session.' }
    }
    if (verb === 'tokens') {
      const why = await tokenCard($, rest[0])
      return { text: why || 'Where the tokens went, above: context re-read / work / overhead / other as shares of weighted tokens.' }
    }
    if (verb === 'map') {
      if (rest[0] === 'all') { await fleetCard($, false); return { text: 'Map of active sessions shown above.' } }
      if (rest[0] === 'inactive') { await fleetCard($, true); return { text: 'Inactive sessions with unfinished work shown above.' } }
      const m = await updateMap($, true)
      if (!m) return { text: 'Could not build a map yet (no prompts or events).' }
      await addCard($, { id: `m${uid()}`, kind: 'map', at: Date.now(), map: m })
      return { text: 'Work map shown above.' }
    }
    if (verb === 'ask') return showAsk($, rest[0] || '1')
    if (verb === 'asks') {
      if (!asksDir) await initQueue($)
      await $.store.set('notifier', me.sessionId)
      await refreshAsks($)
      await update($, askViewAtom, () => ({ selected: null }))
      await $.ui.open({ id: ASKS_PANE, title: 'needs you · open decisions across sessions', focus: true, closeOnEscape: true })
      return { text: 'Needs-you queue opened, and this tab now raises a macOS notification for each new ask. Press a number to open an ask, then a letter to answer; p = explain in a page; x = dismiss; b = back.' }
    }
    if (verb === 'doc') {
      const target = await byCode($, rest[0] || '1', ['decision'])
      if (!target) return { text: 'No decision card yet.' }
      return { text: await decisionDoc($, target) }
    }
    if (verb === 'more') {
      // the full card, placed again as the newest output; a beat's code stays the same
      const target = await byCode($, rest[0] || '1', LISTED)
      if (!target) return { text: rest[0] ? `No card with code ${rest[0]}. /lens list shows the last 20.` : 'No card yet.' }
      if (cardStyle === 'full' && target.kind === 'beat') return { text: await explainMore($, target.id) }
      await $.ui.place({ id: `${target.id}_full_${uid()}` })
      return { text: target.kind === 'beat' ? `Card ${codeOf(target.id)} in full, above. /lens deeper ${codeOf(target.id)} asks the narrator for the mechanism and how to check it.` : `Card ${codeOf(target.id)} in full, above.` }
    }
    if (verb === 'deeper') {
      const target = await byCode($, rest[0] || '1', ['beat'])
      if (!target) return { text: 'No narrated card to expand yet.' }
      const r = await explainMore($, target.id)
      if (cardStyle === 'compact' && r === 'Expanded.') await $.ui.place({ id: `${target.id}_full_${uid()}` })
      return { text: r }
    }
    if (verb === 'list') {
      const list = (await read($, cards)).filter(c => LISTED.includes(c.kind) && !c.id.startsWith('ex'))
      const quiet = list.filter(c => c.kind === 'beat' && c.suppressed).length
      const last = list.slice(-20)
      if (!last.length) return { text: 'No cards yet in this session.' }
      const lines = last.map(c => {
        const sm = summaryOf(c)!
        return cut(`${hhmmss(c.at).slice(0, 5)} [${codeOf(c.id)}] ${sm.g} ${c.kind === 'beat' && c.suppressed ? '(in reply) ' : ''}${sm.text}`, termCols - 6)
      })
      return { text: [cut(`Last ${last.length} cards, oldest first. /lens more <code> prints one in full.`, termCols - 6), ...lines, cut(`${quiet} card${quiet === 1 ? '' : 's'} not printed: "(in reply)" marks cards the reply already said.`, termCols - 6)].join('\n') }
    }
    if (verb === 'cards') {
      const want = rest[0]
      if (want !== 'compact' && want !== 'full') return { text: `Cards print ${cardStyle}. /lens cards compact = one line each; /lens cards full = the bordered boxes. Saved in ~/.claude/lens/config.json.` }
      if (!asksDir) await initQueue($)
      const file = asksDir.replace(/\/asks$/, '/config.json')
      let conf: Record<string, unknown> = {}
      try { conf = JSON.parse(await $.fs.read(file)) } catch {}
      await $.fs.write(file, JSON.stringify({ ...conf, cards: want }, null, 1))
      cardStyle = want
      return { text: `Cards now print ${want}, in every session (each picks it up at its next start).` }
    }
    if (verb === 'cost') {
      await flushTally($)
      const sp = await read($, spentAtom)
      return { text: `Narrator (Haiku) this session: ${sp.calls} calls, ${sp.input.toLocaleString()} input + ${sp.output.toLocaleString()} output tokens. The working model reads none of lens's rows.` }
    }
    if (verb === 'example') {
      await showExample($, await read($, modeAtom))
      return { text: 'Example shown above.' }
    }
    if (['guide', 'watch', 'both', 'off'].includes(verb)) {
      const mode = verb as Mode
      await update($, modeAtom, () => mode)
      if (mode === 'off') $.ui.status(undefined)
      else await showExample($, mode)
      return { text: `${mode} mode.` }
    }
    const mode = await read($, modeAtom)
    return {
      text:
        `lens is in ${mode} mode.\n` +
        '/lens guide  narrated cards: what and why, evidence (verified / inferred / guess), highlighted snippet, concept, intent checks\n' +
        '/lens watch  timed step log: ✓/✗ per tool call with duration, live timer for running steps\n' +
        '/lens both   guide + watch     /lens off   nothing   (this session only)\n' +
        '/lens default <mode>   the mode new sessions start in\n' +
        '/lens files   browse every file this session read or changed, key parts or full\n' +
        '/lens example   show sample output     /lens persona <who is watching>   tune the narration\n' +
        '/lens list   the last 20 cards, one line each, with their codes\n' +
        '/lens more [code]   one card in full (latest if omitted)     /lens deeper [code]   the narrator explains it: mechanism, how to check it\n' +
        '/lens cards compact|full   one line per card (default) or the bordered boxes\n' +
        '/lens map [all|inactive]   this session\'s lines of effort, every active session, or inactive unfinished ones\n' +
        '/lens overwatch [close]   make this tab Overwatch (queue + cross-session maps); close it on purpose\n' +
        '/lens art   a small on-topic ASCII piece     /lens time | tokens   where this session\'s time or tokens went\n' +
        '/lens overview   every session on every computer: progress, current step, ETA, idle time, and a short summary\n' +
        '/lens accounts   Claude accounts per computer: sessions on each, usage limits, MAXED with the reset time\n' +
        '/lens bus <name>   the agent bus that carries maps and asks between computers\n' +
        '/lens asks   the needs-you queue: open decisions from every session, answer in one place\n' +
        '/lens doc [code]   a one-page HTML explainer of a decision by its code, opened in the browser\n' +
        '/lens cost   the narrator\'s token use in this session\n\n' + WHERE,
    }
  })

  on('turn.step', async function* ($, e, next) {
    if ((e as any).agentId) return yield* next(e) // subagents' and teammates' reasoning is theirs, not this session's
    const thinking: string[] = []
    const said: string[] = []
    const stream = next(e)
    while (true) {
      const r = await stream.next()
      if (r.done) {
        if (thinking.length) pending.push({ kind: 'think', text: thinking.join('') })
        if (said.length) { pending.push({ kind: 'say', text: said.join('') }); lastSaid = said.join('') }
        return r.value
      }
      const c = r.value as any
      if (c.kind === 'thinking' && typeof c.text === 'string') thinking.push(c.text)
      else if (c.kind === 'text' && typeof c.text === 'string') said.push(c.text)
      yield r.value
    }
  })

  on('tool.call', async ($, e, next) => {
    // narrate this session's own loop only: subagents and teammates run their own work, and mixing their
    // steps into this session's cards misattributes them (their result reaches this session as one Agent step)
    if ((e as any).agentId) return next(e)
    const tool = String((e as any).tool)
    const id = String((e as any).tool_use_id ?? `t${uid()}`)
    const label = labelFor(tool, e as any)
    const start = Date.now()
    running.set(id, { tool, label, start })
    lastActive = start
    let ran: any
    try {
      ran = await next(e)
      return ran
    } finally {
      running.delete(id)
      const ms = Date.now() - start
      await update($, pulseAtom, xs => [...xs, ms].slice(-16))
      if (ms >= slowest.ms) slowest = { ms, label }
      const ok = !(ran && (ran.isError || ran.deny))
      { const k = workKind(tool, inputFor(tool, e as any)); const cur = timeBy.get(k) ?? { ms: 0, n: 0 }; timeBy.set(k, { ms: cur.ms + ms, n: cur.n + 1 }) }
      steps.n += 1
      if (!ok) steps.failed += 1
      const out = String(ran?.text ?? ran?.deny ?? (ran?.result !== undefined ? JSON.stringify(ran.result) : ''))
      pending.push({ kind: 'tool', tool, label, input: inputFor(tool, e as any), ok, ms, out: clip(out, 3000) })
      if (pending.length > 60) pending.splice(0, pending.length - 60)
      if (ok && tool === 'Edit' && (await read($, modeAtom)) !== 'off') {
        const d = await editDiff($, String((e as any).file_path), (e as any).old_string, (e as any).new_string)
        if (d) await addCard($, { id: `d${uid()}`, kind: 'diff', at: Date.now(), path: String((e as any).file_path), ...d })
      }
      const fp = (e as any).file_path ?? (e as any).notebook_path
      if (typeof fp === 'string' && ['Read', 'Write', 'Edit', 'NotebookEdit'].includes(tool)) {
        await update($, filesAtom, list => [{ path: fp, tool, at: Date.now() }, ...list.filter(f => f.path !== fp)].slice(0, 100))
      }
      const mode = await read($, modeAtom)
      if (mode === 'guide' && ms > 60_000 && !offeredWatch) {
        offeredWatch = true
        const note: Card = { id: `n${uid()}`, kind: 'note', at: Date.now(), text: `⏱ That step took ${dur(ms)}. /lens both adds a timed line for every step and a live timer for running ones.` }
        await update($, cards, list => [...list, note].slice(-300))
        await $.ui.place({ id: note.id })
      }
      if (mode === 'watch' || mode === 'both') {
        const firstErr = ok ? '' : clip(oneLine(out.split('\n').find(l => /error|fail|denied|refus|not found|exit/i.test(l)) || out), 160)
        await addCard($, { id: `s${uid()}`, kind: 'step', at: Date.now(), ok, tool, label, ms, detail: firstErr })
      }
    }
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'Pane', requestId: ASKS_PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e) as any
    const asks = await read($, asksAtom)
    const v = await read($, askViewAtom)
    const sel = v.selected ? asks.find(a => a.id === v.selected) : undefined
    const acct = await read($, acctAtom)
    const bus = (await read($, busAtom)).buses
    const pcols = Math.max(40, Number((e as any).viewport?.columns) || 80)
    const acctBlock = acct.machines.length || bus.length ? <Box flexDirection="column" marginBottom={1}><Text bold>ACCOUNTS</Text>{busLines(Text, bus, 'pane', pcols)}{acct.machines.length ? accountsBlock(Box, Text, acct.machines, 'pane') : null}</Box> : null
    const badge = (a: Ask) => (a.cls === 'accountability' ? <Text backgroundColor="yellow" color="black" bold> YOUR CALL </Text> : <Text backgroundColor="magenta" color="white" bold> DESIGN </Text>)
    const age = (a: Ask) => dur(Date.now() - a.at)
    if (!sel) {
      if (!asks.length) return <Box flexDirection="column">{acctBlock}<Text dimColor>Nothing needs you right now. Asks appear here when any session is waiting on a decision.</Text></Box>
      return (
        <Box flexDirection="column">
          {acctBlock}
          <Text dimColor>{asks.length} open · your-call first, then oldest · press a number</Text>
          {asks.slice(0, 9).map((a, i) => (
            <Button key={`a${i}`} hotkey={String(i + 1)} plain onPress={() => update($, askViewAtom, () => ({ selected: a.id }))}>
              {i + 1} {badge(a)} <Text bold>{a.title}</Text>
              <Text dimColor>  {a.session}{a.machine && a.machine !== me.machine ? ` @${a.machine}` : ''} · waiting {age(a)}</Text>
            </Button>
          ))}
        </Box>
      )
    }
    const letters = 'acdefg'
    return (
      <Box flexDirection="column">
        <Text>{badge(sel)} <Text bold>{sel.title}</Text></Text>
        <Text dimColor>{sel.session}{sel.machine ? ` @${sel.machine}` : ''} · waiting {age(sel)}</Text>
        {sel.why ? <Text>{sel.why}</Text> : null}
        {sel.options.map((o, i) => (
          <Box key={`o${i}`} flexDirection="column">
            <Button key={`pick${i}`} hotkey={letters[i]} plain onPress={() => answerAsk($, sel, o.name)}>
              <Text color={o.recommended ? 'green' : undefined} bold>{letters[i]} {o.recommended ? '★ ' : ''}{o.name}</Text>
              {o.tags.map(tg => <Text key={tg} color={tg === 'shortcut' ? 'yellow' : tg === 'durable' ? 'cyan' : 'red'}>  [{tg === 'risk-live' ? 'risk: live environment' : tg === 'risk-deps' ? 'risk: dependent services' : tg === 'shortcut' ? 'shortcut · not the best end state' : 'durable · costs more time'}{o.tagWhy?.[tg] ? `: ${o.tagWhy[tg]}` : ''}{tg.startsWith('risk') && o.tagFix?.[tg] ? ` · mitigation: ${o.tagFix[tg]}` : ''}]</Text>)}
            </Button>
            <Text dimColor>    → {o.consequence}</Text>
            {o.tradeoffs?.length ? <Text color="blue">    ⇄ {o.tradeoffs.join('  ·  ')}</Text> : null}
          </Box>
        ))}
        {sel.ifSilent ? <Text><Text bold>If you say nothing: </Text>{sel.ifSilent}</Text> : null}
        <Box>
          <Button key="page" hotkey="p" onPress={() => decisionDoc($, { id: sel.id, cls: sel.cls, title: sel.title, why: sel.why, options: sel.options, ifSilent: sel.ifSilent })}>p explain in a page</Button>
          <Text> </Text>
          <Button key="dismiss" hotkey="x" onPress={() => answerAsk($, sel, 'dismiss')}>x dismiss</Button>
          <Text> </Text>
          <Button key="back" hotkey="b" onPress={() => update($, askViewAtom, () => ({ selected: null }))}>b back</Button>
        </Box>
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: FILES_PANE }, async ($, e) => {
    const { Box, Text, Code, Button } = $.ui.resolve(e) as any
    const files = await read($, filesAtom)
    const v = await read($, viewAtom)
    const rows = Math.max(8, ((e as any).viewport?.rows ?? 30) - 6)
    if (!v.path) {
      if (!files.length) return <Text dimColor>No files read or changed yet in this session.</Text>
      return (
        <Box flexDirection="column">
          <Text dimColor>Files this session touched, newest first. Press a number to open.</Text>
          {files.slice(0, Math.min(rows, 36)).map((f, i) => (
            <Button key={`f${i}`} hotkey={i < 9 ? String(i + 1) : undefined} plain onPress={() => openFile($, f.path)}>
              {i < 9 ? `${i + 1} ` : '  '}<Text bold>{f.path.split('/').pop()}</Text>
              <Text dimColor>  {f.tool.toLowerCase()} · {hhmmss(f.at)} · {f.path}</Text>
            </Button>
          ))}
        </Box>
      )
    }
    const text = (await read($, textAtom))[v.path] ?? ''
    const lines = text.split('\n')
    const lang = langOf(v.path)
    const bar = (
      <Box>
        <Button key="back" hotkey="b" onPress={() => update($, viewAtom, x => ({ ...x, path: null }))}>b back</Button>
        <Text> </Text>
        <Button key="mode" hotkey="m" onPress={() => update($, viewAtom, x => ({ ...x, view: (x.view === 'key' ? 'full' : 'key') as FileView['view'], offset: 0 }))}>
          {v.view === 'key' ? 'm full file' : 'm key parts'}
        </Button>
        <Text> </Text>
        <Button key="up" hotkey="k" onPress={() => update($, viewAtom, x => ({ ...x, offset: Math.max(0, x.offset - rows) }))}>k up</Button>
        <Text> </Text>
        <Button key="down" hotkey="j" onPress={() => update($, viewAtom, x => ({ ...x, offset: x.offset + rows }))}>j down</Button>
        <Text dimColor>  {v.path} · {lines.length} lines</Text>
      </Box>
    )
    if (v.view === 'full') {
      const start = Math.min(v.offset, Math.max(0, lines.length - 1))
      return (
        <Box flexDirection="column">
          {bar}
          <Code source={lines.slice(start, start + rows).join('\n')} language={lang || undefined} path={v.path} startLine={start + 1} />
        </Box>
      )
    }
    const ranges = (await read($, keyAtom))[v.path]
    if (!ranges) return <Box flexDirection="column">{bar}<Text dimColor>Picking the key parts…</Text></Box>
    const parts: any[] = []
    let cursor = 1
    ranges.forEach((r, i) => {
      if (r.start > cursor) parts.push(<Text key={`c${i}`} dimColor>··· lines {cursor}–{r.start - 1} collapsed ({r.start - cursor} lines)</Text>)
      parts.push(<Text key={`w${i}`} color="cyan" bold>▸ {r.why}</Text>)
      parts.push(<Code key={`k${i}`} source={lines.slice(r.start - 1, r.end).join('\n')} language={lang || undefined} path={v.path} startLine={r.start} />)
      cursor = r.end + 1
    })
    if (cursor <= lines.length) parts.push(<Text key="tail" dimColor>··· lines {cursor}–{lines.length} collapsed ({lines.length - cursor + 1} lines)</Text>)
    return (
      <Box flexDirection="column">
        {bar}
        {parts.slice(v.offset ? Math.min(parts.length - 1, Math.floor(v.offset / 4)) : 0)}
      </Box>
    )
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const mode = await read($, modeAtom)
    if (mode === 'off') return next(e)
    const { Box, Text } = $.ui.resolve(e) as any
    const xs = await read($, pulseAtom)
    const slowLabel = slowest.ms ? slowest.label : ''
    const n = (await read($, cards)).filter(c => (c.kind === 'beat' && !c.suppressed || c.kind === 'decision') && !c.id.startsWith('ex')).length
    const asks = (await read($, asksAtom)).length
    // one Text, cut at the edge: separate Texts in a row wrap one by one on a narrow terminal and misdraw
    return (
      <Text wrap="truncate-end">
        <Text color="blue" bold>◉ lens </Text>
        <Text dimColor>{mode} ┊ </Text>
        {asks ? <Text><Text color="yellow" bold>★ {asks} need{asks === 1 ? 's' : ''} you</Text><Text dimColor> · /needs shows it ┊ </Text></Text> : null}
        <Text dimColor>{n} cards · /lens list ┊ </Text>
        {steps.n ? <Text><Text dimColor>{steps.n} steps</Text>{steps.failed ? <Text color="red">, {steps.failed} failed</Text> : null}<Text dimColor> ┊ slowest: {clip(slowLabel || 'step', 28)} {dur(slowest.ms)}</Text></Text> : null}
      </Text>
    )
  })

  on('ui.render', { component: 'Placed' }, async ($, e, next) => {
    if ((e.props as any).plugin !== $.plugin.name) return next(e)
    // a placed id is a card id, or "<card id>_full_<n>" for the full card that /lens more prints
    const [id = '', n] = String((e.props as any).id).split('_full_')
    const suffix = n === undefined ? '' : 'full'
    const list = await read($, cards)
    const card = list.find(c => c.id === id)
    const { Box, Text, Code, Button, Markdown } = $.ui.resolve(e) as any
    if (!card) return <Text dimColor wrap="truncate-end">lens: card {id} is not in this session's saved state ({list.length} cards saved)</Text>
    const cols = Math.max(40, Number((e as any).viewport?.columns) || 80)
    termCols = cols
    try {
      return drawCard($, card, { Box, Text, Code, Button, Markdown }, { cols, full: cardStyle === 'full' || suffix === 'full' })
    } catch (err) {
      return <Text color="red">lens could not draw card {id} ({card.kind}): {String((err as any)?.message ?? err)}</Text>
    }
  })
}

// The one-line form of each card: glyph and colour, the code, the fact. Shared by the compact cards and /lens list.
const EVIDENCE: Record<string, { g: string; c: string }> = { verified: { g: '●', c: 'green' }, inferred: { g: '◐', c: 'yellow' }, guess: { g: '○', c: 'magenta' } }
function laneLine(label: string, items: MapItem[]): string | null {
  const live = fresh(items)
  const open = live.filter(i => i.state !== 'done')
  if (!open.length) return null
  const now = open.find(i => i.state === 'active') ?? open.find(i => i.state === 'blocked') ?? open[0]!
  return `${label} ${live.length - open.length}/${live.length} ${MARK[now.state]} ${now.name}`
}
function summaryOf(card: Card): { g: string; c: string; text: string } | null {
  switch (card.kind) {
    case 'beat': { const e = card.evidence ? EVIDENCE[card.evidence.level]! : { g: '·', c: 'gray' }; return { ...e, text: clip(card.headline, 110) } }
    case 'decision': return { g: '★', c: card.cls === 'accountability' ? 'yellow' : card.cls === 'design' ? 'magenta' : 'green', text: `${card.cls === 'accountability' ? 'your call' : card.cls === 'design' ? 'design decision' : 'default'}: ${card.title}` }
    case 'intent': return { g: '◎', c: 'cyan', text: `unverified: ${oneLine(card.gaps)}` }
    case 'map': { const l = laneLine('mainline', card.map.mainline); return { g: '⌖', c: 'blue', text: `work map: ${l ?? 'nothing open'}` } }
    case 'time': {
      const total = card.rows.reduce((a, r) => a + r.ms, 0) || 1
      return { g: '◔', c: 'blue', text: `time ${dur(total)} over ${card.rows.reduce((a, r) => a + r.n, 0)} steps: ${card.rows.slice(0, 4).map(r => `${r.label} ${Math.round((r.ms / total) * 100)}%`).join(' · ')}` }
    }
    case 'tokens': {
      const total = card.rows.reduce((a, r) => a + r.w, 0) || 1
      const all = [...card.rows, ...(card.sub ? [card.sub] : [])]
      return { g: '◇', c: 'blue', text: `tokens: ${tokHead(card).join(' · ')} · weighted ${tok(all.reduce((a, r) => a + r.w, 0))} · top ${card.rows.slice(0, 2).map(r => `${r.label} ${Math.round((r.w / total) * 100)}%`).join(', ')}` }
    }
    default: return null
  }
}
// One line, cut to the terminal: "<glyph> [code] <fact> · /lens more <code>". The drill-down hint goes first
// when the line is short of room; the fact is never wrapped.
// The token headline: context re-read first when the card has it (cards made before it did not).
function tokHead(card: Extract<Card, { kind: 'tokens' }>): string[] {
  const h = [`work ${card.work}%`, `overhead ${card.overhead}%`, `other ${card.other ?? 0}%`]
  return card.reread === undefined ? h : [`context re-read ${card.reread}%`, ...h]
}
function oneLiner(Text: any, card: Card, cols: number, text: string, g: string, c: string, extra?: string) {
  const code = codeOf(card.id)
  const head = `${g} [${code}] `
  const tail = ` · /lens more ${code}${extra ?? ''}`
  const w = cols - 2
  const room = w - colsOf(head) - colsOf(tail)
  const fact = room >= 24 ? cut(text, room) : cut(text, w - colsOf(head))
  return (
    <Text wrap="truncate-end">
      <Text color={c} bold>{g}</Text>
      <Text dimColor> [{code}] </Text>
      <Text>{fact}</Text>
      {room >= 24 ? <Text dimColor>{tail}</Text> : null}
      {card.id.startsWith('ex') ? <Text color="yellow"> (example)</Text> : null}
    </Text>
  )
}

function drawCard($: any, card: Card, ui: any, o: { cols: number; full: boolean } = { cols: 80, full: true }) {
    const { Box, Text, Code, Button, Markdown } = ui
    const { cols, full } = o

    if (card.kind === 'note') return <Text dimColor italic wrap="truncate-end">{cut(card.text, cols - 2)}</Text>

    if (!full) {
      if (card.kind === 'map') {
        const m = card.map
        const lanes = [laneLine('mainline', m.mainline), laneLine('offshoots', m.offshoots), laneLine('sidequests', m.sidequests)].filter(Boolean) as string[]
        if (!lanes.length) return oneLiner(Text, card, cols, 'work map: nothing open', '⌖', 'blue')
        const pad = ' '.repeat(colsOf(`⌖ [${codeOf(card.id)}] `))
        return (
          <Box flexDirection="column">
            {oneLiner(Text, card, cols, `${lanes[0]}${m.eta && m.eta !== 'unknown' ? ` · ETA ${m.eta}` : ''}`, '⌖', 'blue')}
            {lanes.slice(1).map((l, i) => <Text key={`l${i}`} wrap="truncate-end" dimColor>{cut(pad + l, cols - 2)}</Text>)}
          </Box>
        )
      }
      if (card.kind === 'decision') {
        // rare and needs action: stays boxed and coloured, one line for the question, one per option
        const head = card.cls === 'accountability' ? { label: ' YOUR CALL ', bg: 'yellow', fg: 'black' } : card.cls === 'design' ? { label: ' DESIGN ', bg: 'magenta', fg: 'white' } : { label: ' DEFAULT ', bg: 'green', fg: 'black' }
        const w = cols - 6
        const code = codeOf(card.id)
        const TAGS: Record<string, string> = { shortcut: 'shortcut', durable: 'durable', 'risk-live': 'risk: live system', 'risk-deps': 'risk: dependent services' }
        const foot = `/lens more ${code} for detail · /lens doc ${code} for a page${card.askId ? ' · in /lens asks' : ''}${card.ifSilent ? ` · if silent: ${card.ifSilent}` : ''}`
        return (
          <Box flexDirection="column" borderStyle="round" borderColor={head.bg} paddingX={1}>
            <Text wrap="truncate-end"><Text dimColor>[{code}] </Text><Text backgroundColor={head.bg} color={head.fg} bold>{head.label}</Text><Text bold> {cut(card.title, Math.max(10, w - colsOf(`[${code}] ${head.label} `)))}</Text></Text>
            {card.options.map((op, i) => (
              <Text key={`o${i}`} wrap="truncate-end" color={op.recommended ? 'green' : undefined}>{cut(`${op.recommended ? '★' : ' '} ${op.name}${op.tags.length ? ` [${op.tags.map(t => TAGS[t]).join(', ')}]` : ''}${op.consequence ? ` → ${op.consequence}` : ''}`, w)}</Text>
            ))}
            <Text wrap="truncate-end" dimColor>{cut(foot, w)}</Text>
          </Box>
        )
      }
      const sm = summaryOf(card)
      if (sm) return oneLiner(Text, card, cols, sm.text, sm.g, sm.c)
    }

    if (card.kind === 'step') {
      return (
        <Box flexDirection="column">
          <Text wrap="truncate-end">
            <Text color={card.ok ? 'green' : 'red'} bold>{card.ok ? '✓' : '✗'} </Text>
            <Text dimColor>{hhmmss(card.at)}  </Text>
            <Text bold>{card.tool}</Text>
            <Text> · {card.label}  </Text>
            <Text color={card.ms > 60_000 ? 'yellow' : undefined} dimColor={card.ms <= 60_000}>({dur(card.ms)})</Text>
          </Text>
          {card.detail ? <Text color="red" wrap="truncate-end">   {cut(card.detail, cols - 5)}</Text> : null}
        </Box>
      )
    }

    if (card.kind === 'decision') {
      const head =
        card.cls === 'accountability'
          ? { label: ' YOUR CALL ', sub: 'human accountability: the agent should not decide this', bg: 'yellow', fg: 'black', border: 'yellow' }
          : card.cls === 'design'
            ? { label: ' DESIGN DECISION ', sub: 'a choice that shapes what gets built', bg: 'magenta', fg: 'white', border: 'magenta' }
            : { label: ' DEFAULT ', sub: 'clear best practice: proceeding unless you object', bg: 'green', fg: 'black', border: 'green' }
      const TAG = {
        shortcut: { t: 'shortcut · not the best end state', c: 'yellow' },
        durable: { t: 'durable · costs more time', c: 'cyan' },
        'risk-live': { t: 'risk: live environment', c: 'red' },
        'risk-deps': { t: 'risk: dependent services', c: 'red' },
      } as const
      return (
        <Box flexDirection="column" borderStyle="round" borderColor={head.border} paddingX={1}>
          <Text>
            <Text dimColor>[{codeOf(card.id)}] </Text>
            <Text backgroundColor={head.bg} color={head.fg} bold>{head.label}</Text>
            <Text dimColor>  {head.sub}</Text>
            {card.id.startsWith('ex') ? <Text color="yellow" bold>  NOTIONAL · example</Text> : null}
          </Text>
          <Text bold>{card.title}</Text>
          {card.why ? <Text dimColor>{card.why}</Text> : null}
          {card.options.map((o, i) => (
            <Box key={`o${i}`} flexDirection="column">
              <Text>
                <Text color={o.recommended ? 'green' : undefined} bold={o.recommended}>{o.recommended ? '★ ' : '  '}{o.name}</Text>
                {o.recommended ? <Text color="green"> (recommended)</Text> : null}
                {o.tags.map(tg => <Text key={tg} color={TAG[tg].c}>  [{TAG[tg].t}{o.tagWhy?.[tg] ? `: ${o.tagWhy[tg]}` : ''}{tg.startsWith('risk') && o.tagFix?.[tg] ? ` · mitigation: ${o.tagFix[tg]}` : ''}]</Text>)}
              </Text>
              {o.consequence ? <Text dimColor>    → {o.consequence}</Text> : null}
              {o.tradeoffs?.length ? <Text color="blue">    ⇄ {o.tradeoffs.join('  ·  ')}</Text> : null}
            </Box>
          ))}
          {card.ifSilent ? (
            <Text>
              <Text bold>If you say nothing: </Text>
              <Text>{card.ifSilent}</Text>
            </Text>
          ) : null}
          <Box>
            <Button key={`doc-${card.id}`} plain dimColor onPress={() => decisionDoc($, card)}>[ explain in a page ]</Button>
            <Text dimColor>  {card.doc ? (card.doc.startsWith('/') ? `page: ${card.doc}` : card.doc) : `/lens doc ${codeOf(card.id)}`}</Text>
            {card.askId ? <Text color="yellow">   ● in the needs-you queue (/lens asks)</Text> : null}
          </Box>
        </Box>
      )
    }

    if (card.kind === 'overview') {
      const hosts = [...new Set(card.sessions.map(m => m.host))]
      return (
        <Box flexDirection="column" borderStyle="double" borderColor="blue" paddingX={1}>
          <Text><Text bold color="blue">◉ OVERVIEW · all work, all computers</Text><Text dimColor>  {hhmmss(card.at)} · {card.sessions.length} sessions on {hosts.length} computer{hosts.length === 1 ? '' : 's'} · </Text>{card.asks ? <Text color="yellow" bold>★ {card.asks} need you</Text> : <Text dimColor>nothing needs you</Text>}</Text>
          {card.bus?.length ? busLines(Text, card.bus, card.id, cols - 4) : null}
          {card.summary ? <Box flexDirection="column" marginY={1}><Markdown text={card.summary} /></Box> : null}
          {hosts.map(host => (
            <Box key={host} flexDirection="column">
              <Text bold>▌{host}</Text>
              {(() => {
                const all = card.sessions.filter(m => m.host === host)
                const shown = all.filter(m => Date.now() - m.lastActive < 2 * 3600_000)
                const folded = all.filter(m => Date.now() - m.lastActive >= 2 * 3600_000)
                const rows = shown.map((m, i) => {
                  const idle = Date.now() - m.lastActive
                  const isBasic = m.etaBasis === 'basic report (no work map yet)'
                  const now = m.mainline.find(x => x.state === 'active') ?? m.mainline.find(x => x.state === 'blocked') ?? m.mainline.find(x => x.state === 'todo')
                  const stopped = now?.name === 'stopped: usage limit'
                  return (
                    <Text key={`${host}${i}`}>
                      <Text>  {clip(m.session, 30).padEnd(32)}</Text>
                      {isBasic ? <Text dimColor>{'·'.repeat(12)}      </Text> : <Text><Text color="blue">{bar(m.mainline, 12)}</Text><Text dimColor> {m.mainline.filter(x => x.state === 'done').length}/{m.mainline.length}  </Text></Text>}
                      <Text color={stopped ? 'yellow' : idle < ACTIVE_MS ? 'green' : 'gray'}>{(stopped ? '⏸ stopped ' : idle < ACTIVE_MS ? '● active  ' : `○ idle ${dur(idle)}`).padEnd(16)}</Text>
                      {isBasic ? null : <Text dimColor>ETA {m.eta}  </Text>}
                      <Text dimColor={isBasic}>{stopped ? 'usage limit reached' : now ? `${isBasic ? '' : MARK[now.state] + ' '}${clip(now.name, 56)}` : '✓ done'}</Text>
                    </Text>
                  )
                })
                return (
                  <Box flexDirection="column">
                    {rows}
                    {folded.length ? <Text dimColor>  + {folded.length} idle over 2h: {clip(folded.map(m => m.session).join(', '), 110)}</Text> : null}
                  </Box>
                )
              })()}
            </Box>
          ))}
        </Box>
      )
    }

    if (card.kind === 'accounts') {
      return (
        <Box flexDirection="column" borderStyle="round" borderColor="cyan" paddingX={1}>
          <Text><Text bold color="cyan">◉ ACCOUNTS · every computer</Text><Text dimColor>  {hhmmss(card.at)} · usage from each computer's cache (refreshed at most every 10 min)</Text></Text>
          {accountsBlock(Box, Text, card.machines, card.id)}
        </Box>
      )
    }

    if (card.kind === 'art') {
      // The dotted frame marks the fun rotation; nothing else in lens draws one.
      type Row = { t: string; c?: string; b?: boolean; i?: boolean; d?: boolean }
      const rows: Row[] = []
      if (card.title) rows.push({ t: card.title, b: true, c: card.deck === 'card' ? 'blue' : 'yellow' })
      if (card.sub) rows.push({ t: card.sub, d: true })
      if (card.title || card.sub) rows.push({ t: '' })
      for (const l of card.art.split('\n')) rows.push({ t: l, c: 'cyan' })
      if (card.stats?.length) { rows.push({ t: '' }); for (const [k, v] of card.stats) rows.push({ t: `${k.padEnd(9)} ${'▰'.repeat(v)}${'▱'.repeat(10 - v)} ${v}`, c: 'magenta' }) }
      if (card.text?.length) { rows.push({ t: '' }); for (const l of card.text) rows.push({ t: l }) }
      for (const l of card.foot ?? []) rows.push({ t: l, d: true, i: true })
      const len = (x: string) => [...x].length
      const inner = Math.min(62, Math.max(20, ...rows.map(r => len(r.t))))
      const edge = '·' + '┈'.repeat(inner + 2) + '·'
      return (
        <Box flexDirection="column" paddingLeft={1}>
          <Text dimColor>{edge}</Text>
          {rows.map((r, i) => (
            <Text key={`r${i}`}><Text dimColor>┊ </Text><Text color={r.c} bold={r.b} italic={r.i} dimColor={r.d}>{r.t + ' '.repeat(Math.max(0, inner - len(r.t)))}</Text><Text dimColor> ┊</Text></Text>
          ))}
          <Text dimColor>{edge}</Text>
          <Text dimColor italic>  {card.caption}{card.id.startsWith('ex') ? ' · NOTIONAL example' : ''}</Text>
        </Box>
      )
    }

    if (card.kind === 'time') {
      // Every line stays well inside an 80-column terminal and carries no emoji: a line that fills the
      // terminal, or a glyph the terminal draws two columns wide, wraps there but not in the layout, and
      // the next redraw then prints rows twice.
      const total = card.rows.reduce((a, r) => a + r.ms, 0) || 1
      const W = 28
      return (
        <Box flexDirection="column" borderStyle="round" borderColor="gray" paddingX={1}>
          <Text><Text bold>WHERE THE TIME WENT</Text>{card.id.startsWith('ex') ? <Text color="yellow">  NOTIONAL example</Text> : null}</Text>
          <Text dimColor>{hhmmss(card.at)} · {dur(total)} across {card.rows.reduce((a, r) => a + r.n, 0)} steps · ▤ data: measured step times</Text>
          {card.rows.map((r, i) => {
            const w = Math.max(1, Math.round((r.ms / total) * W))
            return (
              <Text key={`r${i}`}>
                <Text>{`${r.label} `.padEnd(19)}</Text>
                <Text color={['blue', 'cyan', 'green', 'magenta', 'yellow', 'white'][i % 6]}>{'█'.repeat(w)}</Text>
                <Text dimColor>{'·'.repeat(W - w)} {String(Math.round((r.ms / total) * 100)).padStart(3)}%  {dur(r.ms)} · {r.n}×</Text>
              </Text>
            )
          })}
        </Box>
      )
    }

    if (card.kind === 'tokens') {
      // Bars are shares of this session's own turns; its subagents' transcripts are one row, sized as a
      // multiple of the session's own weighted total so a large team does not flatten every other bar.
      const total = card.rows.reduce((a, r) => a + r.w, 0) || 1
      const W = 18
      const all = [...card.rows, ...(card.sub ? [card.sub] : [])]
      const sum = (k: 'read' | 'fresh' | 'out' | 'w') => all.reduce((a, r) => a + r[k], 0)
      const row = (r: TokenRow, i: number, color: string, multiple = false) => {
        const w = multiple ? Math.min(W, Math.max(1, Math.round(Math.log2(1 + r.w / total) * 3))) : Math.max(1, Math.round((r.w / total) * W))
        const share = multiple ? `${(r.w / total).toFixed(r.w / total >= 10 ? 0 : 1)}x`.padStart(4) : `${String(Math.round((r.w / total) * 100)).padStart(3)}%`
        return (
          <Text key={`r${i}`}>
            <Text>{r.label.padEnd(21)}</Text>
            <Text color={color}>{'█'.repeat(w)}</Text>
            <Text dimColor>{'·'.repeat(Math.max(0, W - w))} {share}  {tok(r.read).padStart(6)} {tok(r.fresh).padStart(6)} {tok(r.out).padStart(6)}</Text>
          </Text>
        )
      }
      return (
        <Box flexDirection="column" borderStyle="round" borderColor="gray" paddingX={1}>
          <Text><Text bold>WHERE THE TOKENS WENT</Text>{card.id.startsWith('ex') ? <Text color="yellow">  NOTIONAL example</Text> : null}</Text>
          <Text dimColor>{hhmmss(card.at)} · {all.reduce((a, r) => a + r.n, 0)} tool calls and replies</Text>
          <Text dimColor>▤ data: {card.source}</Text>
          <Text>{card.reread === undefined ? null : <Text bold color="magenta">context re-read {card.reread}%</Text>}{card.reread === undefined ? null : <Text> / </Text>}<Text bold color="green">work {card.work}%</Text><Text> / </Text><Text bold color="yellow">overhead {card.overhead}%</Text><Text> / </Text><Text bold color="blue">other {card.other ?? 0}%</Text></Text>
          {card.reread === undefined ? null : <Text dimColor>{'context re-read = cache read, the whole context again on every call;'}</Text>}
          {card.reread === undefined ? null : <Text dimColor>{'the classes share the rest. The rows below are whole shares.'}</Text>}
          <Text dimColor>{'work = edit, read, build-test; overhead = git-pr, ci-poll, wait,'}</Text>
          <Text dimColor>{'messaging, status, tooling; other = remote, shell-unclassified'}</Text>
          <Text dimColor>{'(never work). Each model call goes to its first tool call.'}</Text>
          <Text dimColor>{''.padEnd(21 + W + 5)}  re-read    new    out</Text>
          {card.rows.map((r, i) => row(r, i, WORK.includes(r.label) ? 'green' : OVERHEAD.includes(r.label) ? 'yellow' : 'blue'))}
          {card.sub ? <Text dimColor>{'subagents, sized as a multiple of this session\'s own weighted total:'}</Text> : null}
          {card.sub ? row(card.sub, card.rows.length, 'magenta', true) : null}
          <Text>{'total'.padEnd(21)}<Text dimColor>re-read {tok(sum('read'))} · new {tok(sum('fresh'))} · out {tok(sum('out'))} · weighted {tok(sum('w'))}</Text></Text>
          <Text dimColor>{'weighted = input + 1.25 x cache write + 0.1 x cache read + 5 x output:'}</Text>
          <Text dimColor>{'each kind of token priced against one fresh input token'}</Text>
        </Box>
      )
    }

    if (card.kind === 'map') {
      const m = card.map
      const row = (label: string, items: MapItem[], color: string) =>
        items.length ? (
          <Box flexDirection="column">
            <Text><Text color={color} bold>{label.padEnd(11)}</Text><Text color={color}>{bar(items)}</Text><Text dimColor> {items.filter(i => i.state === 'done').length}/{items.length}</Text></Text>
            <Text dimColor>{'           '}{items.map(i => `${MARK[i.state]} ${i.name}`).join('   ')}</Text>
          </Box>
        ) : null
      return (
        <Box flexDirection="column" borderStyle="round" borderColor="gray" paddingX={1}>
          <Text><Text bold>⌖ WORK MAP</Text><Text dimColor>  {hhmmss(card.at)} · this session · ▤ data: estimated from the transcript</Text>{card.id.startsWith('ex') ? <Text color="yellow"> · NOTIONAL example</Text> : null}</Text>
          {row('mainline', m.mainline, 'blue')}
          {m.offshoots.length ? <Text dimColor>  ├─ offshoots (related, cropped up)</Text> : null}
          {row('  offshoots', m.offshoots, 'cyan')}
          {m.sidequests.length ? <Text dimColor>  └─ sidequests (parallel, unrelated)</Text> : null}
          {row('  sidequests', m.sidequests, 'magenta')}
          <Text><Text bold>ETA </Text><Text>{m.eta}</Text><Text dimColor>  ({m.etaBasis})</Text></Text>
        </Box>
      )
    }

    if (card.kind === 'fleet') {
      return (
        <Box flexDirection="column" borderStyle="round" borderColor="gray" paddingX={1}>
          <Text bold>{card.inactive ? '⌖ INACTIVE, UNFINISHED' : '⌖ ALL ACTIVE SESSIONS'}<Text dimColor>  {hhmmss(card.at)} · {card.sessions.length} sessions</Text></Text>
          {card.sessions.length === 0 ? <Text dimColor>{card.inactive ? 'No inactive session has unfinished work.' : 'No session has published a map yet.'}</Text> : null}
          {card.sessions.map((m, i) => {
            const all = [...m.mainline, ...m.offshoots, ...m.sidequests]
            const now = m.mainline.find(x => x.state === 'active') ?? m.mainline.find(x => x.state === 'todo')
            return (
              <Text key={`s${i}`}>
                <Text bold>{clip(m.session, 34).padEnd(36)}</Text>
                <Text color="blue">{bar(m.mainline, 14)}</Text>
                <Text dimColor> {m.mainline.filter(x => x.state === 'done').length}/{m.mainline.length}</Text>
                <Text dimColor>  +{m.offshoots.length} off · {m.sidequests.length} side · </Text>
                <Text>{card.inactive ? `idle ${dur(Date.now() - m.lastActive)}` : `ETA ${m.eta}`}</Text>
                <Text dimColor>  {now ? `${MARK[now.state]} ${now.name}` : all.length ? '✓ done' : ''}</Text>
              </Text>
            )
          })}
        </Box>
      )
    }

    if (card.kind === 'diff') {
      return (
        <Box flexDirection="column">
          <Text wrap="truncate-end">
            <Text backgroundColor="blue" color="white" bold> {card.path.split('/').pop()} </Text>
            <Text color="green" bold>  +{card.added}</Text>
            <Text color="red" bold> −{card.removed}</Text>
            <Text dimColor>  {card.path}</Text>
          </Text>
          <Code source={card.diff} format="diff" path={card.path} wrap="truncate-end" />
        </Box>
      )
    }

    if (card.kind === 'intent') {
      return (
        <Box flexDirection="column" borderStyle="round" borderColor="cyan" paddingX={1}>
          <Text color="cyan" bold>◎ Intent check{card.id.startsWith('ex') ? '   NOTIONAL · example' : ''}</Text>
          <Text><Text bold>Goal: </Text>{card.intent}</Text>
          <Text><Text bold>How the work serves it: </Text>{card.realization}</Text>
          <Text><Text bold>Unverified or missing: </Text>{card.gaps}</Text>
        </Box>
      )
    }

    const badge = card.evidence
      ? card.evidence.level === 'verified'
        ? { mark: '● verified', color: 'green' }
        : card.evidence.level === 'inferred'
          ? { mark: '◐ inferred', color: 'yellow' }
          : { mark: '○ guess', color: 'magenta' }
      : null
    // Box holds the words (headline, insight, evidence, concept); code sits below it at full width.
    const KNOWN = new Set(['bash','sh','shell','python','py','rust','rs','go','ts','tsx','typescript','js','javascript','jsx','yaml','yml','json','diff','sql','toml','html','css','markdown','md','hcl','c','cpp','java','kotlin','ruby','swift'])
    const sn = card.snippet
    const lineMatch = sn?.ref.match(/^([^\s:]+\.[A-Za-z0-9]+):(\d+)/)
    const refPath = lineMatch?.[1]
    const refLine = lineMatch ? Number(lineMatch[2]) : undefined
    const lang = sn && KNOWN.has(sn.language.toLowerCase()) ? sn.language.toLowerCase() : undefined
    const isDiff = !!sn && (sn.language === 'diff' || /^@@ /m.test(sn.code))
    return (
      <Box flexDirection="column">
        <Box flexDirection="column" borderStyle="round" borderColor="blue" paddingX={1}>
          {card.id.startsWith('ex') ? <Text color="yellow" bold>NOTIONAL · example, not from this session</Text> : null}
          <Text><Text dimColor>[{codeOf(card.id)}] </Text><Text bold color="blue">▸ {card.headline}</Text></Text>
          {card.insight ? <Text>{card.insight}</Text> : null}
          {badge ? (
            <Text>
              <Text color={badge.color} bold>{badge.mark}</Text>
              <Text dimColor> — {card.evidence!.basis}</Text>
            </Text>
          ) : null}
          {card.concept ? (
            <Text>
              <Text color="cyan" bold>Concept: </Text>
              <Text>{card.concept}</Text>
            </Text>
          ) : null}
        </Box>
        {sn ? (
          <Box flexDirection="column" paddingLeft={2}>
            {sn.path ? (
              <Text>
                <Text backgroundColor="blue" color="white" bold> {sn.path.split('/').pop()} </Text>
                <Text dimColor>  {langOf(sn.path) || sn.language} · lines {sn.startLine}–{(sn.startLine ?? 1) + sn.code.split('\n').length - 1} · {sn.path}</Text>
              </Text>
            ) : sn.ref ? (
              <Text>
                <Text backgroundColor="gray" color="white" bold> {sn.ref} </Text>
              </Text>
            ) : null}
            <Code
              source={sn.code}
              language={isDiff ? undefined : (sn.path ? langOf(sn.path) || lang : lang)}
              path={sn.path ?? refPath}
              startLine={isDiff ? undefined : (sn.startLine ?? refLine)}
              format={isDiff ? 'diff' : 'source'}
              wrap="truncate-end"
            />
          </Box>
        ) : null}
        {card.more ? (
          <Box flexDirection="column" paddingLeft={2}>
            <Text color="cyan" bold>Deeper</Text>
            <Markdown text={card.more} />
          </Box>
        ) : (
          <Box paddingLeft={2}>
            <Button key={`more-${card.id}`} plain dimColor onPress={() => explainMore($, card.id)}>{`[ explain more ]  or /lens deeper ${codeOf(card.id)}`}</Button>
          </Box>
        )}
      </Box>
    )
}

