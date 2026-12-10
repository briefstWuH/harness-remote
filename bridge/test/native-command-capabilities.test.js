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
