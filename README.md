# SkynetLabs Cookie Share

Move a website login from one of your laptops to another. The login travels as a small encrypted file
(AES-256-GCM, password-based). Without the password, the file is useless.

## Other laptop only has Cookie-Editor? No install needed

1. This laptop: extension → **Encrypted file (share)** → password → **Save file**. Send the file over.
2. Other laptop: open **https://waseemnasir2k26.github.io/skynetlabs-cookie-share/unlock.html**
   → drop the file → type the password → **Unlock + copy for Cookie-Editor**.
3. Open the website (the page links it) → **Cookie-Editor → Import** → Ctrl+V → **Import** → press F5.

The unlock page works offline and sends nothing anywhere (no network allowed by its security policy).
Also in the zip as `unlock.html`: double-click it, same thing.

## No Claude Code / no git? Use the download

1. Download: https://github.com/waseemnasir2k26/skynetlabs-cookie-share/releases/latest/download/skynetlabs-cookie-share.zip
2. Right-click the zip → **Extract All** → put the folder in Documents.
3. Double-click **INSTALL.cmd** (Windows asks "Run anyway?" → More info → Run anyway).
4. To log in from a file: double-click **OPEN-COOKIE-FILE.cmd** (or drop the file on it).

No script allowed at all? Chrome → `chrome://extensions` → Developer mode ON → **Load unpacked** → pick the
`extension` folder. Then extension → **Open shared file…** → drag the file in → password.

## On every laptop, once (with Claude Code)

```
git clone https://github.com/waseemnasir2k26/skynetlabs-cookie-share
cd skynetlabs-cookie-share
INSTALL.cmd          (or tell Claude Code: "install")
```

Chrome won't let any program add an extension silently, so the installer opens each Chrome profile
for you. In each one: **Developer mode ON → Load unpacked → Ctrl+V → Select Folder**. The installer checks
every profile and shows a table at the end.

## Send a login (laptop where you're logged in)

Open the website → click the extension → **Encrypted file (share)** → type a password → **Save file**.
The file goes to Downloads. Send it to yourself any way you like.

## Get the login (other laptop)

Put the file in Downloads → double-click **OPEN-COOKIE-FILE.cmd** (or tell Claude Code "open the cookie file").
Chrome opens with the file already loaded → type the password → Enter. The website opens, logged in.

You can also click the extension → **Open shared file…** → drag the file in.

## Safety

- Send the password a different way than the file.
- Delete the file after use. Anyone with both the file and the password is logged in as you.
- Some sites (Google, banks) may still ask you to log in on a new device.
- Nothing is uploaded anywhere: no network access, no background script, and site access is removed after each use.
