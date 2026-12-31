import { linked, unlink, newCode, sync, mergeAttempts } from "./sync.js";
import { supportedSpan } from "../evidence.cjs";
import { mistakeKey } from "../mistakes.cjs";
import rules from "../practice.json";
import { readPage, release } from "./reader.js";
import * as pdf from "./pdf.min.mjs";
import {
  createIcons,
  BookOpen,
  Settings,
  ShieldCheck,
  Plus,
  MessageCircle,
  NotebookText,
  ListChecks,
  Layers,
  ChartColumn,
  FileUp,
  FileText,
  X,
} from "lucide";
pdf.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
const $ = (id) => document.getElementById(id);
const icons = () =>
  createIcons({
    icons: {
      BookOpen,
      Settings,
      ShieldCheck,
      Plus,
      MessageCircle,
      NotebookText,
      ListChecks,
      Layers,
      ChartColumn,
      FileUp,
      FileText,
      X,
    },
  });
const esc = (v) =>
  String(v).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const nav = ["Ask", "Revision", "Quiz", "Flashcards", "Progress"],
  symbols = [
    "message-circle",
    "notebook-text",
    "list-checks",
    "layers",
    "chart-column",
  ];
const titles = [
  "Ask your notes",
  "Revision notes",
  "Practice quiz",
  "Flashcards",
  "Your progress",
];
const descriptions = [
  "Check every answer against the original PDF page.",
  "Save key points and the pages they came from.",
  "Test concepts and applications from your notes.",
  "Recall the answer before revealing it.",
  "Revisit topics with less than 70% accuracy.",
];
const view = $("view"),
  msg = (t) => ($("status").textContent = t);
const home = $("heading").innerHTML,
  intro = $("intro").textContent;
const sql = window.initSqlJs().catch(() => null);
let docs = [],
  rows = [],
  mode = 0,
  ai = true,
  provider = "auto",
  historyItems = [],
  version = 0,
  busy = false,
  scope = "",
  quiz = null,
  deck = null,
  notes = {},
  refs = [];
const unsaved = new Map();
const storageKey = () => "studymate.quiz.v2." + scope;
const words = (s) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
const stop = new Set(
  words(
    "a an am is are and or of the in how what where who when from with by on to it this that for does do explain define describe tell me give some any my pdf topic about summarize simple words as at be which can you its was were have has been these those they their also will into should would use please",
  ),
);
const terms = (s) => [
  ...new Set(
    words(s)
      .filter((w) => !stop.has(w))
      .map((w) => (w.length > 4 ? w.replace(/s$/, "") : w)),
  ),
];
const fit = (r, keys) => keys.every((w) => r.keys.has(w));
const card = (html) => '<section class="card">' + html + "</section>";
function cite(r) {
  const i = refs.push(r) - 1;
  return (
    '<button class="source" data-page="' +
    i +
    '">' +
    esc(r.file) +
    " · Page " +
    r.page +
    " ↗</button>"
  );
}
function excerpt(r) {
  return card("<p>" + esc(r.text) + "</p>" + cite(r));
}
function display(html) {
  view.innerHTML = html;
  icons();
}
function modal(html) {
  $("detail").innerHTML = html;
  if (!$("dialog").open) $("dialog").showModal();
}
$("dialog").onclose = () => {
  $("detail").replaceChildren();
};
$("settings").onclick = () => {
  modal(
    '<h2>Study settings</h2><p>One setting applies to explanations, quizzes and flashcards. Automatic uses NVIDIA when enabled and falls back to Gemini. Choose PDF only for local practice.</p><p class="muted">Questions and up to 16 selected passages go to your chosen services through StudyMate. Follow-ups include the earlier question. PDFs stay in this browser. Providers may record inputs and outputs. Use PDF only for confidential or personal information.</p><p id="availability" role="status">Checking configuration…</p><div class="row"><button class="primary" id="auto">Automatic</button><button id="nv" disabled>NVIDIA only</button><button id="enable" disabled>Gemini only</button><button id="off">Use PDF only</button></div>',
  );
  const status = $("availability");
  const nv = $("nv"),
    google = $("enable"),
    auto = $("auto");
  fetch("/api/explain", { signal: AbortSignal.timeout(6000) })
    .then((r) => {
      if (!r.ok) throw Error();
      return r.json();
    })
    .then((x) => {
      if (typeof x.nvidia !== "boolean" || typeof x.gemini !== "boolean")
        throw Error();
      nv.disabled = !x.nvidia;
      google.disabled = !x.gemini;
      auto.disabled = !x.nvidia && !x.gemini;
      status.textContent =
        x.nvidia && x.gemini
          ? "Available here · NVIDIA and Gemini"
          : x.gemini
            ? "Gemini is available here. NVIDIA is unavailable on this deployment."
            : x.nvidia
              ? "NVIDIA is available here. Gemini is unavailable."
              : "No AI service configured. Use PDF only.";
    })
    .catch(() => {
      status.textContent =
        "Could not check AI services. Retry Settings or use PDF only.";
    });
  function setMode(choice) {
    provider = choice;
    ai = choice !== "local";
    historyItems = [];
    try {
      localStorage.setItem("study:provider", choice);
    } catch {}
    version++;
    notes = {};
    $("dialog").close();
    if (rows.length && mode < 2) {
      const q = $("q").value;
      render(mode);
      $("q").value = q;
    }
    if (!rows.length || mode >= 2) render(mode);
    msg(ai ? "Study settings saved." : "PDF-only mode enabled.");
  }
  $("auto").onclick = () => setMode("auto");
  $("nv").onclick = () => setMode("nvidia");
  $("enable").onclick = () => setMode("gemini");
  $("off").onclick = () => setMode("local");
};
$("add").onclick = () => $("files").click();
$("files").onchange = (e) => {
  const fs = Array.from(e.target.files);
  e.target.value = "";
  add(fs);
};
async function add(files) {
  if (busy || !files.length) return;
  if (
    files.length + docs.length > 5 ||
    files.some((f) => f.size > 33554432) ||
    [...docs, ...files].reduce((a, b) => a + b.size, 0) > 67108864
  )
    return msg("Choose at most five PDFs, up to 32 MB each and 64 MB total.");
  busy = true;
  version++;
  const destination = mode;
  let skipped = 0,
    pending = [];
  try {
    for (const file of files) {
      if ([...docs, ...pending].some((d) => d.name === file.name))
        throw Error("A file with that name is already open.");
      msg("Reading " + file.name + "…");
      const bytes = await file.arrayBuffer();
      const hash = Array.from(
        new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
        (b) => b.toString(16).padStart(2, "0"),
      ).join("");
      const doc = await pdf.getDocument({
        data: new Uint8Array(bytes),
        isEvalSupported: false,
        cMapUrl: "/cmaps/",
        cMapPacked: true,
        standardFontDataUrl: "/standard_fonts/",
        wasmUrl: "/wasm/",
      }).promise;
      if (doc.numPages > 600) {
        await doc.loadingTask.destroy();
        throw Error("Split documents over 600 pages into chapters.");
      }
      const entry = {
        name: file.name,
        size: file.size,
        hash,
        doc,
        rows: [],
        pages: [],
      };
      pending.push(entry);
      let chars = 0;
      for (let n = 1; n <= doc.numPages; n++) {
        const label = file.name + " · Page " + n + " of " + doc.numPages;
        msg("Reading " + label);
        const { text, source } = await readPage(
          doc,
          n,
          () => msg("Recognizing text · " + label),
          $("forceScan").checked,
        );
        entry.pages.push({ n, source, read: !!text });
        chars += text.length;
        if (chars > 3000000)
          throw Error("This document is too long. Split it into chapters.");
        if (!text) {
          skipped++;
          continue;
        }
        for (const sentence of text.split(/(?<=[.!?。])\s+/u)) {
          // Preserve brochure fields without changing saved row numbers.
          const fields = sentence
            .slice(0, 12000)
            .split(/\n+/)
            .map((x) => x.trim())
            .filter((x) => x.length > 4 && x.length < 200 && /[:–—]/.test(x));
          const parts = sentence.trim().split(/\s+/);
          for (let start = 0; start < parts.length; start += 42) {
            const text = parts.slice(start, start + 50).join(" ");
            if (text.length)
              entry.rows.push({
                file: file.name,
                page: n,
                text,
                fields: fields
                  .slice(start, start + 50)
                  .filter((x) => text.includes(x.replace(/\s+/g, " "))),
                keys: new Set(terms(text)),
              });
            if (start + 50 >= parts.length) break;
          }
        }
      }
      if (!entry.rows.length)
        throw Error(
          "No readable text found after OCR. Try a clearer English scan or a text PDF.",
        );
    }
    $("forceScan").checked = false;
    docs.push(...pending);
    reset(destination);
    if (skipped) msg(skipped + " pages had no readable text and were skipped.");
  } catch (e) {
    for (const d of pending) d.doc.loadingTask.destroy();
    msg(
      e.name === "PasswordException"
        ? "Unlock this PDF before uploading."
        : e.name === "Error"
          ? e.message
          : "Unable to read this file. Choose an unlocked text PDF.",
    );
  } finally {
    await release();
    busy = false;
  }
}
function reset(destination = 0) {
  historyItems = [];
  if (docs.every((d) => d.excluded) && docs.length) docs[0].excluded = false;
  const selected = docs.filter((d) => !d.excluded);
  rows = selected.flatMap((d) => d.rows);
  scope = selected
    .map((d) => d.hash)
    .sort()
    .join("-");
  quiz = deck = null;
  notes = {};
  render(destination);
}
function render(i) {
  version++;
  mode = i;
  refs = [];
  msg("");
  const label = {
    auto: "Auto AI",
    gemini: "Gemini",
    nvidia: "NVIDIA",
    local: "PDF only",
  }[provider];
  $("settings").textContent = label + " · Settings";
  document.querySelector(".privacy").textContent = ai
    ? label
    : "On this device";
  $("notice").textContent = ai
    ? "Questions and selected text go to " +
      (provider === "auto"
        ? "NVIDIA when configured, with Google Gemini as backup"
        : label) +
      ". Choose PDF only in Settings for private study."
    : "PDF-only mode · All processing stays on this device.";
  document.querySelector("nav").innerHTML = nav
    .map(
      (n, j) =>
        '<button data-mode="' +
        j +
        '" class="' +
        (i === j ? "active" : "") +
        '"><i data-lucide="' +
        symbols[j] +
        '"></i>' +
        n +
        "</button>",
    )
    .join("");
  $("list").innerHTML =
    (docs.length > 1 ? "<small>Study selected PDFs</small>" : "") +
    docs
      .map(
        (d, j) =>
          '<div class="file">' +
          (docs.length > 1
            ? '<input type="checkbox" class="pick" aria-label="Study ' +
              esc(d.name) +
              '" data-index="' +
              j +
              '" ' +
              (d.excluded ? "" : "checked") +
              ">"
            : '<i data-lucide="file-text"></i>') +
          "<span>" +
          esc(d.name) +
          '</span><button aria-label="Remove PDF" data-remove="' +
          j +
          '"><i data-lucide="x"></i></button></div>',
      )
      .join("");
  document.querySelectorAll(".pick").forEach(
    (box) =>
      (box.onchange = () => {
        if (
          busy ||
          (!box.checked && docs.filter((d) => !d.excluded).length === 1)
        ) {
          box.checked = !box.checked;
          msg("Keep at least one PDF selected.");
          return;
        }
        docs[+box.dataset.index].excluded = !box.checked;
        reset(mode);
      }),
  );
  const pages = docs.flatMap((d) => d.pages);
  const count = pages.filter((p) => p.read).length;
  $("coverage").innerHTML = docs.length
    ? '<button id="inspect">' +
      count +
      " / " +
      pages.length +
      " pages read · " +
      pages.filter((p) => p.source === "OCR").length +
      " OCR · View pages ↗</button>"
    : "";
  if (docs.length)
    $("inspect").onclick = () => {
      modal(
        "<h2>Page coverage</h2><p>Check the text against each original page. OCR works best on clear, printed English.</p>" +
          docs
            .map(
              (d) =>
                "<h3>" +
                esc(d.name) +
                '</h3><div class="pagegrid">' +
                d.pages
                  .map(
                    (p) =>
                      '<button data-page="' +
                      (refs.push({
                        file: d.name,
                        page: p.n,
                        text:
                          d.rows
                            .filter((r) => r.page === p.n)
                            .map((r) => r.text)
                            .join(" ")
                            .slice(0, 800) || p.source,
                      }) -
                        1) +
                      '">Page ' +
                      p.n +
                      " · " +
                      p.source +
                      "</button>",
                  )
                  .join("") +
                "</div>",
            )
            .join(""),
      );
    };
  $("hero").className = rows.length ? "compact" : "";
  $("over").textContent = rows.length
    ? docs.filter((d) => !d.excluded).length +
      " PDF  /  " +
      new Set(rows.map((r) => r.file + "|" + r.page)).size +
      " READABLE PAGES"
    : "YOUR STUDY LIBRARY";
  $("heading").innerHTML = rows.length ? titles[i] : home;
  $("intro").textContent = rows.length ? descriptions[i] : intro;
  if (!rows.length) {
    display(
      '<div id="drop"><i data-lucide="file-up"></i><h2>Drop your study PDFs here</h2><small>Up to 5 PDFs · 32 MB per file · 64 MB total · 600 pages each</small><button class="primary" id="browse">Choose PDFs</button></div><div class="grid">' +
        [
          [
            "message-circle",
            "Ask your notes",
            "See the exact page behind an answer.",
          ],
          [
            "layers",
            "Test yourself",
            "Turn your material into quizzes and flashcards.",
          ],
          [
            "chart-column",
            "Review mistakes",
            "See which topics deserve another look.",
          ],
        ]
          .map(
            ([icon, t, p], j) =>
              '<button type="button" class="card tile" data-mode="' +
              [0, 2, 4][j] +
              '"><i data-lucide="' +
              icon +
              '"></i><h3>' +
              t +
              "</h3><p>" +
              p +
              "</p><span>Open ↗</span></button>",
          )
          .join("") +
        "</div>",
    );
    $("browse").onclick = () => $("files").click();
    $("drop").ondragover = (e) => {
      e.preventDefault();
      $("drop").classList.add("drag");
    };
    $("drop").ondragleave = () => $("drop").classList.remove("drag");
    $("drop").ondrop = (e) => {
      e.preventDefault();
      $("drop").classList.remove("drag");
      add([...e.dataTransfer.files]);
    };
    if (i) msg("Choose your PDF to continue to " + titles[i] + ".");
    return;
  }
  if (i < 2) ask(i);
  else if (i < 4) practice(i === 2);
  else {
    progress(version);
    if (linked(scope)) synchronize();
  }
  icons();
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.mode !== undefined && !busy) {
    render(+b.dataset.mode);
    if (!rows.length) $("files").click();
    else view.scrollIntoView({ block: "nearest" });
  }
  if (b.dataset.remove !== undefined && !busy) {
    docs.splice(+b.dataset.remove, 1)[0].doc.loadingTask.destroy();
    reset();
  }
  if (b.dataset.page !== undefined) {
    const r = refs[+b.dataset.page];
    modal(
      "<h3>" +
        esc(r.file) +
        " · Page " +
        r.page +
        "</h3><p>" +
        esc(r.text) +
        '</p><canvas id="page"></canvas>',
    );
    const canvas = $("page");
    try {
      const page = await docs
          .find((d) => d.name === r.file)
          .doc.getPage(r.page),
        size = page.getViewport({ scale: 1 }),
        viewport = page.getViewport({
          scale: Math.min(2, 1600 / Math.max(size.width, size.height)),
        });
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvasContext: canvas.getContext("2d"), viewport })
        .promise;
    } catch {
      canvas.replaceWith(
        "Preview unavailable. Open this page in the original file.",
      );
    }
  }
});
function search(q) {
  const page = q.match(/\b(?:pages?|pg)\.?\s*(\d+)(?:\s*[-–]\s*(\d+))?/i);
  const raw = page ? q.replace(page[0], "") : q;
  const keys = terms(raw).filter(
    (w) =>
      ![
        "on",
        "give",
        "describe",
        "detail",
        "please",
        "answer",
        "using",
        "material",
        "according",
        "note",
        "recorded",
        "did",
        "from",
        "many",
        "there",
        "summarise",
        "summary",
        "list",
        "tell",
        "briefly",
        "simple",
        "explanation",
        "study",
        "understand",
        "write",
        "show",
        "explain",
        "discuss",
        "notes",
      ].includes(w),
  );
  const limit = page
    ? rows.filter((r) => r.page >= +page[1] && r.page <= +(page[2] || page[1]))
    : rows;
  if (!keys.length) return page ? limit : [];
  const scores = new Map(
    keys.map((k) => [
      k,
      Math.log(
        2 + rows.length / (1 + limit.filter((r) => r.keys.has(k)).length),
      ),
    ]),
  );
  const rank = [];
  for (let j = 0; j < limit.length; j++) {
    const r = limit[j],
      matches = keys.filter((k) => r.keys.has(k));
    if (!matches.length) continue;
    let hit = r,
      complete = matches.length === keys.length;
    const next = limit[j + 1];
    if (
      !complete &&
      next &&
      next.file === r.file &&
      next.page === r.page &&
      keys.every((k) => r.keys.has(k) || next.keys.has(k))
    ) {
      hit = { ...r, parts: [r, next], text: r.text + " " + next.text };
      complete = true;
    }
    if (!complete && (!ai || matches.length < Math.ceil(keys.length / 2)))
      continue;
    const score =
      matches.reduce((sum, k) => sum + scores.get(k), 0) +
      (complete ? 100 : 0) +
      (/\b(is|means|refers to|follows|defined)\b/i.test(r.text) ? 0.2 : 0);
    rank.push({ hit, score, complete });
  }
  rank.sort((a, b) => b.score - a.score);
  const result = rank
    .filter((x) => !rank[0].complete || x.complete)
    .map((x) => x.hit);
  result.partial = rank.length > 0 && !rank[0].complete;
  return result;
}
function spread(items, count) {
  if (items.length <= count) return items;
  if (count <= 1) return items.slice(0, count);
  return Array.from(
    { length: count },
    (_, i) => items[Math.round((i * (items.length - 1)) / (count - 1))],
  );
}
function isOverview(q) {
  const phrase = q
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[.,!?]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return (
    /^(?:please )?(?:what(?:s| is| are)|tell me about|explain|describe|summari[sz]e|give me an overview of|overview of) (?:this|these|it|them|the|my|both|all|each|these two)(?: (?:of |the |my |uploaded |selected |two |all )*(?:pdfs?|files?|documents?|notes|brochures?|materials?|content))?(?: (?:all )?about| in simple words| briefly)?$/.test(
      phrase,
    ) ||
    /^(?:what (?:does|do) (?:this|these)(?: pdfs?| files?| documents?)? (?:say|contain|cover)|what is in (?:this|these)(?: pdfs?| files?| documents?)?|what did i upload|what have i uploaded|give me a summary)$/.test(
      phrase,
    )
  );
}
function overviewRows(items, count) {
  const groups = new Map();
  for (const item of items) {
    if (!groups.has(item.file)) groups.set(item.file, []);
    groups.get(item.file).push(item);
  }
  const list = [...groups.values()];
  if (list.length < 2) return spread(items, count);
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const quota = Math.ceil((count - out.length) / (list.length - i));
    out.push(...spread(list[i], quota));
  }
  for (const item of items) {
    if (out.length >= count) break;
    if (!out.includes(item)) out.push(item);
  }
  return out;
}
function highlights() {
  const pages = new Map();
  for (const r of rows) {
    const id = r.file + "|" + r.page;
    const score =
      (/\b(is|are|means|defines|refers|follows|consists|example)\b/i.test(
        r.text,
      )
        ? 4
        : 0) +
      Math.min(3, r.keys.size / 3) -
      (r.text.length > 500 ? 4 : 0);
    if (!pages.has(id) || pages.get(id).score < score)
      pages.set(id, { r, score });
  }
  return [...pages.values()].map((x) => x.r);
}
async function explain(q, hits, summary = false) {
  const evidence = [];
  let remaining = 12000;
  for (const hit of hits) {
    const excerpt = hit.text.slice(
      0,
      Math.min(1600, remaining, Math.floor(12000 / hits.length)),
    );
    if (!excerpt.trim()) break;
    evidence.push(excerpt);
    remaining -= excerpt.length;
  }
  const res = await fetch("/api/explain", {
    method: "POST",
    signal: AbortSignal.timeout(55000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question: q, evidence, provider, summary }),
  });
  if (!res.ok)
    throw Error(
      res.status === 503
        ? "missing"
        : res.status === 429
          ? "limit"
          : "provider",
    );
  const result = await res.json();
  if (
    !Array.isArray(result.ids) ||
    result.ids.some((i) => !Number.isInteger(i) || !hits[i]) ||
    typeof result.answer !== "string"
  )
    throw Error();
  return [
    result.answer,
    result.ids.map((i) => hits[i]),
    result.provider + (result.reranked ? " · NVIDIA ranked" : ""),
  ];
}
function ask(i) {
  display(
    card(
      '<form id="ask" class="row"><input id="q" aria-label="Topic or question" maxlength="350" ' +
        (i ? "" : "required") +
        ' placeholder="' +
        (i
          ? "Topic or leave empty for all pages"
          : "Ask a question about your PDFs") +
        '"><button class="primary">' +
        (i ? "Create notes" : "Find answer") +
        '</button></form><p class="muted">Ask about a topic or type “page 12” or “page 10–15”. Open a citation to check the PDF.</p>',
    ) + '<div id="history" class="row"></div><div id="results"></div>',
  );
  function show({ q, hits, answer, sources = [], selection = 0, engine = "" }) {
    refs = [];
    const bar = $("history");
    bar.replaceChildren();
    if (!i && historyItems.length > 1) {
      const prior = document.createElement("select");
      prior.setAttribute("aria-label", "Recent questions");
      prior.add(new Option("Recent questions · this session", ""));
      historyItems.forEach((item, j) => prior.add(new Option(item.q, j)));
      prior.onchange = () => {
        if (prior.value !== "") {
          version++;
          msg("");
          show((notes[i] = historyItems[+prior.value]));
        }
      };
      bar.append(prior);
    }
    if (!i && ai && hits.length) {
      const follow = document.createElement("button");
      follow.textContent = "Ask a follow-up";
      follow.onclick = () => {
        const input = $("q");
        input.value = "";
        input.focus();
        const context = document.createElement("label");
        context.innerHTML =
          '<input type="checkbox" id="follow" checked> Use these passages · ' +
          esc(q.slice(0, 65));
        follow.replaceWith(context);
      };
      bar.append(follow);
    }

    const pageTotal = new Set(hits.map((r) => r.file + "|" + r.page)).size;
    $("q").value = q;
    $("results").innerHTML = hits.length
      ? "<h3>" +
        (i ? "Revision notes" : "Supporting passages") +
        "</h3>" +
        (answer
          ? card(
              "<b>" +
                esc(engine) +
                (engine === "PDF"
                  ? " overview</b><p>"
                  : " explanation</b><p>") +
                esc(answer) +
                "</p>",
            )
          : "") +
        (answer ? sources.map(cite).join("") : "") +
        '<p class="muted">' +
        hits.length +
        (hits.length === 1 ? " passage on " : " passages across ") +
        pageTotal +
        (pageTotal === 1 ? " page." : " pages.") +
        (answer
          ? engine === "PDF"
            ? " Extracted from the selected pages."
            : " AI reviewed " +
              selection +
              (selection === 1 ? " selected passage." : " selected passages.")
          : "") +
        '</p><div id="passages"></div><button id="more">Show more passages</button>' +
        '<br><button id="save">Download notes</button>'
      : card(
          "The uploaded material does not provide enough information. Try a specific term or add a relevant PDF.",
        );
    if (hits.length) {
      const chosen = !i && sources.length ? sources : hits;
      const tools = document.createElement("div");
      tools.className = "row switcher study-tools";
      tools.innerHTML =
        '<button id="quickQuiz">Quiz me on this</button><button id="quickDeck">Make flashcards</button>';
      $("passages").before(tools);
      $("quickQuiz").onclick = () => practiceEvidence(chosen, true);
      $("quickDeck").onclick = () => practiceEvidence(chosen, false);
    }
    if (ai && hits.length > 16) {
      const ranges = document.createElement("div");
      ranges.className = "row switcher";
      const selector = document.createElement("select");
      selector.setAttribute("aria-label", "Passage range");
      for (let j = 0; j < hits.length; j += 16) {
        const first = hits[j],
          last = hits[Math.min(hits.length - 1, j + 15)];
        selector.add(
          new Option(
            "Passages " +
              (j + 1) +
              "–" +
              Math.min(j + 16, hits.length) +
              " · pp. " +
              first.page +
              "–" +
              last.page,
            j,
          ),
        );
      }
      const go = document.createElement("button");
      go.textContent = "Explain this section";
      const note = document.createElement("div");
      ranges.append(selector, go);
      $("passages").before(ranges, note);
      go.onclick = async () => {
        const start = Number(selector.value);
        go.disabled = true;
        selector.disabled = true;
        note.textContent = "Checking the selected passages…";
        try {
          const [summary, used] = await explain(
            "Summarize this section using only the supplied evidence.",
            hits.slice(start, start + 16),
            true,
          );
          note.innerHTML = summary
            ? card(
                "<b>Section summary</b><p>" +
                  esc(summary) +
                  "</p>" +
                  used.map(cite).join(""),
              )
            : "Insufficient evidence in this section.";
        } catch {
          note.textContent =
            "Could not explain this section. Your extracted notes remain available below.";
        } finally {
          go.disabled = false;
          selector.disabled = false;
        }
      };
    }
    if (hits.length) {
      let offset = 0;
      function more() {
        const chunk = hits.slice(offset, offset + 40);
        $("passages").insertAdjacentHTML(
          "beforeend",
          chunk.map(excerpt).join(""),
        );
        offset += chunk.length;
        $("more").hidden = offset >= hits.length;
      }
      $("more").onclick = more;
      more();
    }
    if ($("save"))
      $("save").onclick = () => {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(
          new Blob(
            [
              answer +
                "\n" +
                hits
                  .map((r) => r.text + "\n" + r.file + " · Page " + r.page)
                  .join("\n\n"),
            ],
            { type: "text/plain" },
          ),
        );
        link.download = "StudyMate-notes.txt";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 5000);
      };
  }
  if (!i) {
    const overviewButton = document.createElement("button");
    overviewButton.textContent = "Summarize selected PDFs";
    overviewButton.onclick = () => {
      $("q").value = "What is this about?";
      if ($("follow")) $("follow").checked = false;
      $("ask").requestSubmit();
    };
    $("ask").after(overviewButton);
  }
  if (notes[i]) show(notes[i]);
  $("ask").onsubmit = async (e) => {
    e.preventDefault();
    const q = $("q").value.trim();
    if (!q && !i) return msg("Enter a question or a page number.");
    const v = ++version;
    const overview =
      (!q && i) ||
      isOverview(q) ||
      (/summari[sz]|overview|summary|revise/i.test(q) &&
        !terms(q).filter(
          (w) =>
            ![
              "entire",
              "whole",
              "document",
              "summary",
              "summarize",
              "summarise",
              "overview",
              "revise",
              "page",
              "all",
              "file",
              "chapter",
              "content",
              "everything",
              "pdf",
            ].includes(w),
        ).length);
    const previous = $("follow")?.checked ? notes[i] : null;
    let engine = "";
    let hits = previous ? previous.hits : overview ? highlights() : search(q),
      answer = "";
    msg("");
    let sources = [],
      selection = 0;
    if (ai && hits.length) {
      const pool = previous
        ? [...new Set([...previous.sources, ...hits])]
        : hits;
      const firstByFile = [
        ...new Map(
          pool
            .slice()
            .reverse()
            .map((r) => [r.file, r]),
        ).values(),
      ].reverse();
      const candidates = previous
        ? pool.slice(0, 16)
        : i || overview || /^page/i.test(q)
          ? overviewRows(hits, 16)
          : [
              ...new Set([
                ...firstByFile,
                ...hits.slice(0, 8),
                ...spread(hits.slice(8), 8),
              ]),
            ].slice(0, 16);
      selection = candidates.length;
      msg("Checking the selected PDF passages…");
      $("results").replaceChildren();
      try {
        const out = await explain(
          previous
            ? "Prior topic: " + previous.q.slice(0, 110) + "\nFollow-up: " + q
            : overview
              ? "Give a short overview of each selected document separately, based only on its excerpts. Use the subject as each heading. Cite each document only in ids. " +
                [...new Set(candidates.map((r) => r.file))]
                  .map(
                    (f, j) =>
                      "Document " +
                      String.fromCharCode(65 + j) +
                      " uses excerpt IDs " +
                      candidates
                        .flatMap((r, n) => (r.file === f ? [n] : []))
                        .join(","),
                  )
                  .join(". ")
              : /^pages?\s*\d+(?:\s*[-–]\s*\d+)?$/i.test(q) || !q
                ? "Summarize the selected pages. Include key facts from each supplied passage."
                : q,
          candidates,
          Boolean(i || overview),
        );
        if (v !== version) return;
        engine = out[2];
        answer = out[0];
        sources = out[1];
        if (hits.partial) hits = sources;
        if (!sources.length && !i && !overview && !/^pages?\s*\d+/i.test(q))
          hits = [];
        msg("");
      } catch (error) {
        if (v !== version) return;
        if (hits.partial || previous) hits = [];
        msg(
          error.message === "limit"
            ? "AI request limit reached. Try again later."
            : error.message === "missing"
              ? "Selected provider is not configured. Choose Automatic in Settings."
              : "AI unavailable. Only exact PDF matches can be shown.",
        );
      }
    }
    if (v === version) {
      if (overview && !i && !answer && hits.length) {
        sources = overviewRows(
          hits,
          Math.max(3, new Set(hits.map((h) => h.file)).size),
        );
        engine = "PDF";
        answer = [...new Set(sources.map((r) => r.file))]
          .map(
            (f) =>
              f +
              "\n" +
              sources
                .filter((r) => r.file === f)
                .map((r) => r.text)
                .join("\n"),
          )
          .join("\n\n");
      }
      notes[i] = { q, hits, answer, sources, selection, engine };
      if (!i) {
        historyItems.unshift(notes[i]);
        historyItems.length = Math.min(12, historyItems.length);
      }
      show(notes[i]);
      if (matchMedia("(max-width:850px)").matches) {
        $("q").blur();
        ($("status").textContent ? $("status") : $("results")).scrollIntoView({
          block: "start",
        });
      }
    }
  };
}
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const recallRules = rules.map(([pattern, ...fields]) => [
  new RegExp("^" + pattern + "$", "iu"),
  ...fields,
]);
const normal = (text) =>
  text
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[.!]+$/, "")
    .replace(/^(a|an|the) /, "");
function recall(r) {
  const fact = r.text.replace(/^(?:[-•]|\d+[.)])\s*/, "").replace(/[.!]+$/, "");
  if (fact.length > 380 || /\?|__/.test(fact)) return;
  for (const [
    pattern,
    quizText,
    flashText,
    category,
    index = 1,
  ] of recallRules) {
    const parts = fact.match(pattern);
    if (!parts) continue;
    const subject = parts[1];
    const term = subject.replace(/^(?:a|an|the)\s+/i, "");
    const answer = (index === 1 ? term : parts[index]).trim();
    parts[1] = ["operation", "definition"].includes(category)
      ? term
      : category === "temperature" && /^[A-Z][a-z]+$/.test(subject)
        ? subject.toLowerCase()
        : subject.replace(/^(A|An|The)\b/, (w) => w.toLowerCase());
    if (
      !answer ||
      answer.length > 100 ||
      words(answer).length > 8 ||
      /^(it|they|this|that|these|we|there|he|she)$/i.test(answer)
    )
      continue;
    const fill = (t) => t.replace(/\{(\d)\}/g, (_, n) => parts[n]);
    const prompt = fill(quizText);
    if (
      (" " + words(prompt).join(" ") + " ").includes(
        " " + words(answer).join(" ") + " ",
      )
    )
      continue;
    return {
      r,
      prompt,
      flash: fill(flashText),
      category,
      answer,
      topic: answer.toLowerCase(),
    };
  }
}
function practiceTopic(value) {
  const topic = value.trim().replace(/\s+/g, " ");
  return /^(?:all(?: (?:topics|pages|units|chapters|pdfs|documents|files|modules|subjects|sections))?|everything|entire (?:document|pdf|syllabus)|whole (?:document|pdf|syllabus))$/i.test(
    topic,
  )
    ? ""
    : topic;
}

// An outline lists topics without defining them. Test only the associations it states.
function outlinePractice(selected, asQuiz, type) {
  const sections = new Map(),
    owners = new Map();
  for (const r of selected) {
    const headings = [
      ...r.text.matchAll(
        /\b(unit|module|chapter)\s*[-:.–]?\s*([0-9]{1,2}|[ivx]{1,5})\b/gi,
      ),
    ];
    for (const [i, m] of headings.entries()) {
      const name =
        m[1][0].toUpperCase() +
        m[1].slice(1).toLowerCase() +
        " " +
        m[2].toUpperCase();
      const id = r.file + "|" + name;
      const section = sections.get(id) || {
        name,
        original: m[0],
        items: new Map(),
      };
      const list = r.text.slice(m.index + m[0].length, headings[i + 1]?.index);
      for (const phrase of list.split(/[,;:•▪|]|\s+[–—-]\s+/)) {
        const answer = phrase.trim().replace(/^[\s.:–—-]+|[.;]+$/g, "");
        if (
          !/[\p{L}]{3}/u.test(answer) ||
          words(answer).length > 7 ||
          /https?:|@|\b(?:hours?|syllabus|credits?|lectures?)\b/i.test(answer)
        )
          continue;
        const key = normal(answer);
        section.items.set(key, { r, answer });
        if (!owners.has(key)) owners.set(key, new Set());
        owners.get(key).add(id);
      }
      if (section.items.size) sections.set(id, section);
    }
  }
  const facts = [];
  for (const [id, section] of sections) {
    if (facts.length >= 200) break;
    const topics = [...section.items.entries()].filter(
      ([k]) => owners.get(k).size === 1,
    );
    const others = [...sections]
      .filter(([key]) => key !== id)
      .slice(0, 30)
      .flatMap(([, s]) => [...s.items.values()])
      .filter((x) => !section.items.has(normal(x.answer)));
    for (const [j, [, { r, answer }]] of topics.entries()) {
      if (facts.length >= 200) break;
      const peer = topics[(j + 1) % topics.length]?.[1];
      const usePeer =
        asQuiz &&
        type === 1 &&
        topics.length > 1 &&
        peer.r === r &&
        others.length >= 3;
      const prompt = usePeer
        ? "Which topic is listed alongside " +
          peer.answer +
          " in " +
          section.name +
          "?"
        : "Which " +
          section.name.split(" ")[0].toLowerCase() +
          " lists " +
          answer +
          "?";
      const correct = usePeer ? answer : section.original;
      const options = usePeer
        ? others.map((x) => x.answer)
        : [...sections.values()]
            .filter((x) => x.name !== section.name)
            .map((x) => x.original);
      const alternatives = [
        ...new Set(
          options.filter(
            (v) =>
              normal(v) !== normal(correct) &&
              !normal(prompt).includes(normal(v)),
          ),
        ),
      ];
      if (asQuiz && type === 1 && !alternatives.length) continue;
      if (!usePeer && !r.text.includes(correct)) continue;
      facts.push({
        r,
        prompt,
        answer: correct,
        topic: section.name.toLowerCase(),
        options: shuffle([correct, ...shuffle(alternatives).slice(0, 3)]),
      });
    }
  }
  return shuffle(facts);
}

let practiceRequest = 0;
async function prepare(topic, source, isQuiz, count, type = 0) {
  topic = practiceTopic(topic);
  const request = ++practiceRequest,
    current = version;
  const range = topic.match(/^pages?\s*(\d+)(?:\s*[-–]\s*(\d+))?$/i),
    keys = terms(topic);
  const selected = source.filter((r) =>
    range
      ? r.page >= +range[1] && r.page <= +(range[2] || range[1])
      : !topic || (keys.length && fit(r, keys)),
  );
  if (!selected.length) return { batch: [], label: "", empty: true };
  let batch = [],
    label = "PDF only";
  if (ai && selected.length) {
    msg(
      isQuiz
        ? "Preparing questions from the selected pages…"
        : "Preparing flashcards from the selected pages…",
    );
    const cancel = new AbortController();
    const local = document.createElement("button");
    local.type = "button";
    local.textContent = "Use PDF text now";
    local.onclick = () => cancel.abort();
    $("status").append(local);
    try {
      const useful = selected.filter(
        (r) => r.text.length >= 15 && r.keys.size >= 2,
      );
      const evidenceRows = overviewRows(useful.length ? useful : selected, 16);
      const response = await fetch("/api/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.any([cancel.signal, AbortSignal.timeout(55000)]),
        body: JSON.stringify({
          provider,
          activity: {
            kind: isQuiz ? "quiz" : "flashcards",
            count: Math.min(10, count),
          },
          evidence: evidenceRows.map((r) => r.text.slice(0, 750)),
        }),
      });
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw Error(response.status === 429 ? "limit" : err.error || "network");
      }
      const data = await response.json();
      batch = data.items.map((x) => {
        const r = evidenceRows[x.id];
        if (
          !supportedSpan(r?.text, x.answer) ||
          !x.prompt.endsWith("?") ||
          /__/.test(x.prompt)
        )
          throw Error();
        return {
          ...x,
          r,
          options: shuffle(x.options),
          topic:
            topic.toLowerCase() || recall(r)?.topic || x.answer.toLowerCase(),
        };
      });
      if (!batch.length) throw Error();
      label = data.provider;
    } catch (error) {
      label = cancel.signal.aborted
        ? "PDF only"
        : (error.message === "limit" || error.message === "provider_429"
            ? "Request limit reached"
            : error.name === "TimeoutError" || error.message === "timeout"
              ? "AI took too long"
              : error.message === "unsupported_practice"
                ? "AI questions could not be verified"
                : error.message === "configuration"
                  ? "Provider not connected"
                  : "AI request failed") + " · Built from PDF text";
      batch = [];
    } finally {
      local.remove();
    }
  }
  if (request !== practiceRequest || current !== version) return null;
  if (type === 1) batch = batch.filter((x) => x.options.length > 1);
  const used = new Set(batch.map((x) => x.r));
  const groups = new Map(),
    pool = new Map();
  for (const r of selected) {
    const lines = r.fields?.length
      ? r.fields
          .map((t) => t.replace(/\s+/g, " "))
          .filter((t) => r.text.includes(t))
      : [];
    if (
      /^(unit|module|chapter)\s*[-:.–]?\s*(?:[0-9]{1,2}|[ivx]{1,5})\b/i.test(
        r.text,
      ) &&
      /[,;•]/.test(r.text)
    )
      continue;
    const items = lines.map((text) => recall({ text })).filter(Boolean);
    if (!items.length) items.push(recall(r));
    for (const x of items) {
      if (!x) continue;
      x.detail = x.r.text;
      if (x.detail !== r.text && x.prompt.includes("value or definition of")) {
        const name = x.detail.split(":")[0].trim();
        x.prompt = x.flash =
          "What is listed for " + name + " on page " + r.page + "?";
      }
      x.r = r;
      pool.set(normal(x.answer), x);
      if (used.has(r)) continue;
      const key = r.file + "|" + r.page;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(x);
    }
  }
  const pages = [...groups.values()].map(shuffle);
  const first = pages.map((g) => g.pop());
  const choices = shuffle([...pool.values()]).slice(0, 100);
  const seen = new Set(batch.map((x) => normal(x.prompt)));
  for (const x of [...shuffle(first), ...shuffle(pages.flat())]) {
    if (batch.length >= count) break;
    if (seen.has(normal(x.prompt))) continue;
    const options = choices.filter(
      (y) =>
        normal(y.answer) !== normal(x.answer) &&
        !x.prompt.toLowerCase().includes(y.answer.toLowerCase()) &&
        (y.r === x.r ||
          !x.r.text.toLowerCase().includes(y.answer.toLowerCase())),
    );
    options.sort(
      (a, b) =>
        Number(b.category === x.category) - Number(a.category === x.category),
    );
    x.options = shuffle([
      x.answer,
      ...options.slice(0, 3).map((y) => y.answer),
    ]);
    if (type === 1 && x.options.length < 2) continue;
    if (topic) x.topic = topic.toLowerCase();
    seen.add(normal(x.prompt));
    batch.push(x);
  }
  if (batch.length < count) {
    for (const x of outlinePractice(selected, isQuiz, type)) {
      if (batch.length >= count) break;
      if (seen.has(normal(x.prompt))) continue;
      seen.add(normal(x.prompt));
      batch.push(x);
    }
  }
  if (!isQuiz && batch.length < count) {
    // For sparse page layouts, offer a source-backed page review instead of inventing a fact.
    const covered = new Set(batch.map((x) => x.r.file + "|" + x.r.page));
    for (const r of selected) {
      if (batch.length >= count) break;
      const key = r.file + "|" + r.page;
      if (covered.has(key) || r.keys.size < 2 || r.text.length < 15) continue;
      covered.add(key);
      batch.push({
        r,
        answer: r.text,
        prompt:
          "What details do you remember from page " +
          r.page +
          " of " +
          r.file +
          "?",
        options: [],
      });
    }
  }
  batch = batch.slice(0, count);
  batch.forEach(
    (x, i) =>
      (x.mc =
        isQuiz &&
        x.options.length > 1 &&
        (type === 1 || (type === 0 && i % 2 === 0))),
  );
  return { batch, label };
}
async function practiceEvidence(passages, asQuiz) {
  const relevant = [...new Set(passages.flatMap((r) => r.parts || [r]))];
  const result = await prepare("", relevant, asQuiz, asQuiz ? 5 : 30);
  if (!result) return;
  const { batch, label } = result;
  if (!batch.length)
    return msg("No complete facts found. Try a wider page range.");
  if (asQuiz) quiz = { batch };
  else deck = { batch, pos: 0, open: false };
  render(asQuiz ? 2 : 3);
  focusActivity();
  msg(
    label +
      " · Selected passages · " +
      batch.length +
      (asQuiz ? " question" : " flashcard") +
      (batch.length === 1 ? "" : "s"),
  );
}
function focusActivity() {
  const area = $("activity");
  if (!area) return;
  if (document.activeElement?.tagName === "INPUT")
    document.activeElement.blur();
  area.setAttribute("tabindex", "-1");
  area.focus({ preventScroll: true });
  area.scrollIntoView({ block: "start", behavior: "instant" });
}
function practice(isQuiz) {
  display(
    card(
      '<form id="make" class="row"><input id="filter" placeholder="All topics (optional filter)" autocomplete="off" aria-label="Topic filter" maxlength="70">' +
        (isQuiz
          ? '<select aria-label="Question format" id="kind"><option>Mixed</option><option>Multiple choice</option><option>Short answer</option></select><select id="count" aria-label="Question count"><option value="3">3 questions</option><option value="5">5 questions</option><option value="10">10 questions</option></select>'
          : "") +
        '<button class="primary">' +
        (isQuiz ? "Start quiz" : "Build deck") +
        "</button></form>",
    ) +
      '<div class="row switcher"><button data-mode="' +
      (isQuiz ? 3 : 2) +
      '">' +
      (isQuiz ? "Study with flashcards" : "Take a quiz") +
      '</button><button data-mode="4">Review mistakes</button></div><div id="activity"></div>',
  );
  $("filter").onchange = () => {
    $("filter").value = practiceTopic($("filter").value);
  };
  $("make").onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button");
    btn.disabled = true;
    const original = btn.textContent;
    btn.textContent = isQuiz ? "Preparing quiz…" : "Building deck…";
    const requested = isQuiz ? +$("count").value : 30;
    const filter = practiceTopic($("filter").value);
    $("filter").value = filter;
    const result = await prepare(
      filter,
      rows,
      isQuiz,
      requested,
      isQuiz ? $("kind").selectedIndex : 0,
    );
    btn.disabled = false;
    btn.textContent = original;
    if (!result) return;
    const { batch, label } = result;
    const partial = isQuiz && batch.length < requested;
    msg(
      label +
        " · " +
        batch.length +
        (partial
          ? " of " + requested + " questions supported by these pages"
          : isQuiz
            ? " questions"
            : " cards"),
    );
    if (!batch.length) {
      if (isQuiz) quiz = null;
      else deck = null;
      $("activity").replaceChildren();
      msg(
        result.empty
          ? "No passages match this filter."
          : "These pages do not contain enough distinct facts for this format.",
      );
      const retry = document.createElement("button");
      retry.type = "button";
      retry.textContent = result.empty
        ? "Use all topics"
        : isQuiz && $("kind").selectedIndex === 1
          ? "Try mixed questions"
          : "Review these pages";
      retry.onclick = () => {
        if (result.empty) $("filter").value = "";
        else if (isQuiz && $("kind").selectedIndex === 1)
          $("kind").selectedIndex = 0;
        else {
          render(1);
          $("ask").requestSubmit();
          return;
        }
        $("make").requestSubmit();
      };
      $("status").append(retry);
      $("status").scrollIntoView({ block: "start" });
      return;
    }
    if (isQuiz) quiz = { batch };
    else deck = { batch, pos: 0, open: false, label };
    draw();
    focusActivity();
  };
  function draw() {
    refs = [];
    const area = $("activity");
    if (isQuiz && quiz) {
      const { batch, grades } = quiz;
      if (grades) {
        area.innerHTML =
          "<h2>" +
          grades.filter((g) => g[1]).length +
          " / " +
          grades.length +
          " correct</h2>" +
          batch
            .map((x, i) =>
              card(
                '<b class="' +
                  (grades[i][1] ? "good" : "bad") +
                  '">' +
                  (grades[i][1]
                    ? "Correct"
                    : "Review · You entered " + esc(x.value)) +
                  "</b><p>" +
                  esc(x.prompt) +
                  "</p><h3>Answer · " +
                  esc(x.answer) +
                  "</h3><b>Explanation from your notes</b><p>" +
                  esc(x.r.text) +
                  "</p>" +
                  cite(x.r),
              ),
            )
            .join("");
      } else {
        area.innerHTML =
          '<form id="exam"><p class="muted">' +
          batch.length +
          (batch.length === 1 ? " question" : " questions") +
          " · Choose an option or type a brief answer using the wording in your notes.</p>" +
          batch
            .map((x, i) =>
              card(
                "<p><b>" +
                  (i + 1) +
                  ". " +
                  esc(x.prompt) +
                  "</b></p>" +
                  (x.mc
                    ? x.options
                        .map(
                          (a) =>
                            '<label><input type="radio" name="q' +
                            i +
                            '" required value="' +
                            esc(a) +
                            '"> ' +
                            esc(a) +
                            "</label>",
                        )
                        .join("")
                    : '<input required aria-label="Your answer" autocomplete="off" maxlength="100" name="q' +
                      i +
                      '" placeholder="Your answer">'),
              ),
            )
            .join("") +
          '<br><button class="primary">Check answers</button></form>';
        $("exam").onsubmit = (e) => {
          e.preventDefault();
          if (quiz.grades) return;
          const form = new FormData(e.target);
          const grades = batch.map((x, i) => {
            x.value = form.get("q" + i).trim();
            const file = docs.find((d) => d.name === x.r.file);
            return [
              x.topic,
              x.mc
                ? x.value === x.answer
                : normal(x.value) === normal(x.answer),
              file.hash,
              file.rows.indexOf(x.r),
              x.answer,
              x.prompt,
            ];
          });
          if (batch.some((x) => !x.value))
            return msg("Complete every question.");
          quiz.grades = grades;
          save(grades);
          draw();
          area.scrollIntoView({ block: "start" });
        };
      }
    } else if (!isQuiz && deck) {
      const { batch, pos, open } = deck,
        x = batch[pos];
      const front = x.flash || x.prompt;
      const detail = x.detail || x.r.text;
      const back = x.flash && x.flash !== x.prompt ? detail : x.answer;
      area.innerHTML = card(
        '<div class="flash"><div class="deckHeader"><b class="eyebrow" aria-live="polite">CARD ' +
          (pos + 1) +
          " OF " +
          batch.length +
          "</b><span>Page " +
          x.r.page +
          "</span></div>" +
          '<progress aria-label="Deck position" max="' +
          batch.length +
          '" value="' +
          (pos + 1) +
          '"></progress>' +
          '<div class="deckControls"><button id="prev" ' +
          (!pos ? "disabled" : "") +
          '>Previous</button><button id="next" ' +
          (batch.length === 1 ? "disabled" : "") +
          ">" +
          (pos + 1 === batch.length ? "Restart" : "Next card") +
          "</button></div>" +
          "<h2>" +
          esc(front) +
          '</h2><button class="primary" id="flip" aria-expanded="' +
          open +
          '" aria-controls="back">' +
          (open ? "Hide" : "Reveal") +
          " answer</button>" +
          '<div id="back" ' +
          (open ? "" : "hidden") +
          "></div>" +
          '<small class="muted">' +
          (batch.length > 1
            ? "Swipe or use the arrows to change cards."
            : "One card for this selection. Try a wider topic for more.") +
          "</small></div>",
      );
      const reveal = () => {
        $("flip").textContent = deck.open ? "Hide answer" : "Reveal answer";
        $("flip").setAttribute("aria-expanded", String(deck.open));
        const panel = $("back");
        panel.hidden = !deck.open;
        if (deck.open && !panel.childNodes.length) {
          panel.innerHTML =
            "<strong>" +
            esc(back) +
            "</strong>" +
            (back !== detail ? "<p>" + esc(detail) + "</p>" : "") +
            cite(x.r);
        }
      };
      reveal();
      $("flip").onclick = () => {
        deck.open = !deck.open;
        reveal();
        if (
          deck.open &&
          $("back").getBoundingClientRect().top > innerHeight - 120
        )
          $("flip").scrollIntoView({ block: "center" });
      };
      const move = (to) => {
        if (to < 0 || to >= batch.length || to === pos) return;
        deck.pos = to;
        deck.open = false;
        draw();
        focusActivity();
      };
      $("prev").onclick = () => move(pos - 1);
      $("next").onclick = () => move((pos + 1) % batch.length);
      area.onkeydown = (e) => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          move(pos + (e.key === "ArrowLeft" ? -1 : 1));
        }
      };
      const surface = area.querySelector(".flash");
      let start = null;
      surface.ontouchstart = (e) => {
        start = e.touches.length === 1 ? e.touches[0] : null;
      };
      surface.ontouchend = (e) => {
        if (!start) return;
        const dx = e.changedTouches[0].clientX - start.clientX,
          dy = e.changedTouches[0].clientY - start.clientY;
        start = null;
        if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.6) {
          if (e.cancelable) e.preventDefault();
          move(pos + (dx < 0 ? 1 : -1));
        }
      };
    }
  }
  draw();
}
function history() {
  if (unsaved.has(scope)) return unsaved.get(scope);
  try {
    const data = JSON.parse(localStorage.getItem(storageKey()) || "[]");
    if (!Array.isArray(data)) throw Error();
    return data
      .slice(-100)
      .filter(
        (a) =>
          Array.isArray(a) &&
          a.length <= 10 &&
          a.every(
            (g) =>
              Array.isArray(g) &&
              typeof g[0] === "string" &&
              typeof g[1] === "boolean",
          ),
      );
  } catch {
    return [];
  }
}
function save(grades) {
  grades[0].push(crypto.randomUUID(), Date.now());
  storeAttempts([...history(), grades].slice(-100));
  if (linked(scope)) synchronize();
}
function storeAttempts(session) {
  try {
    localStorage.setItem(storageKey(), JSON.stringify(session));
    unsaved.delete(scope);
  } catch {
    unsaved.set(scope, session);
    msg("Storage unavailable. Scores will last for this tab only.");
  }
}
const syncing = new Map();
function synchronize(action = "refresh", code = linked(scope)) {
  const id = scope;
  if (!id || !code) return;
  const list = history();
  const previous = syncing.get(id) || Promise.resolve();
  const task = previous
    .then(async () => {
      if (action === "refresh" && linked(id) !== code) return;
      const merged = await sync(id, code, list, action);
      if (scope !== id) return;
      if (action !== "delete") storeAttempts(mergeAttempts(merged, history()));
      if (mode === 4) {
        await progress(version);
        msg(
          action === "delete"
            ? "Cloud copy deleted. Local progress kept."
            : "Progress synced for these PDFs.",
        );
      }
    })
    .catch((e) => {
      if (scope === id) msg(e.message || "Sync unavailable. Try again.");
    });
  syncing.set(id, task);
  task.finally(() => {
    if (syncing.get(id) === task) syncing.delete(id);
  });
  return task;
}
function syncPanel() {
  const code = linked(scope);
  const panel = document.createElement("section");
  panel.className = "card";
  panel.innerHTML =
    '<h3>Sync progress across devices</h3><p class="muted">Open the same PDFs on each device. Only encrypted practice history is synced. Anyone with the code can access it. Use trusted devices.</p>' +
    (code
      ? '<div class="row"><button id="refreshScores">Sync now</button><button id="showCode">Show device code</button><button id="disconnect">Disconnect</button><button id="deleteCopy">Delete cloud copy</button></div><input id="deviceCode" aria-label="Your private code" readonly hidden>'
      : '<div class="row"><button id="startSync">Create device code</button><input id="linkCode" aria-label="Device code" placeholder="Code from your first device" maxlength="60" autocomplete="off"><button id="joinSync">Link device</button></div>');
  view.append(panel);
  const run = async (action, key) => {
    if (!key) return msg("Enter the device code first.");
    panel.querySelectorAll("button").forEach((b) => (b.disabled = true));
    msg("Syncing…");
    await synchronize(action, key);
    panel.querySelectorAll("button").forEach((b) => (b.disabled = false));
  };
  if (code) {
    $("refreshScores").onclick = () => run("refresh", code);
    $("showCode").onclick = () => {
      const input = $("deviceCode");
      input.hidden = !input.hidden;
      input.value = input.hidden ? "" : code;
      if (!input.hidden) input.select();
      $("showCode").textContent = input.hidden
        ? "Show device code"
        : "Hide device code";
    };
    $("disconnect").onclick = () => {
      unlink(scope);
      render(4);
    };
    $("deleteCopy").onclick = () => {
      if (
        confirm(
          "Delete synced history for these PDFs? Each device keeps its local scores.",
        )
      )
        run("delete", code);
    };
  } else {
    $("startSync").onclick = () => run("create", newCode());
    $("joinSync").onclick = () =>
      run("join", $("linkCode").value.trim().toLowerCase());
  }
}
async function progress(v) {
  const attempts = history().filter((a) => a.length);
  const data = attempts.flat();
  if (!data.length) {
    display(
      card(
        '<h3>No attempts yet</h3><p>Complete a quiz to see your topic breakdown.</p><button data-mode="2">Open quiz</button>',
      ),
    );
    syncPanel();
    return;
  }
  const mistakes = new Map();
  for (const [topic, correct, hash, index, answer, savedPrompt] of data) {
    const r = docs.find((d) => d.hash === hash)?.rows[index];
    if (!r || typeof answer !== "string" || !supportedSpan(r.text, answer))
      continue;
    const legacy = recall(r);
    const prompt =
      typeof savedPrompt === "string" && !savedPrompt.includes("__")
        ? savedPrompt
        : legacy?.prompt;
    if (!prompt) continue;
    const expected = savedPrompt ? answer : legacy.answer;
    const id = mistakeKey({ documentHash: hash, rowIndex: index, answer: expected, prompt });
    if (correct) mistakes.delete(id);
    else mistakes.set(id, { r, topic, answer: expected, prompt });
  }
  const SQL = await sql;
  if (version !== v) return;
  let stats = [];
  if (SQL) {
    const db = new SQL.Database();
    try {
      db.run("CREATE TABLE quiz(topic TEXT,correct INT)");
      for (const [topic, ok] of data)
        db.run("INSERT INTO quiz VALUES (?,?)", [topic, +ok]);
      stats = db.exec(
        "SELECT topic,sum(correct),count(*) FROM quiz GROUP BY topic ORDER BY avg(correct),topic",
      )[0].values;
    } finally {
      db.close();
    }
  } else {
    const sums = new Map();
    for (const [topic, ok] of data) {
      const row = sums.get(topic) || [topic, 0, 0];
      row[1] += +ok;
      row[2]++;
      sums.set(topic, row);
    }
    stats = [...sums.values()].sort((a, b) => a[1] / a[2] - b[1] / b[2]);
  }
  const recent = attempts.slice(-8);
  const trend = recent
    .map((attempt, index) => {
      const correct = attempt.filter((g) => g[1]).length;
      const percent = Math.round((100 * correct) / attempt.length);
      const number = attempts.length - recent.length + index + 1;
      return (
        '<div class="attempt" aria-label="Attempt ' +
        number +
        ", " +
        correct +
        " of " +
        attempt.length +
        ' correct"><strong>' +
        percent +
        '%</strong><div class="track"><div style="height:' +
        percent +
        '%"></div></div><small>#' +
        number +
        "</small></div>"
      );
    })
    .join("");
  const right = data.filter((g) => g[1]).length;
  display(
    '<div class="grid">' +
      [
        ["Accuracy", Math.round((100 * right) / data.length) + "%"],
        ["Answered", data.length],
        ["To review", stats.filter(([, c, n]) => c / n < 0.7).length],
      ]
        .map(([l, t]) =>
          card("<small>" + l + '</small><div class="big">' + t + "</div>"),
        )
        .join("") +
      "</div>" +
      card(
        '<h3>Recent attempts</h3><div class="trend">' +
          trend +
          '</div><p class="muted">Most recent quizzes, oldest first. Each bar shows one quiz score.</p>',
      ) +
      (mistakes.size
        ? '<section class="misses"><h3>Review mistakes</h3>' +
          Array.from(mistakes.values())
            .reverse()
            .map((x) =>
              card(
                "<p>" +
                  esc(x.prompt) +
                  "</p><b>Correct answer · " +
                  esc(x.answer) +
                  "</b><p>" +
                  esc(x.r.text) +
                  "</p>" +
                  cite(x.r),
              ),
            )
            .join("") +
          '<div class="row switcher study-tools"><button id="retry">Retry missed questions</button><button id="missDeck">Study missed cards</button></div></section>'
        : "") +
      "<h3>Topic performance</h3>" +
      stats
        .map(([topic, c, n], i) =>
          card(
            "<p><b>" +
              esc(topic) +
              "</b> · " +
              c +
              "/" +
              n +
              ' correct</p><progress max="' +
              n +
              '" value="' +
              c +
              '"></progress>' +
              (c / n < 0.7
                ? '<button data-review="' + i + '">Practise this topic</button>'
                : ""),
          ),
        )
        .join("") +
      '<p class="muted">Last 100 quiz attempts for these files in this browser. Clearing site data removes your scores.</p>',
  );
  syncPanel();
  if ($("missDeck"))
    $("missDeck").onclick = () => {
      deck = {
        batch: Array.from(mistakes.values()).reverse(),
        pos: 0,
        open: false,
      };
      render(3);
      focusActivity();
      msg("Reviewing missed questions. Retry the quiz to update your score.");
    };
  if ($("retry"))
    $("retry").onclick = () => {
      quiz = {
        batch: Array.from(mistakes.values())
          .reverse()
          .slice(0, 10)
          .map((x) => ({
            ...x,
            mc: false,
          })),
      };
      render(2);
      focusActivity();
    };
  view.querySelectorAll("[data-review]").forEach(
    (b) =>
      (b.onclick = () => {
        render(2);
        $("filter").value = stats[b.dataset.review][0];
        $("make").requestSubmit();
      }),
  );
}

function applyTheme(theme) {
  const dark = theme === "dark";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  const button = $("themeToggle");
  if (button) {
    button.textContent = dark ? "☀️ Light mode" : "🌙 Dark mode";
    button.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
    button.setAttribute("aria-pressed", String(dark));
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = dark ? "#101b18" : "#103e35";
}
let savedTheme = "light";
try {
  savedTheme = localStorage.getItem("studymate.theme") === "dark" ? "dark" : "light";
} catch {}
applyTheme(savedTheme);
$("themeToggle").addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  try { localStorage.setItem("studymate.theme", next); } catch {}
  applyTheme(next);
});

try {
  const pref = localStorage.getItem("study:provider");
  provider = ["auto", "local", "gemini", "nvidia"].includes(pref)
    ? pref
    : localStorage.getItem("study:gemini") === "false"
      ? "local"
      : "auto";
  ai = provider !== "local";
} catch {}
render(0);
