# Runs the project-local Maven with JDK 21 and loads backend/.env into THIS process only.
# Usage (from backend/):  .\mvn.ps1 spring-boot:run     |     .\mvn.ps1 test
param([Parameter(ValueFromRemainingArguments = $true)] [string[]] $MvnArgs)

$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$env:JAVA_HOME = 'C:\Program Files\Java\jdk-21'
$mvn = Join-Path $here '..\.tools\apache-maven-3.9.9\bin\mvn.cmd'

$envFile = Join-Path $here '.env'
if (Test-Path $envFile) {
    Get-Content $envFile | Where-Object { $_ -match '^\s*[^#\s][^=]*=' } | ForEach-Object {
        $k, $v = $_ -split '=', 2
        Set-Item -Path "Env:$($k.Trim())" -Value $v.Trim()
    }
}
Push-Location $here
try { & $mvn @MvnArgs } finally { Pop-Location }
exit $LASTEXITCODE
