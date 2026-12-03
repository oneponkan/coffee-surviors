$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
function Find-CoffeePython {
    $candidates = @(Get-Command py,python,python3 -All -CommandType Application -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source)
    $localDirs = @($env:LOCALAPPDATA, (Join-Path $env:USERPROFILE 'AppData\Local')) | Select-Object -Unique
    foreach ($base in $localDirs) {
        $patterns = @('Python\pythoncore-*\python.exe', 'Programs\Python\Python*\python.exe')
        foreach ($pattern in $patterns) {
            $candidates += @(Get-Item -Path (Join-Path $base $pattern) -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -ExpandProperty FullName)
        }
    }
    foreach ($candidate in ($candidates | Select-Object -Unique)) {
        $options = @()
        if ([IO.Path]::GetFileNameWithoutExtension($candidate) -eq 'py') { $options += '-3' }
        try {
            $exe = & $candidate @options -c 'import sys; print(sys.executable) if sys.version_info.major == 3 else sys.exit(1)' 2>$null
            if ($LASTEXITCODE -eq 0 -and $exe -and (Test-Path -LiteralPath $exe -PathType Leaf)) { return $exe }
        } catch [System.Management.Automation.ApplicationFailedException] { continue }
          catch [System.UnauthorizedAccessException] { continue }
    }
    throw 'Cannot start Python 3. Check that your Windows account can run an installed Python interpreter.'
}
$python = Find-CoffeePython
& $python -X utf8 scripts/prepare-client.py
if ($LASTEXITCODE -ne 0) { throw 'Client preparation failed' }
if (-not (Test-Path -LiteralPath '.env')) {
    $bytes = New-Object byte[] 32
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $secret = -join ($bytes | ForEach-Object { $_.ToString('x2') })
    "COFFEE_DB_PASSWORD=$secret`nCOFFEE_PORT=8787" | Set-Content -LiteralPath '.env' -Encoding ASCII
}
& $python -X utf8 scripts/repair-db.py --startup
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$port = ((Get-Content -LiteralPath '.env' | Where-Object { $_ -match '^COFFEE_PORT=' }) -replace '^COFFEE_PORT=','')
if (-not $port) { $port = '8786' }
Write-Host "Coffee RO: http://127.0.0.1:$port/"
