export type Evidence = { level: 'verified' | 'inferred' | 'guess'; basis: string }
export type Snippet = { language: string; code: string; ref: string; path?: string; startLine?: number; format?: 'source' | 'diff' }
export type Card =
  | { id: string; kind: 'beat'; at: number; headline: string; insight: string; evidence: Evidence | null; snippet: Snippet | null; concept: string | null; more?: string | null; suppressed?: boolean } // suppressed: the reply already said it, so it was not printed
  | { id: string; kind: 'intent'; at: number; intent: string; realization: string; gaps: string }
  | { id: string; kind: 'step'; at: number; ok: boolean; tool: string; label: string; ms: number; detail: string }
  | { id: string; kind: 'note'; at: number; text: string }
  | { id: string; kind: 'art'; at: number; art: string; caption: string; deck?: 'mind' | 'fresh' | 'goat' | 'card'; title?: string; sub?: string; stats?: [string, number][]; text?: string[]; foot?: string[] }
  | { id: string; kind: 'time'; at: number; rows: { label: string; ms: number; n: number }[] }
  | { id: string; kind: 'tokens'; at: number; source: string; rows: TokenRow[]; sub: TokenRow | null; reread?: number; work: number; overhead: number; other?: number }
  | { id: string; kind: 'map'; at: number; map: WorkMap }
  | { id: string; kind: 'fleet'; at: number; sessions: SessionMap[]; inactive: boolean }
  | { id: string; kind: 'overview'; at: number; sessions: (SessionMap & { host: string })[]; asks: number; summary: string; bus?: BusLine[] }
  | { id: string; kind: 'decision'; at: number; cls: 'design' | 'accountability' | 'default'; title: string; why: string; options: DecisionOption[]; ifSilent: string; askId?: string; doc?: string }
  | { id: string; kind: 'diff'; at: number; path: string; diff: string; added: number; removed: number }
  | { id: string; kind: 'accounts'; at: number; machines: AcctMachine[] }
// Tokens one category of work used. read = cache read (context re-read), fresh = input + cache write,
// out = output, w = weighted (input + 1.25 x cache write + 0.1 x cache read + 5 x output), n = model turns.
export type TokenRow = { label: string; read: number; fresh: number; out: number; w: number; n: number }
export type Spent = { calls: number; input: number; output: number }
export type DecisionTag = 'shortcut' | 'durable' | 'risk-live' | 'risk-deps'
export type DecisionOption = { name: string; consequence: string; tags: DecisionTag[]; tagWhy?: Partial<Record<DecisionTag, string>>; tagFix?: Partial<Record<DecisionTag, string>>; tradeoffs?: string[]; recommended: boolean }
export type Ask = {
  id: string; sessionId: string; session: string; machine: string; at: number
  cls: 'design' | 'accountability'; title: string; why: string; options: DecisionOption[]; ifSilent: string
  status: 'open' | 'answered' | 'dismissed'; answer?: string; answeredAt?: number; delivered?: boolean
}
export type AskView = { selected: string | null }
export type MapItem = { name: string; state: 'done' | 'active' | 'todo' | 'blocked'; touched?: number } // touched: when the item was added or last changed state
export type WorkMap = { mainline: MapItem[]; offshoots: MapItem[]; sidequests: MapItem[]; eta: string; etaBasis: string }
export type SessionMap = WorkMap & { sessionId: string; session: string; machine: string; updatedAt: number; lastActive: number }
export type Mode = 'guide' | 'watch' | 'both' | 'off'
export type FileRef = { path: string; tool: string; at: number }
export type KeyRange = { start: number; end: number; why: string }
export type FileView = { path: string | null; view: 'key' | 'full'; offset: number }

declare module 'claude-code' {
  interface PluginState {
    lens: { cards: Shaped<Card[]>; mode: Mode; files: Shaped<FileRef[]>; fileView: Shaped<FileView>; keyParts: Shaped<Record<string, KeyRange[]>>; fileText: Shaped<Record<string, string>>; spent: Shaped<Spent>; asks: Shaped<Ask[]>; askView: Shaped<AskView>; pulse: Shaped<number[]>; prompts: Shaped<{ first: string; latest: string }>; accounts: Shaped<AcctView>; bus: Shaped<{ at: number; buses: BusLine[] }> }
  }
}
// One computer's Claude accounts, as `claude-accounts --json` prints them (cache written by its collector).
export type AcctLimit = { label: string; short: string; pct: number; resetAt: number | null; resetText: string }
export type AcctUsage = { ok: boolean; limits?: AcctLimit[]; error?: string; stale?: boolean }
export type Acct = { name: string; email: string; usage: AcctUsage; usageAt?: number | null }
export type AcctMachine = { machine: string; host?: string; at: number; stale?: boolean; fetchError?: string; accounts: Acct[]; sessions?: { session: string; account: string }[] }
// One agent bus, from `claude-accounts bus --json`: level warn = quiet past 15 min or a warning, alert = past 1 h.
export type BusLine = { bus: string; peer: string | null; last: number | null; quiet: number | null; level: 'ok' | 'warn' | 'alert'; line: string }
export type AcctView = { at: number; machines: AcctMachine[]; missing: boolean }
