import actions from "../prototype/workbench-actions.json"

export type WorkbenchLocator = {
  workbench: "esg" | "abs"
  project: string
  stage: number
  objectId: string
}

export type WorkbenchProject = Pick<WorkbenchLocator, "workbench" | "project">

export type WorkbenchDiscussion = WorkbenchLocator & {
  title: string
  stageName: string
  body: string
  evidence: { id: string; title: string; location: string; note: string; excerpt?: string }[]
}

export function parseWorkbenchDiscussion(value: unknown, project: WorkbenchProject): WorkbenchDiscussion | undefined {
  const data = record(value)
  if (data?.kind !== "workbench.discuss") return
  const locator = parseLocator(data, project)
  if (!locator || typeof data.title !== "string" || !text(data.stageName, 100) || typeof data.body !== "string") return
  if (!Array.isArray(data.evidence) || data.evidence.length > 20) return
  const evidence = data.evidence.map((value: unknown) => {
    const item = record(value)
    if (item && text(item.id, 100) && text(item.title, 500) && text(item.location, 500) && text(item.note, 2000)) {
      return { id: item.id, title: item.title, location: item.location, note: item.note,
        ...(typeof item.excerpt === "string" ? { excerpt: item.excerpt } : {}) }
    }
  })
  if (!evidence.every((item) => item !== undefined)) return
  return { ...locator, title: data.title, stageName: data.stageName, body: data.body, evidence }
}

export type RevisionRequest = WorkbenchDiscussion & { action: string; requirements: string }
export type RevisionTask = Omit<RevisionRequest, "body"> & {
  id: string
  base: string
  name: string
  draftId?: string
  sessionId?: string
  handled?: { candidate: string; result: "applied" | "dismissed" }
  updated: string
}
export type RevisionView = RevisionTask & { candidate: string | null; status: "discussing" | "pending" | "applied" | "dismissed" }

export function parseRevisionRequest(value: unknown, project: WorkbenchProject): RevisionRequest | undefined {
  const data = record(value)
  if (data?.kind !== "workbench.revision-task" || data.stage !== 8) return
  if (!actions.some((action) => action.id === data.action) || typeof data.requirements !== "string") return
  const context = parseWorkbenchDiscussion({ ...data, kind: "workbench.discuss" }, project)
  if (context) return { ...context, action: data.action as string, requirements: data.requirements }
}

export function revisionTaskId(prompt: string) {
  return prompt.match(/^修订任务：[^\r\n]*（([0-9a-f-]{36})）$/m)?.[1]
}

export function taskPrompt(task: RevisionTask) {
  const action = actions.find((item) => item.id === task.action)
  return [
    `工作台：${task.workbench.toUpperCase()} 工作台\n项目：${task.project}\n环节：第 ${task.stage} 环节 · ${task.stageName}\n对象：${task.objectId} · ${task.title}\n修订任务：${task.name}（${task.id}）`,
    `当前正文\n${task.base}`,
    `相关依据\n${task.evidence.map((item) => `- ${item.id} · ${item.title} · ${item.location}\n  ${item.excerpt ? "原文摘录：" + item.excerpt : "尚未提供原文摘录，请将相关核对项列为待补证。"}\n  说明：${item.note}`).join("\n")}`,
    ...(task.requirements ? [`本点要求\n${task.requirements}`] : []),
    ...(action?.instruction ? [`任务要求\n${action.instruction}`] : ["请等待用户提出讨论问题。"]),
    `输出约定\n先说明核对结论，每条注明依据编号和位置。只能使用上述依据，没有依据的内容不要写成事实。需要修改正文时，将完整修订正文写入 .openesg/tasks/${task.id}/revision.md；任务目录已建立，直接使用写文件工具，无需运行命令创建目录。只写这个文件，不修改其他文件。文件中仅写正文，不附说明、标题或代码围栏。${task.workbench === "esg" ? "修订正文使用繁体中文。" : "修订正文使用简体中文。"}保留当前要点以外的内容。只回答问题、不修改正文时，不写文件。说明文字使用简体中文。`,
  ].join("\n\n")
}

export function discussionPrompt(context: WorkbenchDiscussion) {
  return [
    `工作台：${context.workbench.toUpperCase()} 工作台\n项目：${context.project}\n环节：第 ${context.stage} 环节 · ${context.stageName}\n对象：${context.objectId} · ${context.title}`,
    `当前正文\n${context.body}`,
    `相关依据\n${context.evidence.map((item) => `- ${item.id} · ${item.title} · ${item.location}\n  ${item.note}`).join("\n")}`,
    "讨论问题：\n",
  ].join("\n\n")
}

export function discussionSource(entry: string, context: WorkbenchLocator & { title: string }) {
  const href = new URL(entry)
  href.hash = new URLSearchParams({
    workbench: context.workbench,
    project: context.project,
    stage: String(context.stage),
    objectId: context.objectId,
  }).toString()
  return { href: href.href, title: context.title }
}

export function parseDiscussionSource(
  source: { href: string; title: string },
  entry: string,
  project: WorkbenchProject,
) {
  if (typeof source.href !== "string" || typeof source.title !== "string" || !URL.canParse(source.href)) return
  const url = new URL(source.href)
  const fields = Object.fromEntries(new URLSearchParams(url.hash.slice(1)))
  const locator = parseLocator({ ...fields, stage: Number(fields.stage) }, project)
  if (!locator) return
  const context = { ...locator, title: source.title }
  if (discussionSource(entry, context).href === url.href) return context
}

// The standalone prototype still serves its original pages when no delivery workspace is selected.
export function legacyDiscussion(value: unknown, origin: string) {
  const data = record(value)
  if (data?.kind !== "openesg.context" || data.version !== 1 || !legacySource(data.href, origin)) return
  const pack = record(data.pack)
  if (!pack) return
  const snapshot = JSON.stringify(pack, null, 2)
  if (snapshot.length > 100_000) return
  const title = text(data.title, 200) ? data.title : "业务对象"
  const project = text(data.projectName, 200) ? data.projectName : pack.project_id
  return {
    source: { href: data.href, title },
    prompt: `讨论对象：${title}\n项目：${String(project)}\n\n原型样本资料\n${snapshot}\n\n讨论问题：\n`,
  }
}

export function legacySource(href: unknown, origin: string): href is string {
  if (typeof href !== "string" || !href.startsWith(origin + "/")) return false
  return /^\/[a-z0-9-]+\.html(?:#[^\r\n]*)?$/.test(href.slice(origin.length))
}

function parseLocator(data: Record<string, unknown>, project: WorkbenchProject): WorkbenchLocator | undefined {
  if (data.workbench !== project.workbench || data.project !== project.project) return
  if (typeof data.stage !== "number" || !Number.isInteger(data.stage) || data.stage < 1 || data.stage > 10) return
  if (!text(data.objectId, 100)) return
  return { ...project, stage: data.stage, objectId: data.objectId }
}

function text(value: unknown, limit: number): value is string {
  return typeof value === "string" && value.length <= limit && !!value.trim()
}

function record(value: unknown) {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>
}
