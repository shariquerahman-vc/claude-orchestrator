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
- `/orchestrate models` opens the model picker: pick each role's model, and add
  a third-party model there;
- `/orchestrate <task>` shows the plan, the agents it needs and the token estimate for a task, free;
- start a prompt with `team:` to run every agent, or let `mode: auto` do it for a
  prompt that reads as heavy coding work.

Each role's model is picked in `/orchestrate models`, which is also where a
third-party model is added (see [Third-party models](#third-party-models)).
Options (`mode`, and each role's model) can also be set with `claude plugin
configure orchestrator`, or at install with `--config key=value`.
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
writes self-contained briefs, since agents do not see the conversation.

### Which agents run

A prompt the router picks up (`mode: auto`) gets only the agents it needs, chosen
by the same local check, with no model call:

| Role | Left out when |
| --- | --- |
| Product Expert | the task is a fix or a refactor (behaviour already specified; a rewrite "from scratch" is not one), or small |
| Solutions Architect | a fix that is not large and runs one engineer, or a small task that names at most one side of the stack; two engineers always get a design to agree on |
| CTO | the task is neither large nor risky (auth, passwords, tokens, sessions, uploads, payments, migrations, security, ...) |
| Frontend / Backend Engineer | the task does not touch that side; a task that names no side gets one engineer (Backend); one always remains |
| QA Engineer | you ask for no tests ("without tests", "skip the tests", "do not write tests"); "do not skip the tests" keeps it |
| Code Reviewer | the task is small and not risky |

With no architect there is no design for the CTO to review, so that phase goes
too. The plan tells the coordinator which agents to leave out and why, and
`/orchestrate <task>` shows the same list under **Left out** for a task the
router would run on its own, and the full team, with no list, for one it would
not. The toast at the start of a run names the agents left out too.

A fix or a refactor is read from how the prompt opens ("fix the ...", "refactor
..."), not from a word anywhere in it: "build a bug tracker" is a feature, and
"build X and refactor Y" too. "Fix the ... bug" in mid-prompt counts only when
the task adds no new work: a build verb that starts a clause ("fix the bug and
add an endpoint", "fix the layout, then build a module") makes it a feature,
while a verb inside the bug's description ("when users add an item") does not.
A negation is read as an instruction, not a description: "has no tests yet, add
them" and "make sure no tests break" keep QA; "without tests" or "no tests
needed" ends it. A prompt that names no side of the stack gets one engineer
(Backend); UI words such as toggle, navbar, sidebar, menu or theme count as
the frontend.

A prompt that starts with `team:` is the opposite: it **always runs all seven
agents**, whatever the task.

> **Third-party models get real tools.** The engineers, QA and the Code Reviewer
> have Bash, Write and Edit. Pointing one at a router model (`frontendModel`,
> `reviewerModel`, ...) sends your code, and anything in the diff or repo that
> is written to steer a model, to that provider with a shell. Permission
> prompts are the only guard; use models you trust.

> **The main session's model is yours.** A mod has no way to change it; use
> `/model`. The orchestrator chooses models for the agents it spawns.

## How a prompt is routed

A local check, with no model call, runs on each prompt you type. It is heavy
coding work when it has at least 8 words, a build verb as a whole word
(`implement`, `build`, `refactor`, `fix`, ... and their endings, so "address"
is not "add") and at least 2 distinct code nouns (`api`, `component`, `schema`,
...). A prompt that starts as a question or a request to explain ("how does...",
"why...", "can you explain..."), a trivial edit (fixing a typo, or opening with
rename or formatting), a document or
message to write (a report, summary or release notes, or anything for Notion,
Jira, Slack, ...; not "a report page" or "a Slack bot", which are things to
build), a short prompt, a slash command, and a prompt from another plugin or a
notification are left alone. `team:` with nothing after it does nothing.

A heavy prompt gets a hidden plan attached for the model, and a toast such as
`Orchestrator: 7 agents · ~337k tokens (202k–606k)` for the full team; a task that needs fewer agents shows fewer, and a smaller estimate.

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
agent and to resume the paused ones after the reset. The status line reads `Orchestrator · phase 4/7 · 2 running · 143k tok`
(the phase count is that of the run's own plan: 7 for a full team, fewer when
agents are left out) during the run and a summary after it, until your next
prompt.

`/orchestrate view` opens the pane again, for example after you closed it or
to see the last run. The pane keeps one run: a new team run replaces it.

A run ends when its last phase has finished (the CTO's sign-off in a full team),
or when you stop the turn and no agent is running (a paused one does not hold it, so a pause read wrongly can be let go). It also ends when the
coordinator stops twice with the final phase only part run and nothing working
(a role it left out); a new team prompt then starts a fresh run, and a role of
that plan that still turns up within half an hour (an earlier phase too) reopens the run. A paused agent counts as
working, so the run waits for it, unless a newer agent of the same role has
taken its place. The coordinator may work across several turns: between
phases the run stays open and Maestro waits for the next one.

## Token estimate

Each role has a base cost for a medium task (the CTO's covers its two passes,
so it is halved when there is no design to review), scaled by size (small x0.5,
medium x1, large x2.5), plus the prompt's own tokens in every role's input and
the coordinator's share. A medium full-stack task is about **340k tokens**,
shown with a range of 0.6x to 1.8x, because agent loops vary. After the run, one
transcript line gives the **actual** tokens per role to compare against.

## Use

- `/orchestrate`: the team and the model each role runs on.
- `/orchestrate <task>`: the plan and estimate for a task, a dry run that
  spends nothing, and whether the team would run for it.
- `/orchestrate view`: opens the team view.
- `/orchestrate models`: opens the model picker.
- `team: <task>`: runs every agent for one prompt, in either mode.

## Options

| Option | Default | Meaning |
| --- | --- | --- |
| `mode` | `auto` | `auto`: heavy coding prompts get the agents the task needs. `manual`: only `team:` prompts get the team (all seven). |
| `productModel` | `opus` | The Product Expert's model. |
| `architectModel` | `sonnet` | The Solutions Architect's model. |
| `ctoModel` | `opus` | The CTO's model, for both the design review and the sign-off. |
| `frontendModel` | `sonnet` | The Frontend Engineer's model: an alias or a model id. |
| `backendModel` | `sonnet` | The Backend Engineer's model. |
| `qaModel` | `sonnet` | The QA Engineer's model. |
| `reviewerModel` | `sonnet` | The Code Reviewer's model: pick a third-party model for a review from outside the models that built the change. |

Every role's model is configurable, most easily in `/orchestrate models`. An
unset or malformed id falls back to the role's default: Opus for the Product
Expert and CTO, Sonnet for the rest.

### Third-party models

A third-party model is added through the model picker, a pane in Claude Code:

1. Run `/orchestrate models`. The pane lists each role with a picker over its
   models, the third-party models added so far, and an **Add** field, which
   has the keyboard.
2. Type an id from the model router's config, for example `glm-5.4`, and press
   Enter. The picker refuses an id that is malformed, a Claude model (pick
   that from a role's list), already added, or past 20 models.
3. Pick the model for any role from its list. The role's option is set and its
   agent registered again on that model, from the next spawn on.

Added models are kept across sessions. **Remove** takes one out of the list,
unless a role still runs on it. Escape or **Close** closes the pane.

A third-party id typed into a role's option in `/config` (or set by another
plugin) is refused until it was added in the picker, with a note that names
`/orchestrate models`. A Claude model, or a third-party model already added,
goes through. An id set outside Claude Code (`--config`, or settings.json by
hand) is not checked, and a role set that way before the picker existed keeps
its model: the picker shows it in that role's list.

Start Claude Code with the router's `claude-models` launcher so a third-party
id is served; the picker says so while no router is in front. The router is a separate tool, not part of this plugin: see
[tools/model-router](https://github.com/shariquerahman-vc/claude-code/tree/main/tools/model-router).
One command sets it up for a provider (config, API key in the macOS Keychain,
the `/model` menu, and the launcher on your PATH):

    node tools/model-router/src/cli.ts setup glm     # or deepseek, kimi, minimax, custom

When a role is set to a third-party id but the session was not started through
the router (`ANTHROPIC_BASE_URL` is unset), `/orchestrate` and its dry run end
with a warning naming the models and roles, and a team run that uses one of
those roles logs it. Without the router, that role fails with a model error and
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
