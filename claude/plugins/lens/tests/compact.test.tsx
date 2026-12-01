import { expect, test } from 'claude-code/testing'

// Compact cards: one line each, cut to the terminal, not printed when the reply already said it.

const cols = (s: string) => [...s].reduce((a, ch) => a + (/\p{Extended_Pictographic}/u.test(ch) ? 2 : 1), 0)
const HEADLINE = 'register.tsx draws every narrated card inside a rounded border box, so a burst of tool output redraws it as broken frames'
const DAY = 24 * 3600_000
const sleep = (ms: number) => new Promise(r => (globalThis as any).setTimeout(r, ms))

// Engine stand-ins. The narrator's 4-second clock waits on a gate the test opens; other clocks stop at once.
function engine(on: any, opts: { headline?: string; map?: any; savedMap?: any; bus?: any[] } = {}) {
  const placed: string[] = []
  let open: (() => void) | null = null
  let narrations = 0
  on('command.register', () => ({ value: {} }))
  on('store.get', () => ({ value: undefined }))
  on('store.set', () => ({ value: undefined }))
  on('session.id', () => ({ value: 'sid' }))
  on('session.cwd', () => ({ value: '/' }))
  on('session.info', () => ({ value: { configRoot: '/c' } }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('fs.write', () => ({ value: undefined }))
  on('fs.list', () => ({ value: [] }))
  on('fs.stat', () => ({ value: { kind: 'file', size: 0, mtimeMs: 0 } }))
  on('fs.read', (_: any, e: any) => {
    if (String(e.path).endsWith('/maps/sid.json') && opts.savedMap) return { value: JSON.stringify(opts.savedMap) }
    if (e.as === 'bytes') return { value: { base64: '' } }
    return { value: '{}' }
  })
  on('tool.call', () => ({ result: { text: 'ok' } }))
  on('ui.place', (_: any, e: any) => { placed.push(String(e.id)); return { value: { isPlaced: true } } })
  on('ui.status', () => ({ value: undefined }))
  on('process.run', (_: any, e: any) => ({ value: { exitCode: 0, stdout: e.argv?.[0] === 'claude-accounts' && e.argv?.[1] === 'bus' ? JSON.stringify(opts.bus ?? []) : '', stderr: '' } }))
  on('ui.open', () => ({ value: undefined }))
  on('model.complete', (_: any, e: any) => {
    const sys = String(e.system)
    if (sys.startsWith('You narrate')) {
      narrations++
      return { value: { isAnswered: true, text: JSON.stringify({ headline: opts.headline ?? HEADLINE, insight: 'x', evidence: { level: 'verified', basis: 'x' }, snippet: null, concept: null, decision: null }) } }
    }
    if (sys.startsWith('You keep a work map')) return { value: { isAnswered: true, text: JSON.stringify(opts.map ?? { mainline: [], offshoots: [], sidequests: [], eta: 'unknown' }) } }
    return { value: { isAnswered: false, reason: 'test' } }
  })
  on('clock.every', (_: any, e: any) => {
    if (e.ms !== 4000) return { deny: 'test' }
    return new Promise(res => { open = () => res({ value: undefined }) })
  })
  const tick = async () => {
    const before = narrations
    for (let i = 0; i < 200 && !open; i++) await sleep(5)
    const o = open; open = null; o?.()
    for (let i = 0; i < 200 && narrations === before; i++) await sleep(5)
    await sleep(50)
  }
  return { placed, tick }
}

async function drawn($: any, id: string, columns = 80): Promise<string[]> {
  const ui = await $.ui.mount({ plugin: 'lens', component: 'Placed', surface: 'terminal', props: { id, plugin: 'lens' }, viewport: { columns, rows: 40 } } as any)
  const texts = (await ui.findAll({ type: 'Text' })).map((t: any) => String(t.text))
  await ui.unmount()
  return texts
}
const start = ($: any) => $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true } as any)

test('a narrated card is one line that fits 80 and 140 columns, with its drill-down', async ($, on) => {
  const { placed, tick } = engine(on)
  await start($)
  await $.tool.call({ tool: 'Bash', command: 'echo hi' } as any)
  await tick()
  const id = placed.filter(p => p.startsWith('b')).pop()!
  expect(id).toBeTruthy()
  for (const w of [80, 140]) {
    const texts = await drawn($, id, w)
    const line = texts[0]!
    expect(line).toMatch(/^● \[[0-9a-z]{2}\] register\.tsx draws/)
    expect(line).toMatch(/ · \/lens more [0-9a-z]{2}$/)
    for (const t of texts) expect(cols(t)).toBeLessThanOrEqual(w - 2)
    expect(texts.some(t => /Concept|verified —/.test(t))).toBe(false)
  }
  // the full card is behind /lens more
  await $.command.run({ command: 'lens', args: 'more' } as any)
  const full = await drawn($, placed[placed.length - 1]!, 140)
  expect(placed[placed.length - 1]!.includes('_full_')).toBe(true)
  expect(full.some(t => /verified/.test(t))).toBe(true)
})

test('a card whose point is already in the reply is not printed, and /lens list counts it', async ($, on) => {
  on('turn.step', (async function* (_: any, e: any) {
    yield { kind: 'text', index: 0, text: 'All 14 of 14 tests in tests/cards.test.tsx pass after the width fix.' }
    return { turnId: e.turnId, index: e.index, answer: 'x', toolUses: [] }
  }) as any)
  const { placed, tick } = engine(on, { headline: 'Tests pass: 14 of 14 in tests/cards.test.tsx after the width fix' })
  await start($)
  const s: any = ($ as any).turn.step({ turnId: 't', index: 0, model: 'x' })
  for await (const _ of s) { /* drain */ }
  await $.tool.call({ tool: 'Bash', command: 'npm test' } as any)
  await tick()
  expect(placed.filter(p => p.startsWith('b')).length).toBe(0)
  const r: any = await $.command.run({ command: 'lens', args: 'list' } as any)
  expect(String(r.text)).toMatch(/\] ● \(in reply\) Tests pass/)
  expect(String(r.text)).toMatch(/1 card not printed: "\(in reply\)" marks/)
})

test('the work map drops finished items and items untouched for a day; one line per lane', async ($, on) => {
  const old = Date.now() - 2 * DAY
  const item = (name: string, state: string, touched = old) => ({ name, state, touched })
  const savedMap = { sessionId: 'sid', session: 's', machine: 'm', updatedAt: old, lastActive: old, eta: 'unknown', etaBasis: '',
    mainline: [item('Locate slow render path', 'active'), item('Write the parser', 'done')], offshoots: [], sidequests: [] }
  const map = { mainline: [{ name: 'Locate slow render path', state: 'active' }, { name: 'Write the parser', state: 'done' }, { name: 'Cut lines to width', state: 'active' }, { name: 'Add list command', state: 'todo' }],
    offshoots: [{ name: 'Fix the README', state: 'todo' }], sidequests: [{ name: 'Old chore', state: 'done' }], eta: '~20 min' }
  const { placed } = engine(on, { map, savedMap })
  await start($)
  await $.command.run({ command: 'lens', args: 'map' } as any)
  const texts = await drawn($, placed.filter(p => p.startsWith('m')).pop()!, 80)
  const all = texts.join('\n')
  expect(all).not.toMatch(/Locate slow render path/)
  expect(all).not.toMatch(/Write the parser|Old chore/)
  expect(all).toMatch(/mainline 0\/2 ● Cut lines to width · ETA ~20 min/)
  expect(all).toMatch(/offshoots 0\/1 ○ Fix the README/)
  expect(all).not.toMatch(/sidequests/)
  for (const t of texts) expect(cols(t)).toBeLessThanOrEqual(78)
})

test('/lens list shows cards oldest first, one line each with its code', async ($, on) => {
  const map = { mainline: [{ name: 'Cut lines to width', state: 'active' }], offshoots: [], sidequests: [], eta: 'unknown' }
  const { placed } = engine(on, { map })
  await start($)
  await $.tool.call({ tool: 'Bash', command: 'echo hi' } as any)
  await $.command.run({ command: 'lens', args: 'map' } as any)
  await $.command.run({ command: 'lens', args: 'time' } as any)
  const r: any = await $.command.run({ command: 'lens', args: 'list' } as any)
  const lines = String(r.text).split('\n')
  expect(lines[0]).toMatch(/^Last 2 cards, oldest first/)
  expect(lines[1]).toMatch(/^\d\d:\d\d \[[0-9a-z]{2}\] ⌖ work map: mainline 0\/1 ● Cut lines to width$/)
  expect(lines[2]).toMatch(/^\d\d:\d\d \[[0-9a-z]{2}\] ◔ time /)
  // the time card itself is one line too
  const t = await drawn($, placed.filter(p => p.startsWith('t')).pop()!, 80)
  expect(t[0]).toMatch(/^◔ \[[0-9a-z]{2}\] time .* · \/lens more/)
})

test('a shell command is classed by its first real program (the foremAIn rule)', async ($, on) => {
  const { placed } = engine(on)
  await start($)
  const CASES: [string, string][] = [
    ['cd /x && timeout 900 cargo test', 'build-test'], ['FOO=1 BAR=2 npm run build', 'build-test'], ['export X=1; sudo nice make', 'build-test'],
    ['sed -n 1,20p f', 'read'], ['find . -name x', 'read'],
    ['sed -i s/a/b/ f', 'shell-unclassified'], ['find . -name x -delete', 'shell-unclassified'], ['echo hi', 'shell-unclassified'],
    ['gh pr checks 5 --watch', 'ci-poll'], ['gh run list', 'ci-poll'],
    ['gh pr create', 'git-pr'], ['git -C /w push', 'git-pr'],
    ['nohup ssh host uptime', 'remote'], ['curl -s x', 'remote'],
    ['abus post x', 'messaging'], ['sleep 5', 'wait'],
  ]
  for (const [command] of CASES) await $.tool.call({ tool: 'Bash', command } as any)
  await $.command.run({ command: 'lens', args: 'time' } as any)
  const ui = await $.ui.mount({ plugin: 'lens', component: 'Placed', surface: 'terminal', props: { id: `${placed.filter(p => p.startsWith('t')).pop()}_full_0`, plugin: 'lens' }, viewport: { columns: 100, rows: 40 } } as any)
  const texts = (await ui.findAll({ type: 'Text' })).map((t: any) => String(t.text))
  await ui.unmount()
  const got: Record<string, number> = {}
  for (const t of texts) { const m = t.match(/^([a-z-]+)\s+█.* (\d+)×$/); if (m) got[m[1]!] = Number(m[2]) }
  const want: Record<string, number> = {}
  for (const [, k] of CASES) want[k] = (want[k] ?? 0) + 1
  expect(got).toEqual(want)
})

test('the Overwatch tab shows one line per agent bus, coloured by how long it has been quiet', async ($, on) => {
  const bus = [
    { bus: 'one', peer: 'b', last: 0, quiet: 60, level: 'ok', line: 'bus one: last from b 1m' },
    { bus: 'two', peer: 'b', last: 0, quiet: 1200, level: 'warn', line: 'bus two: last from b 20m' },
    { bus: 'three', peer: 'b', last: 0, quiet: 7200, level: 'alert', line: 'bus three: last from b 2h' },
  ]
  engine(on, { bus })
  await start($)
  await $.command.run({ command: 'lens', args: 'overwatch' } as any)
  await sleep(50)
  const ui = await $.ui.mount({ plugin: 'lens', component: 'Pane', requestId: 'lens-asks', surface: 'terminal', props: {}, viewport: { columns: 80, rows: 30 } } as any)
  const texts = await ui.findAll({ type: 'Text' })
  const line = (re: RegExp) => texts.find((t: any) => re.test(String(t.text))) as any
  expect(line(/bus one: last from b 1m/)).toBeTruthy()
  expect(line(/bus two/).props.color).toBe('yellow')
  expect(line(/bus three/).props.color).toBe('red')
  await ui.unmount()
})
