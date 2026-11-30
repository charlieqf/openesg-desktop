const workbenchHost = "oc://renderer";

function exportWorkbenchReport(name, html) {
  window.parent.postMessage({ kind: "workbench.export-report", name, html }, workbenchHost);
}

function workbenchActions() {
  return '<div class="util workbench-object-actions"><button type="button" class="ghost" data-workbench-suggestion>修改建议</button><button type="button" class="ghost" data-workbench-discuss>讨论</button></div>';
}

function sameWorkbenchObject(a, b) {
  return !!a && !!b && a.workbench === b.workbench && a.project === b.project
    && a.stage === b.stage && a.objectId === b.objectId;
}

function applyWorkbenchSuggestion(adapter, snapshot, replacement) {
  const current = adapter.context();
  if (!sameWorkbenchObject(current, snapshot)) return "other";
  if (current.body === replacement) return "applied";
  if (current.body !== snapshot.body) return "stale";
  if (adapter.dirty()) return "dirty";
  return adapter.save(snapshot.objectId, replacement) ? "saved" : "failed";
}

function mountWorkbenchActions(adapter) {
  const resource = JSON.parse(document.getElementById("oc-workbench-suggestion").textContent);
  const project = { workbench: location.host, project: resource.project };
  const locator = { ...project, stage: resource.stage, objectId: resource.objectId };
  const selection = () => ({ ...project, ...adapter.selection() });
  const context = () => {
    if (!sameWorkbenchObject(locator, selection())) return;
    return { ...locator, ...adapter.read(resource) };
  };
  const messages = {
    other: "已切换撰写要点。请回到原要点或关闭建议。",
    stale: "正文在打开对比后已更新。请刷新对比，再决定是否应用。",
    dirty: "当前表单有未保存的编辑。请先保存或撤销编辑。",
    applied: "当前正文已包含这项修改。",
    failed: "未能保存。请重试。",
  };

  let dialog;
  function showSuggestion(snapshot, refreshed = false) {
    dialog?.remove();
    dialog = document.createElement("dialog");
    dialog.className = "workbench-suggestion";
    dialog.setAttribute("aria-labelledby", "workbench-suggestion-heading");
    dialog.innerHTML = `
      <div class="workbench-suggestion-header"><h2 id="workbench-suggestion-heading">修改建议</h2><button type="button" class="ghost" data-close>关闭</button></div>
      <div class="workbench-suggestion-content">
        <h3 data-object></h3>
        <p data-problem></p>
        <p data-advice></p>
        <details open><summary>查看依据</summary><ul data-evidence></ul></details>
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
    dialog.querySelector("[data-problem]").textContent = resource.problem;
    dialog.querySelector("[data-advice]").textContent = resource.advice;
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
    showWorkbenchComparison(dialog, snapshot.body, resource.body);
    const status = dialog.querySelector('[role="status"]');
    const apply = dialog.querySelector("[data-apply]");
    const refresh = dialog.querySelector("[data-refresh]");
    if (refreshed) status.textContent = "已刷新对比。";
    if (snapshot.body === resource.body) {
      status.textContent = messages.applied;
      apply.disabled = true;
    }
    const close = () => dialog.close();
    dialog.addEventListener("keydown", (event) => {
      if (event.key === "Escape") close();
    });
    dialog.querySelector("[data-close]").onclick = close;
    dialog.querySelector("[data-dismiss]").onclick = close;
    refresh.onclick = () => {
      const current = context();
      if (sameWorkbenchObject(current, snapshot)) return showSuggestion(current, true);
      status.textContent = messages.other;
    };
    apply.onclick = () => {
      const result = applyWorkbenchSuggestion({ ...adapter, context }, snapshot, resource.body);
      if (result === "saved") {
        close();
        adapter.notice("修改已应用并保存");
        return;
      }
      status.textContent = messages[result];
      refresh.hidden = result !== "stale";
      if (result === "applied") apply.disabled = true;
    };
    dialog.addEventListener("close", (event) => event.currentTarget.remove(), { once: true });
    document.body.append(dialog);
    dialog.show();
  }

  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-workbench-suggestion], [data-workbench-discuss]");
    if (!button) return;
    const current = context();
    if (!current) return;
    if (button.hasAttribute("data-workbench-suggestion")) return showSuggestion(current);
    if (window.parent === window) return;
    window.parent.postMessage({
      ...current,
      evidence: current.evidence.map(({ href, ...evidence }) => evidence),
      kind: "workbench.discuss",
    }, workbenchHost);
  });
  window.addEventListener("message", (event) => {
    if (event.origin !== workbenchHost || event.source !== window.parent || event.data?.kind !== "workbench.locate") return;
    const target = event.data.locator;
    if (target?.workbench !== locator.workbench || target.project !== locator.project) return;
    if (sameWorkbenchObject(target, selection())) return;
    if (adapter.dirty()) return adapter.notice("请先保存或撤销当前编辑，再返回关联要点");
    adapter.locate(target);
  });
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
