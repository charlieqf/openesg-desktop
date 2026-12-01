[CmdletBinding()]
param(
    [string]$PackageRoot = (Join-Path $PSScriptRoot 'packages')
)

$ErrorActionPreference = 'Stop'
$manifestName = 'workbench-manifest.json'

function Resolve-PackagePath([string]$Root, [string]$RelativePath) {
    if ($RelativePath -match '(^|/)(\.|\.\.)(/|$)|[\\:]' -or $RelativePath.StartsWith('/')) {
        throw "Invalid package path: $RelativePath"
    }
    $path = $Root
    foreach ($part in $RelativePath.Split('/')) {
        if (!$part) { throw "Invalid package path: $RelativePath" }
        $path = [IO.Path]::Combine($path, $part)
        if ((Get-Item -LiteralPath $path -Force -ErrorAction SilentlyContinue).Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw "Package paths must not be redirected: $path"
        }
    }
    return $path
}

function Test-PackageFile([string]$Path, $Record) {
    $file = Get-Item -LiteralPath $Path -ErrorAction SilentlyContinue
    return $file -and !$file.PSIsContainer -and $file.Length -eq $Record.bytes -and
        (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash -eq $Record.sha256
}

function Get-LongPath([string]$Path) {
    $absolute = [IO.Path]::GetFullPath($Path)
    if ($absolute.StartsWith('\\?\')) { return $absolute }
    if ($absolute.StartsWith('\\')) { return '\\?\UNC\' + $absolute.Substring(2) }
    return '\\?\' + $absolute
}

$PackageRoot = Get-LongPath $PackageRoot
$localRoot = Get-LongPath $env:LOCALAPPDATA
foreach ($name in 'esg', 'abs') {
    $source = Resolve-PackagePath $PackageRoot $name
    $target = Resolve-PackagePath $localRoot "IndustryWorkbench/packages/$name"
    $manifestPath = Resolve-PackagePath $source $manifestName
    $manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
    $expected = @{ esg = 174; abs = 155 }[$name]
    $sourceCount = @($manifest.sources.PSObject.Properties).Count
    if ($manifest.version -ne 1 -or $manifest.workbench -ne $name -or $sourceCount -ne $expected -or
        $manifest.entry -notin $manifest.files.path -or ($name -eq 'abs' -and !$manifest.crossPeriodSources)) {
        throw "Invalid workbench manifest: $manifestPath"
    }

    $deployedManifest = Resolve-PackagePath $target $manifestName
    if ((Test-Path -LiteralPath $deployedManifest) -and
        (Get-FileHash -LiteralPath $deployedManifest).Hash -ne (Get-FileHash -LiteralPath $manifestPath).Hash) {
        throw "A different manifest already exists at $deployedManifest"
    }
    foreach ($record in $manifest.files) {
        $file = Resolve-PackagePath $source $record.path
        $dest = Resolve-PackagePath $target $record.path
        if (!(Test-PackageFile $file $record)) { throw "Package file failed SHA-256 verification: $file" }
        if ((Test-Path -LiteralPath $dest) -and !(Test-PackageFile $dest $record)) {
            throw "A different file already exists at $dest"
        }
    }

    [IO.Directory]::CreateDirectory($target) | Out-Null
    foreach ($dir in $manifest.directories) {
        [IO.Directory]::CreateDirectory((Resolve-PackagePath $target $dir)) | Out-Null
    }
    foreach ($record in $manifest.files) {
        $dest = Resolve-PackagePath $target $record.path
        if (Test-Path -LiteralPath $dest) { continue }
        $file = Resolve-PackagePath $source $record.path
        $temporary = [IO.Path]::Combine([IO.Path]::GetDirectoryName($dest), ".$([guid]::NewGuid().ToString('N')).tmp")
        try {
            [IO.File]::Copy($file, $temporary)
            if (!(Test-PackageFile $temporary $record)) { throw "Copied file failed SHA-256 verification: $dest" }
            [IO.File]::Move($temporary, $dest)
        }
        finally {
            [IO.File]::Delete($temporary)
        }
    }
    if (!(Test-Path -LiteralPath $deployedManifest)) {
        [IO.File]::Copy($manifestPath, $deployedManifest)
    }
    Write-Output "$name deployed and verified ($($manifest.files.Count) files, $sourceCount sources) to $target"
}
