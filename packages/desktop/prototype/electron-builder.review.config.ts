import { createRequire } from "node:module"
import { dirname, join } from "node:path"
import type { Configuration } from "electron-builder"
import desktop from "../package.json"
import { WORKBENCH_APP_ID, WORKBENCH_PRODUCT_NAME } from "../src/main/workbench"

const require = createRequire(import.meta.url)

const config: Configuration = {
  appId: WORKBENCH_APP_ID,
  productName: WORKBENCH_PRODUCT_NAME,
  artifactName: "IndustryWorkbench-${version}-Setup-${arch}.${ext}",
  directories: { output: "dist/workbench", buildResources: "resources" },
  extraMetadata: { name: "industry-workbench", version: desktop.version, main: "out/main/index.js" },
  electronDist: join(dirname(require.resolve("electron/package.json")), "dist"),
  asar: true,
  npmRebuild: false,
  files: [
    { from: "out-review", to: "out", filter: ["**/*", "!**/*.map"] },
    "package.json",
  ],
  extraResources: [{ from: "resources/icons", to: "icons" }],
  extraFiles: [
    { from: "../../LICENSE", to: "OpenCode-LICENSE.txt" },
  ],
  publish: null,
  win: { icon: "resources/icons/icon.ico", target: [{ target: "nsis", arch: ["x64"] }] },
  nsis: {
    oneClick: false,
    perMachine: false,
    allowElevation: false,
    allowToChangeInstallationDirectory: true,
    runAfterFinish: false,
    createDesktopShortcut: false,
    createStartMenuShortcut: false,
    include: "prototype/workbench-installer.nsh",
    uninstallDisplayName: WORKBENCH_PRODUCT_NAME,
    deleteAppDataOnUninstall: false,
  },
}

export default config
