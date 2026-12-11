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
function Archive-Action([string]$Command, [string]$HostFile, [string[]]$Hashes = @(), [string]$ArchivePath = $AppPath) {
    $arguments = @($manager,$Command,$ArchivePath,$backups)
    if ($HostFile) { $arguments += $HostFile }
    $arguments += $Hashes
    $result = & $node @arguments
    if ($LASTEXITCODE -ne 0) { throw "Archive $Command failed." }
    if ($result) { return ($result | ConvertFrom-Json) }
}

function Save-Record([bool]$Active) {
    $record = [ordered]@{owner=$owner;status='uninstalled'}
    if ($Active) {
        $record.status = 'active'
        $record.appPath = $AppPath
        $record.configRoot = $ConfigRoot
    }
    $temp = Join-Path $DataRoot ('.orbital-record-' + [Guid]::NewGuid().ToString('N') + '.tmp')
    $previous = $temp + '.bak'
    try {
        [IO.File]::WriteAllText($temp, ($record | ConvertTo-Json -Compress), $utf8)
        if ([IO.File]::Exists($stamp)) { [IO.File]::Replace($temp,$stamp,$previous) }
        else { [IO.File]::Move($temp,$stamp) }
    } finally {
        [IO.File]::Delete($temp)
        [IO.File]::Delete($previous)
    }
}

function Test-LegacyRemoval($Record) {
    # Older releases kept the same record after uninstall. Check all three owned components.
    if (-not [IO.Path]::IsPathRooted($Record.appPath) -or -not [IO.Path]::IsPathRooted($Record.configRoot)) { return $false }
    if ([IO.File]::Exists((Join-Path $Record.configRoot 'plugins/orbital-startup/.orbital-native-install.json'))) { return $false }
    if ([IO.Directory]::Exists($releases)) {
        foreach ($dir in (Get-ChildItem -LiteralPath $releases -Directory)) {
            if ([IO.File]::Exists((Join-Path $dir.FullName '.files.json'))) { return $false }
        }
    }
    if ([IO.File]::Exists($Record.appPath)) {
        $old = Archive-Action -Command 'status' -ArchivePath $Record.appPath
        return (-not $old.theme)
    }
    return $true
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

function Enter-SetupLock([string]$Name) {
    $lock = New-Object Threading.Mutex($false,$Name)
    try {
        try { $acquired = $lock.WaitOne(10000) } catch [Threading.AbandonedMutexException] { $acquired = $true }
        if (-not $acquired) { throw 'Another theme installation is running.' }
        return $lock
    } catch { $lock.Dispose(); throw }
}

$dataLock = $null
$appLock = $null
try {
    $dataLock = Enter-SetupLock ('Local\AntigravityOrbitalData'+(Text-Hash $DataRoot.TrimEnd('\','/').ToUpperInvariant()))
    $appLock = Enter-SetupLock ('Local\AntigravityOrbitalSetup'+(Text-Hash $AppPath.ToUpperInvariant()))
    $bound = $false
    if ([IO.File]::Exists($stamp)) {
        $state = ConvertFrom-Json ([IO.File]::ReadAllText($stamp,$utf8))
        if ($state.owner -cne $owner -or ($null -ne $state.status -and $state.status -cnotin @('active','uninstalled'))) {
            throw 'Unrecognized theme installation record.'
        }
        if ($state.status -ne 'uninstalled') {
            $bound = $state.appPath -ieq $AppPath -and $state.configRoot -ieq $ConfigRoot
            if (-not $bound -and ($null -ne $state.status -or -not (Test-LegacyRemoval $state))) {
                throw 'Uninstall the active theme using its recorded application and configuration paths first.'
            }
        }
    } elseif ($Action -eq 'Install' -and [IO.Directory]::Exists($DataRoot) -and [IO.Directory]::GetFileSystemEntries($DataRoot).Length) {
        throw "The theme data directory is already occupied: $DataRoot"
    }
    if ($Action -eq 'Uninstall' -and -not $bound) { Write-Host 'No active theme was found.'; return }
    $appDirectory = [IO.Path]::GetDirectoryName([IO.Path]::GetDirectoryName($AppPath))
    $appExe = Join-Path $appDirectory 'Antigravity.exe'
    $running = Get-Process -Name Antigravity -ErrorAction SilentlyContinue | Where-Object { $_.Path -ieq $appExe }
    if ($running) { throw 'Quit Antigravity normally, including any tray window, and try again.' }
    if ($Action -eq 'Uninstall') {
        if ([IO.File]::Exists($AppPath)) { $null = Archive-Action 'restore' }
        & $registration -Action Restore -ConfigRoot $ConfigRoot
        Remove-InstalledRuntime
        Save-Record $false
        Write-Host "Theme removed. Local archive backups are retained in $backups"
        return
    }
    & $node --no-warnings -e "const [m,n]=process.versions.node.split('.').map(Number);if(m<22||(m===22&&n<13))process.exit(1);require('node:sqlite')"
    if ($LASTEXITCODE -ne 0) { throw 'Node.js 22.13 or later with node:sqlite is required.' }
    if (-not [IO.File]::Exists($AppPath)) { throw "Antigravity archive not found: $AppPath" }
    $before = Archive-Action 'check'
    if (($before.theme -and (-not $bound -or -not $before.managed)) -or (-not $bound -and [IO.Directory]::Exists($nativeRoot))) {
        throw 'Another installation already owns Orbital. Restore it using its original installer first.'
    }
    if (-not $bound) {
        [void][IO.Directory]::CreateDirectory($DataRoot)
        Save-Record $true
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
    if ($appLock) { $appLock.ReleaseMutex(); $appLock.Dispose() }
    if ($dataLock) { $dataLock.ReleaseMutex(); $dataLock.Dispose() }
}
