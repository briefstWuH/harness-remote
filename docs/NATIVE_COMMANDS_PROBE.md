# Native command probe

Wire data from `bridge/scripts/native-commands-probe.mjs` (ACP `initialize` + `session/new`, no prompts sent).
Measured 2026-12-10. Re-run after every adapter upgrade:

```
cd bridge
node scripts/native-commands-probe.mjs --provider <codex|claude|antigravity> [--real-home]
```

Without `--real-home` the adapter runs with an isolated HOME and cannot use cached logins
(Codex and Antigravity then fail with `Authentication required`).

| Adapter | Version | Advertised through `available_commands_update` |
|---|---|---|
| Codex (`codex-acp`) | 2.13.0 | `/goal [<objective>\|clear\|pause\|resume]`, `/compact`, `/plan`, `/review`, `/review-branch`, `/review-commit`, `/mcp`, `/skills`, `/status`, `/rename`, `/logout`, plus plugin/skill entries (`$name`) |
| Antigravity (`agy acp`) | 1.5.28 | `/goal`, `/compact`, `/plan`, `/swarm`, `/boost`, `/teamwork`, `/schedule`, `/browser`, `/grill-me`, `/learn`, `/run-workflow`, `/antigravity-guide`, `/agy-customizations` |
| Claude Code (`claude-agent-acp`) | 0.84.0 | `/goal`, `/compact`, `/autocompact`, `/agents`, `/list-agents`, `/team-onboarding`, `/mcp`, `/model`, `/effort`, `/fast`, `/context`, `/init`, `/rename`, plus installed skills |

## Other findings

- Claude Code: session mode `plan` exists; `sessionCapabilities.subagents` is advertised.
- Antigravity: session mode `plan` exists; `_meta.antigravity` has `tier`, `autoReview`, `systemPrompt`.
  `agy acp` does not implement `session/delete`.
- Codex: config options include `collaboration_mode`; no `subagents` session capability is advertised.
- Codex mode ids: `read-only`, `workspace-write`, `agent`, `agent-full-access`.

## Consequence

All requested commands except Codex native subagents and Claude Agent Teams are already advertised by the
adapters themselves, so they reach the command picker without any simulation. Remaining work is in how the
gateway and UI treat them (catalog refresh, argument hints, plan mode mapping, subagent visibility).

## Execution check (2026-12-10)

Slash text sent through `session/prompt` in throw-away sessions, permission requests auto-rejected:

| Adapter | Command | Result |
|---|---|---|
| Codex | `/status` | Answered by the adapter itself (model, sandbox, account, limits); no tool call, no model turn |
| Codex | `/goal` (no args) | Adapter-level usage error `requires [<objective>\|clear\|pause\|resume]`, no model turn |
| Claude Code | `/context` | Answered by the adapter (context usage table); no tool call |
| Antigravity | `/goal` (no args) | Handled by `agy`, but through a model turn (`agent_thought_chunk`, `usage_update`); reply ended with a `<!-- GOAL_CANCELLED -->` marker |

So the gateway's existing `POST /session/:id/command` (slash text as prompt) is the native path for all three:
the adapters recognise the command themselves. Antigravity commands may consume model usage, Codex and Claude
informational commands do not. `agy acp` has no `session/delete`, so probe sessions stay in its history.

## Which commands the app shows

`GET /command` lists everything the adapter advertises except names starting with `__` (adapter internals) and the
profile's `hiddenCommands` (`bridge/src/harness-profiles.js`). Hidden commands still work if typed by hand; they are
only left out of the picker because they do not make sense in a remote chat. The menu lists every remaining command
(it scrolls) and shows the adapter's argument hint.

| Adapter | Hidden | Why |
|---|---|---|
| Codex | `plan`, `rename`, `logout` | Plan is a mode the app switches natively; the app renames Sessions itself; logout would sign the machine out for every client |
| Claude Code | `agents`, `rename`, `color`, `focus`, `heapdump` | `/agents` prints "wizard has been removed"; app renames Sessions; `color`/`focus` are terminal appearance; `heapdump` writes a heap snapshot on the host |
| Antigravity | `plan` | Plan is an `agy` session mode the app switches natively (`/session/:id/mode`) |

Checked by running them in throw-away sessions (permission requests rejected): Claude `/usage`, `/output-style`,
`/effort`, `/model`, `/list-agents`, `/mcp` answer from the adapter; `/config` needs `key=value`; `/doctor` runs a
model turn with terminal tools and asks for permission. Codex `/status`, `/skills`, `/mcp` answer from the adapter.
Commands that act on the workspace or call a model (`/init`, `/review*`, `/swarm`, `/boost`, ...) were not executed.

## Antigravity: what is not an ACP command

`/usage` is a TUI command of `agy` and is not advertised over ACP, so it reaches the model as plain text. The native
equivalents are CLI subcommands, not slash commands: `agy usage [--json]` (account quota), `agy models`,
`agy conversations list|clean|compact`. They are not wired into the gateway: showing their output in a Session
would need a synthetic message that disappears when the Session is reloaded from `agy`. `agy` also asks follow-up
questions through its own `ask_question` tool, which the app shows as "No result"; answering by sending a normal
message works (the answer is read by the open question).
