const { createHash } = require("node:crypto");
const { get, put, del } = require("@vercel/blob");
const limits = new Map();
module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  const fail = (status) => res.status(status).json({ error: status });
  if (req.method !== "POST") return fail(405);
  if (
    !req.headers.host ||
    req.headers.origin !== "https://" + req.headers.host ||
    !req.headers["content-type"]?.startsWith("application/json")
  )
    return fail(403);
  if (!process.env.BLOB_READ_WRITE_TOKEN) return fail(503);
  const ip = req.headers["x-forwarded-for"]?.split(",")[0] || "unknown";
  const now = Date.now();
  for (const [id, row] of limits) if (row.until <= now) limits.delete(id);
  if (limits.size > 4096) return fail(429);
  const quota = limits.get(ip) || { count: 0, until: now + 60000 };
  limits.set(ip, quota);
  if (++quota.count > 45) return fail(429);
  const { token, action, data, etag } = req.body || {};
  if (!/^[a-f0-9]{64}$/.test(token) || typeof token !== "string")
    return fail(400);
  const path =
    "progress/v1/" + createHash("sha256").update(token).digest("hex") + ".bin";
  try {
    if (action === "read") {
      const f = await get(path, { access: "private", useCache: false });
      if (!f) return res.status(200).json({ data: null, etag: null });
      return res
        .status(200)
        .json({ data: await new Response(f.stream).text(), etag: f.blob.etag });
    }
    if (
      etag !== null &&
      (typeof etag !== "string" ||
        !etag.length ||
        etag.length > 150 ||
        /[\r\n]/.test(etag))
    )
      return fail(400);
    if (action === "delete" && etag) {
      await del(path, { ifMatch: etag });
      return res.status(200).json({ deleted: true });
    }
    if (
      action !== "write" ||
      typeof data !== "string" ||
      data.length > 2400000 ||
      data.length < 40 ||
      !/^[A-Za-z0-9+/]+=*$/.test(data)
    )
      return fail(400);
    const saved = await put(path, data, {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: !!etag,
      ...(etag ? { ifMatch: etag } : {}),
      contentType: "application/octet-stream",
    });
    return res.status(200).json({ etag: saved.etag });
  } catch (e) {
    if (
      e.name === "BlobPreconditionFailedError" ||
      /already exists|precondition/i.test(e.message)
    )
      return fail(409);
    return fail(503);
  }
};
