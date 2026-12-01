import { describe, expect, test } from "bun:test"
import { createContext, runInContext } from "node:vm"
import suggestions from "./workbench-suggestions.json"

const bridge = await Bun.file(new URL("./workbench-bridge.js", import.meta.url)).text()
const esg = await Bun.file(new URL("./esg-delivery.js", import.meta.url)).text()
const abs = await Bun.file(new URL("./abs-delivery.js", import.meta.url)).text()

function page(workbench: keyof typeof suggestions) {
  const resource = suggestions[workbench]
  const controls: Record<string, { value: string }> = {
    edtitle: { value: "当前标题" }, edbody: { value: "当前正文" }, edlead: { value: "目前导语" }, edextra: { value: "" },
  }
  const original = { title: "当前标题", body: "当前正文", lead: "目前导语", extra: "" }
  const detail = { scrollTop: 24, querySelector: () => null }
  const document = {
    baseURI: `oc://${workbench}/workbench.html`,
    getElementById: (id: string) => id === "oc-workbench-suggestion" ? { textContent: JSON.stringify(resource) } : controls[id],
    addEventListener() {},
  }
  const decisions = { "8|Y033": { note: "点位" }, "9|C06": { note: "章" }, "10|总量": { note: "总量" }, "8|Y032": { note: "其他" } }
  const decisionsABS = { "7:F001": "已人工核对", "8:C00": "附条件" }
  const writes: unknown[] = []
  const context = createContext({
    document,
    window: { addEventListener() {} },
    location: { host: workbench },
    URL,
    $: (id: string) => id === "detail" ? detail : controls[id],
    D: { pages: { Y033: { ...original, n: "06" } }, sources: Object.fromEntries(resource.evidence.map(({ id }) => [id, { name: id }])),
      files: Object.fromEntries(resource.evidence.map(({ id }) => [id, `../${id}.pdf`])), stages: Array(10).fill("逐点撰写") },
    X: { src: Object.fromEntries(resource.evidence.map(({ id }) => [id, { name: id }])) },
    points: { F001: { ch: 0 } },
    original,
    decisions,
    decisionsABS,
    writes,
    resource,
    project: { project: resource.project, workbench },
    allowWrite: true,
    controls,
    tableRows: [
      { cells: [{ textContent: "列一" }, { textContent: "列二" }] },
      { cells: [{ textContent: "修订单元格" }, { textContent: "—" }] },
    ],
  })
  const run = (code: string) => runInContext(code, context)
  run(`
    window.parent = window;
    let stage = ${workbench === "esg" ? 8 : 7}, rid = "${resource.objectId}", redraws = 0;
    let saved = { edits: {}, decisions };
    const states = decisionsABS, drafts = {}, reviewInfo = {}, stages = D.stages;
    const token = (stage, id) => stage + "|" + id, current = () => ({ id: rid });
    const selected = () => ({ id: rid, point: rid }), fileURL = id => "oc://esg/" + id + ".pdf";
    const working = id => ({ ...original, ...drafts[id] }), masterRows = new Map([[rid, original]]);
    const drawList = () => ++redraws, draw = () => ++redraws;
    const persist = (...args) => {
      if (!allowWrite) return false;
      writes.push(structuredWrite(args.length ? args : saved));
      return true;
    };
    const structuredWrite = value => JSON.parse(JSON.stringify(value));
    const msg = () => {};
  `)
  run(bridge)
  run("mountWorkbenchActions = (adapter) => { globalThis.adapter = adapter }")
  run(workbench === "esg" ? esg : abs)
  run(`
    const source = { ...adapter, context: () => ({ ...project, ...adapter.selection(), ...adapter.read(resource) }) };
    const snapshot = source.context();
    const apply = (comparison = snapshot) => applyWorkbenchSuggestion(source, comparison, resource.body);
  `)
  return { run, writes, resource }
}

describe("delivery revision behavior", () => {
  for (const workbench of ["esg", "abs"] as const) {
    test(`${workbench} guards changes in selection, stale comparisons, unsaved fields and duplicate application`, () => {
      const { run, writes } = page(workbench)
      expect(run("adapter.selection().stage")).toBe(8)
      expect(run("stage--; apply()")).toBe("other")
      expect(run("stage++; rid = '其他对象'; apply()")).toBe("other")
      expect(run("rid = resource.objectId; controls.edlead.value = '待保存'; apply()")).toBe("dirty")
      expect(writes).toHaveLength(0)
      expect(run(workbench === "esg"
        ? "controls.edbody.value = '另一次修改'; editSave()"
        : "controls.edbody.value = '另一次修改'; saveABSForm()")).not.toBe(false)
      expect(run("apply()")).toBe("stale")
      expect(run("source.context().body")).toBe("另一次修改")
      expect(run("apply(source.context())")).toBe("saved")
      run("controls.edbody.value = resource.body")
      expect(run("apply()")).toBe("applied")
      expect(run("source.context().body === resource.body")).toBe(true)
      expect(writes).toHaveLength(2)
    })
    test(`${workbench} blocks an unchanged candidate while other fields have unsaved edits`, () => {
      const { run, writes } = page(workbench)
      run("controls.edbody.value = resource.body")
      run(workbench === "esg" ? "editSave()" : "saveABSForm()")
      run("controls.edlead.value = '尚未保存的导语'")
      expect(run("apply(source.context())")).toBe("dirty")
      expect(writes).toHaveLength(1)
      expect(run("controls.edlead.value")).toBe("尚未保存的导语")
    })
  }

  test("ESG manual save trims fields, applies original invalidations and rolls back a failed write", () => {
    const { run, writes, resource } = page("esg")
    expect(run("allowWrite = false; apply()")).toBe("failed")
    expect(run("source.context().body")).toBe("当前正文")
    expect(run("Object.keys(saved.decisions)")).toEqual(["8|Y033", "9|C06", "10|总量", "8|Y032"])
    expect(run("allowWrite = true; controls.edbody.value = ' '; editSave()")).toBeNull()
    expect(run("controls.edbody.value = ' 已编辑 '; editSave()")).toBe(true)
    expect(run("editSave()")).toBe(false)
    expect(run("Object.keys(saved.decisions)")).toEqual(["8|Y032"])
    expect(run("saved.edits.Y033.body")).toBe("已编辑")
    run("controls.edbody.value = '已编辑'")
    expect(run("apply(source.context())")).toBe("saved")
    expect(run("saved.edits.Y033")).toEqual({ title: "当前标题", body: resource.body, lead: "目前导语", extra: "" })
    expect(run("redraws")).toBe(1)
    expect(writes).toHaveLength(2)
  })

  test("ABS preserves review state, other fields and scroll position through the same save as its form", () => {
    const { run, writes, resource } = page("abs")
    expect(run("allowWrite = false; apply()")).toBe("failed")
    expect(run("source.context().body")).toBe("当前正文")
    expect(run("redraws")).toBe(0)
    run("allowWrite = true; controls.edextra.value = ' 原样保存 '; saveABSForm()")
    expect(run("apply(source.context())")).toBe("saved")
    expect(run("drafts.F001")).toEqual({ title: "当前标题", body: resource.body, lead: "目前导语", extra: " 原样保存 " })
    expect(run("states")).toEqual({ "7:F001": "已人工核对", "8:C00": "附条件" })
    expect(run("$('detail').scrollTop")).toBe(24)
    expect(run("redraws")).toBe(2)
    expect(writes).toHaveLength(2)
  })

  test("ABS manual form still saves an edited table and keeps untouched cell types", () => {
    const { run } = page("abs")
    run(`
      original.table = { head: ["列一", "列二"], rows: [[42, null]] };
      controls.editgrid = { querySelectorAll: () => tableRows };
      saveABSForm();
    `)
    expect(run("drafts.F001.table")).toEqual({ head: ["列一", "列二"], rows: [["修订单元格", null]] })
    expect(run("drafts.F001.tableChanged")).toBe(true)
  })
})
