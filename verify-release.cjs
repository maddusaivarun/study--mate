// Synthetic release checks. No credentials, prompts, provider output or student data in logs.
const { randomBytes } = require("node:crypto");
async function call(handler, body) {
  const res = {
    setHeader() {},
    status(code) {
      this.code = code;
      return this;
    },
    json(data) {
      this.data = data;
    },
  };
  await handler(
    {
      method: "POST",
      headers: {
        host: "verify.test",
        origin: "https://verify.test",
        "content-type": "application/json",
      },
      body,
    },
    res,
  );
  return res;
}
async function storage() {
  const token = randomBytes(32).toString("hex"),
    data = randomBytes(64).toString("base64");
  const run = (action, extra) =>
    call(require("./api/progress.js"), { token, action, ...extra });
  console.log("Release storage empty", (await run("read")).data.data === null);
  const first = await run("write", { etag: null, data });
  if (first.code !== 200)
    return console.log("Release storage write", first.code);
  let etag = first.data.etag;
  try {
    const read = await run("read");
    const second = await run("write", {
      etag,
      data: randomBytes(64).toString("base64"),
    });
    if (second.code === 200) etag = second.data.etag;
    console.log(
      "Release storage read",
      read.data.data === data,
      "update",
      second.code,
    );
  } finally {
    console.log("Release storage delete", (await run("delete", { etag })).code);
  }
}
async function check(provider, kind) {
  const evidence = [
    "The Cedar team recorded 12 specimens.",
    "The Iris team recorded 37 specimens.",
  ];
  const r = await call(require("./api/explain.js"), {
    provider,
    question: "How many specimens did the Iris team record?",
    evidence,
    activity: kind ? { kind, count: 2 } : undefined,
  });
  const valid = kind
    ? r.data.items?.some(
        (x) =>
          x.prompt.endsWith("?") &&
          evidence[x.id].includes(x.answer) &&
          (kind !== "quiz" || x.options.length === 4),
      )
    : r.data.ids?.includes(1) && /\b37\b/.test(r.data.answer);
  console.log("Release model", provider, kind || "answer", r.code, !!valid);
}
async function run() {
  if (process.env.VERCEL_ENV !== "production" || process.env.STUDYMATE_RELEASE_CHECK !== "1") return;
  console.log(
    "Release gateway configured",
    !!(process.env.VERCEL_OIDC_TOKEN || process.env.AI_GATEWAY_API_KEY),
  );
  const send = global.fetch;
  global.fetch = async (url, opts) => {
    const response = await send(url, opts);
    if (String(url).startsWith("https://ai-gateway.vercel.sh/"))
      console.log("Release gateway status", response.status);
    return response;
  };
  await Promise.allSettled([
    storage(),
    ...["nvidia", "gemini", "auto"].flatMap((provider) =>
      (provider === "auto" ? [null] : [null, "quiz", "flashcards"]).map(
        (kind) => check(provider, kind),
      ),
    ),
  ]).then((res) =>
    console.log(
      "Release check exceptions",
      res.filter((x) => x.status === "rejected").length,
    ),
  );
}
run().catch(() => console.log("Release check unavailable"));
