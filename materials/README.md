# ESG / ABS 原始交付包

两份原包通过 Git LFS 随代码仓库交接，保持收到时的完整字节。校验值见 [SHA256.txt](SHA256.txt)。

| 工作台 | 原包 | 大小 | 使用方式 |
| --- | --- | --- | --- |
| ESG | [esg.zip](esg-20261130/esg.zip) | 679,645,564 字节，约 680 MB | 解压后得到信达国际 2025 ESG 报告制作交付包 |
| ABS | [华泰-泰平1号_ABS开发交付包_无损精简版.zip](abs-20261130/华泰-泰平1号_ABS开发交付包_无损精简版.zip) | 632,600,487 字节，约 633 MB | 用 Python 执行 ZIP，按原始字节还原全部 456 个文件 |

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

## 还原资料

使用 Python 3.10 或更高版本，以下命令均从仓库根目录执行。ABS 还原过程需预留 **8 GB 空闲空间**供临时缓存及最终文件使用；程序会在完成前校验所有文件的 SHA-256。若提示需要 Node.js 兼容压缩，请按提示安装 Node.js 后重试。

macOS：

```sh
python3 -m zipfile -e materials/esg-20261130/esg.zip ../incoming/esg-20261130
python3 "materials/abs-20261130/华泰-泰平1号_ABS开发交付包_无损精简版.zip" --output ../incoming/abs-20261130
```

Windows PowerShell：

```powershell
py -3 -m zipfile -e materials/esg-20261130/esg.zip ../incoming/esg-20261130
py -3 "materials/abs-20261130/华泰-泰平1号_ABS开发交付包_无损精简版.zip" --output ../incoming/abs-20261130
```

ABS 包运行后会自动还原完整资料，无需先解压 ZIP。已有完整资料目录可直接使用；重新还原时选择新的目标父目录，避免覆盖已有工作。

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

客户端构建、启动与安装版资料部署见 [桌面开发说明](../packages/desktop/README.md)，当前功能及验收成果见 [客户端成果与当前现状](../WORKBENCH-STATUS.md)。
