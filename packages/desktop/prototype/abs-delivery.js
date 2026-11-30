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
