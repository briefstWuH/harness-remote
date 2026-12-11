import assert from "node:assert/strict"
import test from "node:test"
import { harnessProfile } from "../src/harness-profiles.js"

// The app only loads the slash-command catalog when /v1/capabilities reports `commands: true`. These
// adapters advertise their native commands through ACP available_commands_update (measured in
// docs/NATIVE_COMMANDS_PROBE.md), so a false flag would leave the picker empty.
for (const id of ["codex", "claude", "antigravity"]) {
  test(`${id} exposes the command catalog to the app`, () => {
    assert.equal(harnessProfile(id).capabilities.commands, true)
  })
}

test("profiles hide only commands that do not belong in a remote chat", () => {
  assert.deepEqual(harnessProfile("codex").hiddenCommands, ["plan", "rename", "logout"])
  assert.deepEqual(harnessProfile("claude").hiddenCommands, ["agents", "rename", "color", "focus", "heapdump"])
  assert.deepEqual(harnessProfile("antigravity").hiddenCommands, ["plan"])
  // The commands users asked for must never be hidden.
  for (const id of ["codex", "claude", "antigravity"]) {
    for (const name of ["goal", "compact"]) assert.ok(!harnessProfile(id).hiddenCommands.includes(name), `${id} must keep /${name}`)
  }
  assert.ok(!harnessProfile("antigravity").hiddenCommands.some((name) => ["swarm", "boost"].includes(name)))
})
