[CmdletBinding()]
param(
    [ValidateSet('Install','Uninstall')] [string]$Action = 'Install',
    [string]$AppPath = (Join-Path $env:LOCALAPPDATA 'Programs/Antigravity/resources/app.asar'),
    [string]$DataRoot = (Join-Path $env:LOCALAPPDATA 'AntigravityOrbitalTheme'),
    [string]$ConfigRoot = (Join-Path $env:USERPROFILE '.gemini/config')
)
$ErrorActionPreference = 'Stop'
$AppPath = [IO.Path]::GetFullPath($AppPath)
$DataRoot = [IO.Path]::GetFullPath($DataRoot)
$ConfigRoot = [IO.Path]::GetFullPath($ConfigRoot)
$owner = 'antigravity-orbital-theme'
$stamp = Join-Path $DataRoot '.orbital-package.json'
$releases = Join-Path $DataRoot 'releases'
$backups = Join-Path $DataRoot 'backups'
$nativeRoot = Join-Path $ConfigRoot 'plugins/orbital-startup'
$nativeState = Join-Path $nativeRoot '.orbital-native-install.json'
$utf8 = New-Object Text.UTF8Encoding($false)
$assets = @('theme-host.cjs','window-splash.cjs','stats.cjs','splash.html','orbital-motion.js',
    'orbital-sky.js','orbital-sky.css','theme.js','theme.css','dashboard.js','page-bridge.js',
    'galaxy.webp','galaxy-home.webp','planet.webp','lunar.webp')
$manager = Join-Path $PSScriptRoot 'Manage-Theme.cjs'
$registration = Join-Path $PSScriptRoot 'Manage-Native.ps1'
$node = (Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source
if (-not $node) { throw 'Install Node.js 22.13 or later on PATH, then reopen the installer.' }

function Text-Hash([string]$Text) {
    $h = [Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($h.ComputeHash($utf8.GetBytes($Text))).Replace('-','').ToLowerInvariant() }
    finally { $h.Dispose() }
}
function File-Hash([string]$Path) {
    return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}
function Archive-Action([string]$Command, [string]$HostFile, [string[]]$Hashes = @()) {
    $arguments = @($manager,$Command,$AppPath,$backups)
    if ($HostFile) { $arguments += $HostFile }
    $arguments += $Hashes
    $result = & $node @arguments
    if ($LASTEXITCODE -ne 0) { throw "Archive $Command failed." }
    if ($result) { return ($result | ConvertFrom-Json) }
}
function Stage-Runtime {
    $hashes = [ordered]@{}
    foreach ($name in $assets) { $hashes[$name] = File-Hash (Join-Path $PSScriptRoot $name) }
    $hashes['node-path.txt'] = Text-Hash $node
    $identity = $hashes | ConvertTo-Json -Compress
    $release = Join-Path $releases (Text-Hash $identity)
    [void][IO.Directory]::CreateDirectory($release)
    foreach ($name in $hashes.Keys) {
        $destination = Join-Path $release $name
        if (-not [IO.File]::Exists($destination)) {
            if ($name -eq 'node-path.txt') { [IO.File]::WriteAllText($destination,$node,$utf8) }
            else { [IO.File]::Copy((Join-Path $PSScriptRoot $name),$destination) }
        }
        if ((File-Hash $destination) -cne $hashes[$name]) { throw "Unexpected contents at $destination" }
    }
    [IO.File]::WriteAllText((Join-Path $release '.files.json'),$identity,$utf8)
    return (Join-Path $release 'theme-host.cjs')
}
function Remove-InstalledRuntime {
    if (-not [IO.Directory]::Exists($releases)) { return }
    foreach ($dir in (Get-ChildItem -LiteralPath $releases -Directory)) {
        if ($dir.Name -notmatch '^[0-9a-f]{64}$' -or ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint)) { continue }
        $inventory = Join-Path $dir.FullName '.files.json'
        if (-not [IO.File]::Exists($inventory)) { continue }
        $raw = [IO.File]::ReadAllText($inventory,$utf8)
        if ((Text-Hash $raw) -cne $dir.Name) { continue }
        $record = ConvertFrom-Json $raw
        foreach ($name in ($assets + 'node-path.txt')) {
            $file = Join-Path $dir.FullName $name
            if ([IO.File]::Exists($file) -and (File-Hash $file) -ceq $record.$name) { [IO.File]::Delete($file) }
        }
        [IO.File]::Delete($inventory)
        if (-not [IO.Directory]::GetFileSystemEntries($dir.FullName).Length) { [IO.Directory]::Delete($dir.FullName) }
    }
}

$mutex = New-Object Threading.Mutex($false, ('Local\AntigravityOrbitalSetup'+(Text-Hash $AppPath.ToUpperInvariant())))
$held = $false
try {
    try { $held = $mutex.WaitOne(10000) } catch [Threading.AbandonedMutexException] { $held = $true }
    if (-not $held) { throw 'Another theme installation is running.' }
    $owned = [IO.File]::Exists($stamp)
    if ($owned) {
        $state = ConvertFrom-Json ([IO.File]::ReadAllText($stamp,$utf8))
        if ($state.owner -cne $owner -or $state.appPath -ine $AppPath -or $state.configRoot -ine $ConfigRoot) {
            throw 'The installation record belongs to another application or configuration.'
        }
    } elseif ($Action -eq 'Uninstall') {
        Write-Host 'No installation from this package was found.'
        return
    } elseif ([IO.Directory]::Exists($DataRoot) -and [IO.Directory]::GetFileSystemEntries($DataRoot).Length) {
        throw "The theme data directory is already occupied: $DataRoot"
    }
    $appDirectory = [IO.Path]::GetDirectoryName([IO.Path]::GetDirectoryName($AppPath))
    $appExe = Join-Path $appDirectory 'Antigravity.exe'
    $running = Get-Process -Name Antigravity -ErrorAction SilentlyContinue | Where-Object { $_.Path -ieq $appExe }
    if ($running) { throw 'Quit Antigravity normally, including any tray window, and try again.' }
    if ($Action -eq 'Uninstall') {
        if ([IO.File]::Exists($AppPath)) { $null = Archive-Action 'restore' }
        & $registration -Action Restore -ConfigRoot $ConfigRoot
        Remove-InstalledRuntime
        Write-Host "Theme removed. Local archive backups are retained in $backups"
        return
    }
    & $node --no-warnings -e "const [m,n]=process.versions.node.split('.').map(Number);if(m<22||(m===22&&n<13))process.exit(1);require('node:sqlite')"
    if ($LASTEXITCODE -ne 0) { throw 'Node.js 22.13 or later with node:sqlite is required.' }
    if (-not [IO.File]::Exists($AppPath)) { throw "Antigravity archive not found: $AppPath" }
    $before = Archive-Action 'check'
    if (($before.theme -and -not $before.managed) -or (-not $owned -and [IO.Directory]::Exists($nativeRoot))) {
        throw 'Another installation already owns Orbital. Restore it using its original installer first.'
    }
    if (-not $owned) {
        [void][IO.Directory]::CreateDirectory($DataRoot)
        $state = [ordered]@{owner=$owner;appPath=$AppPath;configRoot=$ConfigRoot}
        [IO.File]::WriteAllText($stamp,($state | ConvertTo-Json -Compress),$utf8)
    }
    $hostFile = Stage-Runtime
    $hadRegistration = [IO.File]::Exists($nativeState)
    $after = Archive-Action 'install' $hostFile
    try { & $registration -Action Install -ConfigRoot $ConfigRoot }
    catch {
        $nativeError = $_
        if ($before.sha256 -cne $after.sha256) { $null = Archive-Action 'rollback' $hostFile @($before.sha256,$after.sha256) }
        if (-not $hadRegistration -and [IO.File]::Exists($nativeState)) {
            & $registration -Action Restore -ConfigRoot $ConfigRoot
        }
        throw $nativeError
    }
    Write-Host 'Theme installed. Open Antigravity normally.'
} finally {
    if ($held) { [void]$mutex.ReleaseMutex() }
    $mutex.Dispose()
}
