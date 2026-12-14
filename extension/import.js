// Skynet Cookie Export — "Open shared file": decrypts a .skcookie made on another laptop and loads its
// cookies into THIS Chrome profile, then opens the site. No network. Runs in a tab because a file
// picker would close the popup. Site permission is asked for at click time and removed after.
"use strict";

const $ = (id) => document.getElementById(id);
let file = null; // { text, hB64, h, ct }

function msg(text, kind) {
  const m = $("msg");
  m.textContent = text;
  m.className = "msg " + (kind || "");
}

const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const utf8 = (bytes) => new TextDecoder().decode(bytes);

function parseFile(text) {
  let env, h;
  try {
    env = JSON.parse(text);
    h = JSON.parse(utf8(unb64(env.h)));
  } catch {
    throw new Error("Not a Skynet cookie file (.skcookie).");
  }
  if (
    h.format !== "skynet-cookie-export" ||
    h.v !== 1 ||
    h.cipher !== "AES-256-GCM"
  )
    throw new Error("Unsupported .skcookie version.");
  if (!(h.iter >= 100000 && h.iter <= 5000000))
    throw new Error("Bad file (key settings).");
  const domain = String(h.domain || "")
    .toLowerCase()
    .replace(/^\./, "");
  if (!/^[a-z0-9.-]+\.[a-z0-9-]+$/.test(domain))
    throw new Error("Bad file (site name).");
  return { hB64: env.h, h: { ...h, domain }, ct: env.ct };
}

async function decrypt(f, password) {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  const key = await crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: unb64(f.h.salt),
      iterations: f.h.iter,
    },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"],
  );
  try {
    const pt = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: unb64(f.h.iv),
        additionalData: enc.encode(f.hB64),
      },
      key,
      unb64(f.ct),
    );
    return JSON.parse(utf8(new Uint8Array(pt)));
  } catch {
    throw new Error("Wrong password (or the file was changed).");
  }
}

async function load(fileObj) {
  msg("");
  $("go").disabled = true;
  if (!fileObj) return;
  if (fileObj.size > 5_000_000)
    return msg("File too big for a cookie file.", "err");
  try {
    file = parseFile(await fileObj.text());
  } catch (e) {
    file = null;
    $("info").hidden = true;
    return msg(e.message, "err");
  }
  const h = file.h;
  const when = h.created ? new Date(h.created).toLocaleString() : "?";
  $("info").textContent =
    `${fileObj.name}\nSite: ${h.host || h.domain}  ·  ${h.count} cookies  ·  made ${when}`;
  $("info").style.whiteSpace = "pre-line";
  $("info").hidden = false;
  $("go").disabled = false;
  $("pw").focus();
}

function belongs(cookieDomain, domain) {
  const d = String(cookieDomain || "")
    .toLowerCase()
    .replace(/^\./, "");
  return d === domain || d.endsWith("." + domain);
}

async function go() {
  if (!file) return;
  const pw = $("pw").value;
  if (!pw) return msg("Type the file password.", "err");
  const domain = file.h.domain;
  const origins = [`https://*.${domain}/*`, `http://*.${domain}/*`];
  $("go").disabled = true;
  try {
    // Ask first, while the click still counts as a user gesture (the key derivation takes a moment).
    const ok =
      (await chrome.permissions.contains({ origins })) ||
      (await chrome.permissions.request({ origins }));
    if (!ok) return msg("Site access was not allowed. Nothing loaded.", "err");
    msg("Unlocking…");
    let cookies = await decrypt(file, pw);
    $("pw").value = "";
    if (!Array.isArray(cookies)) throw new Error("File has no cookie list.");
    const now = Date.now() / 1000;
    // The header is bound to the ciphertext, so its domain is authentic: refuse cookies for any other site.
    cookies = cookies.filter((c) => c && c.name && belongs(c.domain, domain));
    const live = cookies.filter(
      (c) => c.session || !c.expirationDate || c.expirationDate > now,
    );
    if (!live.length)
      throw new Error(
        "All cookies in this file have expired. Export a fresh one.",
      );
    let set = 0,
      failed = 0;
    for (const c of live) {
      const bare = String(c.domain).replace(/^\./, "");
      const d = {
        url: `${c.secure ? "https" : "http"}://${bare}${c.path || "/"}`,
        name: c.name,
        value: String(c.value ?? ""),
        path: c.path || "/",
        secure: !!c.secure,
        httpOnly: !!c.httpOnly,
      };
      if (!c.hostOnly) d.domain = c.domain; // host-only (incl. __Host-) cookies must not carry a domain
      if (
        ["no_restriction", "lax", "strict", "unspecified"].includes(c.sameSite)
      )
        d.sameSite = c.sameSite;
      if (d.sameSite === "no_restriction" && !d.secure) d.sameSite = "lax";
      if (!c.session && c.expirationDate) d.expirationDate = c.expirationDate;
      try {
        (await chrome.cookies.set(d)) ? set++ : failed++;
      } catch {
        failed++;
      }
    }
    cookies = null;
    if (!set) throw new Error("Chrome refused every cookie. Nothing loaded.");
    const host =
      file.h.host && belongs(file.h.host, domain) ? file.h.host : domain;
    msg(
      `Logged in: ${set} cookies loaded for ${domain}` +
        (failed ? ` (${failed} skipped)` : "") +
        `. Opening ${host}…`,
      "ok",
    );
    await chrome.tabs.create({ url: `https://${host}/` });
  } catch (e) {
    msg(e.message || String(e), "err");
  } finally {
    $("pw").value = "";
    $("go").disabled = !file;
    try {
      await chrome.permissions.remove({ origins });
    } catch {
      /* never granted */
    }
  }
}

$("file").addEventListener("change", (e) => load(e.target.files[0]));
const drop = $("drop");
drop.addEventListener("dragover", (e) => {
  e.preventDefault();
  drop.classList.add("over");
});
drop.addEventListener("dragleave", () => drop.classList.remove("over"));
drop.addEventListener("drop", (e) => {
  e.preventDefault();
  drop.classList.remove("over");
  load(e.dataTransfer.files[0]);
});
$("go").addEventListener("click", go);
$("pw").addEventListener("keydown", (e) => {
  if (e.key === "Enter") go();
});
// A file dropped outside the box would make Chrome navigate to it.
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => e.preventDefault());

// open-cookie-file script: the encrypted file rides in the URL #fragment (never sent anywhere),
// so Claude Code can open this page with the file already loaded. Only the password is typed.
(() => {
  const m = location.hash.match(/^#f=([A-Za-z0-9_-]+)(?:&n=([^&]*))?$/);
  if (!m) return;
  history.replaceState(null, "", location.pathname); // drop the blob from the address bar
  try {
    const text = utf8(unb64(m[1].replace(/-/g, "+").replace(/_/g, "/")));
    const name = m[2] ? decodeURIComponent(m[2]) : "shared.skcookie";
    load({ name, size: text.length, text: async () => text });
  } catch {
    msg("The file in the link is damaged. Open the file directly instead.", "err");
  }
})();
