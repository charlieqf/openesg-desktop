let noticeTimer;
function showWorkbenchNotice(message) {
  const notice = document.getElementById("toast");
  notice.textContent = message;
  notice.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 3000);
}
document.addEventListener("workbench.source-failed", () => showWorkbenchNotice("无法打开原件"));
document.addEventListener("workbench.report-feedback", (event) => showWorkbenchNotice(event.detail));

const absEditFields = ["title", "lead", "body", "extra"];

function absFormTable(old) {
  const [head, ...rows] = Array.from($("editgrid").querySelectorAll("tr"), (row, i) =>
    Array.from(row.cells, (cell, j) => {
      const value = (i ? old.rows[i - 1] : old.head)[j];
      return cell.textContent === String(value ?? "—") ? value : cell.textContent;
    }));
  return { head, rows };
}

function saveABSForm() {
  const id = selected().point;
  const content = Object.fromEntries(absEditFields.map((key) => [key, $("ed" + key).value]));
  const old = working(id).table;
  if (old) content.table = absFormTable(old);
  saveABSRevision(id, content);
}

function saveABSRevision(id, changes) {
  const next = { ...drafts[id], ...changes };
  if (next.table) next.tableChanged = JSON.stringify(next.table) !== JSON.stringify(masterRows.get(id).table);
  if (!persist("abs-first-writing-revisions", { ...drafts, [id]: next })) return false;
  drafts[id] = next;
  const pos = $("detail").scrollTop;
  draw();
  $("detail").scrollTop = pos;
  const mark = $("detail").querySelector("[data-save-draft]");
  if (mark) mark.textContent = "已保存本机修订";
  return true;
}

mountWorkbenchActions({
  selection: () => ({ stage: stage + 1, objectId: selected()?.id }),
  read(resource) {
    const point = working(selected().point);
    const chapter = X.chapters?.[points[selected().point]?.ch];
    const evidence = selected().id === resource.objectId ? resource.evidence : (selected().ref?.match(/S\d{3}(?::[^;；|,，\s]+)?/g) || []).map(ref => ({ id: ref.slice(0, 4), location: ref.slice(5) || "原件", note: "请按所列位置核对原件。" })).filter(item => D.files[item.id]);
    return {
      title: point.title || selected().t,
      stageName: D.stages[stage],
      body: point.body,
      requirements: chapter ? [chapter.prompt, chapter.task].filter(Boolean).join("\n") : "",
      evidence: evidence.map(({ id, location, page, note, excerpt }) => {
        const url = new URL(D.files[id], document.baseURI);
        if (page) url.hash = "page=" + page;
        return { id, title: X.src[id]?.name || id, location, note, excerpt, href: url.href };
      }),
    };
  },
  dirty() {
    const row = selected();
    const point = row?.point ? working(row.point) : {};
    return absEditFields.some((key) => $("ed" + key) && $("ed" + key).value !== (point[key] ?? "").replace(/\r\n?/g, "\n"))
      || ($("editgrid") && JSON.stringify(absFormTable(point.table)) !== JSON.stringify(point.table))
      || ($("note") && $("note").value !== (reviewInfo[noteKey(row)]?.note || ""));
  },
  save: (id, body) => saveABSRevision(id, { body }),
  locate({ stage, objectId }) {
    if (index[stage - 1]?.has(objectId)) navigate(stage - 1, objectId);
  },
  notice: showWorkbenchNotice,
});
