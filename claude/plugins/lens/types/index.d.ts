export type Evidence = { level: 'verified' | 'inferred' | 'guess'; basis: string }
export type Snippet = { language: string; code: string; ref: string }
export type Card =
  | { id: string; kind: 'beat'; at: number; headline: string; insight: string; evidence: Evidence | null; snippet: Snippet | null; concept: string | null }
  | { id: string; kind: 'intent'; at: number; intent: string; realization: string; gaps: string }
  | { id: string; kind: 'step'; at: number; ok: boolean; tool: string; label: string; ms: number; detail: string }
  | { id: string; kind: 'note'; at: number; text: string }
export type Mode = 'guide' | 'watch' | 'both' | 'off'
export type FileRef = { path: string; tool: string; at: number }
export type KeyRange = { start: number; end: number; why: string }
export type FileView = { path: string | null; view: 'key' | 'full'; offset: number }

declare module 'claude-code' {
  interface PluginState {
    lens: { cards: Shaped<Card[]>; mode: Mode; files: Shaped<FileRef[]>; fileView: Shaped<FileView>; keyParts: Shaped<Record<string, KeyRange[]>>; fileText: Shaped<Record<string, string>> }
  }
}
