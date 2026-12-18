import { expect, test } from 'claude-code/testing'

// Decision cards carry only what the agent's reply says: the reply's question, the options it names, a star on
// the option its own recommendation sentence backs (none when it states none), and no card when it asks nothing.

const sleep = (ms: number) => new Promise(r => (globalThis as any).setTimeout(r, ms))

function engine(on: any, reply: string, decision: any) {
  const placed: string[] = []
  let open: (() => void) | null = null
  let narrations = 0
  on('turn.step', (async function* (_: any, e: any) {
    yield { kind: 'text', index: 0, text: reply }
    return { turnId: e.turnId, index: e.index, answer: 'x', toolUses: [] }
  }) as any)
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
  on('fs.read', (_: any, e: any) => (e.as === 'bytes' ? { value: { base64: '' } } : { value: '{}' }))
  on('tool.call', () => ({ result: { text: 'ok' } }))
  on('ui.place', (_: any, e: any) => { placed.push(String(e.id)); return { value: { isPlaced: true } } })
  on('ui.status', () => ({ value: undefined }))
  on('ui.notify', () => ({ value: undefined }))
  on('process.run', () => ({ value: { exitCode: 0, stdout: '', stderr: '' } }))
  on('model.complete', (_: any, e: any) => {
    if (!String(e.system).startsWith('You narrate')) return { value: { isAnswered: false, reason: 'test' } }
    narrations++
    return { value: { isAnswered: true, text: JSON.stringify({ headline: 'Hop 9 TLS key exchange choice put to the operator', insight: 'x', evidence: { level: 'inferred', basis: 'x' }, snippet: null, concept: null, decision }) } }
  })
  on('clock.every', (_: any, e: any) => {
    if (e.ms !== 4000) return { deny: 'test' }
    return new Promise(res => { open = () => res({ value: undefined }) })
  })
  const run = async ($: any) => {
    await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true } as any)
    const s: any = $.turn.step({ turnId: 't', index: 0, model: 'x' })
    for await (const _ of s) { /* drain */ }
    await $.tool.call({ tool: 'Bash', command: 'echo hi' } as any)
    for (let i = 0; i < 200 && !open; i++) await sleep(5)
    const o = open; open = null; o?.()
    for (let i = 0; i < 200 && narrations === 0; i++) await sleep(5)
    await sleep(50)
  }
  return { placed, run }
}

async function drawn($: any, id: string): Promise<string[]> {
  const ui = await $.ui.mount({ plugin: 'lens', component: 'Placed', surface: 'terminal', props: { id, plugin: 'lens' }, viewport: { columns: 200, rows: 40 } } as any)
  const texts = (await ui.findAll({ type: 'Text' })).map((t: any) => String(t.text))
  await ui.unmount()
  return texts
}
const starred = (texts: string[]) => texts.filter(t => t.startsWith('★'))

const D7_REPLY = `Hop 9 (app to Postgres) runs TLS from the FIPS module, so its key exchange is classical. Three ways to go:
stay on FIPS with classical TLS for hop 9; switch this hop to hybrid ML-KEM via OpenSSL 3.5+, outside the FIPS
boundary; or wait for a FIPS-validated OpenSSL with ML-KEM. My recommendation for hop 9: make the inner layer
post-quantum too, now, with a hybrid key, not wait for a stamped module. Keep Postgres TLS on FIPS classical, or
move hop 9 to hybrid ML-KEM outside FIPS?`

// What the narrator returned on the day: the star on the opposite of the stated recommendation, and an
// "if silent" default the reply never stated.
const D7_DECISION = {
  class: 'accountability',
  title: 'Keep Postgres TLS on FIPS classical, or move hop 9 to hybrid ML-KEM outside FIPS?',
  why: 'Whether the inner hop is post-quantum now or after a validated module ships.',
  options: [
    { name: 'Stay on FIPS, classical TLS for hop 9', reply_words: 'stay on FIPS with classical TLS for hop 9', consequence: 'FIPS boundary intact; hop 9 stays classical.', recommended: true },
    { name: 'Hybrid ML-KEM via OpenSSL 3.5+ on this hop', reply_words: 'switch this hop to hybrid ML-KEM via OpenSSL 3.5+', consequence: 'Post-quantum now; hop 9 outside FIPS.' },
    { name: 'Wait for a FIPS-validated OpenSSL with ML-KEM', reply_words: 'wait for a FIPS-validated OpenSSL with ML-KEM', consequence: 'Both, later.' },
  ],
  recommendation_quote: 'make the inner layer post-quantum too, now, with a hybrid key, not wait for a stamped module.',
  if_silent_quote: 'Stays on FIPS classical until you say otherwise.',
  if_silent: 'Stays on FIPS classical until you say otherwise.',
  asks_operator: true,
}

test('d7: the star goes to the option the reply recommends, not the one the narrator marked', async ($, on) => {
  const { placed, run } = engine(on, D7_REPLY, D7_DECISION)
  await run($)
  const id = placed.filter(p => p.startsWith('x')).pop()
  expect(id).toBeTruthy()
  const texts = await drawn($, id!)
  expect(texts.some(t => t.includes('YOUR CALL'))).toBe(true)
  expect(starred(texts).length).toBe(1)
  expect(starred(texts)[0]).toMatch(/^★ Hybrid ML-KEM via OpenSSL 3\.5\+ on this hop/)
  // the reply states no default, so the card states none
  expect(texts.some(t => /if silent/.test(t))).toBe(false)
})

test('a reply that offers options but recommends none gets no star, and invented options are dropped', async ($, on) => {
  const reply = 'Two ways to rotate the signing key: rotate it tonight in the maintenance window, or rotate it on Monday with the team on hand. Which do you want?'
  const { placed, run } = engine(on, reply, {
    class: 'accountability',
    title: 'Rotate the signing key tonight or on Monday?',
    why: 'x',
    options: [
      { name: 'Tonight, maintenance window', reply_words: 'rotate it tonight in the maintenance window', consequence: 'Done sooner.', recommended: true },
      { name: 'Monday, team on hand', reply_words: 'rotate it on Monday with the team on hand', consequence: 'Help nearby.' },
      { name: 'Hold until operator says ready', reply_words: 'hold until the operator says ready', consequence: 'Nothing moves.' },
    ],
    recommendation_quote: null,
    if_silent_quote: null,
    asks_operator: true,
  })
  await run($)
  const id = placed.filter(p => p.startsWith('x')).pop()
  expect(id).toBeTruthy()
  const texts = await drawn($, id!)
  expect(starred(texts).length).toBe(0)
  expect(texts.some(t => /Tonight, maintenance window/.test(t))).toBe(true)
  expect(texts.some(t => /Monday, team on hand/.test(t))).toBe(true)
  expect(texts.some(t => /Hold until operator says ready/.test(t))).toBe(false)
})

test('a yes/no ask stays yes/no: no options the reply never offered', async ($, on) => {
  const reply = 'The migration is staged on efdi-dev. Shall I run it now?'
  const { placed, run } = engine(on, reply, {
    class: 'accountability',
    title: 'Run the staged migration now?',
    why: 'x',
    options: [
      { name: 'Run now', reply_words: 'run it now', consequence: 'Migrates.' },
      { name: 'Hold until operator says ready', reply_words: 'hold until ready', consequence: 'Waits.', recommended: true },
    ],
    recommendation_quote: null,
    if_silent_quote: null,
    asks_operator: true,
  })
  await run($)
  const texts = await drawn($, placed.filter(p => p.startsWith('x')).pop()!)
  expect(starred(texts).length).toBe(0)
  expect(texts.some(t => /Hold until/.test(t))).toBe(false)
  expect(texts.filter(t => /^\s+(Yes|No)$/.test(t)).length).toBe(2)
})

test('a reply that asks nothing makes no decision card', async ($, on) => {
  const reply = 'Merged #1240 and deployed simple-bn to efdi-dev; /api/v1/sim-status answers for every feed.'
  const { placed, run } = engine(on, reply, { ...D7_DECISION, recommendation_quote: null })
  await run($)
  expect(placed.some(p => p.startsWith('b'))).toBe(true)
  expect(placed.some(p => p.startsWith('x'))).toBe(false)
})
