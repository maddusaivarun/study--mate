// Internal preview only. Report status codes and boolean checks, never credentials or content.
if (
  process.env.VERCEL_ENV === "preview" &&
  process.env.NVIDIA_INTERNAL_EVALUATION === "true"
) {
  const handler = require("../api/explain.js");
  const send = global.fetch;
  global.fetch = async (url, options) => {
    const endpoint = url.includes("googleapis.com")
      ? "Gemini"
      : url.endsWith("reranking")
        ? url.includes("8b/")
          ? "rank-8b"
          : "rank-1b"
        : "chat";
    try {
      const res = await send(url, options);
      console.log("StudyMate probe", endpoint, res.status);
      return res;
    } catch (error) {
      console.log(
        "StudyMate probe",
        endpoint,
        error.name === "TimeoutError" ? "timeout" : "network error",
      );
      throw error;
    }
  };
  async function run(provider, kind) {
    const host = "study.test";
    const req = {
      method: "POST",
      headers: {
        host,
        origin: "https://" + host,
        "content-type": "application/json",
      },
      body: {
        provider,
        activity: kind ? { kind, count: 2 } : undefined,
        question: "How many specimens did the Iris team record?",
        evidence: [
          "The Cedar team recorded 12 specimens.",
          "The Iris team recorded 37 specimens.",
        ],
      },
    };
    const res = {
      setHeader() {},
      status(code) {
        this.code = code;
        return this;
      },
      json(result) {
        if (kind) {
          const items = result.items || [];
          console.log(
            "StudyMate practice",
            provider,
            kind,
            this.code,
            "valid",
            items.length > 0 &&
              items.every(
                (x) =>
                  req.body.evidence[x.id]?.includes(x.answer) &&
                  x.prompt.endsWith("?") &&
                  !x.prompt.includes("__"),
              ),
            "choices",
            items[0]?.options.length || 0,
          );
          return;
        }
        console.log(
          "StudyMate probe handler",
          provider,
          this.code,
          "served by",
          result.provider || "none",
          "ranked",
          result.reranked === true,
          "answer",
          /\b37\b/.test(result.answer || ""),
          "citation",
          JSON.stringify(result.ids) === "[1]",
        );
      },
    };
    await handler(req, res);
  }
  Promise.all([
    run("nvidia"),
    run("gemini"),
    run("nvidia", "quiz"),
    run("gemini", "quiz"),
    run("nvidia", "flashcards"),
    run("gemini", "flashcards"),
  ]).catch(() => console.log("StudyMate probe failed"));
}
