<#
.SYNOPSIS
  CampusHire backup (Windows / PowerShell): MySQL dump + uploaded files, then prune old backups.

.DESCRIPTION
  Runs from the repo folder's docker-compose stack (Docker Desktop or Docker on Windows Server).
  Produces, in BackupDir:
    campushire-db-<UTC timestamp>.sql.gz        mysqldump --single-transaction --routines
    campushire-storage-<UTC timestamp>.tar.gz   resumes, photos and documents
  The newest -Keep files of each kind are kept; older ones are deleted.
  Restore with scripts/restore.sh (Git Bash or WSL on Windows).

.PARAMETER BackupDir
  Destination folder. Default: <repo>\backups

.PARAMETER Keep
  How many backups of each kind to keep. Default 14.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\backup.ps1
  powershell -ExecutionPolicy Bypass -File .\scripts\backup.ps1 -BackupDir D:\CampusHireBackups -Keep 30

.NOTES
  Schedule daily with Task Scheduler:
    schtasks /Create /SC DAILY /ST 02:30 /TN "CampusHire backup" /TR "powershell -NoProfile -ExecutionPolicy Bypass -File C:\CampusHire\scripts\backup.ps1"
  A backup on the same disk does not protect you from losing the machine: copy BackupDir elsewhere regularly.
#>
[CmdletBinding()]
param(
    [string]$BackupDir,
    [ValidateRange(1, 3650)][int]$Keep = 14
)

$ErrorActionPreference = 'Stop'

$RepoDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $RepoDir          # docker compose reads docker-compose.yml and .env from here
if (-not $BackupDir) { $BackupDir = Join-Path $RepoDir 'backups' }
New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
$BackupDir = (Resolve-Path $BackupDir).Path

$stamp  = (Get-Date).ToUniversalTime().ToString('yyyyMMdd-HHmmss')
$sqlRaw = Join-Path $BackupDir "campushire-db-$stamp.sql"
$sqlGz  = "$sqlRaw.gz"
$stTar  = Join-Path $BackupDir "campushire-storage-$stamp.tar.gz"
$errLog = Join-Path $BackupDir ".backup-stderr.tmp"

# Runs "docker <args>" with stdout written byte-for-byte to a file (a PowerShell pipe or ">" would
# re-encode binary data). Throws if docker exits non-zero.
function Invoke-DockerToFile([string[]]$DockerArgs, [string]$OutFile) {
    $p = Start-Process -FilePath 'docker' -ArgumentList $DockerArgs -NoNewWindow -Wait -PassThru `
        -RedirectStandardOutput $OutFile -RedirectStandardError $errLog
    if ($p.ExitCode -ne 0) {
        $msg = if (Test-Path $errLog) { Get-Content $errLog -Raw } else { '' }
        throw "docker failed with exit code $($p.ExitCode): $msg"
    }
}

try {
    Write-Host "[$((Get-Date).ToUniversalTime().ToString('s'))Z] Dumping database..."
    # $MYSQL_ROOT_PASSWORD is expanded INSIDE the db container (single-quoted here on purpose).
    Invoke-DockerToFile @(
        'compose', 'exec', '-T', 'db', 'sh', '-c',
        '"MYSQL_PWD=$MYSQL_ROOT_PASSWORD mysqldump -u root --single-transaction --routines --triggers --events --default-character-set=utf8mb4 campushire"'
    ) $sqlRaw

    # gzip the dump with .NET (works on Windows PowerShell 5.1 and PowerShell 7)
    $in  = [System.IO.File]::OpenRead($sqlRaw)
    $out = [System.IO.File]::Create($sqlGz)
    try {
        $gz = New-Object System.IO.Compression.GZipStream($out, [System.IO.Compression.CompressionMode]::Compress)
        try { $in.CopyTo($gz) } finally { $gz.Dispose() }
    } finally { $in.Dispose(); $out.Dispose() }
    Remove-Item -Force $sqlRaw

    Write-Host "[$((Get-Date).ToUniversalTime().ToString('s'))Z] Archiving uploaded files..."
    Invoke-DockerToFile @('compose', 'exec', '-T', 'backend', 'tar', '-czf', '-', '-C', '/data/storage', '.') $stTar
}
catch {
    # do not leave half-written files behind
    Remove-Item -Force -ErrorAction SilentlyContinue $sqlRaw, $sqlGz, $stTar
    throw
}
finally {
    Remove-Item -Force -ErrorAction SilentlyContinue $errLog
}

# Keep the newest $Keep of each kind (timestamps in the names sort chronologically).
foreach ($pattern in 'campushire-db-*.sql.gz', 'campushire-storage-*.tar.gz') {
    Get-ChildItem -Path $BackupDir -Filter $pattern -File |
        Sort-Object Name -Descending |
        Select-Object -Skip $Keep |
        ForEach-Object { Write-Host "Removing old backup $($_.Name)"; Remove-Item -Force $_.FullName }
}

Write-Host "Done:"
Get-Item $sqlGz, $stTar | Format-Table Name, @{ n = 'MB'; e = { [math]::Round($_.Length / 1MB, 2) } } -AutoSize
