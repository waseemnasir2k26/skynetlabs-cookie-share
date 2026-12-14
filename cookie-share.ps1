<#
SkynetLabs Cookie Share - move a website login between your own laptops with an encrypted file.

  .\cookie-share.ps1 check                     which Chrome profiles have the extension
  .\cookie-share.ps1 install                   add the extension to EVERY Chrome profile that lacks it (guided, verified)
  .\cookie-share.ps1 open [file] [-Profile x]  open a .skcookie in Chrome's importer, file pre-loaded
                                               (default file: newest .skcookie in Downloads;
                                                default profile: the one you used last, if it has the extension)

You only type the password. Nothing is uploaded: the encrypted file travels inside a local
chrome-extension:// link (#fragment), which never leaves the browser.
#>
param(
  [Parameter(Position = 0)][ValidateSet("install", "check", "open")][string]$Action = "check",
  [Parameter(Position = 1)][string]$File,
  [string]$Profile
)
$ErrorActionPreference = "Stop"
trap { Write-Host "`n$($_.Exception.Message)`n" -ForegroundColor Red; exit 1 }  # plain message, no PowerShell noise
$ExtId = "eapiegkfapmelepcmgbllooepmphpbmc"   # fixed by the manifest key, same on every laptop
$Src = Join-Path $PSScriptRoot "extension"
$Dest = Join-Path $env:LOCALAPPDATA "SkynetLabs-Cookie-Share\extension"
$UserData = if ($env:COOKIE_SHARE_USERDATA) { $env:COOKIE_SHARE_USERDATA } else { Join-Path $env:LOCALAPPDATA "Google\Chrome\User Data" }

function Find-Chrome {
  if ($env:COOKIE_SHARE_CHROME) { return $env:COOKIE_SHARE_CHROME }  # tests
  foreach ($p in @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
                   "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
                   "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe")) {
    if ($p -and (Test-Path $p)) { return $p }
  }
  throw "Google Chrome not found. Install Chrome first."
}

function Start-Chrome([string[]]$argv) {
  if ($env:COOKIE_SHARE_TESTARGS) { $argv = @("--user-data-dir=`"$UserData`"") + ($env:COOKIE_SHARE_TESTARGS -split ' ') + $argv }  # tests
  Start-Process (Find-Chrome) -ArgumentList $argv
}

# All Chrome profiles: dir, display name, has-extension.
function Get-ChromeProfiles {
  $ls = Join-Path $UserData "Local State"
  if (-not (Test-Path $ls)) { throw "No Chrome profile found. Open Chrome once, then retry." }
  $state = Get-Content $ls -Raw -Encoding UTF8 | ConvertFrom-Json
  $out = @()
  foreach ($prop in $state.profile.info_cache.PSObject.Properties) {
    $has = $false
    foreach ($f in "Secure Preferences", "Preferences") {
      $p = Join-Path (Join-Path $UserData $prop.Name) $f
      if ((Test-Path $p) -and (Select-String -Path $p -SimpleMatch "`"$ExtId`"" -Quiet)) { $has = $true; break }
    }
    if ($env:COOKIE_SHARE_ASSUME -and $prop.Name -eq $env:COOKIE_SHARE_ASSUME) { $has = $true }  # tests (--load-extension is not saved)
    $out += [pscustomobject]@{ Dir = $prop.Name; Name = $prop.Value.name; Has = $has }
  }
  return ,($out | Sort-Object Name)
}

function Show-Profiles($list) {
  foreach ($p in $list) {
    $mark = if ($p.Has) { "[OK]     " } else { "[missing]" }
    Write-Host ("  {0} {1}  ({2})" -f $mark, $p.Name, $p.Dir) -ForegroundColor $(if ($p.Has) { "Green" } else { "Yellow" })
  }
}

switch ($Action) {
  "check" {
    $list = Get-ChromeProfiles
    Show-Profiles $list
    $miss = @($list | Where-Object { -not $_.Has })
    if ($miss.Count) { Write-Host "`n$($miss.Count) profile(s) missing. Run: .\cookie-share.ps1 install"; exit 1 }
    Write-Host "`nAll profiles have the extension."; exit 0
  }

  "install" {
    if (-not (Test-Path (Join-Path $Src "manifest.json"))) { throw "extension folder missing next to this script" }
    New-Item -ItemType Directory -Force -Path $Dest | Out-Null
    Copy-Item -Path (Join-Path $Src "*") -Destination $Dest -Recurse -Force
    Write-Host "Extension files: $Dest" -ForegroundColor Green
    $list = Get-ChromeProfiles
    $todo = @($list | Where-Object { -not $_.Has })
    if (-not $todo.Count) {
      Write-Host "Every Chrome profile already has it. (Files updated: click Reload on chrome://extensions to use the new version.)"
      exit 0
    }
    Write-Host "`nChrome blocks programs from adding extensions silently, so each profile needs 4 clicks."
    Write-Host "This walks you through all $($todo.Count) and checks each one.`n"
    Write-Host "In each Chrome window that opens:" -ForegroundColor Cyan
    Write-Host "  1. 'Developer mode' ON (top right)   2. 'Load unpacked'"
    Write-Host "  3. Ctrl+V in the folder box (path is on clipboard) -> Enter -> 'Select Folder'"
    Write-Host "  4. Done. This window moves on by itself.`n"
    $null = Find-Chrome
    $i = 0
    foreach ($p in $todo) {
      $i++
      Set-Clipboard -Value $Dest
      Write-Host ("[{0}/{1}] {2} ({3}) - waiting for install... (press S to skip this profile)" -f $i, $todo.Count, $p.Name, $p.Dir)
      Start-Chrome @("--profile-directory=`"$($p.Dir)`"", "chrome://extensions")
      $done = $false
      $deadline = (Get-Date).AddMinutes(5)
      while ((Get-Date) -lt $deadline) {
        Start-Sleep -Seconds 2
        $skip = $false
        try { $skip = [Console]::KeyAvailable -and ([Console]::ReadKey($true).Key -eq "S") } catch { }  # no console (Claude Code) = no skip key
        if ($skip) { break }
        foreach ($f in "Secure Preferences", "Preferences") {
          $pp = Join-Path (Join-Path $UserData $p.Dir) $f
          if ((Test-Path $pp) -and (Select-String -Path $pp -SimpleMatch "`"$ExtId`"" -Quiet)) { $done = $true }
        }
        if ($done) { break }
      }
      if ($done) { Write-Host "      installed" -ForegroundColor Green } else { Write-Host "      skipped / not detected" -ForegroundColor Yellow }
    }
    Write-Host "`nResult:"
    Show-Profiles (Get-ChromeProfiles)
  }

  "open" {
    if (-not $File) {
      $f = Get-ChildItem (Join-Path $env:USERPROFILE "Downloads") -Filter *.skcookie -File -ErrorAction SilentlyContinue |
           Sort-Object LastWriteTime -Descending | Select-Object -First 1
      if (-not $f) { throw "No .skcookie file in Downloads. Put the file in Downloads, or drag it onto OPEN-COOKIE-FILE.cmd." }
      $File = $f.FullName
    }
    $File = (Resolve-Path $File).Path
    $bytes = [IO.File]::ReadAllBytes($File)
    if ($bytes.Length -gt 1MB) { throw "File too big for a cookie file: $File" }
    $text = [Text.Encoding]::UTF8.GetString($bytes)
    if ($text -notmatch '"h"\s*:' -or $text -notmatch '"ct"\s*:') { throw "Not a Skynet .skcookie file: $File" }

    $list = Get-ChromeProfiles
    $ready = @($list | Where-Object { $_.Has })
    if (-not $ready.Count) { throw "Extension not in any Chrome profile yet. Run: .\cookie-share.ps1 install" }
    if ($Profile) {
      $pick = $list | Where-Object { $_.Dir -eq $Profile -or $_.Name -eq $Profile } | Select-Object -First 1
      if (-not $pick) { throw "No Chrome profile called '$Profile'. Run: .\cookie-share.ps1 check" }
      if (-not $pick.Has) { throw "Profile '$($pick.Name)' does not have the extension. Run: .\cookie-share.ps1 install" }
    } else {
      $last = (Get-Content (Join-Path $UserData "Local State") -Raw -Encoding UTF8 | ConvertFrom-Json).profile.last_used
      $pick = $ready | Where-Object { $_.Dir -eq $last } | Select-Object -First 1
      if (-not $pick) { $pick = $ready[0] }
    }
    $b64 = [Convert]::ToBase64String($bytes).TrimEnd("=").Replace("+", "-").Replace("/", "_")
    $name = [Uri]::EscapeDataString([IO.Path]::GetFileName($File))
    $url = "chrome-extension://$ExtId/import.html#f=$b64&n=$name"
    Start-Chrome @("--profile-directory=`"$($pick.Dir)`"", "`"$url`"")
    Write-Host "Opened in Chrome profile '$($pick.Name)': $([IO.Path]::GetFileName($File))" -ForegroundColor Green
    Write-Host "Type the password in that tab -> Enter. Click 'Allow' if Chrome asks."
  }
}
