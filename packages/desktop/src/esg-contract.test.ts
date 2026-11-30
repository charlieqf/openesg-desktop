import { describe, expect, test } from "bun:test"
import { discussionPrompt, discussionSource, parseDiscussionSource, parseWorkbenchDiscussion } from "./esg-contract"
import { workbenchPaths } from "./main/workbench"

for (const [workbench, objectId, title, sourceId, location] of [
  ["esg", "Y033", "排放下降與用量下降要分開追蹤", "S155", "2025 总表!C27"],
  ["abs", "F001", "项目和登记", "S122", "PDF 第 2 页"],
] as const) {
  const config = workbenchPaths(workbench, "roaming", "local").view
  const project = config.business!
  const message = {
    kind: "workbench.discuss", ...project, stage: 8, objectId, title, stageName: "逐点撰写",
    body: "已经保存的修订",
    evidence: [{ id: sourceId, title: "来源文件", location, note: "原件核对依据", href: "ignored" }],
    deliveryPackage: { ignored: true },
  }

  describe(workbench, () => {
    test("prefills only the current discussion context", () => {
      const context = parseWorkbenchDiscussion(message, project)!
      const prompt = discussionPrompt(context)
      expect(prompt).toContain(project.project)
      expect(prompt).toContain("第 8 环节 · 逐点撰写")
      expect(prompt).toContain(objectId + " · " + title)
      expect(prompt).toContain(message.body)
      expect(prompt).toContain(sourceId + " · 来源文件 · " + location)
      expect(prompt).toEndWith("讨论问题：\n")
      expect(context).not.toHaveProperty("deliveryPackage")
      expect(context.evidence[0]).not.toHaveProperty("href")
    })

    test("rejects other workbenches, projects and invalid business stage numbers", () => {
      expect(parseWorkbenchDiscussion({ ...message, workbench: workbench === "esg" ? "abs" : "esg" }, project)).toBeUndefined()
      expect(parseWorkbenchDiscussion({ ...message, project: "another project" }, project)).toBeUndefined()
      for (const stage of [0, 11, 7.5, "8"]) expect(parseWorkbenchDiscussion({ ...message, stage }, project)).toBeUndefined()
      expect(parseWorkbenchDiscussion({ ...message, evidence: [null] }, project)).toBeUndefined()
    })

    test("round-trips the exact stage through the native draft source", () => {
      const source = discussionSource(config.entry, message)
      expect(parseDiscussionSource(source, config.entry, project)).toEqual({ ...project, stage: 8, objectId, title })
      const framework = discussionSource(config.entry, { ...message, stage: 7 })
      expect(framework.href).not.toBe(source.href)
      expect(parseDiscussionSource(framework, config.entry, project)?.stage).toBe(7)
      expect(parseDiscussionSource(source, config.origin + "/index.html", project)).toBeUndefined()
      expect(parseDiscussionSource(source, config.entry, { ...project, project: "another project" })).toBeUndefined()
    })
  })
}
