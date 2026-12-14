# SkynetLabs Cookie Share - instructions for Claude Code

Moves a website login between the owner's own laptops as a password-encrypted `.skcookie` file.
Chrome extension in `extension/` + one script `cookie-share.ps1` (Windows PowerShell).

## When the user says...
- **"install" / "set this up"** → `powershell -ExecutionPolicy Bypass -File cookie-share.ps1 install`
  Chrome does not allow silent extension installs, so the script opens chrome://extensions in each profile that
  lacks the extension and waits while the user clicks: Developer mode ON → Load unpacked → Ctrl+V → Select Folder.
  Tell the user those 4 clicks before running. The script verifies each profile and prints a result table.
  It waits up to 5 min per profile; run it in the foreground with a long timeout (10+ min for many profiles).
- **"check"** → `... cookie-share.ps1 check` (exit 0 = every profile has it).
- **gives a .skcookie file / "open the cookie file" / "log me in"** →
  `... cookie-share.ps1 open "<path>"` (no path = newest .skcookie in Downloads). Add `-Profile "<name>"` if the
  user names a Chrome profile; default = last used profile that has the extension.
  Then tell the user: type the password in the Chrome tab that opened → Enter → click Allow if asked.
- **"update"** → `git pull`, then `install` again (copies new files), then the user clicks Reload on chrome://extensions.

- **"Cookie-Editor" on the other laptop** → no install: point the user to
  https://waseemnasir2k26.github.io/skynetlabs-cookie-share/unlock.html (or `unlock.html` in this folder):
  drop file → password → copies Cookie-Editor JSON → open the site → Cookie-Editor → Import → Ctrl+V → Import → F5.

## Rules
- Never ask for, print, or store the password. The user types it in Chrome only.
- Never read, print, upload or commit a `.skcookie` file's contents. `.gitignore` blocks them.
- Never edit Chrome's Preferences / Secure Preferences or try to force-install the extension. Load unpacked only.
- Making a file to send: that happens in Chrome (extension → Encrypted file (share)), not via this script.
