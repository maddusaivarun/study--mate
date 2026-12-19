// Internal preview only. Report status codes and boolean checks, never credentials or content.
if (process.env.VERCEL_ENV === "preview" && process.env.NVIDIA_INTERNAL_EVALUATION === "true") {
  const handler = require("../api/explain.js");
  const send = global.fetch;
  global.fetch = async (url, options) => {
    const endpoint = url.endsWith("reranking") ? "rank" : "chat";
    try {
      const res = await send(url, options);
      console.log("StudyMate probe", endpoint, res.status);
      return res;
    } catch (error) {
      console.log("StudyMate probe", endpoint, error.name === "TimeoutError" ? "timeout" : "network error");
      throw error;
    }
  };
  async function run() {
    const host = "study.test";
    const req = {
      method: "POST",
      headers: { host, origin: "https://" + host, "content-type": "application/json" },
      body: {
        provider: "nvidia",
        question: "How many specimens did the Iris team record?",
        evidence: ["The Cedar team recorded 12 specimens.", "The Iris team recorded 37 specimens."]
      }
    };
    const res = {
      setHeader() {},
      status(code) { this.code = code; return this; },
      json(result) {
        console.log("StudyMate probe handler", this.code, "ranked", result.reranked === true,
          "answer", /\b37\b/.test(result.answer || ""), "citation", JSON.stringify(result.ids) === "[1]");
      }
    };
    await handler(req, res);
  }
  async function compare() {
    const model = "nvidia/nemotron-3.5-rerank-1b";
    const start = Date.now();
    try {
      const response = await send("https://ai.api.nvidia.com/v1/retrieval/" + model + "/reranking", {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(52000),
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + process.env.NVIDIA_API_KEY },
        body: JSON.stringify({ model, query: { text: "How many specimens did the Iris team record?" },
          passages: [{text:"The Cedar team recorded 12 specimens."}, {text:"The Iris team recorded 37 specimens."}], truncate:"NONE" })
      });
      const data = await response.json();
      console.log("StudyMate probe 1B", response.status, Date.now() - start, "ms", data.rankings?.[0]?.index === 1);
    } catch {console.log("StudyMate probe 1B unavailable", Date.now() - start);}
  }
  Promise.all([run(), compare()]).catch(() => console.log("StudyMate probe failed"));
}
