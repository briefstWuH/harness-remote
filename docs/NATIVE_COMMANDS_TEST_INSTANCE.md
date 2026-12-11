# Native commands: test instance, install and update

This fork adds the harness's own slash commands (Codex `/goal` `/compact` `/plan`, Antigravity `/goal` `/swarm`
`/boost` `/plan`, Claude Code `/goal` `/compact` `/agents`, ...) to the command picker. Commands are never
simulated: the gateway sends the slash text and the adapter executes it natively
(see [NATIVE_COMMANDS_PROBE.md](NATIVE_COMMANDS_PROBE.md)).

What changes for existing installs: the gateway lists a command's argument hint as an extra `hint` field and
reports `commands: true` for Claude Code. The official Android app keeps working unchanged and simply gets a
command list for Claude Code; the hint display needs a web/APK build of this branch.

## Run a separate test instance (does not touch a production service)

```
git clone https://github.com/briefstWuH/harness-remote.git && cd harness-remote
git checkout feat/native-special-commands
npm install

scripts/harness-remote-test-instance.sh start      # 127.0.0.1:4198, state in ~/.harness-remote-test
scripts/harness-remote-test-instance.sh creds      # username/password (generated once, mode 600)
scripts/harness-remote-test-instance.sh status|logs|stop
```

- Own port (`HR_TEST_PORT`, default 4198), own state dir, own random credentials. The script refuses to start if the
  port is taken and never calls `systemctl`.
- Phone on the same network: `HR_TEST_HOST=0.0.0.0 scripts/harness-remote-test-instance.sh start`, then add the
  gateway in the app manually with the printed credentials. Credentials are always required.
- Browser clients (web UI via `npm run dev`, etc.) need their exact origin allowed, otherwise the gateway answers the
  CORS preflight with 403 and the client reports "Could not check this machine's connection":
  `HR_TEST_CORS=http://localhost:5173 scripts/harness-remote-test-instance.sh start` (comma-separate several).
  A page served over `https://` cannot call a plain `http://` LAN gateway at all (mixed content); use a local
  `http://` origin, the desktop app or the APK instead.
- `HR_TEST_BACKEND=claude|codex|antigravity` picks the primary agent; without it the first detected one is used.
- Agent CLIs keep their session history under your real `HOME`. Use `HR_TEST_ISOLATED_HOME=1` for a fresh `HOME`
  (no cached logins, so agents will ask you to sign in).

Quick check:

```
curl -u test:PASSWORD http://127.0.0.1:4198/v1/capabilities     # "commands":true
curl -u test:PASSWORD "http://127.0.0.1:4198/command?sessionID=SESSION_ID"
```

## Update procedure

```
git fetch upstream
git checkout feat/native-special-commands
git rebase upstream/main            # or merge; resolve conflicts in acp-service.js / harness-profiles.js first
npm install && (cd web && npm ci)
(cd bridge && npm test)
(cd web && npm run build && npm run test:ci:full)    # needs an official Node 22 build with TypeScript stripping
scripts/harness-remote-test-instance.sh stop && scripts/harness-remote-test-instance.sh start
node bridge/scripts/native-commands-probe.mjs --provider claude   # re-check what adapters advertise
```

Only after the test instance behaves, switch your production gateway to the new revision yourself. This branch
ships no systemd unit and nothing here restarts one.

## Notes

- Adapter versions are pinned in `bridge/src/harness-profiles.js`; re-run the probe after bumping a pin.
- `agy acp` has no `session/delete`; sessions created while testing it stay in its history.
- Antigravity commands run through a model turn and can consume usage; Codex and Claude informational commands
  (`/status`, `/context`) are answered by the adapter.
