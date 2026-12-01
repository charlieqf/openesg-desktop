import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join, resolve, sep } from "node:path"
import config from "../prototype/electron-builder.review.config"
import desktop from "../package.json"

const require = createRequire(import.meta.url)
const builder = createRequire(require.resolve("electron-builder/package.json"))
const lib = createRequire(builder.resolve("app-builder-lib/package.json"))
const asar = lib("@electron/asar") as {
  listPackage(path: string): string[]
  extractFile(path: string, file: string): Buffer
}
const root = resolve(import.meta.dir, "..")
const output = process.argv[2] ? resolve(process.argv[2]) : resolve(root, "dist/workbench/win-unpacked")
const distribution = dirname(output)
const installer = join(distribution, `IndustryWorkbench-${desktop.version}-Setup-x64.exe`)
const archive = join(output, "resources/app.asar")
const files = asar.listPackage(archive).map((file) => file.replaceAll("\\", "/").replace(/^\//, ""))
const read = (file: string) => asar.extractFile(archive, file.replaceAll("/", sep))
const hash = (buffer: Buffer) => createHash("sha256").update(buffer).digest("hex")
const metadata = JSON.parse(read("package.json").toString())
assert.equal(metadata.name, "industry-workbench")
assert.equal(metadata.version, desktop.version)
assert.equal(metadata.productName ?? config.productName, "行业工作台")
assert.equal(metadata.main, "out/main/index.js")

const forbidden = files.filter((file) =>
  /(^|\/)(auth\.json|\.env(?:\..+)?|\.git|\.esg-prototype-runtime|workbench-manifest\.json)(\/|$)/i.test(file) ||
  /\.(sqlite|db|log)$/i.test(file) ||
  (file.startsWith("out/") && file.endsWith(".map")) ||
  !["out", "node_modules", "package.json"].includes(file.split("/")[0]),
)
assert.deepEqual(forbidden, [], "Archive includes unexpected files")
assert.ok(!existsSync(join(output, "resources/app-update.yml")), "Unexpected update feed")

for (const file of ["main/index.js", "main/sidecar.js", "preload/index.js", "renderer/index.html"]) {
  assert.equal(hash(read(`out/${file}`)), hash(readFileSync(join(root, "out-review", file))), `Stale runtime: ${file}`)
}
for (const module of ["@lydell/node-pty-win32-x64", "@parcel/watcher-win32-x64"]) {
  const binary = files.find((file) => file.includes(`${module}/`) && file.endsWith(".node"))
  assert.ok(binary && read(binary).subarray(0, 2).toString() === "MZ", `Missing Windows native module: ${module}`)
}
const wasm = files.filter((file) => file.startsWith("out/main/chunks/") && file.endsWith(".wasm"))
assert.ok(wasm.length >= 4)
for (const file of wasm) assert.deepEqual([...read(file).subarray(0, 4)], [0, 97, 115, 109], file)

const main = read("out/main/index.js").toString()
assert.ok(main.indexOf('OPENCODE_WORKBENCH_DISTRIBUTION = "1"') >= 0)
assert.ok(main.indexOf('OPENCODE_WORKBENCH_DISTRIBUTION = "1"') < main.indexOf("const workbenchDistribution"))
assert.ok(main.includes("请从工作台快捷方式启动"))
assert.ok(main.includes("找不到资料清单"))
assert.ok(main.includes("ai.opencode.industry-workbench"))
assert.ok(!main.includes('"OpenESGReview"'))
for (const file of ["OpenCode-LICENSE.txt", "LICENSE.electron.txt", "LICENSES.chromium.html"]) {
  assert.ok(existsSync(join(output, file)), `Missing license: ${file}`)
}
const exe = readFileSync(join(output, `${config.productName}.exe`))
const pe = exe.readUInt32LE(0x3c)
assert.equal(exe.subarray(pe, pe + 4).toString("hex"), "50450000")
assert.equal(exe.readUInt16LE(pe + 4), 0x8664)
const setup = readFileSync(installer)
assert.equal(setup.subarray(0, 2).toString(), "MZ")
console.log(JSON.stringify({
  result: "pass", version: metadata.version, executable: `${config.productName}.exe`,
  installer, sha256: hash(setup), bytes: setup.length, archiveEntries: files.length, wasm: wasm.length,
}, null, 2))
