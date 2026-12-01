param(
  [Parameter(Mandatory = $true)][ValidateSet('esg', 'abs')][string]$Workbench,
  [Parameter(Mandatory = $true)][string]$SnapshotRoot
)

$ErrorActionPreference = 'Stop'
$runtimeParent = [IO.Path]::GetFullPath((Join-Path ([Environment]::GetFolderPath('ApplicationData')) 'IndustryWorkbench'))
$exportParent = [IO.Path]::GetFullPath((Join-Path ([Environment]::GetFolderPath('MyDocuments')) '行业工作台'))
$backupParent = [IO.Path]::GetFullPath((Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'IndustryWorkbench\backups'))
$snapshotRootPath = (Resolve-Path -LiteralPath $SnapshotRoot).Path
$location = Get-Content -LiteralPath (Join-Path $snapshotRootPath 'location.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if ($location.runtimeParent -ne $runtimeParent -or $location.exportParent -ne $exportParent) {
  throw '请在制作快照的 Windows 账户和原目录下恢复。'
}
if (Get-Process -Name '行业工作台' -ErrorAction SilentlyContinue) {
  throw '请先完全退出工作台，再恢复初始状态。'
}

$runtime = [IO.Path]::GetFullPath((Join-Path $runtimeParent $Workbench))
$exports = [IO.Path]::GetFullPath((Join-Path $exportParent $Workbench.ToUpper()))
$snapshot = [IO.Path]::GetFullPath((Join-Path $snapshotRootPath $Workbench))
$backup = [IO.Path]::GetFullPath((Join-Path $backupParent ((Get-Date -Format 'yyyyMMdd-HHmmss-fff') + '-' + $Workbench)))
if ($runtime -ne ($runtimeParent + '\' + $Workbench) -or
    $exports -ne ($exportParent + '\' + $Workbench.ToUpper()) -or
    -not $backup.StartsWith($backupParent + '\', [StringComparison]::OrdinalIgnoreCase)) {
  throw '恢复目录不符合当前工作台路径。'
}
if (-not (Test-Path -LiteralPath (Join-Path $snapshot 'desktop')) -or
    -not (Test-Path -LiteralPath (Join-Path $snapshot 'workspace'))) {
  throw '快照缺少桌面状态或项目目录。'
}

New-Item -ItemType Directory -Path $backup | Out-Null
if (Test-Path -LiteralPath $runtime) { Move-Item -LiteralPath $runtime -Destination (Join-Path $backup 'runtime') }
if (Test-Path -LiteralPath $exports) { Move-Item -LiteralPath $exports -Destination (Join-Path $backup 'exports') }
robocopy $snapshot $runtime /E /COPY:DAT /DCOPY:DAT /R:1 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw "快照复制失败。原工作记录保存在 $backup" }
New-Item -ItemType Directory -Path $exports -Force | Out-Null
Write-Output ($Workbench.ToUpper() + ' 工作台已恢复；上一份工作记录和成果保存在 ' + $backup)
