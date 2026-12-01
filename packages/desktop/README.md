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

已完成能力、两条业务主线、同屏修订操作和最新安装包／视频见 [客户端成果与当前现状](../../WORKBENCH-STATUS.md)。

以下命令从 `packages/desktop` 执行。首次构建或修改 OpenCode 服务端代码后，先在 `packages/opencode` 执行 `bun script/build-node.ts`。两套工作台使用同一个桌面构建。

```powershell
bun run build:workbench
bun run start:esg
# 关闭 ESG 工作台后再启动 ABS 工作台
bun run start:abs
```

启动脚本传入 `--workbench=esg` 或 `--workbench=abs`。脚本自动使用同级 `incoming` 下的已解压交付包。首次接手时，按 [资料下载与还原说明](../../materials/README.md) 获取 Git LFS 原包并还原。也可设置 `WORKBENCH_ESG_DATA_ROOT` 或 `WORKBENCH_ABS_DATA_ROOT` 到对应交付包根目录。没有开发资料或环境变量时，客户端查找 `%LOCALAPPDATA%/IndustryWorkbench/packages/esg` 或 `%LOCALAPPDATA%/IndustryWorkbench/packages/abs`。

工作记录分别保存在 `%APPDATA%/IndustryWorkbench/esg` 和 `%APPDATA%/IndustryWorkbench/abs`，各自的 OpenCode 项目在运行根的 `workspace` 子目录。

## 会话修订

在第八环节的撰写要点选择 **会话修订 → 核对数据与依据**，发送已填好的原生草稿，再自由追问。ESG Y033 和 ABS F001 带原件摘录与本点要求；其他要点带正文和依据定位。助手将正文写入当前项目的 `.openesg/tasks/{id}/revision.md`。点会话顶部的 **审核修订稿**，对比后 **应用并保存**；页面自身的复核、合成和导出逻辑继续生效。

要点下的任务名称可返回草稿或会话，**回到正文** 定位至对应环节和对象。应用后在同一会话继续修改，新稿重新显示待审核；正文已在页面另改时，从最新正文发起新任务。原有 **修改建议** 保留为备用入口。

会话与工作台可以同屏显示。**审核修订稿** 自动展开工作台并定位到任务对应的要点；点击 **应用并保存** 后，正文与任务状态自动更新，右侧会话继续保留，**无需手动刷新工作台**。需要全屏看正文时再点击 **回到正文**，需要从展开的会话恢复同屏时点击 **同屏查看工作台**。

联网模型使用 OpenCode 原生 OpenRouter 提供商。分别在两个工作台的原生提供商连接中配置凭据；认证由 OpenCode 写入各运行根的 `data/opencode/auth.json`。默认模型在 `config/opencode/opencode.json` 中配置，凭据不放入代码、资料包或安装程序：

```json
{
  "model": "openrouter/deepseek/deepseek-v4.1-flash",
  "small_model": "openrouter/deepseek/deepseek-v4.1-flash",
  "permission": { "edit": "allow" },
  "provider": {
    "openrouter": {
      "models": {
        "deepseek/deepseek-v4.1-flash": {
          "name": "DeepSeek V4.1 Flash",
          "tool_call": true,
          "limit": { "context": 1048576, "output": 943718 }
        }
      }
    }
  }
}
```

这是本地 OpenCode 配置，不增加工作台专属模型服务。初始快照在演示机、演示账户下制作，包含该配置，且会话和 `workspace/.openesg/tasks` 为空。

完整点击顺序、追问措辞、换场与初始状态恢复见 [现场操作稿](../../DEMO-RUNBOOK.md)，安装版实测与截图见 [验收记录](../../SESSION-REVISION-ACCEPTANCE.md)。恢复脚本为 `scripts/Restore-Workbench.ps1`：完全退出工作台后，将运行根及导出目录移至 LocalAppData 备份，再复制指定快照；不需要客户端维护入口。

## Windows x64 安装与资料部署

在 Windows x64 构建机上使用仓库锁定的 Bun 版本和 Node.js 22。在仓库根执行 `bun install --frozen-lockfile`，然后在 `packages/desktop` 执行：

```powershell
bun run package:workbench
bun run verify:workbench
```

安装程序位于 `dist/workbench/IndustryWorkbench-1.18.30-Setup-x64.exe`。按当前用户安装后，从桌面的 **ESG 工作台** 或 **ABS 工作台** 启动。换场时先完全退出当前工作台。应用内的导出保存到 Windows「文档」下的 `行业工作台\ESG` 和 `行业工作台\ABS`，包括由 OneDrive 重定向的文档目录。

构建机用 Python 3.10 或更高版本准备资料，传入两个已解压交付包的根目录。如果提供含两份原始 ESG ZIP 的独立归档目录，脚本按字节核对副本并检查工作台引用后从发布副本排除重复 ZIP。

```powershell
python -X utf8 scripts/prepare-workbench-data.py --esg-root $esgRoot --abs-root $absRoot --esg-archive-reference $referenceRoot --output "$release/packages"
Copy-Item scripts/Deploy-WorkbenchData.ps1 $release
```

在演示机上将 `Deploy-WorkbenchData.ps1` 与整个 `packages` 目录放在一起，执行 `powershell -File .\Deploy-WorkbenchData.ps1`。脚本验证源文件与目标文件的 SHA-256，发现不同的同名文件时报告冲突。应用启动时只检查清单身份、入口及当前页面所需资源。安装、部署和卸载分别管理程序、客户资料和运行记录。
