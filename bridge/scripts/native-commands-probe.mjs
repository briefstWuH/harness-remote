// Read-only ACP capability probe: initialize + session/new, no prompts are sent.
// Prints agentCapabilities, authMethods, the advertised slash-command catalog, modes and
// config options so native command support can be decided from wire data, not assumptions.
//
//   node scripts/native-commands-probe.mjs --provider codex [--cwd DIR] [--real-home] [--wait-ms 3000]
//
// By default the child runs with an isolated HOME/XDG_* so no real state is touched. Use
// --real-home to reuse the cached login (session/new then creates one empty native session).
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { AcpClient } from "../src/acp-client.js"
import { harnessProfile, resolveAcpLaunch } from "../src/harness-profiles.js"

function argument(name) {
  const index = process.argv.indexOf(`--${name}`)
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : undefined
}

const providerID = argument("provider")
if (!providerID) {
  console.error("usage: native-commands-probe.mjs --provider <id> [--cwd DIR] [--real-home] [--wait-ms N]")
  process.exit(2)
}
const profile = harnessProfile(providerID)
if (!profile) {
  console.error(`unknown provider ${providerID}`)
  process.exit(2)
}

const waitMs = Number(argument("wait-ms") ?? 3000)
const cwd = path.resolve(argument("cwd") ?? await mkdtemp(path.join(tmpdir(), `probe-${providerID}-cwd-`)))
const environment = { ...(profile.environment ?? {}) }
if (!process.argv.includes("--real-home")) {
  const home = await mkdtemp(path.join(tmpdir(), `probe-${providerID}-home-`))
  Object.assign(environment, {
    HOME: home,
    XDG_CONFIG_HOME: path.join(home, "config"),
    XDG_DATA_HOME: path.join(home, "data"),
    XDG_STATE_HOME: path.join(home, "state"),
    XDG_CACHE_HOME: path.join(home, "cache")
  })
}

const launch = resolveAcpLaunch(profile)
const acp = new AcpClient({
  command: launch.command,
  args: launch.args,
  permissionMode: "prompt",
  authenticate: false,
  environment
})

const report = { provider: providerID, launch: [launch.command, ...launch.args], commands: [], updates: [] }
const originalRequest = acp.request.bind(acp)
acp.request = async (method, params, timeout) => {
  const result = await originalRequest(method, params, timeout)
  if (method === "initialize") {
    report.agentInfo = result?.agentInfo
    report.agentCapabilities = result?.agentCapabilities
    report.authMethods = (result?.authMethods ?? []).map((m) => ({ id: m.id, type: m.type }))
  }
  if (method === "session/new") {
    report.sessionNew = {
      modes: result?.modes,
      models: result?.models ? "present" : undefined,
      configOptions: (result?.configOptions ?? []).map((o) => ({ id: o.id, category: o.category, type: o.type }))
    }
  }
  return result
}
acp.on("notification", (message) => {
  const update = message.params?.update
  const kind = update?.sessionUpdate ?? message.method
  report.updates.push(kind)
  if (kind === "available_commands_update") report.commands = update.availableCommands ?? []
})

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
try {
  await acp.start()
  const created = await acp.request("session/new", { cwd, mcpServers: [] })
  report.sessionId = created?.sessionId
  await sleep(waitMs)
} catch (error) {
  report.error = String(error?.message ?? error)
} finally {
  await acp.close()
}
report.updates = [...new Set(report.updates)]
console.log(JSON.stringify(report, null, 2))
process.exit(report.error ? 1 : 0)
