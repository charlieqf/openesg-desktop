import { useServer, useServerSDK, useTabs } from "@opencode-ai/app"
import { useLocation } from "@solidjs/router"
import { createEffect, on, onCleanup, onMount, Show, type ParentProps } from "solid-js"
import { createStore, unwrap } from "solid-js/store"
import { discussionPrompt, discussionSource, legacyDiscussion, legacySource, parseDiscussionSource, parseWorkbenchDiscussion, type WorkbenchLocator } from "../esg-contract"
import { parseRevisionRequest, revisionTaskId, taskPrompt, type RevisionView } from "../esg-contract"
import { readESGLayout, saveESGLayout, type ESGLayout } from "./esg-layout"
import { fitFloatingRect, type FloatingRect } from "./esg-floating"
import type { WorkbenchReportResult, WorkbenchView } from "../preload/types"
import "./esg-workbench.css"

type DiscussionLink = { source: { href: string; title: string }; locator?: WorkbenchLocator; taskId?: string }

const [state, setState] = createStore({
  pane: "esg" as "esg" | "session" | "split",
  pending: undefined as (DiscussionLink & { prompt: string }) | undefined,
  associated: undefined as DiscussionLink | undefined,
  tasks: [] as RevisionView[],
  openTask: undefined as string | undefined,
  status: "",
})

export const esgWorkbenchActive = () => state.pane === "esg"
export const openNativeWorkspace = () => setState("pane", "session")

async function refreshRevisions() {
  const tasks = await window.api.revisionTasks.list()
  setState("tasks", tasks)
  return tasks
}

/** One workspace entry inside the upstream titlebar, not a second application shell. */
export function ESGEntry(props: { title: string }) {
  return <button class="esg-workspace-entry" aria-pressed={esgWorkbenchActive()} onClick={() => setState("pane", "esg")}>
    {props.title}
  </button>
}

export function ESGWorkbench(props: ParentProps<{ config: WorkbenchView }>) {
  let frame: HTMLIFrameElement | undefined
  let workspace: HTMLDivElement | undefined
  const [preferences, setPreferences] = createStore({ layout: "side-by-side" as ESGLayout, notice: "", environment: false })
  const [floating, setFloating] = createStore({
    rect: { x: 10000, y: 72, width: 500, height: 580 },
    gesture: undefined as { kind: "move" | "resize"; pointer: number; x: number; y: number; rect: FloatingRect } | undefined,
  })
  const isFloating = () => preferences.layout === "floating" && state.pane === "split"
  const fit = (rect: FloatingRect) => fitFloatingRect(rect, { width: workspace?.clientWidth ?? 1, height: workspace?.clientHeight ?? 1 })
  const start = (event: PointerEvent & { currentTarget: HTMLButtonElement }, kind: "move" | "resize") => {
    if (event.button !== 0 || !isFloating()) return
    event.preventDefault()
    event.currentTarget.focus()
    event.currentTarget.setPointerCapture(event.pointerId)
    setFloating("gesture", { kind, pointer: event.pointerId, x: event.clientX, y: event.clientY, rect: { ...floating.rect } })
  }
  const move = (event: PointerEvent) => {
    const gesture = floating.gesture
    if (!gesture || event.pointerId !== gesture.pointer) return
    const x = event.clientX - gesture.x
    const y = event.clientY - gesture.y
    setFloating("rect", fit(gesture.kind === "move"
      ? { ...gesture.rect, x: gesture.rect.x + x, y: gesture.rect.y + y }
      : { ...gesture.rect, width: gesture.rect.width + x, height: gesture.rect.height + y }))
  }
  const stop = () => setFloating("gesture", undefined)
  const nudge = (event: KeyboardEvent, kind: "move" | "resize") => {
    if (!isFloating() || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return
    event.preventDefault()
    event.stopPropagation()
    const step = event.shiftKey ? 40 : 10
    const x = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0
    const y = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0
    setFloating("rect", fit(kind === "move"
      ? { ...floating.rect, x: floating.rect.x + x, y: floating.rect.y + y }
      : { ...floating.rect, width: floating.rect.width + x, height: floating.rect.height + y }))
  }
  const chooseLayout = (layout: ESGLayout) => {
    stop()
    setPreferences({ layout, notice: saveESGLayout(() => window.localStorage, layout) ? "" : "布局已切换；偏好无法保存，仅本次有效。" })
  }
  onMount(() => {
    setPreferences("layout", readESGLayout(() => window.localStorage))
    setFloating("rect", fit(floating.rect))
    const observer = new ResizeObserver(() => setFloating("rect", fit(floating.rect)))
    if (workspace) observer.observe(workspace)
    onCleanup(() => observer.disconnect())
    if (props.config.business) {
      const refresh = () => { void refreshRevisions().catch(() => setState("status", "未能读取修订任务，请重试。")) }
      refresh()
      onCleanup(window.api.revisionTasks.subscribe(refresh))
      window.addEventListener("focus", refresh)
      onCleanup(() => window.removeEventListener("focus", refresh))
    }
    const receive = (event: MessageEvent) => {
      const page = frame?.contentWindow
      if (!page || event.origin !== props.config.origin || event.source !== page) return
      if (event.data?.kind === "workbench.open-source" && typeof event.data.href === "string") {
        const rejected = () => page.postMessage({ kind: "workbench.source-failed" }, props.config.origin)
        void window.api.openWorkbenchSource(event.data.href).then((opened) => {
          if (!opened) rejected()
        }, rejected)
        return
      }
      if (event.data?.kind === "workbench.export-report" && typeof event.data.name === "string" && typeof event.data.html === "string") {
        const feedback = (result: WorkbenchReportResult) => page.postMessage({ kind: "workbench.report-result", result }, props.config.origin)
        void window.api.exportWorkbenchReport(event.data.name, event.data.html).then(feedback, () => feedback({ status: "failed" }))
        return
      }
      if (event.data?.kind === "workbench.revisions-ready") {
        void refreshRevisions().catch(() => {})
        return
      }
      if (event.data?.kind === "workbench.revision-open" && typeof event.data.id === "string") {
        setState("openTask", event.data.id)
        return
      }
      if (event.data?.kind === "workbench.revision-rpc") {
        const data = event.data
        const reply = (value?: unknown, error?: string) => page.postMessage({ kind: "workbench.revision-response", requestId: data.requestId, value, error }, props.config.origin)
        const operation = data.method === "read" ? window.api.revisionTasks.read(data.id)
          : data.method === "handle" ? window.api.revisionTasks.handle(data.id, data.candidate, data.result) : undefined
        if (operation) void operation.then((value) => { reply(value); void refreshRevisions() }, () => reply(undefined, "无法完成修订操作，请重试。"))
        return
      }
      if (state.pending) return
      const { business, entry, origin } = props.config
      const request = business && parseRevisionRequest(event.data, business)
      if (request) {
        void window.api.revisionTasks.create(request).then((task) => {
          const pending = { source: discussionSource(entry, task), locator: task, taskId: task.id, prompt: taskPrompt(task) }
          setState({ pending, pane: "split", status: "" })
        }, () => page.postMessage({ kind: "workbench.revision-notice", message: "未能创建修订任务，请重试。" }, origin))
        return
      }
      const context = business && parseWorkbenchDiscussion(event.data, business)
      const pending = business
        ? context && { source: discussionSource(entry, context), locator: context, prompt: discussionPrompt(context) }
        : legacyDiscussion(event.data, origin)
      if (pending) setState({ pending, pane: "split", status: "" })
    }
    window.addEventListener("message", receive)
    onCleanup(() => window.removeEventListener("message", receive))
  })
  createEffect(on(() => [state.tasks, state.pane] as const, () => {
    frame?.contentWindow?.postMessage({ kind: "workbench.revisions", tasks: unwrap(state.tasks) }, props.config.origin)
  }))
  createEffect(on(() => state.pane, () => {
    if (props.config.business && state.pane !== "session") void refreshRevisions().catch(() => {})
  }, { defer: true }))
  const activeTask = () => state.tasks.find((task) => task.id === state.associated?.taskId)
  const review = async () => {
    const id = state.associated?.taskId
    if (!id) return
    const task = await window.api.revisionTasks.read(id).catch(() => undefined)
    if (!task) return setState("status", "未能读取修订稿，请重试。")
    setState("pane", "split")
    frame?.contentWindow?.postMessage({ kind: "workbench.revision-review", task }, props.config.origin)
  }
  const back = (context: DiscussionLink) => {
    setState("pane", "esg")
    const page = frame?.contentWindow
    if (!context.locator) {
      page?.postMessage({ kind: "openesg.return", version: 1 }, props.config.origin)
      return
    }
    const { workbench, project, stage, objectId } = context.locator
    page?.postMessage({ kind: "workbench.locate", locator: { workbench, project, stage, objectId } }, props.config.origin)
  }
  return (
    <div ref={workspace} class="esg-workspace" data-view={state.pane} data-layout={preferences.layout} data-environment={preferences.environment} data-floating-interaction={!!floating.gesture}>
      <section class="esg-html-pane" hidden={state.pane === "session"} aria-label={props.config.title}>
        <header class="esg-workspace-toolbar">
          <div class="esg-layout-switch" role="group" aria-label="工作台与会话布局">
            <button aria-pressed={preferences.layout === "stacked"} title="会话停靠在工作台底部；记住此选择" onClick={() => chooseLayout("stacked")}>
              <span class="esg-layout-icon esg-layout-icon-stacked" aria-hidden="true" />底部
            </button>
            <button aria-pressed={preferences.layout === "side-by-side"} title="会话停靠在工作台右侧；记住此选择" onClick={() => chooseLayout("side-by-side")}>
              <span class="esg-layout-icon" aria-hidden="true" />右侧
            </button>
            <button aria-pressed={preferences.layout === "floating"} title="应用内浮动窗口：可拖动、缩放，不离开 OpenCode 主窗口" onClick={() => chooseLayout("floating")}>
              <span class="esg-layout-icon esg-layout-icon-floating" aria-hidden="true" />浮动窗口
            </button>
          </div>
          <Show when={preferences.notice}><span class="esg-layout-notice" role="status">{preferences.notice}</span></Show>
          <Show when={state.associated && state.pane === "esg"}>
            <button onClick={() => setState("pane", "split")}>展开当前关联会话 →</button>
          </Show>
        </header>
        <div class="esg-iframe-region">
          <iframe ref={frame} title={props.config.title} src={props.config.entry}
            sandbox="allow-scripts allow-same-origin allow-downloads" allow="clipboard-write" />
        </div>
      </section>
      <section class="esg-native-pane" hidden={state.pane === "esg"} aria-label="OpenCode 会话工作区"
        style={isFloating() ? { left: `${floating.rect.x}px`, top: `${floating.rect.y}px`, width: `${floating.rect.width}px`, height: `${floating.rect.height}px` } : undefined}>
        <Show when={isFloating()}>
          <header class="esg-floating-toolbar">
            <button class="esg-floating-drag" title="拖动浮窗；方向键移动，Shift 加速" aria-label="移动会话浮窗"
              onPointerDown={(event) => start(event, "move")} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}
              onKeyDown={(event) => nudge(event, "move")}>
              <span aria-hidden="true">⠿</span>会话 · 应用内浮窗
            </button>
            <button class="esg-floating-dock" onClick={() => chooseLayout("side-by-side")}>停靠右侧</button>
          </header>
        </Show>
        <Show when={state.pending || state.associated}>
          {(context) => <header class="esg-conversation-context">
            <div>
              <strong title={context().source.title}>{context().source.title}</strong>
              <Show when={context().locator}>{(locator) =>
                <small>{locator().project} · 第 {locator().stage} 环节 · {locator().objectId}</small>
              }</Show>
            </div>
            <div class="esg-conversation-actions">
              <Show when={state.pane === "split"} fallback={<button onClick={() => setState("pane", "split")}>同屏查看工作台</button>}>
                <button onClick={openNativeWorkspace}>展开会话</button>
                <button onClick={() => setState("pane", "esg")}>收起会话</button>
              </Show>
              <Show when={state.associated && !state.pending}>
                <button onClick={() => back(context())}>回到正文</button>
                <Show when={context().taskId}><button disabled={activeTask()?.status !== "pending"} onClick={() => void review()}>审核修订稿</button></Show>
              </Show>
            </div>
          </header>}
        </Show>
        <div class="esg-native-content">{props.children}</div>
        <footer class="esg-conversation-tools">
          <small role="status">{state.status || (state.associated?.taskId ? "报告修订会话" : state.pending ? "OpenCode 讨论草稿" : "OpenCode 会话")}</small>
          <button aria-expanded={preferences.environment} onClick={() => setPreferences("environment", !preferences.environment)} title="展开或收起原生项目、工作目录和分支选择">工作环境 {preferences.environment ? "⌃" : "⌄"}</button>
        </footer>
        <Show when={isFloating()}>
          <button class="esg-floating-resize" aria-label="调整会话浮窗大小" title="拖动调整大小；方向键调整，Shift 加速"
            onPointerDown={(event) => start(event, "resize")} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}
            onKeyDown={(event) => nudge(event, "resize")}><span aria-hidden="true">◢</span></button>
        </Show>
      </section>
    </div>
  )
}

/** Uses the upstream public draft API; native session/timeline code is unchanged. */
export function ESGSessionBridge(props: { config: WorkbenchView }) {
  const tabs = useTabs()
  const server = useServer()
  const location = useLocation()
  const sdk = useServerSDK()
  // Also reveal native routes selected by keyboard/history, not only titlebar clicks.
  createEffect(on(() => `${location.pathname}${location.search}`, () => {
    if (!state.pending && state.pane !== "split") openNativeWorkspace()
  }, { defer: true }))
  onMount(() => {
    void Promise.resolve(server.ready.promise).then(() => server.projects.open(props.config.directory))
  })
  createEffect(on(() => state.pending, (pending) => {
    if (!pending) return
    const { directory } = props.config
    void (async () => {
      await Promise.all([server.ready.promise, tabs.ready.promise, tabs.recentReady.promise])
      server.projects.open(directory)
      const draft = await tabs.newDraft({ server: server.key, directory, source: { ...pending.source } }, pending.prompt)
      if (pending.taskId) {
        await window.api.revisionTasks.bind(pending.taskId, { draftId: draft.draftID })
        await refreshRevisions()
      }
      setState("pending", undefined)
    })().catch(() => {
      setState({ pending: undefined, status: "未能创建讨论草稿，请重试。" })
    })
  }))
  createEffect(on(() => state.openTask, (id) => {
    if (!id) return
    void (async () => {
      await Promise.all([server.ready.promise, tabs.ready.promise])
      const task = await window.api.revisionTasks.read(id)
      setState("pane", "split")
      if (task.sessionId) tabs.select({ type: "session", server: server.key, sessionId: task.sessionId })
      else {
        const existing = tabs.store.find((tab) => tab.type === "draft" && tab.draftID === task.draftId)
        if (existing) tabs.select(existing)
        else {
          const draft = await tabs.newDraft({ server: server.key, directory: props.config.directory, source: discussionSource(props.config.entry, task) }, taskPrompt(task))
          await window.api.revisionTasks.bind(task.id, { draftId: draft.draftID })
          await refreshRevisions()
        }
      }
    })().catch(() => setState("status", "未能打开修订会话，请重试。")).finally(() => setState("openTask", undefined))
  }))
  createEffect(() => {
    const draft = location.pathname === "/new-session"
      ? tabs.store.find((tab) => tab.type === "draft" && tab.draftID === location.query.draftId)
      : undefined
    const { business, directory, entry, origin } = props.config
    const source = draft?.type === "draft" && draft.directory === directory ? draft.source : undefined
    const locator = business && source ? parseDiscussionSource(source, entry, business) : undefined
    const task = draft?.type === "draft" ? state.tasks.find((item) => item.draftId === draft.draftID) : undefined
    if (!location.pathname.includes("/session/")) setState("associated", source && (locator || (!business && legacySource(source.href, origin))) ? { source, locator, taskId: task?.id } : undefined)
  })
  createEffect(on(() => [location.pathname, state.tasks.map((task) => task.id + ":" + task.sessionId).join("|")] as const, () => {
    const sessionID = location.pathname.match(/\/session\/([^/]+)$/)?.[1]
    if (!sessionID || !props.config.business) return
    const known = state.tasks.find((task) => task.sessionId === sessionID)
    const associate = (task: RevisionView) => setState("associated", { source: discussionSource(props.config.entry, task), locator: task, taskId: task.id })
    if (known) { associate(known); return }
    setState("associated", undefined)
    let stopped = false, checking = false, identified = false
    const client = sdk().createClient({ directory: props.config.directory, throwOnError: true })
    const identify = async () => {
      if (stopped || checking || identified) return
      checking = true
      try {
        const session = await client.session.get({ sessionID })
        if (session.data?.directory.replaceAll("\\", "/").toLowerCase() !== props.config.directory.replaceAll("\\", "/").toLowerCase()) return
        const messages = await client.session.messages({ sessionID })
        const first = messages.data?.find((message) => message.info.role === "user")
        if (!first || stopped) return
        const text = first.parts.filter((part) => part.type === "text").map((part) => part.text).join("\n")
        if (!text) return
        const id = revisionTaskId(text)
        if (!id) { identified = true; return }
        const task = await window.api.revisionTasks.bind(id, { sessionId: sessionID })
        identified = true
        if (stopped) return
        associate(task)
        await refreshRevisions()
      } catch { /* The first message may not have been admitted yet. Retry on the next session event. */ }
      finally { checking = false }
    }
    const unsubscribe = sdk().event.on(props.config.directory, () => void identify())
    void identify()
    onCleanup(() => { stopped = true; unsubscribe() })
  }))
  return null
}
