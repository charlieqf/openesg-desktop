import { spawn } from "node:child_process"
import { existsSync } from "node:fs"
import { createRequire } from "node:module"
import { join, resolve } from "node:path"
import { parseWorkbench } from "../src/main/workbench"

const id = parseWorkbench(process.argv.slice(2))
if (!id) throw new Error("Expected --workbench=esg or --workbench=abs")

const desktop = resolve(import.meta.dir, "..")
const output = join(desktop, "out-review")
if (!existsSync(join(output, "package.json")) || !existsSync(join(output, "renderer", "index.html"))) throw new Error("Run bun run build:workbench first")

const folder = {
  esg: "信达国际2025_ESG报告制作交付包",
  abs: "华泰-泰平1号_ABS开发交付包_20261130",
}
const dataRoot = `WORKBENCH_${id.toUpperCase()}_DATA_ROOT`
const incoming = resolve(desktop, "../../../incoming", `${id}-20261130`, folder[id])
const env = { ...process.env }
if (!env[dataRoot] && existsSync(incoming)) env[dataRoot] = incoming

const require = createRequire(import.meta.url)
const electron: string = require("electron")
const child = spawn(electron, [output, `--workbench=${id}`], { cwd: desktop, env, stdio: "inherit" })
child.on("error", (error) => { throw error })
child.on("exit", (code) => { process.exitCode = code ?? 1 })
