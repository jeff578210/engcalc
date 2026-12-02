# 設定(或更換)工程計算器的共用密碼。密碼只會存在 Azure 的 API 設定裡。
$ErrorActionPreference = "Stop"
$az = "C:\Program Files\Microsoft SDKs\Azure\CLI2\wbin\az.cmd"
$cfg = Get-Content (Join-Path $PSScriptRoot "azure.json") -Raw | ConvertFrom-Json

$p1 = Read-Host "請輸入新的共用密碼(至少 6 個字)" -AsSecureString
$p2 = Read-Host "請再輸入一次" -AsSecureString
$plain1 = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($p1))
$plain2 = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($p2))

if ($plain1 -ne $plain2) { Write-Host "兩次輸入的密碼不一樣,沒有變更。" -ForegroundColor Red; exit 1 }
if ($plain1.Length -lt 6) { Write-Host "密碼太短(至少 6 個字),沒有變更。" -ForegroundColor Red; exit 1 }
if ($plain1 -match '"') { Write-Host "密碼不能包含雙引號,沒有變更。" -ForegroundColor Red; exit 1 }

& $az functionapp config appsettings set -g $cfg.resourceGroup -n $cfg.functionApp --settings "APP_PASSCODE=$plain1" --output none
$plain1 = $null; $plain2 = $null
Write-Host "密碼已設定完成。" -ForegroundColor Green
