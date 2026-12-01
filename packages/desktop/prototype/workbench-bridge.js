const workbenchHost = "oc://renderer";

function exportWorkbenchReport(name, html) {
  window.parent.postMessage({ kind: "workbench.export-report", name, html }, workbenchHost);
}

let workbenchRevisionTasks = [];
const revisionLabels = { discussing: "讨论中", pending: "待审核", applied: "已应用", dismissed: "未采用" };
const workbenchEscape = value => String(value).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

function workbenchTaskRows(objectId) {
  const tasks = workbenchRevisionTasks.filter(task => task.stage === 8 && task.objectId === objectId);
  if (!tasks.length) return "";
  return '<strong>修订任务</strong>' + tasks.map(task => '<div class="workbench-task-row"><button type="button" class="ghost" data-revision-open="' + task.id + '">' + workbenchEscape(task.name) + '</button><span>' + revisionLabels[task.status] + '</span><time>' + new Date(task.updated).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) + '</time>' + (task.status === 'pending' ? '<button type="button" class="ghost" data-revision-review="' + task.id + '">审核修订稿</button>' : '') + '</div>').join('');
}

function workbenchActions(objectId) {
  const resource = JSON.parse(document.getElementById("oc-workbench-suggestion").textContent);
  const actions = JSON.parse(document.getElementById("oc-workbench-actions").textContent);
  return '<div class="util workbench-object-actions"><details class="workbench-task-menu"><summary>会话修订 ▾</summary><div>'
    + actions.map(action => '<button type="button" class="ghost" data-revision-action="' + action.id + '">' + workbenchEscape(action.name) + '</button>').join('')
    + '</div></details>' + (objectId === resource.objectId ? '<button type="button" class="ghost" data-workbench-suggestion>修改建议</button>' : '')
    + '</div><div class="workbench-task-list" data-revision-list="' + workbenchEscape(objectId) + '">' + workbenchTaskRows(objectId) + '</div>';
}

function sameWorkbenchObject(a, b) {
  return !!a && !!b && a.workbench === b.workbench && a.project === b.project
    && a.stage === b.stage && a.objectId === b.objectId;
}

function applyWorkbenchSuggestion(adapter, snapshot, replacement) {
  const current = adapter.context();
  if (!sameWorkbenchObject(current, snapshot)) return "other";
  if (adapter.dirty()) return "dirty";
  if (current.body === replacement) return "applied";
  if (current.body !== snapshot.body) return "stale";
  return adapter.save(snapshot.objectId, replacement) ? "saved" : "failed";
}

function mountWorkbenchActions(adapter) {
  const resource = JSON.parse(document.getElementById("oc-workbench-suggestion").textContent);
  const project = { workbench: location.host, project: resource.project };
  const locator = { ...project, stage: resource.stage, objectId: resource.objectId };
  const selection = () => ({ ...project, ...adapter.selection() });
  const viewKey = "industry-workbench-view-v1";
  try {
    const view = JSON.parse(localStorage.getItem(viewKey));
    if (Number.isInteger(view?.stage) && view.stage >= 1 && view.stage <= 10 && typeof view.objectId === "string") {
      adapter.locate(view);
    }
  } catch {}
  window.addEventListener("pagehide", () => {
    const { stage, objectId } = adapter.selection();
    try { localStorage.setItem(viewKey, JSON.stringify({ stage, objectId })); } catch {}
  });
  const context = () => {
    if (selection().stage !== 8 || !selection().objectId) return;
    return { ...selection(), ...adapter.read(resource) };
  };
  const messages = {
    other: "已切换撰写要点。请回到原要点或关闭建议。",
    stale: "正文在打开对比后已更新。请刷新对比，再决定是否应用。",
    dirty: "当前表单有未保存的编辑。请先保存或撤销编辑。",
    applied: "当前正文已包含这项修改。",
    failed: "未能保存。请重试。",
  };

  const requests = new Map();
  let requestId = 0;
  const request = (method, data = {}) => new Promise((resolve, reject) => {
    const id = ++requestId;
    requests.set(id, { resolve, reject });
    window.parent.postMessage({ kind: "workbench.revision-rpc", requestId: id, method, ...data }, workbenchHost);
  });
  let dialog, reviewing;
  function showSuggestion(snapshot, refreshed = false, task) {
    dialog?.remove();
    reviewing = task;
    const candidate = task ? task.candidate : resource.body;
    if (!candidate) return adapter.notice("尚未收到修订稿");
    dialog = document.createElement("dialog");
    dialog.className = "workbench-suggestion";
    dialog.setAttribute("aria-labelledby", "workbench-suggestion-heading");
    dialog.innerHTML = `
      <div class="workbench-suggestion-header"><h2 id="workbench-suggestion-heading">修改建议</h2><button type="button" class="ghost" data-close>关闭</button></div>
      <div class="workbench-suggestion-content">
        <h3 data-object></h3>
        <p data-problem></p>
        <p data-advice></p>
        <details${task ? "" : " open"}><summary>查看依据</summary><ul data-evidence></ul></details>
        <div class="workbench-comparison">
          <section><h3>当前正文</h3><div data-before></div></section>
          <section><h3>建议正文</h3><div data-after></div></section>
        </div>
      </div>
      <div class="workbench-suggestion-footer">
        <p role="status"></p>
        <div><button type="button" class="ghost" data-refresh hidden>刷新对比</button>
        <button type="button" class="ghost" data-dismiss>不采用</button>
        <button type="button" class="solid" data-apply>应用并保存</button></div>
      </div>`;
    dialog.querySelector("[data-object]").textContent = snapshot.objectId + " · " + snapshot.title;
    dialog.querySelector("#workbench-suggestion-heading").textContent = task ? "审核修订稿" : "修改建议";
    dialog.querySelector("[data-problem]").textContent = task ? task.name : resource.problem;
    dialog.querySelector("[data-advice]").textContent = task ? "核对当前正文与修订正文，确认后应用并保存。" : resource.advice;
    for (const evidence of snapshot.evidence) {
      const item = document.createElement("li");
      const link = document.createElement("a");
      link.target = "_blank";
      link.rel = "noopener";
      link.href = evidence.href;
      link.textContent = evidence.id + " · " + evidence.title + " · " + evidence.location + " ↗";
      const note = document.createElement("div");
      note.textContent = evidence.note;
      item.append(link, note);
      dialog.querySelector("[data-evidence]").append(item);
    }
    showWorkbenchComparison(dialog, snapshot.body, candidate);
    const status = dialog.querySelector('[role="status"]');
    const apply = dialog.querySelector("[data-apply]");
    const refresh = dialog.querySelector("[data-refresh]");
    if (refreshed) status.textContent = "已刷新对比。";
    if (snapshot.body === candidate && !task) {
      status.textContent = messages.applied;
      apply.disabled = true;
    }
    if (task && task.base !== snapshot.body) {
      status.textContent = "正文已在页面修改，请基于最新正文重新发起任务。";
      apply.disabled = true;
    }
    const close = () => dialog.close();
    dialog.addEventListener("keydown", (event) => {
      if (event.key === "Escape") close();
    });
    dialog.querySelector("[data-close]").onclick = close;
    dialog.querySelector("[data-dismiss]").onclick = async () => {
      if (!task) return close();
      try { await request("handle", { id: task.id, candidate, result: "dismissed" }); close(); }
      catch { status.textContent = "未能保存处理结果，请重试。"; }
    };
    refresh.onclick = async () => {
      const current = context();
      if (sameWorkbenchObject(current, snapshot)) {
        try { return showSuggestion(current, true, task ? await request("read", { id: task.id }) : undefined); }
        catch { status.textContent = "未能读取修订稿，请重试。"; return; }
      }
      status.textContent = messages.other;
    };
    apply.onclick = async () => {
      apply.disabled = true;
      if (task) {
        try {
          const latest = await request("read", { id: task.id });
          if (latest.candidate !== candidate) {
            status.textContent = "助手已更新修订稿，请刷新对比。";
            refresh.hidden = false;
            return;
          }
        } catch { status.textContent = "未能读取修订稿，请重试。"; apply.disabled = false; return; }
      }
      const result = applyWorkbenchSuggestion({ ...adapter, context }, snapshot, candidate);
      if (result === "saved" || (task && result === "applied")) {
        if (task) {
          try { await request("handle", { id: task.id, candidate, result: "applied" }); }
          catch { status.textContent = "正文已保存，任务状态未更新，请重试。"; apply.disabled = false; return; }
        }
        close();
        adapter.notice("修改已应用并保存");
        return;
      }
      status.textContent = messages[result];
      refresh.hidden = result !== "stale";
      apply.disabled = result === "applied";
    };
    dialog.addEventListener("close", (event) => { event.currentTarget.remove(); reviewing = undefined; }, { once: true });
    document.body.append(dialog);
    dialog.show();
  }

  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-workbench-suggestion], [data-revision-action], [data-revision-open], [data-revision-review]");
    if (!button) return;
    if (button.hasAttribute("data-revision-open")) {
      window.parent.postMessage({ kind: "workbench.revision-open", id: button.dataset.revisionOpen }, workbenchHost);
      return;
    }
    if (button.hasAttribute("data-revision-review")) {
      request("read", { id: button.dataset.revisionReview }).then(openReview, () => adapter.notice("未能读取修订稿，请重试。"));
      return;
    }
    const current = context();
    if (!current) return;
    if (button.hasAttribute("data-workbench-suggestion")) return showSuggestion(current);
    if (window.parent === window) return;
    if (adapter.dirty()) return adapter.notice("请先保存或撤销当前编辑");
    button.closest("details")?.removeAttribute("open");
    window.parent.postMessage({
      ...current,
      action: button.dataset.revisionAction,
      requirements: current.requirements || "",
      evidence: current.evidence.map(({ href, ...evidence }) => evidence),
      kind: "workbench.revision-task",
    }, workbenchHost);
  });
  function openReview(task) {
    if (adapter.dirty()) return adapter.notice("请先保存或撤销当前编辑，再审核修订稿");
    if (!sameWorkbenchObject(task, selection())) adapter.locate(task);
    const current = context();
    if (sameWorkbenchObject(task, current)) showSuggestion(current, false, task);
  }
  window.addEventListener("message", (event) => {
    if (event.origin !== workbenchHost || event.source !== window.parent) return;
    if (event.data?.kind === "workbench.revision-response") {
      const pending = requests.get(event.data.requestId);
      requests.delete(event.data.requestId);
      if (pending) event.data.error ? pending.reject(new Error(event.data.error)) : pending.resolve(event.data.value);
      return;
    }
    if (event.data?.kind === "workbench.revision-notice") return adapter.notice(event.data.message);
    if (event.data?.kind === "workbench.revision-review") return openReview(event.data.task);
    if (event.data?.kind === "workbench.revisions") {
      workbenchRevisionTasks = event.data.tasks;
      document.querySelectorAll("[data-revision-list]").forEach(element => { element.innerHTML = workbenchTaskRows(element.dataset.revisionList); });
      const latest = reviewing && workbenchRevisionTasks.find(task => task.id === reviewing.id);
      if (dialog?.open && latest && latest.candidate !== reviewing.candidate) {
        dialog.querySelector('[role="status"]').textContent = "助手已更新修订稿，请刷新对比。";
        dialog.querySelector("[data-apply]").disabled = true;
        dialog.querySelector("[data-refresh]").hidden = false;
      }
      return;
    }
    if (event.data?.kind !== "workbench.locate") return;
    const target = event.data.locator;
    if (target?.workbench !== locator.workbench || target.project !== locator.project) return;
    if (sameWorkbenchObject(target, selection())) return;
    if (adapter.dirty()) return adapter.notice("请先保存或撤销当前编辑，再返回关联要点");
    adapter.locate(target);
  });
  if (window.parent !== window) window.parent.postMessage({ kind: "workbench.revisions-ready" }, workbenchHost);
}

function showWorkbenchComparison(dialog, before, after) {
  const sentences = (body) => body.match(/[^。！？\n]+[。！？]*|[。！？]+|\n+/g) || [];
  const current = sentences(before), suggested = sentences(after);
  for (const [target, parts, other, tag] of [
    [dialog.querySelector("[data-before]"), current, suggested, "del"],
    [dialog.querySelector("[data-after]"), suggested, current, "ins"],
  ]) {
    for (const part of parts) {
      if (!part.trim() || other.includes(part)) {
        target.append(part);
        continue;
      }
      const change = document.createElement(tag);
      change.textContent = part;
      target.append(change);
    }
  }
}

(() => {
  if (window.parent === window) return;

  document.addEventListener("click", (event) => {
    const link = event.target instanceof Element && event.target.closest('a[target="_blank"][href]');
    if (!link || link.hasAttribute("download")) return;
    const url = new URL(link.href);
    if (url.protocol !== "oc:" || url.host !== location.host) return;
    event.preventDefault();
    window.parent.postMessage({ kind: "workbench.open-source", href: url.href }, workbenchHost);
  });

  window.addEventListener("message", (event) => {
    if (event.origin !== workbenchHost || event.source !== window.parent) return;
    if (event.data?.kind === "workbench.source-failed") document.dispatchEvent(new Event("workbench.source-failed"));
    if (event.data?.kind !== "workbench.report-result") return;
    const result = event.data.result;
    const message = result.status === "opened" ? "报告已导出并打开"
      : result.status === "saved" ? "报告已导出，未能打开。文件位置：" + result.path
      : "导出报告失败，请重试";
    document.dispatchEvent(new CustomEvent("workbench.report-feedback", { detail: message }));
  });
})();
