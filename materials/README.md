# ESG / ABS 原始交付包

两份原始资料包通过 Git LFS 随代码仓库交接，供 MedEvidence 集成版复跑周五演示，完整保留原文件名和目录层级。ESG 直接解压；ABS 运行包内还原程序，恢复完整原始目录。ABS 还原清单中的 456 个文件已与本机原始交付目录逐一核对 SHA-256，全部一致。压缩包校验值见 [SHA256.txt](SHA256.txt)。

| 工作台 | 原包 | 大小 | 使用方式 |
| --- | --- | --- | --- |
| ESG | [esg.zip](esg-20261130/esg.zip) | 679,645,564 字节，约 680 MB | 解压后得到信达国际 2025 ESG 报告制作交付包，含 560 个文件 |
| ABS | [华泰-泰平1号_ABS开发交付包_无损精简版.zip](abs-20261130/华泰-泰平1号_ABS开发交付包_无损精简版.zip) | 632,600,487 字节，约 633 MB | 用 Python 执行 ZIP，完整还原 456 个文件 |

## 下载

安装 Git LFS 后，首次获取当前工作分支：

```sh
git lfs install
git clone --branch session-revision https://github.com/charlieqf/openesg-desktop.git opencode-esg-desktop-prototype
cd opencode-esg-desktop-prototype
git lfs pull --include="materials/**"
```

已有仓库可在 `session-revision` 分支更新后，运行上述 `git lfs pull`。两份原包合计约 1.31 GB。如果 ZIP 只有约 130 字节，内容以 `version https://git-lfs.github.com/spec/v1` 开头，说明当前文件是 LFS 指针；执行 `git lfs pull` 即可下载原包。

macOS 可在仓库根目录核对下载结果：

```sh
(cd materials && shasum -a 256 -c SHA256.txt)
```

Windows PowerShell 可运行以下命令，将 `Hash` 与 `materials/SHA256.txt` 对照：

```powershell
Get-ChildItem materials -Recurse -Filter *.zip | Get-FileHash -Algorithm SHA256
```

## 还原完整目录

使用 Python 3.10 或更高版本，以下命令均从仓库根目录执行。展开后的 ESG 约 0.73 GB、ABS 约 2.16 GB；ABS 保留内嵌的 `材料.zip`、`收资原件全集.zip` 以及储架和其他期次目录。

ABS 还原需预留 8 GB 空闲空间供临时缓存及最终文件使用，程序会校验所有输出文件的 SHA-256。若提示需要 Node.js 兼容压缩，请按提示安装 Node.js 后重试。

macOS：

```sh
python3 -m zipfile -e materials/esg-20261130/esg.zip ../incoming/esg-20261130
python3 "materials/abs-20261130/华泰-泰平1号_ABS开发交付包_无损精简版.zip" --output ../incoming/abs-20261130
```

Windows PowerShell（目标路径加长路径前缀，完整解出 ESG 原包中路径较长的邮件附件）：

```powershell
$esgTarget = '\\?\' + [IO.Path]::GetFullPath((Join-Path $PWD '../incoming/esg-20261130'))
$absTarget = '\\?\' + [IO.Path]::GetFullPath((Join-Path $PWD '../incoming/abs-20261130'))
py -3 -m zipfile -e materials/esg-20261130/esg.zip $esgTarget
py -3 "materials/abs-20261130/华泰-泰平1号_ABS开发交付包_无损精简版.zip" --output $absTarget
```

ABS 命令直接执行 ZIP 内的还原程序，无需先解压 ZIP。已有完整资料目录可直接使用；重新还原时选择新的目标父目录，避免覆盖已有工作。

还原后的目录与代码仓库同级：

```text
工作目录/
├── opencode-esg-desktop-prototype/
│   └── materials/
└── incoming/
    ├── esg-20261130/
    │   └── 信达国际2025_ESG报告制作交付包/
    └── abs-20261130/
        └── 华泰-泰平1号_ABS开发交付包_20261130/
```

开发启动脚本会自动识别上述 `incoming` 目录。使用其他资料位置时，将 `WORKBENCH_ESG_DATA_ROOT` 或 `WORKBENCH_ABS_DATA_ROOT` 设为对应的**完整交付包根目录**。ABS 需要保留储架、其他期次等跨目录原件，资料根应指向 `华泰-泰平1号_ABS开发交付包_20261130`。

## MedEvidence 复跑核对

| 工作台 | 根目录内容 | 业务核对 |
| --- | --- | --- |
| ESG | `全流程工作台.html`、`01 原始输入`、`02 历史报告`、`03 编制过程`、`04 最终输出`，连同各目录内的原始资料和图表 | Y033 打开正式报告物理第 17、25 页 |
| ABS | `开始使用.html`、`文件清单_SHA256.csv`、`开发接入`、`ABS` | F001 打开 S122 物理第 2、6 页，并能访问同包储架原件 |

上述 PDF 页码已在当前客户端的 [安装版验收记录](../SESSION-REVISION-ACCEPTANCE.md) 中核对。接收方将完整目录接入 MedEvidence 后，可按同一组对象和页码复跑。

客户端构建、启动与安装版资料部署见 [桌面开发说明](../packages/desktop/README.md)，当前功能及验收成果见 [客户端成果与当前现状](../WORKBENCH-STATUS.md)。
