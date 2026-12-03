import { expect, test } from 'claude-code/testing'

// Engine stand-ins: answers for the calls lens makes, plus a fake transcript file. Returns what the
// test reads back: the ids lens placed, and the byte offset of every transcript read.
function engine(on: any, file: { text: string } = { text: '' }, subs: Record<string, string> = {}) {
  const placed: string[] = []
  const reads: number[] = []
  const bytes = (path = '/p/s.jsonl') => new TextEncoder().encode(path === '/p/s.jsonl' ? file.text : subs[path] ?? '')
  on('command.register', () => ({ value: {} }))
  on('store.get', () => ({ value: undefined }))
  on('store.set', () => ({ value: undefined }))
  on('session.id', () => ({ value: 'sid' }))
  on('session.cwd', () => ({ value: '/' }))
  on('fs.write', () => ({ value: undefined }))
  on('model.complete', () => ({ value: { text: '' } }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.info', () => ({ value: { transcriptPath: '/p/s.jsonl' } }))
  on('tool.call', () => ({ result: {} }))
  on('ui.place', (_: any, e: any) => { placed.push(String(e.id)); return { value: { isPlaced: true } } })
  on('ui.status', () => ({ value: undefined }))
  on('clock.every', () => ({ value: undefined }))
  on('process.run', () => ({ value: { exitCode: 0, stdout: Object.keys(subs).join('\n'), stderr: '' } }))
  on('fs.stat', (_: any, e: any) => ({ value: { kind: 'file', size: bytes(e.path).length, mtimeMs: 0 } }))
  on('fs.read', (_: any, e: any) => {
    if (e.path === '/p/s.jsonl') reads.push(e.offset ?? 0)
    const b = bytes(e.path).subarray(e.offset ?? 0, (e.offset ?? 0) + (e.length ?? 1e9))
    let bin = ''
    for (const x of b) bin += String.fromCharCode(x)
    return { value: { base64: (globalThis as any).btoa(bin) } }
  })
  return { placed, reads }
}

// Columns a terminal gives a line: emoji and other wide glyphs take two.
const cols = (s: string) => [...s].reduce((a, ch) => a + (/\p{Extended_Pictographic}/u.test(ch) ? 2 : 1), 0)

async function drawn($: any, id: string, surface = 'terminal', full = true): Promise<string[]> {
  const ui = await $.ui.mount({ plugin: 'lens', component: 'Placed', surface, props: { id: full ? `${id}_full_0` : id, plugin: 'lens' }, viewport: { columns: 200, rows: 40 } } as any)
  const texts = (await ui.findAll({ type: 'Text' })).map((t: any) => String(t.text))
  await ui.unmount()
  return texts
}

const CALLS = [
  { tool: 'Bash', command: 'echo hi' },
  { tool: 'Bash', command: 'ssh host uptime' },
  { tool: 'Bash', command: 'git status' },
  { tool: 'WebFetch', url: 'https://example.com', prompt: 'x' },
  { tool: 'ToolSearch', query: 'x' },
  { tool: 'Bash', command: 'sleep 1' },
  { tool: 'Agent', description: 'x', prompt: 'x' },
  { tool: 'Edit', file_path: '/a.ts', old_string: 'a', new_string: 'b' },
  { tool: 'Read', file_path: '/a.ts' },
  { tool: 'Bash', command: 'npm test' },
  { tool: 'Bash', command: 'make build' },
  { tool: 'SendMessage', to: 'x', message: 'x' },
  { tool: 'TodoWrite', todos: [] },
  { tool: 'Bash', command: 'gh pr checks 1' },
]

test('the time card lists each kind of work once, on lines that fit 80 columns', async ($, on) => {
  const { placed } = engine(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  for (const c of CALLS) await $.tool.call(c as any)
  await $.command.run({ command: 'lens', args: 'time' } as any)
  const texts = await drawn($, placed.filter(p => p.startsWith('t')).pop()!)
  const labels = texts.map(t => t.match(/^([a-z-]+)\s+█/)?.[1]).filter(Boolean)
  // shell-unclassified, remote, git-pr, read, tooling, wait, messaging, edit, build-test, status, ci-poll
  expect(labels.length).toBe(11)
  expect(new Set(labels).size).toBe(labels.length)
  for (const t of texts) expect(cols(t)).toBeLessThanOrEqual(74)
})

const line = (o: any) => JSON.stringify(o) + '\n'
const msg = (id: string, usage: number[], content: any[], side = false) =>
  line({ type: 'assistant', isSidechain: side, message: { id, usage: { input_tokens: usage[0], cache_creation_input_tokens: usage[1], cache_read_input_tokens: usage[2], output_tokens: usage[3] }, content } })
const use = (id: string, name: string, input: any) => ({ type: 'tool_use', id, name, input })

test('the token card attributes each model call to its first tool call, and reads only new bytes', async ($, on) => {
  const file = { text: '' }
  // m1 is written as two lines (thinking, then the Edit); its usage counts once, the latest.
  file.text += msg('m1', [10, 0, 0, 1], [{ type: 'thinking', thinking: 'x' }])
  file.text += msg('m1', [10, 100, 1000, 20], [use('u1', 'Edit', { file_path: '/a' })])
  // m2 has two tool calls of different kinds: half each.
  file.text += msg('m2', [0, 0, 2000, 40], [use('u2', 'Bash', { command: 'git push' }), use('u3', 'Bash', { command: 'abus post x' })])
  file.text += msg('m3', [5, 0, 0, 10], [{ type: 'text', text: 'done' }])
  file.text += msg('s1', [0, 0, 0, 100], [{ type: 'text', text: 'sub' }], true)
  file.text += line({ type: 'user', message: { content: 'no usage here' } })
  // a subagent's own transcript: its lines are marked sidechain; weighted 0 + 5 x 20 = 100
  const { placed, reads } = engine(on, file, { '/p/s/subagents/agent-a.jsonl': msg('a1', [0, 0, 0, 20], [], true) })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'lens', args: 'tokens' } as any)
  const first = await drawn($, placed.filter(p => p.startsWith('k')).pop()!)
  // weighted: m1 = 10 + 125 + 100 + 100 = 335 (edit); m2 = 200 + 200 = 400, all to its first tool call, git push
  // (git-pr); m3 = 5 + 50 = 55 (status: no tool). Own turns = 790. Context re-read (0.1 x cache read) is its own
  // figure: 100 + 200 = 300 = 38%. The classes share the rest: work 335 - 100 = 235 = 30%, overhead
  // 400 - 200 + 55 = 255 = 32%, other 0%.
  expect(first.some(t => /^context re-read 38% \/ work 30% \/ overhead 32% \/ other 0%/.test(t))).toBe(true)
  // the class table keeps one row per class with its whole weighted share: edit 335 of 790 = 42%
  expect(first.some(t => /^edit\s+█+·*\s+42%/.test(t))).toBe(true)
  // the one-line card leads with the same split
  const compact = await drawn($, placed.filter(p => p.startsWith('k')).pop()!.replace(/_full_.*/, ''), 'terminal', false)
  expect(compact.join('').includes('tokens: context re-read 38% · work 30% · overhead 32% · other 0%')).toBe(true)
  // sidechain 500 + subagent file 100 = 600 against the session's own 790: 0.8x
  expect(first.some(t => /^subagent transcripts\s+█+·*\s+0\.8x/.test(t))).toBe(true)
  for (const t of first) expect(cols(t)).toBeLessThanOrEqual(74)

  const size = new TextEncoder().encode(file.text).length
  file.text += msg('m4', [0, 0, 0, 1000], [use('u4', 'Read', { file_path: '/b' })])
  await $.command.run({ command: 'lens', args: 'tokens' } as any)
  expect(reads[reads.length - 1]).toBe(size)
  const second = await drawn($, placed.filter(p => p.startsWith('k')).pop()!)
  // m4 = 5000 to read: re-read 300 of 5790 = 5%, work 5235 = 90%, overhead 255 = 4%.
  expect(second.some(t => /^context re-read 5% \/ work 90% \/ overhead 4% /.test(t))).toBe(true)
})
