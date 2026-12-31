<#
.SYNOPSIS
  Chuẩn bị web cho máy của bạn: cấu hình địa chỉ API local và cài thư viện.

.DESCRIPTION
  Không bao giờ ghi đè file .env.local đã có. Địa chỉ mặc định là API chạy trên chính máy bạn
  (http://localhost:5099); web không chứa mật khẩu hay khóa bí mật nào.

.EXAMPLE
  .\scripts\setup-dev.ps1
  npm run dev
#>
param(
    [string]$ApiUrl = "http://localhost:5099"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw "Không tìm thấy Node.js (cần 22.13 trở lên)."
}

$envFile = Join-Path $root ".env.local"
if (Test-Path $envFile) {
    Write-Host ".env.local đã có: giữ nguyên."
}
else {
    "NEXT_PUBLIC_API_URL=$ApiUrl" | Set-Content $envFile -Encoding ASCII
    Write-Host "Đã tạo .env.local trỏ tới $ApiUrl (file này không được commit)."
}

Push-Location $root
try {
    npm install --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw "npm install lỗi." }
}
finally {
    Pop-Location
}

Write-Host ""
Write-Host "Xong. Chạy API (repo expiring-items-api), rồi chạy web:" -ForegroundColor Green
Write-Host "  npm run dev      # http://localhost:3000"
