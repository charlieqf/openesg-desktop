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
  evidence: { id: string; title: string; location: string; note: string }[]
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
      return { id: item.id, title: item.title, location: item.location, note: item.note }
    }
  })
  if (!evidence.every((item) => item !== undefined)) return
  return { ...locator, title: data.title, stageName: data.stageName, body: data.body, evidence }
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
