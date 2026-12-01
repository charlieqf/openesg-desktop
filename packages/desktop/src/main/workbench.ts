import { isAbsolute, join, relative, resolve, sep } from "node:path"
import { mkdir, open, realpath, stat, unlink } from "node:fs/promises"
import suggestions from "../../prototype/workbench-suggestions.json"
import type { WorkbenchView } from "../preload/types"

export const WORKBENCH_APP_ID = "ai.opencode.industry-workbench"
export const WORKBENCH_PRODUCT_NAME = "行业工作台"

export const workbenchEntries = {
  esg: "全流程工作台.html",
  abs: "ABS/按募集说明书分项目/01_华泰-泰平1号_第1期/05_第1期实编与三轮复核/全流程工作台.html",
}

export type Workbench = keyof typeof workbenchEntries

export function parseWorkbench(args: string[]): Workbench | undefined {
  const options = args.filter((arg) => arg === "--workbench" || arg.startsWith("--workbench="))
  if (!options.length) return
  if (options.length === 1 && options[0] === "--workbench=esg") return "esg"
  if (options.length === 1 && options[0] === "--workbench=abs") return "abs"
  throw new Error("Expected --workbench=esg or --workbench=abs")
}

export function workbenchPaths(id: Workbench, appData: string, localAppData: string, dataOverride?: string) {
  const runtime = join(appData, "IndustryWorkbench")
  const runtimeRoot = join(runtime, id)
  const dataRoot = dataOverride ? resolve(dataOverride) : join(localAppData, "IndustryWorkbench", "packages", id)
  const origin = `oc://${id}`
  const view: WorkbenchView = {
    directory: join(runtimeRoot, "workspace"),
    entry: new URL(workbenchEntries[id], origin).href,
    origin,
    title: `${id.toUpperCase()} 工作台`,
    business: { workbench: id, project: suggestions[id].project },
  }
  return { id, runtime, runtimeRoot, dataRoot, view }
}

export async function saveWorkbenchReport(documents: string, id: Workbench, name: string, html: string, now = new Date()) {
  if (!/^[^<>:"/\\|?*\x00-\x1f]{1,120}\.html$/iu.test(name) || !html) throw new Error("Invalid workbench report")
  const dir = join(documents, WORKBENCH_PRODUCT_NAME, id.toUpperCase())
  await mkdir(dir, { recursive: true })
  const stem = `${name.slice(0, -5)}_${now.toISOString().replaceAll(":", "-")}`
  for (let version = 1; ; version++) {
    const path = join(dir, `${stem}${version === 1 ? "" : `_${version}`}.html`)
    const file = await open(path, "wx").catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "EEXIST") throw error
    })
    if (!file) continue
    try {
      await file.writeFile(html, "utf8").finally(() => file.close())
      return path
    } catch (error) {
      await unlink(path).catch(() => undefined)
      throw error
    }
  }
}

export function workbenchPath(root: string, expectedHost: string, url: URL) {
  if (url.protocol !== "oc:" || url.host !== expectedHost || url.username || url.password) return
  try {
    const segments = url.pathname.slice(1).split("/").map(decodeURIComponent)
    if (segments.some((segment) => !segment || /[\u0000-\u001f/\\:]/.test(segment) || /[. ]$/.test(segment))) return
    const file = resolve(root, ...segments)
    if (within(root, file)) return file
  } catch {
    return
  }
}

export async function workbenchFile(root: string, path: string) {
  const file = await realpath(path).catch(() => undefined)
  if (!file || !within(root, file)) return
  if ((await stat(file).catch(() => undefined))?.isFile()) return file
}

function within(root: string, file: string) {
  const rel = relative(root, file)
  return !!rel && rel.split(sep)[0] !== ".." && !isAbsolute(rel)
}

export function isPDFPage(hash: string) {
  return hash === "" || /^#page=[1-9]\d{0,8}$/.test(hash)
}

export function pdfByteRange(header: string, size: number) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header)
  if (!match || (!match[1] && !match[2]) || size === 0) return
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1
  if (start < size && end >= start) return { start, end }
}
