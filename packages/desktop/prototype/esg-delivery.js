document.addEventListener("workbench.source-failed", () => msg("无法打开原件"));
document.addEventListener("workbench.report-feedback", (event) => msg(event.detail));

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
