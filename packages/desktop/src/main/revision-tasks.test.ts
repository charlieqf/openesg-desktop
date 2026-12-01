import { afterEach, expect, test } from "bun:test"
import { spawn } from "node:child_process"
import { once } from "node:events"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { parseRevisionRequest, revisionTaskId, taskPrompt, type RevisionRequest } from "../esg-contract"
import { createRevisionTasks } from "./revision-tasks"
import suggestions from "../../prototype/workbench-suggestions.json"

const cleanup: (() => Promise<void>)[] = []
afterEach(async () => { for (const fn of cleanup.splice(0)) await fn() })

const request: RevisionRequest = {
  workbench: "esg", project: suggestions.esg.project, stage: 8, stageName: "逐点撰写",
  objectId: "Y033", title: "排放下降與用量下降要分開追蹤", body: "当前正文", action: "verify",
  requirements: suggestions.esg.requirements,
  evidence: suggestions.esg.evidence.map((item) => ({ ...item, title: item.id })),
}
async function setup() {
  const path = await mkdtemp(join(tmpdir(), "revision-tasks-"))
  const store = createRevisionTasks(path, request)
  cleanup.push(async () => { store.close(); await rm(path, { recursive: true, force: true }) })
  const task = await store.create(request)
  const file = join(path, ".openesg", "tasks", task.id, "revision.md")
  return { store, task, file, path }
}

test("candidate status follows the handled text and a later revision remains pending", async () => {
  const { store, task, file } = await setup()
  expect(task.status).toBe("discussing")
  await writeFile(file, "第一稿")
  expect((await store.read(task.id)).status).toBe("pending")
  await store.handle(task.id, "第一稿", "dismissed")
  expect((await store.read(task.id)).status).toBe("dismissed")
  await writeFile(file, "第二稿")
  expect((await store.read(task.id)).status).toBe("pending")
  await store.handle(task.id, "第一稿", "applied")
  const newer = await store.read(task.id)
  expect(newer.status).toBe("pending")
  expect(newer.base).toBe("第一稿")
  expect(newer.candidate).toBe("第二稿")
  await store.handle(task.id, "第二稿", "applied")
  expect((await store.read(task.id)).status).toBe("applied")
})

test("binding and applying concurrently preserve both changes across restart", async () => {
  const { store, task, path, file } = await setup()
  await writeFile(file, "修订正文")
  await Promise.all([
    store.bind(task.id, { draftId: "draft-1" }),
    store.bind(task.id, { sessionId: "session-1" }),
    store.handle(task.id, "修订正文", "applied"),
  ])
  store.close()
  const reopened = createRevisionTasks(path, request)
  try {
    expect(await reopened.read(task.id)).toMatchObject({ draftId: "draft-1", sessionId: "session-1", base: "修订正文", status: "applied" })
    await reopened.bind(task.id, { sessionId: "session-2" })
    expect((await reopened.read(task.id)).sessionId).toBe("session-1")
  } finally { reopened.close() }
})

test("same object and action create independent tasks and file changes notify the host", async () => {
  const { store, task, file } = await setup()
  const other = await store.create(request)
  expect(other.id).not.toBe(task.id)
  const notified = new Promise<void>((resolve) => {
    const off = store.subscribe(() => { off(); resolve() })
  })
  await writeFile(file, "\uFEFF修订正文\n")
  await notified
  const tasks = await store.list()
  expect(tasks.find((item) => item.id === task.id)?.candidate).toBe("修订正文")
  expect(tasks.find((item) => item.id === other.id)?.status).toBe("discussing")
})

test.skipIf(process.platform !== "win32")("task binding survives a temporary Windows file lock", async () => {
  const { store, task, path } = await setup()
  const target = join(path, ".openesg", "tasks", task.id, "task.json").replaceAll("'", "''")
  const holder = spawn("powershell.exe", ["-NoProfile", "-Command",
    `$stream=[IO.File]::Open('${target}',[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read); Write-Output 'locked'; Start-Sleep -Milliseconds 300; $stream.Dispose()`,
  ], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] })
  const exited = once(holder, "exit")
  await once(holder.stdout, "data")
  const updated = await store.bind(task.id, { draftId: "draft-after-lock" })
  expect(updated.draftId).toBe("draft-after-lock")
  await exited
})

test("task prompt carries raw evidence and a single output path, without the preset answer", async () => {
  const { task } = await setup()
  const prompt = taskPrompt(task)
  expect(revisionTaskId(prompt)).toBe(task.id)
  expect(prompt).toContain(task.base)
  expect(prompt).toContain("B103 138104")
  expect(prompt).toContain("第39条")
  expect(prompt).toContain(`.openesg/tasks/${task.id}/revision.md`)
  expect(prompt).not.toContain(suggestions.esg.body)
  expect(parseRevisionRequest({ ...request, kind: "workbench.revision-task" }, request)?.evidence[0].excerpt).toContain("82.8624")
  expect(parseRevisionRequest({ ...request, kind: "workbench.revision-task", stage: 7 }, request)).toBeUndefined()
  expect(parseRevisionRequest({ ...request, kind: "workbench.revision-task", action: "unknown" }, request)).toBeUndefined()
})
