// The device code stays on the client. Scope each encrypted record to the selected PDFs.
const bytes = new TextEncoder();
const hex = (a) =>
  Array.from(new Uint8Array(a), (n) => n.toString(16).padStart(2, "0")).join(
    "",
  );
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
const b64 = (a) => {
  let s = "";
  for (let i = 0; i < a.length; i += 16384)
    s += String.fromCharCode(...a.subarray(i, i + 16384));
  return btoa(s);
};
const codeKey = (scope) => "studymate.link.v1." + scope;
export function linked(scope) {
  try {
    return localStorage.getItem(codeKey(scope)) || "";
  } catch {
    return "";
  }
}
export function unlink(scope) {
  localStorage.removeItem(codeKey(scope));
}
export function newCode() {
  return hex(random(24));
}
export function mergeAttempts(...lists) {
  const unique = new Map();
  for (const list of lists) {
    const repeats = new Map();
    for (const attempt of list) {
      if (
        !Array.isArray(attempt) ||
        !attempt.length ||
        attempt.length > 10 ||
        !attempt.every(
          (g) =>
            Array.isArray(g) &&
            typeof g[0] === "string" &&
            typeof g[1] === "boolean",
        )
      )
        continue;
      let id = attempt[0][6];
      if (!id) {
        const key = JSON.stringify(attempt),
          n = (repeats.get(key) || 0) + 1;
        repeats.set(key, n);
        id = "old-" + n + "-" + key;
      }
      unique.set(id, attempt);
    }
  }
  return Array.from(unique.values())
    .sort(
      (a, b) =>
        (a[0][7] || 0) - (b[0][7] || 0) ||
        String(a[0][6] || "").localeCompare(String(b[0][6] || "")),
    )
    .slice(-100);
}
export async function sync(scope, code, local, mode = "refresh") {
  if (!/^[0-9a-f]{48}$/.test(code))
    throw Error("Enter the 48-character code from the first device.");
  const token = hex(
    await crypto.subtle.digest(
      "SHA-256",
      bytes.encode("sync:" + scope + ":" + code),
    ),
  );
  const raw = await crypto.subtle.digest(
    "SHA-256",
    bytes.encode("key:" + scope + ":" + code),
  );
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
  async function request(action, options = {}) {
    const r = await fetch("/api/progress", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, action, ...options }),
      signal: AbortSignal.timeout(16000),
    });
    if (r.status === 409) return null;
    if (!r.ok)
      throw Error(
        "Sync unavailable. Local scores are unchanged. Try again later.",
      );
    return r.json();
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    const { etag, data } = await request("read");
    if (mode === "delete") {
      if (etag && !(await request("delete", { etag })))
        throw Error("Progress changed. Refresh before deleting.");
      unlink(scope);
      return local;
    }
    if (!data && mode !== "create")
      throw Error(
        "No record found. Check the code and select the same PDFs on both devices.",
      );
    let remote = [];
    if (data) {
      const buf = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      remote = JSON.parse(
        new TextDecoder().decode(
          await crypto.subtle.decrypt(
            { name: "AES-GCM", iv: buf.slice(0, 12) },
            key,
            buf.slice(12),
          ),
        ),
      );
    }
    const merged = mergeAttempts(remote, local);
    if (!data || JSON.stringify(merged) !== JSON.stringify(remote)) {
      const iv = random(12);
      const encrypted = new Uint8Array(
        await crypto.subtle.encrypt(
          { name: "AES-GCM", iv },
          key,
          bytes.encode(JSON.stringify(merged)),
        ),
      );
      const payload = new Uint8Array(12 + encrypted.length);
      payload.set(iv);
      payload.set(encrypted, 12);
      if (!(await request("write", { data: b64(payload), etag }))) continue;
    }
    if (mode === "create" || mode === "join")
      localStorage.setItem(codeKey(scope), code);
    return merged;
  }
  throw Error("Another device is updating. Try again.");
}
