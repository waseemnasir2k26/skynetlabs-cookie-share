// Skynet Cookie Export v1.1 — popup only. No background worker, no content scripts, no network.
// "To my vault": cookies go over Chrome native messaging to ~/.session-vault/native_host.py, which
//   stores them DPAPI-encrypted (bound to this Windows user + laptop). No file ever touches disk.
// "Encrypted file": AES-256-GCM, key = PBKDF2-SHA256 600k from the password, saved where you choose.
// Either way the site permission is asked for at click time and removed right after.
"use strict";

const ITER = 600000;
const HOST_APP = "com.skynet.cookievault";
const MULTI_TLD = new Set([
  "co.uk",
  "org.uk",
  "ac.uk",
  "com.au",
  "net.au",
  "org.au",
  "co.id",
  "or.id",
  "web.id",
  "com.pk",
  "org.pk",
  "net.pk",
  "co.in",
  "com.br",
  "co.za",
  "com.sg",
  "com.my",
  "co.nz",
  "com.tr",
  "co.jp",
  "com.ng",
]);

const $ = (id) => document.getElementById(id);
let tab = null,
  host = "",
  regDomain = "";

function msg(text, kind) {
  const m = $("msg");
  m.textContent = text;
  m.className = "msg " + (kind || "");
}

function registrable(h) {
  if (/^[\d.]+$/.test(h) || h === "localhost" || !h.includes(".")) return h;
  const p = h.split(".");
  const last2 = p.slice(-2).join(".");
  return MULTI_TLD.has(last2) && p.length >= 3 ? p.slice(-3).join(".") : last2;
}

function b64(buf) {
  let s = "";
  const a = new Uint8Array(buf);
  for (let i = 0; i < a.length; i += 0x8000)
    s += String.fromCharCode(...a.subarray(i, i + 0x8000));
  return btoa(s);
}

async function encrypt(plaintext, password, header) {
  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const base = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: ITER },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"],
  );
  const h = Object.assign(
    {
      format: "skynet-cookie-export",
      v: 1,
      kdf: "PBKDF2-SHA256",
      iter: ITER,
      cipher: "AES-256-GCM",
      salt: b64(salt),
      iv: b64(iv),
    },
    header,
  );
  const hB64 = btoa(unescape(encodeURIComponent(JSON.stringify(h))));
  // Header bound as AAD: editing host/salt/iter in the file makes decryption fail.
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: enc.encode(hB64) },
    key,
    enc.encode(plaintext),
  );
  return JSON.stringify({ h: hB64, ct: b64(ct) });
}

function scope() {
  const s = document.querySelector("input[name=scope]:checked").value;
  return { scope: s, domain: s === "host" ? host : regDomain };
}

// Ask for this one domain, read its cookies, always give the permission back.
async function withCookies(domain, fn) {
  const origins = [`https://*.${domain}/*`, `http://*.${domain}/*`];
  try {
    const ok =
      (await chrome.permissions.contains({ origins })) ||
      (await chrome.permissions.request({ origins }));
    if (!ok)
      return msg("Site access was not allowed. Nothing exported.", "err");
    const stores = await chrome.cookies.getAllCookieStores();
    const store = stores.find((x) => x.tabIds.includes(tab.id));
    let cookies = await chrome.cookies.getAll({
      domain,
      storeId: store ? store.id : undefined,
    });
    if (scope().scope === "host")
      cookies = cookies.filter(
        (c) =>
          host === c.domain.replace(/^\./, "") ||
          (c.domain.startsWith(".") && host.endsWith(c.domain)),
      );
    if (!cookies.length)
      return msg("No cookies found for this site. Are you logged in?", "err");
    // Cookie-Editor-compatible shape: the vault already reads it.
    const out = cookies.map((c) => ({
      domain: c.domain,
      expirationDate: c.expirationDate,
      hostOnly: c.hostOnly,
      httpOnly: c.httpOnly,
      name: c.name,
      path: c.path,
      sameSite: c.sameSite,
      secure: c.secure,
      session: c.session,
      value: c.value,
    }));
    await fn(out);
  } finally {
    try {
      await chrome.permissions.remove({ origins });
    } catch {
      /* never granted */
    }
  }
}

async function toVault() {
  const { domain } = scope();
  $("goVault").disabled = true;
  try {
    await withCookies(domain, async (cookies) => {
      msg("Sending to vault…");
      let r;
      try {
        r = await chrome.runtime.sendNativeMessage(HOST_APP, {
          action: "store",
          host,
          domain,
          ttl: $("ttl").value,
          cookies,
        });
      } catch (e) {
        return msg(
          "Vault not reachable: " +
            (e.message || e) +
            ". Run INSTALL-VAULT-LINK.cmd once.",
          "err",
        );
      }
      if (!r || !r.ok)
        return msg("Vault refused: " + ((r && r.error) || "no reply"), "err");
      const s = r.stored
        .map((x) => `${x.site} (${x.live} cookies, until ${x.expires})`)
        .join(", ");
      $("ref").textContent = r.ref;
      $("refBox").hidden = false;
      msg(`Saved: ${s}. Give Claude the Cookie ID above.`, "ok");
    });
  } catch (e) {
    msg("Export failed: " + (e.message || e), "err");
  } finally {
    $("goVault").disabled = false;
  }
}

const utf8b64 = (t) => btoa(unescape(encodeURIComponent(t)));

async function toFile() {
  const pw = $("pw1").value;
  if (pw.length < 8) return msg("Password needs 8+ characters.", "err");
  const { scope: sc, domain } = scope();
  $("goShare").disabled = true;
  try {
    await withCookies(domain, async (cookies) => {
      msg("Encrypting…");
      const now = new Date();
      const text = await encrypt(JSON.stringify(cookies), pw, {
        host,
        domain,
        scope: sc,
        count: cookies.length,
        created: now.toISOString(),
      });
      const stamp = now
        .toISOString()
        .slice(0, 16)
        .replace(/[-:]/g, "")
        .replace("T", "-");
      // Straight to Downloads (no Save dialog). data: URL so it survives the popup closing.
      const url = "data:application/octet-stream;base64," + utf8b64(text);
      const name = `cookies-${domain.replace(/[^a-z0-9.-]/gi, "_")}-${stamp}.skcookie`;
      const id = await chrome.downloads.download({ url, saveAs: false, filename: name, conflictAction: "uniquify" });
      $("showFile").hidden = false;
      $("showFile").onclick = () => chrome.downloads.show(id);
      msg(`Saved to Downloads: ${name} (${cookies.length} cookies). Send the password a different way than the file.`, "ok");
    });
  } catch (e) {
    msg("Export failed: " + (e.message || e), "err");
  } finally {
    $("goShare").disabled = false;
  }
}

function mode(share) {
  $("tabVault").classList.toggle("on", !share);
  $("tabShare").classList.toggle("on", share);
  $("paneVault").hidden = share;
  $("paneShare").hidden = !share;
  msg("");
  if (share) $("pw1").focus();
}

async function init() {
  // ?tab=<id> lets the automated test point the popup at a tab; normal use = the active tab.
  const q = new URLSearchParams(location.search).get("tab");
  tab = q
    ? await chrome.tabs.get(Number(q))
    : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  let u;
  try {
    u = new URL(tab && tab.url);
  } catch {
    u = null;
  }
  if (!u || !/^https?:$/.test(u.protocol)) {
    $("site").textContent = "Open a normal website tab to export. To load a shared file, use the button below.";
    $("goVault").disabled = $("goShare").disabled = true;
    return;
  }
  host = u.hostname;
  regDomain = registrable(host);
  $("site").textContent = host;
  $("scopeDomain").textContent = `whole domain (*.${regDomain})`;
  $("scopeHost").textContent = `this host only (${host})`;
  if (regDomain === host) $("hostRow").style.display = "none";
  // A popup that closed mid-export may leave a grant: drop all except this domain's (retry must not loop).
  try {
    const { origins = [] } = await chrome.permissions.getAll();
    const stale = origins.filter(
      (o) => !o.endsWith(`.${regDomain}/*`) && !o.endsWith(`.${host}/*`),
    );
    if (stale.length) await chrome.permissions.remove({ origins: stale });
  } catch {
    /* nothing to clean */
  }
}

$("tabVault").addEventListener("click", () => mode(false));
$("tabShare").addEventListener("click", () => mode(true));
$("goVault").addEventListener("click", toVault);
$("goShare").addEventListener("click", toFile);
// File pickers close extension popups, so the importer runs in its own tab.
$("openFile").addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("import.html") });
  window.close();
});
$("pw1").addEventListener("keydown", (e) => {
  if (e.key === "Enter") toFile();
});
init();

// Copy "use cookie ID ck-XXXXXX (host)" for pasting to Claude Code. The ID is a pointer, not a secret:
// it only works inside this laptop's vault.
$("copy").addEventListener("click", async () => {
  const text = `use cookie ID ${$("ref").textContent} (${host})`;
  try {
    await navigator.clipboard.writeText(text);
    $("copy").textContent = "Copied";
  } catch {
    $("copy").textContent = "Select + Ctrl+C";
  }
});
