import { describe, expect, test } from "bun:test"
import desktop from "../package.json"
import config from "./electron-builder.review.config"

const runtime = await Bun.file(new URL("./review-runtime.ts", import.meta.url)).text()
const entry = await Bun.file(new URL("./review-entry.ts", import.meta.url)).text()
const main = await Bun.file(new URL("../src/main/index.ts", import.meta.url)).text()
const build = await Bun.file(new URL("./electron.review.config.ts", import.meta.url)).text()
const shortcuts = await Bun.file(new URL("./workbench-installer.nsh", import.meta.url)).text()

describe("Windows workbench distribution", () => {
  test("uses a shared neutral identity and the desktop release version", () => {
    expect(config.appId).toBe("ai.opencode.industry-workbench")
    expect(config.productName).toBe("行业工作台")
    expect(config.nsis?.uninstallDisplayName).toBe(config.productName)
    expect(config.extraMetadata?.version).toBe(desktop.version)
    expect(config.protocols).toBeUndefined()
    expect(config.win?.target).toEqual([{ target: "nsis", arch: ["x64"] }])
  })

  test("installs per user and creates exactly two argument-bearing shortcuts", () => {
    expect(config.nsis?.perMachine).toBe(false)
    expect(config.nsis?.allowElevation).toBe(false)
    expect(config.nsis?.deleteAppDataOnUninstall).toBe(false)
    expect(config.nsis?.runAfterFinish).toBe(false)
    expect(config.nsis?.createDesktopShortcut).toBe(false)
    expect(config.nsis?.createStartMenuShortcut).toBe(false)
    expect(config.nsis?.include).toBe("prototype/workbench-installer.nsh")
    expect([...shortcuts.matchAll(/CreateShortCut "\$DESKTOP\\(.*?)\.lnk" "\$appExe" "(.*?)"/g)].map((match) => match.slice(1))).toEqual([
      ["ESG 工作台", "--workbench=esg"],
      ["ABS 工作台", "--workbench=abs"],
    ])
    expect(shortcuts.match(/WinShell::SetLnkAUMI .* "\$\{APP_ID\}"/g)).toHaveLength(2)
  })

  test("requires a valid workbench before initializing the desktop", () => {
    expect(entry.indexOf('import "./review-runtime"')).toBeLessThan(entry.indexOf('import "../src/main/index"'))
    expect(runtime).toContain('OPENCODE_WORKBENCH_DISTRIBUTION = "1"')
    expect(runtime).not.toContain("OpenESGReview")
    expect(main.indexOf("workbenchDistribution && !workbench")).toBeLessThan(main.indexOf("app.requestSingleInstanceLock()"))
    expect(main).toContain("请从工作台快捷方式启动")
  })

  test("packages the isolated build and disables upstream publishing and updates", () => {
    expect(config.publish).toBeNull()
    expect(build).toContain('JSON.stringify("dev")')
    expect(build).toContain('sidecar: "src/main/sidecar.ts"')
    expect(config.files).toContainEqual({ from: "out-review", to: "out", filter: ["**/*", "!**/*.map"] })
    expect(JSON.stringify(config.files)).not.toContain("resources/esg")
    expect(config.extraMetadata?.main).toBe("out/main/index.js")
  })
})
