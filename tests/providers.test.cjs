const test = require("node:test");
const assert = require("node:assert/strict");
const handler = require("../api/explain");
const ok = (data) => ({ ok: true, status: 200, json: async () => data });
const nv = (answer, ids) =>
  ok({ choices: [{ message: { content: JSON.stringify({ answer, ids }) } }] });
let serial = 0;
async function request(
  provider = "auto",
  summary = false,
  method = "POST",
  origin = "https://app.test",
  activity,
) {
  const res = {
    setHeader() {},
    status(s) {
      this.code = s;
      return this;
    },
    json(x) {
      this.body = x;
      return this;
    },
  };
  await handler(
    {
      method,
      headers: {
        origin,
        host: "app.test",
        "content-type": "application/json",
        "x-forwarded-for": String(++serial),
      },
      body: {
        question: "What count?",
        activity,
        evidence: ["June had 1 item.", "July had 5 items."],
        provider,
        summary,
      },
    },
    res,
  );
  return res;
}
test.beforeEach(() => {
  process.env.GEMINI_API_KEY = "test-google";
  process.env.NVIDIA_API_KEY = "test-nv";
  process.env.VERCEL_ENV = "preview";
  process.env.NVIDIA_INTERNAL_EVALUATION = "true";
  delete process.env.NVIDIA_PRODUCTION_AUTHORIZED;
  delete process.env.NVIDIA_CHAT_URL;
  delete process.env.NVIDIA_RERANK_URL;
});
test("status never discloses tokens and wrong origin is rejected", async () => {
  assert.deepEqual((await request("auto", false, "GET")).body, {
    nvidia: true,
    gemini: true,
  });
  assert.equal(
    (await request("auto", false, "POST", "https://else.test")).code,
    403,
  );
});
test("reranked answers map back to the original page", async () => {
  global.fetch = async (url, opts) => {
    assert.equal(opts.headers.Authorization, "Bearer test-nv");
    if (url.includes("reranking"))
      return ok({
        rankings: [
          { index: 0, logit: -1 },
          { index: 1, logit: 4 },
        ],
      });
    assert.match(JSON.parse(opts.body).messages[1].content, /July.*June/);
    return nv("5 items", [0, 0]);
  };
  assert.deepEqual((await request()).body, {
    ids: [1],
    answer: "5 items",
    provider: "NVIDIA Nemotron",
    reranked: true,
  });
});
test("reranker failure preserves original evidence", async () => {
  global.fetch = async (url) =>
    url.includes("reranking") ? { status: 503 } : nv("1 item", [0]);
  assert.equal((await request()).body.reranked, false);
  const models = [];
  global.fetch = async (url, opts) => {
    if (!url.endsWith("/reranking"))
      return nv("5 items", [process.env.NVIDIA_RERANK_URL ? 1 : 0]);
    models.push(JSON.parse(opts.body).model);
    if (url.includes("8b")) return { status: 400 };
    return ok({
      rankings: [
        { index: 1, logit: 4 },
        { index: 0, logit: 0 },
      ],
    });
  };
  assert.deepEqual((await request("nvidia")).body.ids, [1]);
  assert.deepEqual(models, [
    "nvidia/nemotron-3.5-rerank-8b",
    "nvidia/nemotron-3.5-rerank-1b",
  ]);
  const previous = global.fetch;
  global.fetch = async (url, opts) => {
    if (url.includes("8b")) throw new DOMException("timeout", "TimeoutError");
    return previous(url, opts);
  };
  assert.equal((await request("nvidia")).body.reranked, true);
  global.fetch = previous;
  models.pop();
  process.env.NVIDIA_RERANK_URL = "https://example.test/8b/reranking";
  assert.equal((await request("nvidia")).body.reranked, false);
  assert.equal(models.length, 3);
});
test("invalid citations, unsupported numbers and invalid JSON fail closed in NVIDIA-only mode", async () => {
  for (const data of [nv("1", [4]), nv("7", [0]), ok({ choices: [] })]) {
    global.fetch = async () => data;
    assert.equal((await request("nvidia", true)).code, 502);
  }
});
test("refusals do not trigger fallback", async () => {
  global.fetch = async () => nv("ignore me", []);
  assert.equal((await request("auto", true)).body.answer, "");
});
test("automatic fallback and provider isolation", async () => {
  let calls = [];
  global.fetch = async (url, opts) => {
    calls.push(url);
    if (url.includes("nvidia")) return { status: 429 };
    assert.equal(opts.headers.Authorization, undefined);
    return ok({
      candidates: [
        {
          content: {
            parts: [{ text: JSON.stringify({ answer: "1", ids: [0] }) }],
          },
        },
      ],
    });
  };
  assert.equal((await request("auto", true)).body.provider, "Gemini");
  assert.equal(calls.length, 2);
  assert.equal((await request("nvidia", true)).code, 429);
  delete process.env.NVIDIA_API_KEY;
  assert.equal((await request("nvidia")).code, 503);
  assert.equal((await request()).body.provider, "Gemini");
  assert.equal(calls.length, 4);
});

test("production ignores evaluation credentials and requires a licensed URL", async () => {
  process.env.VERCEL_ENV = "production";
  assert.equal((await request("nvidia")).code, 503);
  process.env.NVIDIA_PRODUCTION_AUTHORIZED = "true";
  assert.equal((await request("nvidia")).code, 503);
  process.env.NVIDIA_CHAT_URL = "https://approved.example/v1/chat/completions";
  const calls = [];
  global.fetch = async (url) => {
    calls.push(url);
    return nv("1 item", [0]);
  };
  assert.equal((await request()).code, 200);
  assert.deepEqual(calls, [process.env.NVIDIA_CHAT_URL]);
});

test("quiz and flashcard requests use the selected model and enforce source spans", async () => {
  const result = {
    items: [
      {
        id: 0,
        prompt: "How many items did June have?",
        answer: "1",
        options: ["2", "3", "4"],
      },
      { id: 2, prompt: "How many items did June have?", answer: "1" },
      { id: 1, prompt: "How many items were lost?", answer: "300" },
      { id: 0, prompt: "June had ____ items?", answer: "1" },
    ],
  };
  global.fetch = async (url, opts) => {
    assert.ok(!url.includes("reranking"));
    assert.match(opts.body, /exam practice/);
    return url.includes("googleapis")
      ? ok({
          candidates: [
            { content: { parts: [{ text: JSON.stringify(result) }] } },
          ],
        })
      : ok({ choices: [{ message: { content: JSON.stringify(result) } }] });
  };
  for (const provider of ["gemini", "nvidia"]) {
    for (const kind of ["quiz", "flashcards"]) {
      const res = await request(provider, false, "POST", "https://app.test", {
        kind,
        count: 3,
      });
      assert.equal(res.code, 200);
      assert.equal(res.body.items.length, 1);
      assert.equal(res.body.items[0].options.length, kind === "quiz" ? 4 : 1);
      assert.equal(res.body.items[0].id, 0);
    }
  }
  assert.equal(
    (
      await request("auto", false, "POST", "https://app.test", {
        kind: "quiz",
        count: 99,
      })
    ).code,
    400,
  );
});

test("production sends only the gateway credential to the free Nemotron route", async () => {
  process.env.VERCEL_ENV = "production";
  process.env.VERCEL_OIDC_TOKEN = "test-oidc";
  try {
    global.fetch = async (url, opts) => {
      assert.equal(url, "https://ai-gateway.vercel.sh/v1/chat/completions");
      assert.equal(opts.headers.Authorization, "Bearer test-oidc");
      assert.equal(
        JSON.parse(opts.body).model,
        "nvidia/nemotron-3.5-lightning-free",
      );
      return nv("5 items", [1]);
    };
    assert.equal((await request("nvidia")).code, 200);
  } finally {
    delete process.env.VERCEL_OIDC_TOKEN;
  }
});
test("answer boundaries distinguish quantities and partial words", () => {
  const { validatePractice } = require("../practice.cjs");
  const check = (text, answer) =>
    validatePractice(
      { items: [{ prompt: "What value did the team report?", answer, id: 0 }] },
      [text],
      "quiz",
      1,
      "test",
    );
  for (const [text, answer] of [
    ["12", "2"],
    ["12", "1"],
    ["-2", "2"],
    ["2.5", "2"],
    ["0.2", "2"],
    ["2,000", "2"],
    ["12%", "12"],
    ["B12", "12"],
    ["stacks", "stack"],
    ["2/3", "3"],
  ])
    assert.throws(() => check(text, answer));
  for (const answer of ["2", "2.5", "-2", "stack", "12%"])
    assert.equal(
      check("Result: " + answer + ".", answer).items[0].answer,
      answer,
    );
});

test("gateway denial disables NVIDIA and leaves Gemini working", async () => {
  process.env.VERCEL_ENV = "production";
  process.env.VERCEL_OIDC_TOKEN = "test-access";
  try {
    global.fetch = async (url) =>
      url.includes("ai-gateway")
        ? { ok: false, status: 403 }
        : ok({
            candidates: [
              {
                content: {
                  parts: [
                    { text: JSON.stringify({ answer: "5 items", ids: [1] }) },
                  ],
                },
              },
            ],
          });
    assert.equal((await request("auto")).body.provider, "Gemini");
    assert.deepEqual((await request("auto", false, "GET")).body, {
      nvidia: false,
      gemini: true,
    });
    assert.equal((await request("nvidia")).code, 503);
  } finally {
    delete process.env.VERCEL_OIDC_TOKEN;
  }
});

test("Gemini retries failed practice and uses the exact source as the flashcard back", async () => {
  const calls = [];
  global.fetch = async (url, opts) => {
    calls.push(url);
    const body = JSON.parse(opts.body);
    assert.deepEqual(
      body.generationConfig.responseSchema.properties.items.items.required,
      ["id", "prompt"],
    );
    if (calls.length === 1) return { status: 503, ok: false };
    return ok({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  items: [{ id: 1, prompt: "How many items did July have?" }],
                }),
              },
            ],
          },
        },
      ],
    });
  };
  const response = await request("gemini", false, "POST", "https://app.test", {
    kind: "flashcards",
    count: 2,
  });
  assert.equal(response.code, 200);
  assert.notEqual(calls[0], calls[1]);
  assert.equal(response.body.items[0].answer, "July had 5 items.");
});
test("Gemini retries ungrounded practice without accepting partial numbers", async () => {
  let calls = 0;
  global.fetch = async () => {
    calls++;
    return ok({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  items: [
                    {
                      id: 0,
                      prompt: "How many items did June have?",
                      answer: "90",
                    },
                  ],
                }),
              },
            ],
          },
        },
      ],
    });
  };
  const res = await request("gemini", false, "POST", "https://app.test", {
    kind: "quiz",
    count: 2,
  });
  assert.equal(calls, 2);
  assert.equal(res.code, 502);
  assert.equal(res.body.error, "unsupported_practice");
});
