import { readFile, realpath } from "node:fs/promises"
import { join } from "node:path"
import { app } from "electron"
import bridge from "../../prototype/workbench-bridge.js?raw"
import esgAdapter from "../../prototype/esg-delivery.js?raw"
import absAdapter from "../../prototype/abs-delivery.js?raw"
import suggestions from "../../prototype/workbench-suggestions.json"
import actions from "../../prototype/workbench-actions.json"
import suggestionStyles from "../../prototype/workbench-suggestions.css?raw"
import { parseWorkbench, workbenchEntries, workbenchFile, workbenchPath, workbenchPaths } from "./workbench"

export const workbenchDistribution = process.env.OPENCODE_WORKBENCH_DISTRIBUTION === "1"
const id = (() => {
  try {
    return parseWorkbench(process.argv)
  } catch (error) {
    if (!workbenchDistribution) throw error
  }
})()
export const workbench = id && workbenchPaths(
  id,
  app.getPath("appData"),
  process.env.LOCALAPPDATA || app.getPath("appData"),
  process.env[`WORKBENCH_${id.toUpperCase()}_DATA_ROOT`],
)

export function configureWorkbench() {
  process.env.OPENCODE_SIDECAR_V2 = "0"
  process.env.OPENCODE_DISABLE_AUTOUPDATE = "true"
  process.env.OPENCODE_DISABLE_MODELS_FETCH = "true"
  process.env.OPENCODE_DISABLE_PROJECT_CONFIG = "true"
}

export async function loadWorkbench() {
  if (!workbench) return
  const root = await realpath(workbench.dataRoot).catch(() => undefined)
  if (!root) throw new Error("找不到完整交付包目录。")
  const entry = new URL(workbench.view.entry)
  const path = workbenchPath(root, workbench.id, entry)
  const source = path && await workbenchFile(root, path)
  if (!source) throw new Error(`找不到入口文件 ${decodeURIComponent(entry.pathname.slice(1))}。`)
  if (workbenchDistribution && !process.env[`WORKBENCH_${workbench.id.toUpperCase()}_DATA_ROOT`]) {
    const manifest = await workbenchFile(root, join(root, "workbench-manifest.json"))
    if (!manifest) throw new Error("找不到资料清单，请运行资料部署脚本。")
    const data = JSON.parse(await readFile(manifest, "utf8"))
    if (data?.version !== 1 || data.workbench !== workbench.id || data.entry !== workbenchEntries[workbench.id]) {
      throw new Error("资料清单与当前工作台不匹配，请重新部署对应资料。")
    }
  }
  const folder = new URL(".", entry).pathname
  const suggestion = suggestions[workbench.id]
  const resource = JSON.stringify(suggestion).replaceAll("<", "\\u003c")
  const scripts = '<link rel="stylesheet" href="oc-workbench-suggestions.css">'
    + '<script type="application/json" id="oc-workbench-suggestion">' + resource + '</script>'
    + '<script type="application/json" id="oc-workbench-actions">' + JSON.stringify(actions).replaceAll("<", "\\u003c") + '</script>'
    + '<script src="oc-workbench.js"></script><script src="oc-workbench-bridge.js"></script><script src="oc-delivery.js"></script>'
  const assets = new Map<string, { body: string; type: string }>([
    [folder + "oc-workbench-bridge.js", { body: bridge, type: "text/javascript" }],
    [folder + "oc-delivery.js", { body: workbench.id === "esg" ? esgAdapter : absAdapter, type: "text/javascript" }],
    [folder + "oc-workbench-suggestions.css", { body: suggestionStyles, type: "text/css" }],
  ])
  const asset = (path: string, body: string, type: string) => assets.set(path, { body, type })
  if (workbench.id === "esg") {
    const original = await readFile(source, "utf8")
    const scriptsInPage = Array.from(original.matchAll(/<script>([\s\S]*?)<\/script>/gi))
    if (scriptsInPage.length !== 1) throw new Error("ESG 工作台的脚本结构已更改")
    const script = scriptsInPage[0]
    asset(entry.pathname, original.replace(script[0], () => scripts), "text/html")
    const writing = patchDeliveryScript(script[1], /^function editSave\(\)\{[^\r\n]+\}/m, "")
    const js = patchDeliveryScript(writing, "out+=draft(D.pages[r.id])",
      "out+=workbenchActions(r.id)+draft(D.pages[r.id])")
      .replace(
        "if(a==='save'){const ok=editSave();if(ok!==null){drawDetail();",
        "if(a==='save'){const ok=editSave();if(ok!==null){drawList(true);",
      )
      .replace(
        /(if\(a==='compose'\)\{)download\(([^\n]+?),new Blob\(\[([^\n]+?)\],\{type:'text\/html;charset=utf-8'\}\)\);msg\('已导出当前合成稿'\);/,
        "$1exportWorkbenchReport($2,$3);",
      )
      .replace(
        /const u=URL\.createObjectURL\(new Blob\(\['<!doctype html>'\+doc\.documentElement\.outerHTML\].*?setTimeout\(\(\)=>URL\.revokeObjectURL\(u\),60000\);/,
        "previewChapter(doc.documentElement.outerHTML);",
      )
      .replaceAll("href(fileURL(e.s),'打开原件 ↗')", "href(evidenceFile(e).href,'打开原件 ↗')")
      .replace("jump(6,ev.id,'查看证据定位 →')", "evidencePageLink(ev)+jump(6,ev.id,'查看证据定位 →')")
    asset(folder + "oc-workbench.js", js, "text/javascript")
  } else {
    const sourceRoot = join(root, "开发接入", "工作台源码")
    const [template, json, js, css] = await Promise.all(
      ["template.html", "project.json", "workbench.js", "workbench.css"].map(async (file) => {
        const path = await workbenchFile(root, join(sourceRoot, file))
        if (!path) throw new Error(`找不到工作台源码 ${file}。`)
        return readFile(path, "utf8")
      }),
    )
    const html = template
      .replace("<style>@@ABS_样式@@</style>", '<link rel="stylesheet" href="oc-workbench.css">')
      .replace("<script>@@ABS_脚本@@</script>", scripts)
      .replace("@@ABS_数据@@", () => json.replaceAll("</", "<\\/"))
    asset(entry.pathname, html, "text/html")
    const writing = patchDeliveryScript(js, /^ if\(b\.hasAttribute\('data-save-draft'\)\)\{[^\r\n]+\}/m,
      " if(b.hasAttribute('data-save-draft')){saveABSForm();return}")
    const business = patchDeliveryScript(writing, /\+fold\('与 ESG 原环节报表对照',tabular\(\[[^\n]+?\]\)\)/, "")
    const updated = patchDeliveryScript(business, "+editor(r,p)+pointAudit(k)",
      "+workbenchActions(r.id)+editor(r,p)+pointAudit(k)")
    asset(folder + "oc-workbench.js", updated.replace(
      /const href=URL\.createObjectURL\(new Blob\(\[html\].*?a\.download=('.*?\.html');a\.click\(\);setTimeout\(\(\)=>URL\.revokeObjectURL\(href\),30000\)/,
      "exportWorkbenchReport($1,html)",
    ), "text/javascript")
    // Keep all rows searchable and navigable while skipping layout and paint for offscreen rows.
    asset(folder + "oc-workbench.css", css + `
      body:has(#flow [data-stage="4"][aria-current="true"],
        #flow [data-stage="5"][aria-current="true"],
        #flow [data-stage="9"][aria-current="true"]) #list > .item {
        content-visibility: auto;
        contain-intrinsic-block-size: auto 92px;
      }
    `, "text/css")
  }

  return {
    assets,
    async file(url: URL) {
      const path = workbenchPath(root, workbench.id, url)
      if (path) return workbenchFile(root, path)
    },
  }
}

function patchDeliveryScript(source: string, anchor: string | RegExp, replacement: string) {
  const updated = source.replace(anchor, () => replacement)
  if (updated === source) throw new Error("交付包工作台的撰写脚本结构已更改")
  return updated
}
