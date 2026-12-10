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
