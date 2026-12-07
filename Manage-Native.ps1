[CmdletBinding()]
param(
    [ValidateSet('Install', 'Restore')] [string] $Action = 'Install',
    [string] $ConfigRoot = (Join-Path $env:USERPROFILE '.gemini/config')
)
$ErrorActionPreference = 'Stop'
$encoding = New-Object Text.UTF8Encoding($false, $true)
$pluginId = 'orbital-startup'
$root = [IO.Path]::GetFullPath($ConfigRoot)
$packageRoot = Join-Path (Join-Path $root 'plugins') $pluginId
$assetDir = Join-Path $packageRoot 'assets'
$manifest = Join-Path $packageRoot 'plugin.json'
$logo = Join-Path $assetDir 'orbit.svg'
$stateFile = Join-Path $packageRoot '.orbital-native-install.json'
$config = Join-Path $root 'config.json'
$manifestText = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'plugin.json'), $encoding)
$logoText = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'assets/orbit.svg'), $encoding)

function Get-TempName([string]$Directory) {
    return Join-Path $Directory ('.orbital-' + [Guid]::NewGuid().ToString('N') + '.tmp')
}
function Save-OwnedFile([string]$Path, [string]$Content) {
    $tmp = Get-TempName ([IO.Path]::GetDirectoryName($Path))
    $old = Get-TempName ([IO.Path]::GetDirectoryName($Path))
    try {
        [IO.File]::WriteAllText($tmp, $Content, $encoding)
        if ([IO.File]::Exists($Path)) { [IO.File]::Replace($tmp, $Path, $old) }
        else { [IO.File]::Move($tmp, $Path) }
    } finally {
        [IO.File]::Delete($tmp)
        [IO.File]::Delete($old)
    }
}

# Patch only the owned plugin registration. All other values and whitespace stay byte-for-byte.
$tokens = [regex]'"(?:\\.|[^"\\])*"|[{}\[\],:]|[^\s{}\[\],:"]+'
function Get-ObjectInfo([string]$Json, [int]$Offset) {
    $t = $tokens.Match($Json, $Offset)
    if ($t.Value -ne '{') { throw "Expected a JSON object at $Offset." }
    $open = $t.Index
    $t = $t.NextMatch()
    $members = @()
    while ($t.Success -and $t.Value -ne '}') {
        $name = ConvertFrom-Json -InputObject $t.Value
        $start = $t.Index
        $t = $t.NextMatch().NextMatch()
        $valueStart = $t.Index
        $nesting = 0
        do {
            if ($t.Value -eq '{' -or $t.Value -eq '[') { $nesting++ }
            if ($t.Value -eq '}' -or $t.Value -eq ']') { $nesting-- }
            $end = $t.Index + $t.Length
            $t = $t.NextMatch()
        } while ($t.Success -and $nesting -gt 0)
        $members += [pscustomobject]@{ Key=$name; Start=$start; ValueStart=$valueStart; End=$end }
        if ($t.Value -eq ',') { $t = $t.NextMatch() }
    }
    if (-not $t.Success) { throw "Incomplete JSON object at $open." }
    return [pscustomobject]@{ Open=$open; Close=$t.Index; Members=$members }
}
function Find-Member($Info, [string]$Name) {
    foreach ($m in $Info.Members) { if ($m.Key -ceq $Name) { return $m } }
}
function Edit-Member([string]$Json, $Object, [string]$Name, [string]$Value, [int]$Depth, [bool]$Remove) {
    $entry = Find-Member $Object $Name
    if ($entry) {
        if (-not $Remove) {
            return $Json.Remove($entry.ValueStart, $entry.End-$entry.ValueStart).Insert($entry.ValueStart, $Value)
        }
        $n = [array]::IndexOf($Object.Members, $entry)
        if ($Object.Members.Count -eq 1) {
            return $Json.Remove($Object.Open+1, $Object.Close-$Object.Open-1)
        }
        if ($n -lt $Object.Members.Count-1) {
            return $Json.Remove($entry.Start, $Object.Members[$n+1].Start-$entry.Start)
        }
        $prior = $Object.Members[$n-1].End
        return $Json.Remove($prior, $entry.End-$prior)
    }
    if ($Remove) { return $Json }
    $nl = "`n"
    if ($Json.Contains("`r`n")) { $nl = "`r`n" }
    $indent = '  ' * ($Depth+1)
    $property = '"' + $Name + '": ' + $Value
    if ($Object.Members.Count) {
        return $Json.Insert($Object.Members[-1].End, ',' + $nl + $indent + $property)
    }
    return $Json.Remove($Object.Open+1, $Object.Close-$Object.Open-1).Insert(
        $Object.Open+1, $nl+$indent+$property+$nl+('  '*$Depth))
}
function Get-Registration([string]$Json, $State, [bool]$Initial) {
    # Validate structure before the targeted lexical edits. No parsed values get reserialized.
    $parsed = ConvertFrom-Json -InputObject $Json
    if (-not ($parsed -is [pscustomobject])) { throw 'Invalid Antigravity config root.' }
    $group = 'plugins'
    $key = $pluginId
    $top = Get-ObjectInfo $Json 0
    $container = Find-Member $top $group
    if (-not $container) {
        if ($Action -eq 'Restore') { return $Json }
        $Json = Edit-Member $Json $top $group '{}' 0 $false
        $container = Find-Member (Get-ObjectInfo $Json 0) $group
    }
    $groupObject = Get-ObjectInfo $Json $container.ValueStart
    $old = Find-Member $groupObject $key
    if ($Action -eq 'Install') {
        if ($Initial -and $old) { throw "An existing registration owns $key." }
        if (-not $old) {
            $nl = if ($Json.Contains("`r`n")) { "`r`n" } else { "`n" }
            $Json = Edit-Member $Json $groupObject $key ('{'+$nl+'      "enabled": true'+$nl+'    }') 1 $false
        } else {
            $Json = Edit-Member $Json (Get-ObjectInfo $Json $old.ValueStart) 'enabled' 'true' 2 $false
        }
    } else {
        $Json = Edit-Member $Json $groupObject $key '' 1 $true
        $top = Get-ObjectInfo $Json 0
        $container = Find-Member $top $group
        $groupObject = Get-ObjectInfo $Json $container.ValueStart
        if (-not $State.$group -and -not $groupObject.Members.Count) {
            $Json = Edit-Member $Json $top $group '' 0 $true
        }
    }
    return $Json
}
function Update-Registration($State, [bool]$Initial) {
    $useDisplaced = $false
    for ($try=0; $try -lt 16; $try++) {
        $exists = [IO.File]::Exists($config)
        $before = if ($exists) { [IO.File]::ReadAllText($config, $encoding) } else { '{}' }
        $source = $before
        if ($useDisplaced -and $before -ceq $priorResult) { $source = $displaced }
        $result = Get-Registration $source $State $Initial
        if ($result -ceq $before) { return }
        $tmp = Get-TempName $root
        $backup = Get-TempName $root
        try {
            [IO.File]::WriteAllText($tmp, $result, $encoding)
            if (-not $exists) {
                try { [IO.File]::Move($tmp, $config); return }
                catch [IO.IOException] { if ([IO.File]::Exists($config)) { continue }; throw }
            }
            if ([IO.File]::ReadAllText($config, $encoding) -cne $before) { continue }
            [IO.File]::Replace($tmp, $config, $backup)
            $displaced = [IO.File]::ReadAllText($backup, $encoding)
            if ($displaced -ceq $before) { return }
            # An external writer won the race. Rebase this edit on the exact file it supplied.
            $useDisplaced = $true
            $priorResult = $result
            $Initial = $false
        } finally {
            [IO.File]::Delete($tmp)
            [IO.File]::Delete($backup)
        }
    }
    throw 'Antigravity configuration changed repeatedly. Retry after the active writer finishes.'
}

$hash = [Security.Cryptography.SHA256]::Create()
try { $mutexId = [BitConverter]::ToString($hash.ComputeHash($encoding.GetBytes($packageRoot.ToUpperInvariant()))).Replace('-','') }
finally { $hash.Dispose() }
$mutex = New-Object Threading.Mutex($false, ('Local\AntigravityOrbital'+$mutexId))
$held = $false
try {
    try { $held = $mutex.WaitOne(10000) } catch [Threading.AbandonedMutexException] { $held = $true }
    if (-not $held) { throw 'Another installation is in progress.' }
    $initial = -not [IO.File]::Exists($stateFile)
    if ($Action -eq 'Restore' -and $initial) {
        if ([IO.Directory]::Exists($packageRoot)) { throw "Unrecognized plugin directory: $packageRoot" }
        Write-Output 'Orbital startup plugin is already absent.'
        return
    }
    if ($initial -and [IO.Directory]::Exists($packageRoot)) { throw "Unrecognized plugin directory: $packageRoot" }
    if (-not $initial) {
        $state = ConvertFrom-Json ([IO.File]::ReadAllText($stateFile, $encoding))
        if ($state.owner -cne $pluginId) { throw 'Plugin ownership marker does not match.' }
    }
    if ($Action -eq 'Install') {
        if ($initial) {
            $raw = if ([IO.File]::Exists($config)) { [IO.File]::ReadAllText($config,$encoding) } else { '{}' }
            $top = Get-ObjectInfo $raw 0
            $state = [ordered]@{owner=$pluginId; plugins=[bool](Find-Member $top 'plugins')}
            $null = Get-Registration $raw $state $true
        }
        [void][IO.Directory]::CreateDirectory($assetDir)
        if ($initial) { Save-OwnedFile $stateFile ($state | ConvertTo-Json -Compress) }
        Save-OwnedFile $logo $logoText
        Save-OwnedFile $manifest $manifestText
        Update-Registration $state $initial
        Write-Output "Registered $pluginId for the in-window theme."
    } else {
        Update-Registration $state $false
        foreach ($f in @($manifest,$logo,$stateFile)) { [IO.File]::Delete($f) }
        foreach ($d in @($assetDir,$packageRoot)) {
            if ([IO.Directory]::Exists($d) -and -not [IO.Directory]::GetFileSystemEntries($d).Length) { [IO.Directory]::Delete($d) }
        }
        Write-Output "Restored the configuration and removed $pluginId."
    }
} finally {
    if ($held) { [void]$mutex.ReleaseMutex() }
    $mutex.Dispose()
}
