import { spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import { resolve } from "node:path"
import desktop from "../package.json"

const root = resolve(import.meta.dir, "..")
const env: NodeJS.ProcessEnv = { ...process.env, OPENCODE_CHANNEL: "dev", OPENCODE_VERSION: desktop.version }
for (const key of Object.keys(env)) {
  if (key.startsWith("SENTRY_") || key.startsWith("VITE_SENTRY_") || key.startsWith("CSC_") || key === "WIN_CSC_LINK" || key === "WIN_CSC_KEY_PASSWORD") {
    delete env[key]
  }
}
env.CSC_IDENTITY_AUTO_DISCOVERY = "false"

if (process.platform !== "win32" || process.arch !== "x64") throw new Error("Run package:workbench on Windows x64")
if (!existsSync(resolve(root, "resources/icons/icon.ico"))) throw new Error("Missing Windows application icon")

function run(args: string[], cwd = root, executable = process.execPath) {
  const result = spawnSync(executable, args, { cwd, env, stdio: "inherit", windowsHide: true })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}

run(["script/build-node.ts"], resolve(root, "../opencode"))
run(["--max-old-space-size=8192", "node_modules/electron-vite/bin/electron-vite.js", "build", "--config", "prototype/electron.review.config.ts", "--logLevel", "error"], root, "node")
run(["--bun", "node_modules/electron-builder/out/cli/cli.js", "--win", "--x64", "--config", "prototype/electron-builder.review.config.ts", "--publish", "never", ...process.argv.slice(2)])
