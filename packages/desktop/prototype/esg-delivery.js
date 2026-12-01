document.addEventListener("workbench.source-failed", () => msg("无法打开原件"));
document.addEventListener("workbench.report-feedback", (event) => msg(event.detail));

const esgEditFields = ["title", "lead", "body", "extra"];

function editSave() {
  if (stage !== 8) return false;
  return saveESGRevision(rid, Object.fromEntries(esgEditFields.map((key) => [key, $("ed" + key).value.trim()])));
}

function saveESGRevision(id, changes) {
  const page = D.pages[id];
  const effective = { ...page, ...saved.edits[id] };
  const revision = Object.fromEntries(esgEditFields.map((key) => [key, changes[key] ?? effective[key]]));
  if (!revision.title || !revision.body) {
    msg("请保留标题和正文");
    return null;
  }
  if (esgEditFields.every((key) => revision[key] === effective[key])) return false;
  const previous = saved;
  saved = { ...saved, edits: { ...saved.edits, [id]: revision }, decisions: { ...saved.decisions } };
  delete saved.decisions[token(8, id)];
  delete saved.decisions[token(9, "C" + page.n)];
  delete saved.decisions[token(10, "总量")];
  if (persist()) return true;
  saved = previous;
  return null;
}

mountWorkbenchActions({
  selection: () => ({ stage, objectId: current()?.id }),
  read(resource) {
    const page = { ...D.pages[rid], ...saved.edits[rid] };
    const evidence = rid === resource.objectId ? resource.evidence : (page.refs || []).map(([id, location]) => ({ id, location, note: "请按所列位置核对原件。" }));
    return {
      title: page.title,
      stageName: stages[stage - 1],
      body: page.body,
      requirements: rid === resource.objectId ? resource.requirements || "" : "",
      evidence: evidence.map(({ id, location, page, note, excerpt }) => {
        const url = new URL(fileURL(id));
        if (page) url.hash = "page=" + page;
        return { id, title: D.sources[id]?.name || id, location, note, excerpt, href: url.href };
      }),
    };
  },
  dirty() {
    const point = { ...D.pages[rid], ...saved.edits[rid] };
    return esgEditFields.some((key) => $("ed" + key) && $("ed" + key).value !== (point[key] ?? "").replace(/\r\n?/g, "\n"))
      || ($("note") && $("note").value !== (saved.decisions[token(stage, rid)]?.note || ""));
  },
  save(id, body) {
    if (!saveESGRevision(id, { body })) return false;
    drawList(true);
    return true;
  },
  locate({ stage, objectId }) {
    if (idMap[stage - 1]?.has(objectId)) go(stage, objectId);
  },
  notice: msg,
});

function evidenceFile(evidence) {
  const url = new URL(fileURL(evidence.s));
  if (!url.pathname.toLowerCase().endsWith(".pdf")) return url;
  const page = evidence.loc.match(/第\s*([1-9]\d*)(?:[–—-]\d+)?\s*[页頁]/)?.[1]
    ?? evidence.loc.match(/^([1-9]\d*)(?=$|[–—、-])/)?.[1];
  if (page) url.hash = "page=" + page;
  return url;
}

function evidencePageLink(evidence) {
  const url = evidenceFile(evidence);
  return url.hash ? href(url.href, "打开原件 ↗") : "";
}

function previewChapter(html) {
  const dialog = document.createElement("dialog");
  dialog.style.cssText = "width:92vw;height:90vh;padding:12px;border:1px solid #bbb";
  const close = document.createElement("button");
  close.textContent = "关闭预览";
  close.onclick = () => dialog.close();
  const frame = document.createElement("iframe");
  frame.title = "本章预览";
  frame.style.cssText = "display:block;width:100%;height:calc(100% - 32px);border:0";
  frame.sandbox = "";
  frame.srcdoc = "<!doctype html>" + html;
  dialog.append(close, frame);
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
}
