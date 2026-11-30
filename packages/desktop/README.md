# OpenCode Desktop

The OpenCode Desktop app, built with Electron.

## Development

```bash
bun install
bun dev
```

## Build

Run the `build` script to build the app's JS assets, then `package` to
bundle the assets as an application. The resulting app will be in `dist/`.

```bash
bun run build && bun run package
```

## ESG / ABS 工作台本地启动

以下命令从 `packages/desktop` 执行。首次构建或修改 OpenCode 服务端代码后，先在 `packages/opencode` 执行 `bun script/build-node.ts`。两套工作台使用同一个桌面构建。

```powershell
bun run build:workbench
bun run start:esg
# 关闭 ESG 工作台后再启动 ABS 工作台
bun run start:abs
```

启动脚本传入 `--workbench=esg` 或 `--workbench=abs`。脚本自动使用同级 `incoming` 下的已解压交付包。也可设置 `WORKBENCH_ESG_DATA_ROOT` 或 `WORKBENCH_ABS_DATA_ROOT` 到对应交付包根目录。没有开发资料或环境变量时，客户端查找 `%LOCALAPPDATA%/IndustryWorkbench/packages/esg` 或 `%LOCALAPPDATA%/IndustryWorkbench/packages/abs`。

工作记录分别保存在 `%APPDATA%/IndustryWorkbench/esg` 和 `%APPDATA%/IndustryWorkbench/abs`，各自的 OpenCode 项目在运行根的 `workspace` 子目录。
