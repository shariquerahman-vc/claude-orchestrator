# orchestrator

Picks the model for each part of a task. A prompt that reads as heavy coding
work is run by a team of role agents, each on the model that suits the role,
and every plan comes with a token estimate. A team view pane follows the run.

## Install

In Claude Code:

    claude plugin marketplace add shariquerahman-vc/claude-orchestrator
    claude plugin install orchestrator@orchestrator

Restart Claude Code, then:

- `/orchestrate` lists the team and the model each role runs on;
- `/orchestrate <task>` shows the plan and token estimate for a task, free;
- start a prompt with `team:` to run the team, or let `mode: auto` do it for a
  prompt that reads as heavy coding work.

Options (`mode` and each role's model) are set with
`claude plugin configure orchestrator`, or at install with `--config key=value`.
To update: `claude plugin update orchestrator@orchestrator`.

| Phase | Agent type | Model |
| --- | --- | --- |
| 1 | `orchestrator:product-expert` | Opus, or another model |
| 2 | `orchestrator:solutions-architect` | Sonnet |
| 3 | `orchestrator:cto` (reviews the design) | Opus |
| 4 | `orchestrator:frontend-engineer` + `orchestrator:backend-engineer`, in parallel | Sonnet, or a third-party model |
| 5 | `orchestrator:qa-engineer` | Sonnet, or a third-party model |
| 6 | `orchestrator:code-reviewer`: reviews the diff from outside the team and fixes the real defects it finds | Sonnet, or a third-party model |
| 7 | `orchestrator:cto` (signs off the work) | Opus |

The main session coordinates: it spawns each phase with the Agent tool and
writes self-contained briefs, since agents do not see the conversation. A task
that is clearly UI-only or API-only drops the engineer it does not need.

> **The main session's model is yours.** A mod has no way to change it; use
> `/model`. The orchestrator chooses models for the agents it spawns.

## How a prompt is routed

A local check, with no model call, runs on each prompt you type. It is heavy
coding work when it has at least 8 words, a build verb as a whole word
(`implement`, `build`, `refactor`, `fix`, ... and their endings, so "address"
is not "add") and at least 2 distinct code nouns (`api`, `component`, `schema`,
...). A prompt that starts as a question or a request to explain ("how does...",
"why...", "can you explain..."), a trivial edit (typo, rename, formatting), a
short prompt, a slash command, and a prompt from another plugin or a
notification are left alone. `team:` with nothing after it does nothing.

A heavy prompt gets a hidden plan attached for the model, and a toast such as
`Orchestrator: 7 agents · ~337k tokens (202k–606k)`.

## Team view

A team run opens a pane beside the chat (inline where the terminal is too
narrow to dock) and keeps the status line current, so several agents on one
task are easy to follow:

- **Maestro**, the team's conductor, in the header: conducting `(◕◡◕)╱`,
  needs you `(•◡•)?`, takes a bow `(^◡^)✦`, stopped `(×_×)!`, waiting `(-◡-)`,
  with a line on what it is doing; its one-line form leads the status line;
- the phase timeline: `✓` done, the active phase as a filled chip, `✗` failed,
  `○` pending;
- a token bar stacked by role and set against the estimate;
- one row per agent, in its role's colour: model, time, tokens, a sparkline
  and what it is doing now, then grey rows for the roles still to come;
- a filled **needs you** chip on an agent waiting for you to allow a tool,
  counted in the status line until the call runs;
- the details of one agent: the brief it was given and the report it handed
  back, and a button to open its transcript.

Each role has its own colour, bright on a dark terminal and deep on a light
one; states use the theme's own colours. The scheme comes from Claude Code's
`theme` setting, else `COLORFGBG`, else dark. `NO_COLOR` draws no colour, and a
locale that is not UTF-8 gets the ASCII Maestro `[o_o]/`.

Keys, while the pane has the keyboard: `j`/`k` or the arrows select an agent,
`Enter` opens its details, `v` opens its transcript, and `Esc` or `b` goes
back. On the board, `Esc` or the Close button (`x`) closes the pane. While a
run goes and its pane is closed, a row above the prompt shows Maestro, the
run's status and an **Open team view** button.

When the account hits a usage or rate limit, the agents it stops are shown as
**paused** (`‖`), with when the limit resets, not as failed. Maestro rests
`(-_-)z`, the run stays open, and the coordinator is told to start no other
agent and to resume the paused ones after the reset. The status line reads `Orchestrator · phase 4/6 · 2 running · 143k tok`
during the run and a summary after it, until your next prompt.

`/orchestrate view` opens the pane again, for example after you closed it or
to see the last run. The pane keeps one run: a new team run replaces it.

A run ends when its last phase, the CTO's sign-off, has finished, or when you
stop the turn before any agent starts. The coordinator may work across several
turns: between phases the run stays open and Maestro waits for the next one.

## Token estimate

Each role has a base cost for a medium task, scaled by size (small x0.5,
medium x1, large x2.5), plus the prompt's own tokens in every role's input and
the coordinator's share. A medium full-stack task is about **340k tokens**,
shown with a range of 0.6x to 1.8x, because agent loops vary. After the run, one
transcript line gives the **actual** tokens per role to compare against.

## Use

- `/orchestrate`: the team and the model each role runs on.
- `/orchestrate <task>`: the plan and estimate for a task, a dry run that
  spends nothing, and whether the team would run for it.
- `/orchestrate view`: opens the team view.
- `team: <task>`: forces the team for one prompt, in either mode.

## Options

| Option | Default | Meaning |
| --- | --- | --- |
| `mode` | `auto` | `auto`: heavy coding prompts get the team. `manual`: only `team:` prompts do. |
| `productModel` | `opus` | The Product Expert's model. |
| `architectModel` | `sonnet` | The Solutions Architect's model. |
| `ctoModel` | `opus` | The CTO's model, for both the design review and the sign-off. |
| `frontendModel` | `sonnet` | The Frontend Engineer's model: an alias or a model id. |
| `backendModel` | `sonnet` | The Backend Engineer's model. |
| `qaModel` | `sonnet` | The QA Engineer's model. |
| `reviewerModel` | `sonnet` | The Code Reviewer's model: set a third-party id for a review from outside the models that built the change. |

Every role's model is configurable. An unset or malformed id falls back to the
role's default: Opus for the Product Expert and CTO, Sonnet for the rest.

### Third-party models

Set any role's option to an id from the model router's config, for example
`glm-4.6`, and start Claude Code with its `claude-models` launcher so the id
is served. The router is a separate tool, not part of this plugin: see
[tools/model-router](https://github.com/shariquerahman-vc/claude-code/tree/main/tools/model-router). Without the router, that role fails with a model error and
the coordinator runs it again on Sonnet.

## Cost

A medium team run is roughly 340k tokens, with two roles on Opus. `manual`
mode keeps it for the tasks you pick.

## Development

    claude plugin validate .
    claude plugin test .
    node scripts/check-manifest.mjs
    claude --plugin-dir .

The tests run on Claude Code's own mod test harness (`claude-code/testing`),
which `claude plugin test` provides; there is no `package.json`. Type-check with
`tsc -p .` once Claude Code has loaded the plugin and written
`.claude-plugin/types`.

## License

MIT, see [LICENSE](LICENSE).
