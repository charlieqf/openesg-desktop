(() => {
  if (window.parent === window) return;
  const host = "oc://renderer";

  document.addEventListener("click", (event) => {
    const link = event.target instanceof Element && event.target.closest('a[target="_blank"][href]');
    if (!link || link.hasAttribute("download")) return;
    const url = new URL(link.href);
    if (url.protocol !== "oc:" || url.host !== location.host) return;
    event.preventDefault();
    window.parent.postMessage({ kind: "workbench.open-source", href: url.href }, host);
  });

  window.addEventListener("message", (event) => {
    if (event.origin !== host || event.source !== window.parent) return;
    if (event.data?.kind === "workbench.source-failed") document.dispatchEvent(new Event("workbench.source-failed"));
  });
})();
