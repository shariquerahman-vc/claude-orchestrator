/** One team agent as the team view shows it. */
export type TeamAgent = {
  readonly id: string
  /** The role key: `backend-engineer`, not `orchestrator:backend-engineer`. */
  readonly role: string
  /** Index into the run's `phases`. */
  readonly phase: number
  readonly model: string
  /** An engine `AgentStatus`: `pending`, `running`, `completed`, `failed`, ... */
  readonly status: string
  /** The agent's latest progress line. */
  readonly label: string
  readonly startedAt: number
  readonly endedAt?: number
  /** The brief the coordinator gave it, cut to `BRIEF_MAX_CHARS`. */
  readonly brief: string
  /** Its final report, cut to `REPORT_MAX_CHARS`, once it has reported. */
  readonly report?: string
  readonly tokens: number
  /** The tool it waits for the person to allow, while it waits. */
  readonly needs?: string
  /** Why it is paused (`status` is `paused`): the limit it hit and when that resets. */
  readonly pause?: string
  /** Cumulative token readings, oldest first. */
  readonly samples: readonly number[]
}

/** A phase of the run: its short name and the role keys it needs. */
export type TeamPhase = {
  readonly title: string
  readonly roles: readonly string[]
}

/** The token estimate a run is set against. */
export type TeamEstimate = {
  readonly total: number
  readonly low: number
  readonly high: number
}

/** One team run, from the prompt that started it to the last agent's end. */
export type TeamRun = {
  readonly startedAt: number
  readonly endedAt?: number
  readonly phases: readonly TeamPhase[]
  readonly estimate: TeamEstimate
  readonly agents: readonly TeamAgent[]
}

/** What the pane shows: the board, or one agent's brief and report. */
export type PaneView = {
  readonly mode: 'board' | 'detail'
  readonly selectedId?: string
}

/** The model picker's last word: what a pick, an add or a remove came to. */
export type ModelNotice = {
  readonly text: string
  readonly isError: boolean
}

declare module 'claude-code' {
  interface PluginState {
    orchestrator: {
      run: Shaped<TeamRun | null>
      view: Shaped<PaneView>
      /** Whether the team view pane is open, for the band that reopens it. */
      isPaneOpen: boolean
      /** The model picker's last notice; null when the picker has said nothing since it opened. */
      modelNotice: Shaped<ModelNotice | null>
    }
  }
}
