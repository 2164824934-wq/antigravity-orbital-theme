[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$StockArchive,
    [Parameter(Mandatory)][string]$WorkRoot
)
$ErrorActionPreference = 'Stop'
$setup = Join-Path (Split-Path $PSScriptRoot) 'Setup.ps1'
$source = (Get-Item -LiteralPath $StockArchive).FullName
$round = Join-Path ([IO.Path]::GetFullPath($WorkRoot)) ('orbital-test-' + [Guid]::NewGuid().ToString('N'))
$data = Join-Path $round 'theme-data'
$utf8 = New-Object Text.UTF8Encoding($false)
$configText = '{"plugins":{"other":{"enabled":false}},"preference":42}'

function Assert-Check([bool]$Condition, [string]$Message) {
    if (-not $Condition) { throw $Message }
}
function New-ClientCopy([string]$Name) {
    $root = Join-Path $round $Name
    $resources = Join-Path $root 'resources'
    $config = Join-Path $root 'config'
    [void][IO.Directory]::CreateDirectory($resources)
    [void][IO.Directory]::CreateDirectory($config)
    $app = Join-Path $resources 'app.asar'
    [IO.File]::Copy($source,$app)
    if ([IO.Directory]::Exists($source + '.unpacked')) {
        & robocopy.exe ($source + '.unpacked') ($app + '.unpacked') /E /R:0 /W:0 /NFL /NDL /NJH /NJS /NP | Out-Null
        if ($LASTEXITCODE -ge 8) { throw 'Could not copy the unpacked archive members.' }
    }
    [IO.File]::WriteAllText((Join-Path $config 'config.json'),$configText,$utf8)
    return @{AppPath=$app;DataRoot=$data;ConfigRoot=$config}
}
function Test-Restored($Location) {
    Assert-Check ((Get-FileHash -LiteralPath $Location.AppPath).Hash -ceq $stockHash) 'Original archive bytes changed.'
    $text = [IO.File]::ReadAllText((Join-Path $Location.ConfigRoot 'config.json'))
    Assert-Check ($text -ceq $configText) 'Unrelated configuration changed.'
    Assert-Check (-not (Test-Path -LiteralPath (Join-Path $Location.ConfigRoot 'plugins/orbital-startup'))) 'Native plugin survived uninstall.'
}
function Assert-InstallRefused($Location) {
    $failure = $null
    try { & $setup -Action Install @Location } catch { $failure = $_ }
    Assert-Check ($null -ne $failure) 'Setup unexpectedly took over another location.'
}
function Write-LegacyRecord($Location) {
    $legacy = [ordered]@{owner='antigravity-orbital-theme';appPath=$Location.AppPath;configRoot=$Location.ConfigRoot}
    [IO.File]::WriteAllText((Join-Path $data '.orbital-package.json'),($legacy | ConvertTo-Json -Compress),$utf8)
}

$stockHash = (Get-FileHash -LiteralPath $source).Hash
$first = New-ClientCopy 'first install'
$second = New-ClientCopy 'second install'
& $setup -Action Install @first
$installedHash = (Get-FileHash -LiteralPath $first.AppPath).Hash
Assert-Check ($installedHash -cne $stockHash) 'Setup did not install the theme.'
& $setup -Action Install @first
Assert-Check ((Get-FileHash -LiteralPath $first.AppPath).Hash -ceq $installedHash) 'Repeated installation changed the archive.'
Assert-InstallRefused $second
Write-LegacyRecord $first
Assert-InstallRefused $second
Test-Restored $second
& $setup -Action Uninstall @first
Test-Restored $first
& $setup -Action Install @second
& $setup -Action Uninstall @second
& $setup -Action Uninstall @second
Test-Restored $second
# Recreate the record retained by older uninstallers and migrate to another path.
Write-LegacyRecord $second
& $setup -Action Install @first
& $setup -Action Uninstall @first
Test-Restored $first
$backup = Join-Path $data ('backups/' + $stockHash.ToLowerInvariant() + '.asar')
Assert-Check ([IO.File]::Exists($backup) -and (Get-FileHash -LiteralPath $backup).Hash -ceq $stockHash) 'Original backup missing or changed.'
Write-Output "PASS - install, repeat, ownership, relocation, legacy records and byte-exact restore ($round)"
