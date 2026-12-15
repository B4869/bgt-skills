/** The notes row under the status line: the summary, and whether the notes were added. */
export type NotesLine = { text: string; isLoaded: boolean }

/**
 * The compaction cycle (D-094A): whether notes were added at the last context build, whether its
 * context line was sent, and the compaction window once computed.
 */
export type ContextCycle = { isLoaded: boolean; isSent: boolean; window?: number }

declare module 'claude-code' {
  interface PluginState {
    'notes-loader': { line: NotesLine | null; cycle: ContextCycle }
  }
}
