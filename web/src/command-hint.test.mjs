import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

// The gateway forwards the harness's ACP `input.hint` as `CommandInfo.hint`; the slash menu must show it
// and must label each entry with the plain command name (a JSX `/${name}` would render a literal "$").
test("slash menu shows the native argument hint next to a clean command name", () => {
  const types = readFileSync(new URL("./types.ts", import.meta.url), "utf8")
  const conversation = readFileSync(new URL("./components/taskdesk-conversation.tsx", import.meta.url), "utf8")

  assert.match(types, /export type CommandInfo = \{[\s\S]*?hint\?: string[\s\S]*?\}/)
  assert.match(conversation, /<strong>\/\{command\.name\}<\/strong>/)
  assert.doesNotMatch(conversation, /<strong>\/\$\{command\.name\}<\/strong>/)
  assert.match(conversation, /command\.hint \? <em className="uw-command-hint">/)
})

test("slash menu lists every advertised command and keeps the highlighted one in view", () => {
  const conversation = readFileSync(new URL("./components/taskdesk-conversation.tsx", import.meta.url), "utf8")

  assert.match(conversation, /const MAX_COMMAND_SUGGESTIONS = 100/)
  assert.match(conversation, /\.slice\(0, MAX_COMMAND_SUGGESTIONS\)/)
  assert.doesNotMatch(conversation, /\.slice\(0, 8\)/)
  assert.match(conversation, /querySelector<HTMLElement>\("button\.active"\)\?\.scrollIntoView\(\{ block: "nearest" \}\)/)
})
