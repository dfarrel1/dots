import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Card, Evidence, FileRef, FileView, KeyRange, Mode, Snippet, Spent } from '../types'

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
let seq = 0

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) + ' …' : s)
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()
const hhmmss = (ms: number) => new Date(ms).toTimeString().slice(0, 8)
const dur = (ms: number) => {
  const s = Math.round(ms / 1000)
  if (s < 60) return ms < 1000 ? `${ms}ms` : `${s}s`
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`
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

async function addCard($: any, card: Card) {
  await update($, cards, list => [...list, card].slice(-300))
  await $.ui.place({ id: card.id })
  cardsSinceReminder += 1
  // Remind only when BOTH enough cards and enough minutes have passed (whichever comes last).
  if (cardsSinceReminder >= REMIND_EVERY_CARDS && Date.now() - lastReminder >= REMIND_MIN_MS) {
    cardsSinceReminder = 0
    lastReminder = Date.now()
    const mode = await read($, modeAtom)
    const note: Card = {
      id: `n${++seq}`,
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
 "snippet": {"language": highlighter id (bash, python, rust, go, ts, yaml, json, diff, sql, text), "code": the 5-15 most important real lines copied verbatim from the events, "ref": "path:START-END" (absolute or repo-relative path and the 1-based line range the code came from) or "command output"} or null,
 "concept": one sentence teaching the domain concept this rests on, or null if nothing non-obvious}
Never invent code or output that is not in the events. Prefer the deciding lines over boilerplate.
Be terse: no restating the obvious, no hedging words, no meta commentary about the agent.`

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

function eventsDigest(evs: Ev[]): string {
  return evs
    .map(ev => {
      if (ev.kind === 'think') return `REASONING: ${clip(ev.text, 1500)}`
      if (ev.kind === 'say') return `AGENT SAID: ${clip(ev.text, 800)}`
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
      maxTokens: 700,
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
    const beatId = `b${++seq}`
    sources.set(beatId, eventsDigest(batch))
    if (sources.size > 80) sources.delete(sources.keys().next().value as string)
    await addCard($, {
      id: beatId,
      kind: 'beat',
      at: Date.now(),
      headline: clip(String(j.headline), 140),
      insight: clip(String(j.insight ?? ''), 260),
      evidence: ev,
      snippet: sn,
      concept: j.concept ? clip(String(j.concept), 300) : null,
    })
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
        await addCard($, {
          id: `i${++seq}`,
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
  const intro: Card = { id: `n${++seq}`, kind: 'note', at: Date.now(), text: `lens ${mode} mode is on. Example of what you will see:` }
  const show = EXAMPLE.filter(c =>
    mode === 'watch' ? c.kind === 'step' : mode === 'guide' ? c.kind !== 'step' : true,
  ).map(c => ({ ...c, id: `${c.id}-${++seq}`, at: Date.now() }))
  await update($, cards, list => [...list, intro, ...show].slice(-300))
  for (const c of [intro, ...show]) await $.ui.place({ id: c.id })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'lens',
      description: 'Watch this session: /lens guide | watch | both | off | files | example | persona <who is watching>',
    })
    const saved = (await $.store.get('mode')) as Mode | undefined
    if (saved) await update($, modeAtom, () => saved)
    // Background worker: narration and the running-step timer outlive any one dispatch.
    $.clock.every(4000, () => {
      void narrate($).then(() => flushTally($))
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
    if (text && !text.startsWith('/')) {
      if (!firstPrompt) firstPrompt = text
      latestPrompt = text
    }
    return next(e)
  }).catch(($, e, next) => next(e))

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
    if (verb === 'more') {
      const n = Math.max(1, Number(rest[0] || 1) | 0)
      const beats = (await read($, cards)).filter(c => c.kind === 'beat')
      const target = beats[beats.length - n]
      if (!target) return { text: 'No narrated card to expand yet.' }
      return { text: await explainMore($, target.id) }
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
        '/lens more [n]   expand the latest card (or the nth latest): mechanism, how to check it, a diagram\n' +
        '/lens cost   the narrator\'s token use in this session',
    }
  })

  on('turn.step', async function* ($, e, next) {
    const thinking: string[] = []
    const said: string[] = []
    const stream = next(e)
    while (true) {
      const r = await stream.next()
      if (r.done) {
        if (thinking.length) pending.push({ kind: 'think', text: thinking.join('') })
        if (said.length) pending.push({ kind: 'say', text: said.join('') })
        return r.value
      }
      const c = r.value as any
      if (c.kind === 'thinking' && typeof c.text === 'string') thinking.push(c.text)
      else if (c.kind === 'text' && typeof c.text === 'string') said.push(c.text)
      yield r.value
    }
  })

  on('tool.call', async ($, e, next) => {
    const tool = String((e as any).tool)
    const id = String((e as any).tool_use_id ?? `t${++seq}`)
    const label = labelFor(tool, e as any)
    const start = Date.now()
    running.set(id, { tool, label, start })
    let ran: any
    try {
      ran = await next(e)
      return ran
    } finally {
      running.delete(id)
      const ms = Date.now() - start
      const ok = !(ran && (ran.isError || ran.deny))
      const out = String(ran?.text ?? ran?.deny ?? (ran?.result !== undefined ? JSON.stringify(ran.result) : ''))
      pending.push({ kind: 'tool', tool, label, input: inputFor(tool, e as any), ok, ms, out: clip(out, 3000) })
      if (pending.length > 60) pending.splice(0, pending.length - 60)
      if (ok && tool === 'Edit' && (await read($, modeAtom)) !== 'off') {
        const d = await editDiff($, String((e as any).file_path), (e as any).old_string, (e as any).new_string)
        if (d) await addCard($, { id: `d${++seq}`, kind: 'diff', at: Date.now(), path: String((e as any).file_path), ...d })
      }
      const fp = (e as any).file_path ?? (e as any).notebook_path
      if (typeof fp === 'string' && ['Read', 'Write', 'Edit', 'NotebookEdit'].includes(tool)) {
        await update($, filesAtom, list => [{ path: fp, tool, at: Date.now() }, ...list.filter(f => f.path !== fp)].slice(0, 100))
      }
      const mode = await read($, modeAtom)
      if (mode === 'guide' && ms > 60_000 && !offeredWatch) {
        offeredWatch = true
        const note: Card = { id: `n${++seq}`, kind: 'note', at: Date.now(), text: `⏱ That step took ${dur(ms)}. /lens both adds a timed line for every step and a live timer for running ones.` }
        await update($, cards, list => [...list, note].slice(-300))
        await $.ui.place({ id: note.id })
      }
      if (mode === 'watch' || mode === 'both') {
        const firstErr = ok ? '' : clip(oneLine(out.split('\n').find(l => /error|fail|denied|refus|not found|exit/i.test(l)) || out), 160)
        await addCard($, { id: `s${++seq}`, kind: 'step', at: Date.now(), ok, tool, label, ms, detail: firstErr })
      }
    }
  }).catch(($, e, next) => next(e))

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

  on('ui.render', { component: 'Placed' }, async ($, e, next) => {
    if ((e.props as any).plugin !== $.plugin.name) return next(e)
    const id = String((e.props as any).id)
    const list = await read($, cards)
    const card = list.find(c => c.id === id)
    if (!card) return next(e)
    const { Box, Text, Code, Button, Markdown } = $.ui.resolve(e) as any

    if (card.kind === 'note') return <Text dimColor italic>{card.text}</Text>

    if (card.kind === 'step') {
      return (
        <Box flexDirection="column">
          <Text>
            <Text color={card.ok ? 'green' : 'red'} bold>{card.ok ? '✓' : '✗'} </Text>
            <Text dimColor>{hhmmss(card.at)}  </Text>
            <Text bold>{card.tool}</Text>
            <Text> · {card.label}  </Text>
            <Text color={card.ms > 60_000 ? 'yellow' : undefined} dimColor={card.ms <= 60_000}>({dur(card.ms)})</Text>
          </Text>
          {card.detail ? <Text color="red">   {card.detail}</Text> : null}
        </Box>
      )
    }

    if (card.kind === 'diff') {
      return (
        <Box flexDirection="column">
          <Text>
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
          <Text color="cyan" bold>◎ Intent check</Text>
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
          <Text bold color="blue">▸ {card.headline}</Text>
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
            <Button key={`more-${card.id}`} plain dimColor onPress={() => explainMore($, card.id)}>[ explain more ]  or /lens more</Button>
          </Box>
        )}
      </Box>
    )
  })
}
