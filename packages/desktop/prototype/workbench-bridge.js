const workbenchHost = "oc://renderer";

function exportWorkbenchReport(name, html) {
  window.parent.postMessage({ kind: "workbench.export-report", name, html }, workbenchHost);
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
