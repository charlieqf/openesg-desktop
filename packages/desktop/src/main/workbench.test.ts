import { describe, expect, test } from "bun:test"
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { isPDFPage, parseWorkbench, pdfByteRange, workbenchFile, workbenchPath, workbenchPaths } from "./workbench"

describe("workbench selection and sources", () => {
  test("selects just one workbench and keeps the legacy launch available", () => {
    expect(parseWorkbench(["electron"])).toBeUndefined()
    expect(parseWorkbench(["--workbench=esg"])).toBe("esg")
    expect(parseWorkbench(["--workbench=abs"])).toBe("abs")
    expect(() => parseWorkbench(["--workbench=other"])).toThrow()
    expect(() => parseWorkbench(["--workbench=esg", "--workbench=abs"])).toThrow()
  })

  test("separates project state from the delivery package", () => {
    const esg = workbenchPaths("esg", "roaming", "local")
    const abs = workbenchPaths("abs", "roaming", "local", process.cwd())
    expect(esg.view.directory).toBe(join("roaming", "IndustryWorkbench", "esg", "workspace"))
    expect(esg.dataRoot).toBe(join("local", "IndustryWorkbench", "packages", "esg"))
    expect(abs.view.directory).toBe(join("roaming", "IndustryWorkbench", "abs", "workspace"))
    expect(abs.dataRoot).toBe(process.cwd())
    expect(abs.view.title).toBe("ABS 工作台")
    expect(decodeURIComponent(abs.view.entry)).toEndWith("/05_第1期实编与三轮复核/全流程工作台.html")
  })

  test("resolves encoded cross-period paths inside the package", () => {
    const config = workbenchPaths("abs", "roaming", "local", process.cwd())
    const url = new URL("../../00_储架/报名%20材料%231.pdf#page=17", config.view.entry)
    expect(workbenchPath(config.dataRoot, "abs", url)).toBe(
      join(config.dataRoot, "ABS", "按募集说明书分项目", "00_储架", "报名 材料#1.pdf"),
    )
    expect(workbenchPath(config.dataRoot, "esg", url)).toBeUndefined()
    expect(workbenchPath(config.dataRoot, "abs", new URL("oc://abs/%2e%2e%5c另一期.pdf"))).toBeUndefined()
    expect(workbenchPath(config.dataRoot, "abs", new URL("oc://abs/%00.pdf"))).toBeUndefined()
    expect(workbenchPath(config.dataRoot, "abs", new URL("oc://abs/invalid%ZZ.pdf"))).toBeUndefined()
    expect(workbenchPath(config.dataRoot, "abs", new URL("https://abs/document.pdf"))).toBeUndefined()
  })

  test("calculates byte ranges for the Chromium PDF viewer", () => {
    expect(pdfByteRange("bytes=0-7", 100)).toEqual({ start: 0, end: 7 })
    expect(pdfByteRange("bytes=90-", 100)).toEqual({ start: 90, end: 99 })
    expect(pdfByteRange("bytes=-10", 100)).toEqual({ start: 90, end: 99 })
    expect(pdfByteRange("bytes=90-200", 100)).toEqual({ start: 90, end: 99 })
    expect(pdfByteRange("bytes=100-", 100)).toBeUndefined()
    expect(pdfByteRange("bytes=34-1", 100)).toBeUndefined()
    expect(pdfByteRange("bytes=0-0", 0)).toBeUndefined()
  })

  test("opens files only and accepts positive PDF page numbers", async () => {
    const temp = await mkdtemp(join(tmpdir(), "workbench-test-"))
    try {
      const root = await realpath(temp)
      const file = join(root, "原件.pdf")
      await writeFile(file, "%PDF")
      expect(await workbenchFile(root, file)).toBe(file)
      expect(await workbenchFile(root, root)).toBeUndefined()
      expect(await workbenchFile(root, join(root, "missing.pdf"))).toBeUndefined()
      expect(isPDFPage("")).toBe(true)
      expect(isPDFPage("#page=18")).toBe(true)
      expect(isPDFPage("#page=0")).toBe(false)
      expect(isPDFPage("#page=1-2")).toBe(false)
    } finally {
      await rm(temp, { recursive: true, force: true })
    }
  })
})
