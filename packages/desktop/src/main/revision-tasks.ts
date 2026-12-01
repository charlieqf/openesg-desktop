import { randomUUID } from "node:crypto"
import { mkdirSync, watch } from "node:fs"
import { readFile, readdir, rename, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { scheduler } from "node:timers/promises"
import actions from "../../prototype/workbench-actions.json"
import type { RevisionRequest, RevisionTask, RevisionView, WorkbenchProject } from "../esg-contract"

export function createRevisionTasks(directory: string, project: WorkbenchProject) {
  const root = join(directory, ".openesg", "tasks")
  mkdirSync(root, { recursive: true })
  const listeners = new Set<() => void>()
  const writes = new Map<string, Promise<unknown>>()
  let timer: ReturnType<typeof setTimeout> | undefined
  const watcher = watch(root, { recursive: true }, () => {
    clearTimeout(timer)
    timer = setTimeout(() => listeners.forEach((fn) => fn()), 150)
  })
  const folder = (id: string) => {
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("修订任务不存在")
    return join(root, id)
  }
  const read = async (id: string): Promise<RevisionView> => {
    const path = folder(id)
    const task: RevisionTask = JSON.parse(await readFile(join(path, "task.json"), "utf8"))
    const candidate = await readFile(join(path, "revision.md"), "utf8").then((body) => body.replace(/^\uFEFF/, "").trim() || null, (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return null
      throw error
    })
    const status = !candidate ? "discussing" : task.handled?.candidate === candidate ? task.handled.result : "pending"
    return { ...task, candidate, status }
  }
  const update = async (id: string, change: (task: RevisionTask) => RevisionTask) => {
    const writing = (writes.get(id) ?? Promise.resolve()).catch(() => {}).then(async () => {
      const path = folder(id)
      const task: RevisionTask = JSON.parse(await readFile(join(path, "task.json"), "utf8"))
      const next = { ...change(task), updated: new Date().toISOString() }
      await writeFile(join(path, "task.tmp"), JSON.stringify(next, null, 2), "utf8")
      // Windows may briefly hold the previous task file while scanning or reading it.
      for (let attempt = 0; ; attempt++) {
        try {
          await rename(join(path, "task.tmp"), join(path, "task.json"))
          break
        } catch (error) {
          if (attempt === 5 || !["EPERM", "EACCES", "EBUSY"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error
          await scheduler.wait(100 * (attempt + 1))
        }
      }
      return read(id)
    })
    writes.set(id, writing)
    try { return await writing } finally { if (writes.get(id) === writing) writes.delete(id) }
  }
  return {
    async create(request: RevisionRequest) {
      const action = actions.find((item) => item.id === request.action)
      if (!action || request.workbench !== project.workbench || request.project !== project.project || request.stage !== 8) throw new Error("无法创建此修订任务")
      const { body, ...context } = request
      const task: RevisionTask = { ...context, id: randomUUID(), base: body, name: action.name, updated: new Date().toISOString() }
      mkdirSync(folder(task.id))
      await writeFile(join(folder(task.id), "task.json"), JSON.stringify(task, null, 2), "utf8")
      return read(task.id)
    },
    read,
    async list() {
      const entries = await readdir(root, { withFileTypes: true })
      const tasks = await Promise.all(entries.filter((entry) => entry.isDirectory() && /^[0-9a-f-]{36}$/.test(entry.name)).map((entry) => read(entry.name)))
      return tasks.sort((a, b) => b.updated.localeCompare(a.updated))
    },
    bind(id: string, link: { draftId?: string; sessionId?: string }) {
      return update(id, (task) => ({ ...task, ...(link.draftId ? { draftId: link.draftId } : {}), ...(link.sessionId && !task.sessionId ? { sessionId: link.sessionId } : {}) }))
    },
    handle(id: string, candidate: string, result: "applied" | "dismissed") {
      if (!candidate.trim() || !["applied", "dismissed"].includes(result)) throw new Error("修订稿内容为空")
      return update(id, (task) => ({ ...task, ...(result === "applied" ? { base: candidate } : {}), handled: { candidate, result } }))
    },
    subscribe(callback: () => void) { listeners.add(callback); return () => { listeners.delete(callback) } },
    close() { watcher.close(); clearTimeout(timer); listeners.clear() },
  }
}
