# Runs the project-local Maven with JDK 21 and loads backend/.env into THIS process only.
# Usage (from backend/):  .\mvn.ps1 spring-boot:run     |     .\mvn.ps1 test
param([Parameter(ValueFromRemainingArguments = $true)] [string[]] $MvnArgs)

$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$localJdk = Join-Path $here '..\.tools\jdk-21'
if (Test-Path $localJdk) {
    $env:JAVA_HOME = (Resolve-Path $localJdk).Path
} elseif (-not $env:JAVA_HOME -or -not (Test-Path $env:JAVA_HOME)) {
    if (Test-Path 'C:\Program Files\Java\jdk-21') {
        $env:JAVA_HOME = 'C:\Program Files\Java\jdk-21'
    } else {
        $found = Get-ChildItem 'C:\Program Files\Java\jdk*' -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($found) { $env:JAVA_HOME = $found.FullName }
    }
}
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
