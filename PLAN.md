# Orchestrator: plan

> **Status: built.** See README.md for use. Differences from this plan: `team:` also forces the team in `auto` mode; `submit.ts` holds the prompt decision so it can be tested; no CTO-pass split in the estimate (one CTO row, two passes).

## Goal

One mod that reads every prompt and decides how much machinery it needs:

- **Heavy coding work** (build a feature, a service, a refactor across layers)
  is run by a team of role agents, each on the model that suits the role.
- **Everything else** passes through untouched, on the session's own model.
- Every team plan carries a **token estimate** before anything is spent.

## What a mod can and cannot do here

| Want | Possible? | How |
| --- | --- | --- |
| Pick a model per subagent | Yes | `$.agent.register({ model })` per role; the Agent tool's `model` parameter as fallback |
| Use a third-party model for a role | Yes, via a model router ([tools/model-router](https://github.com/shariquerahman-vc/claude-code/tree/main/tools/model-router)) | The role's model option is a router id (e.g. `glm-4.6`); the session must be started with `claude-models` |
| Switch the **main** session's model mid-session | **No** | The plugin API has no setter; `/model` stays the person's. The main thread acts as coordinator only |
| Classify a prompt before the model sees it | Yes | `prompt.submit` hook, attaching hidden `context` |
| Count real tokens after the run | Yes | `$.agent.list()` → each agent's `usage` |

## The team

| # | Role | Agent type | Model | Tools | Job |
|---|------|-----------|-------|-------|-----|
| 1 | Product Expert | `orchestrator:product-expert` | Opus | Read, Grep, Glob | Requirements, user stories, acceptance criteria, out-of-scope |
| 2 | Solutions Architect | `orchestrator:solutions-architect` | Sonnet | Read, Grep, Glob | Design, file layout, API/data contracts between front and back end |
| 3 | CTO (plan review) | `orchestrator:cto` | Opus | Read, Grep, Glob | Approve or amend the design: risk, security, scope, cost |
| 4a | Frontend Engineer | `orchestrator:frontend-engineer` | Sonnet / 3rd party | Read, Write, Edit, Bash, Grep, Glob | Builds the UI against the contracts |
| 4b | Backend Engineer | `orchestrator:backend-engineer` | Sonnet / 3rd party | Read, Write, Edit, Bash, Grep, Glob | Builds APIs, data, services against the contracts |
| 5 | QA Engineer | `orchestrator:qa-engineer` | Sonnet / 3rd party | Read, Write, Edit, Bash, Grep, Glob | Writes and runs tests, reports defects |
| 6 | Code Reviewer | `orchestrator:code-reviewer` | Sonnet / 3rd party | Read, Write, Edit, Bash, Grep, Glob | Reviews the diff as an outside reader, fixes real defects with minimal edits, suggests the rest |
| 7 | CTO (sign-off) | `orchestrator:cto` | Opus | Read, Grep, Glob | Final review of the diff, the QA report and the code review |

4a and 4b run in parallel. In `auto` mode the roles are selected per task
(`hooks/select.ts`, local, no model call): an engineer per side of the stack
the task touches (a task naming neither keeps both); Product Expert only for a
non-small feature, not a fix or refactor; Solutions Architect unless the task
is a small one-sided change or a non-large fix; CTO for a large or risky task;
QA unless the person asks for no tests; Code Reviewer unless the task is small
and not risky. No architect means no CTO design review. A `team:` prompt always
runs all seven.

## Flow

```
prompt ──► prompt.submit hook ──► classify + select roles (local, free, no model call)
                                    │
             not heavy coding ──────┼──► pass through unchanged
                                    │
             heavy coding ──────────┴──► attach hidden plan + estimate
                                          │
                                          ▼
                    main model (coordinator) spawns, phase by phase:
                    Product ─► Architect ─► CTO review ─► FE ∥ BE ─► QA ─► Code review ─► CTO sign-off
                                          │
                                          ▼
                    turn.complete: log actual tokens per agent vs. estimate
```

The coordinator gives each agent a self-contained brief: the goal plus what
the earlier phases decided, because subagents do not see the conversation.
If a third-party model errors, it retries that role with `model: "sonnet"`.

## Classifier (local heuristic, zero tokens)

A prompt is **heavy coding** when all of these hold:

- at least 8 words,
- a build verb (`implement`, `build`, `create`, `add`, `refactor`, `migrate`,
  `integrate`, `scaffold`, `fix`, ...),
- at least 2 distinct code nouns (`api`, `endpoint`, `component`, `database`,
  `schema`, `auth`, `page`, `service`, `test`, ...).

Questions like "explain how X works" have no build verb and pass through.
Slash commands, meta prompts and prompts from other plugins always pass through.

**Size** (drives the estimate), scored from: prompt length (30+ / 80+ words),
large-scope words (`from scratch`, `end-to-end`, `full stack`, `platform`,
`oauth`, `payments`, `real-time`, `migrate`, ...), touching both front and back
end, and 5+ code nouns. Score 0–1 small, 2–3 medium, 4+ large.

## Token estimate

Per role, a base for a **medium** task, scaled by size (small ×0.5, medium ×1,
large ×2.5). Input is cumulative across an agent's tool loop, since each step
re-sends its context, and much of it is cache reads.

| Role | Model | Input | Output |
|------|-------|------:|-------:|
| Product Expert | Opus | 10k | 3k |
| Solutions Architect | Sonnet | 25k | 5k |
| CTO (2 passes) | Opus | 30k | 4k |
| Frontend Engineer | Sonnet / 3p | 60k | 12k |
| Backend Engineer | Sonnet / 3p | 60k | 12k |
| QA Engineer | Sonnet / 3p | 45k | 8k |
| Code Reviewer | Sonnet / 3p | 40k | 6k |
| Coordinator (main thread) | session's | 6k + 1.5k per agent | (in) |
| **Medium total** | | **~287k** | **~50k** |

The total is **~337k tokens** for a medium full-stack task with all seven roles,
shown as a range of 0.6× to 1.8× (**~202k–606k**), because agent loops vary
widely. Small is ~177k, large ~817k. The prompt's own length is added to every
agent's input. The CTO's row covers its two passes: with no architect there is no
design to review, so it counts once (halved).

Where it shows:

- a toast when the team is triggered: `Orchestrator: 7 agents · ~337k tokens (202k–606k)`
- the full table, which the coordinator prints once before the first agent
- `/orchestrate <task>`: the same table as a **dry run**, spending nothing
- after the run: one transcript line with the **actual** tokens per agent
  (from `$.agent.list()` usage), so the estimates can be recalibrated

## Options (`userConfig`)

| Option | Default | Meaning |
|--------|---------|---------|
| `mode` | `auto` | `auto`: heavy coding prompts get the agents the task needs. `manual`: only prompts starting with `team:` (all seven) |
| `productModel` | `opus` | Alias or model-router id |
| `architectModel` | `sonnet` | Alias or model-router id |
| `ctoModel` | `opus` | Alias or model-router id (design review and sign-off) |
| `frontendModel` | `sonnet` | Alias or model-router id |
| `backendModel` | `sonnet` | Alias or model-router id |
| `qaModel` | `sonnet` | Alias or model-router id |
| `reviewerModel` | `sonnet` | Alias or model-router id: an outside model for the code review |

A malformed or unset model id falls back to the role's default (Opus for
Product Expert and CTO, Sonnet for the rest).

## Files

| File | Contents |
|------|----------|
| `.claude-plugin/plugin.json` | manifest + options *(written)* |
| `hooks/hooks.json` | names `register.ts` *(written)* |
| `hooks/limits.ts` | named constants *(written)* |
| `hooks/classify.ts` | `classify(text)` → `{ isHeavyCoding, areas, isSided, size }` |
| `hooks/select.ts` | `selectRoles(text, classification)` → the roles a task needs and the ones left out, with reasons; `fullTeam()` for `team:` |
| `hooks/roles.ts` | the seven role specs: prompt, tools, model, token base |
| `hooks/estimate.ts` | `estimate(roles, size, promptTokens)` → rows, total, range |
| `hooks/plan.ts` | the markdown table, toast line, the coordinator's hidden instructions, and the phases (`phasesOf`) both the plan and the team view read |
| `hooks/register.ts` | `session.start` (register agents and `/orchestrate`), `prompt.submit`, `command.run`, `agent.spawn`, `agent.report`, `turn.complete`, and the team view's `ui.render` and `ui.key`; the run's atoms and the helpers that take `$` sit here because a hook module's scan reads an atom only where it is declared |
| `hooks/team-state.ts` | the team view's run as pure reducers: spawn, report, snapshot, needs you, end, upcoming roles, phase states, status line |
| `hooks/pane-keys.ts` | `viewAfterKey`: j/k, arrows, Enter and Esc as a pure step of the pane's view |
| `hooks/sparkline.ts`, `hooks/format.ts` | the token sparkline, durations, cell-width column fitting and the ASCII stand-ins |
| `hooks/palette.ts` | role colours for dark and light terminals, theme keys for states, `NO_COLOR` and scheme detection |
| `hooks/mascot.ts` | Maestro: poses, baton frames, its state from the run, and its caption |
| `hooks/token-bar.ts` | the token bar, stacked by role and set against the estimate |
| `hooks/views/team-pane.tsx` | the pane: board, agent details, empty state |
| `types/index.d.ts` | the shape of the run and the pane's view, and the `orchestrator.run` and `orchestrator.view` state keys |
| `tests/*.test.ts(x)` | classify, select, estimate, plan, register, team state, pane keys, pane, sparkline, format (via `claude plugin test`) |
| `README.md` | setup, options, third-party models via model-router |

All pure logic (classify, estimate, plan) is immutable and unit-tested;
`register.ts` is tested through the engine's test kit.

## Verification

1. `claude plugin validate .`
2. `tsc -p .` once the types are laid
3. `claude plugin test .`, target 80%+ coverage
4. Live: load with `claude --plugin-dir .`, run
   `/orchestrate build a login page with a JWT auth API`, and check the table

## Risks / open points

- **Cost**: a medium team run is roughly 340k tokens, two of the roles on
  Opus. `mode: manual` is the cheap setting.
- **False positives** in `auto`: a prompt like "fix the API test" may trigger
  the team. The thresholds are constants and easy to tune.
- **Third-party models** need the session launched with
  the model router's `claude-models` launcher. Otherwise those roles fail and the
  coordinator retries on Sonnet.
- The estimate is a heuristic; the post-run actuals line is there to tune it.
