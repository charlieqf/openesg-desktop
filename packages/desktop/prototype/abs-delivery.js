document.addEventListener("workbench.source-failed", () => {
  const notice = document.getElementById("toast");
  notice.textContent = "无法打开原件";
  notice.hidden = false;
  setTimeout(() => { notice.hidden = true; }, 3000);
});
