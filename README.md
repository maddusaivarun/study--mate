# Private NVIDIA evaluation branch

Use only synthetic material on this protected preview. The preview uses NVIDIA Nemotron 3.5 Super VL and Rerank 8B. It runs a two-passage integration check on preview builds with the internal evaluation flag. The build reports only HTTP status and pass/fail checks. A ready build alone does not establish provider availability. Do not promote this evaluation branch to production.

# AI StudyMate

Study from your PDFs with page-linked answers, revision notes, practice questions, flashcards and a local progress tracker.

![StudyMate upload screen](docs/Workspace.png)

## Run on your computer

Use Python 3.12. On Windows, extract the project and double-click **Start-StudyMate.bat**. On macOS or Linux, run these commands inside the project folder.

```sh
python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python -m streamlit run app.py --server.address 127.0.0.1
```

Open http://127.0.0.1:8501 and upload a PDF, such as the included **samples/Data Structures.pdf**. Ask “What is a stack?” and check page 1. Ask about photosynthesis to see a refusal. Open Revision for an overview or type a topic. Try a mixed quiz, reveal a flashcard and check Progress. Close the terminal to stop the server. The first install needs internet access.

## Choose your study mode

- Local mode needs no key. PyMuPDF reads text by physical PDF page. Overlapping chunks feed a TF-IDF embedding model and in-memory FAISS index. Search returns matching sentences. The revision overview selects a sentence per readable page where possible. Use specific English keywords. Scans need OCR first. Diagrams, equations, columns and tables may lose meaning.
- For optional Gemini explanations, copy .env.example to .env, set GEMINI_API_KEY privately and select an available GEMINI_MODEL for your account. Restart and enable Gemini in Answer settings. It sends the question and selected sentences to Google, then may send an explanation and evidence for a second check. Usage may incur charges. Never commit a key. For broad summaries Gemini considers at most the first 16 highlights. Turn Gemini off for the full local list.
- For optional neural embeddings, install fastembed==0.10.0 and set SEMANTIC=1 in .env before launch. MiniLM downloads on first use. Search still requires matching terms for evidence. The default setup does not download neural weights.
- Quiz and flashcard generation removes a term from a source sentence. Choices come from the loaded documents. Short answers match the missing term ignoring case and outer spaces. Source sentences explain the answer in context. Check ambiguous questions against the cited page. A topic filter overrides the automatic keyword label.
- In desktop mode SQLite saves correctness by attempt and topic in data/progress.sqlite. Reopen the same files with unchanged names to recover results. Scores below 70% trigger review. The index and PDF bytes are session data. To reset all results, stop the app and remove the local database after backing it up.

## Vercel web edition

The web edition runs on the student's device. Deploy the repository root with the Other preset and the included vercel.json. The build installs locked npm dependencies inside web and publishes only web/dist. PDF-only study works without a server key. Optional AI explanations use a Vercel function.

1. Run `npm ci --prefix web` followed by `npm run build --prefix web` using Node 24.
2. Run `python -m http.server 8198 --directory web/dist` and open http://localhost:8198 in a recent Chromium browser.
3. Upload text PDFs. Click a citation to inspect the original page. Open Revision to export excerpts, Quiz to record a score, Flashcards to practise recall and Progress to retry a weak topic.
4. Automatic mode tries NVIDIA first when configured and falls back to Gemini on service errors. Set GEMINI_API_KEY as a sensitive production variable on Vercel and redeploy. Follow the NVIDIA requirements below before enabling a second provider. Never put keys in web assets. Settings shows configuration status only. Select NVIDIA only or Gemini only to restrict sharing, or PDF only for local study. The question and up to 16 passages travel through the same-origin API. Provider usage can incur costs. Set quotas and monitor errors, since throttling is per instance. Static hosting alone cannot serve the API.

PDF.js reads up to five PDFs (32 MB each, 64 MB total, 600 pages and 3 million extracted characters per file). Document bytes stay in memory. Local search matches terms in sentences. SQLite via sql.js calculates topic statistics from up to 100 quiz attempts saved in local storage per set of file contents. Reopen the same PDFs in the same browser profile. Clearing site data removes history. There is no account or cross-device sync. Avoid shared profiles and confidential material.

The Python edition uses PyMuPDF, FAISS and Streamlit separately. Set STUDYMATE_HOSTED=1 for its hosted-mode isolation test. The browser edition does not run these Python libraries. The original project report and diagram describe the Python edition.

## Verification and limits

Run `python -m pip install pytest` and `python -m pytest -q`. The browser test requires hosted mode. Live Gemini, Windows installation, sustained concurrent load and account-based access are outside the tested scope. Check source excerpts for accuracy.

## Review materials

[Project report](docs/StudyMate-Report.pdf) · [30-day checklist](docs/Roadmap.md) · [Test results](docs/Test-results.md) · [36-second walkthrough](docs/StudyMate-Demo.mp4)

![StudyMate architecture](docs/Architecture.png)


## Page coverage and practice

Open the page counter to inspect each page, its extraction method and its text. Tesseract runs on the device for pages with very little text. Use Scan settings before selection to force OCR for image-heavy PDFs with headers. Clear printed English works best. Tables, handwriting, formulas and poor scans can lose information.

Search covers every readable page. Type a page number such as "page 24" to focus on it. Revision keeps a highlight per readable page. AI requests use up to 16 excerpts at a time. Use Explain this section for a specific group. Downloads include all matching excerpts, including pages beyond the first visible group.

Start with any home card and select a PDF. After a quiz, reopen the same files in the same browser profile to review missed terms and retry them. Older attempts without question references contribute only to topic totals.


## Source selection and NVIDIA on Vercel

Open two or more PDFs and check the files to study. Changing the selection resets the current activity and switches to the quiz history for that combination. The page inspector still lists all open files. Ask a follow-up to reuse the previous passages and topic. The last 12 questions stay in memory until the page reloads, provider changes or the source selection changes.

For questions, the browser searches readable pages locally and reserves space for each matching file. NVIDIA Nemotron 3.5 Rerank 8B orders the shortlisted passages when available. Nemotron 3.5 Super VL 120B A12B generates a JSON answer. The server maps citations back to original passage indices and rejects invalid indices and unsupported numbers. These checks cannot guarantee semantic accuracy. Verify claims in the page preview. Revision summaries retain document order and use a sample of up to 16 passages. Select a section for closer review.

Run `node --test tests/providers.test.cjs` for simulated API checks. Serve the built web directory at localhost port 8198 and run `python tests/notebook_flow.py` for two-source browser tests with controlled replies. For live verification, select NVIDIA only, ask a question with multiple matching passages and verify the NVIDIA Nemotron label, ranking indicator and cited pages. Missing credentials or provider failures leave exact PDF search available.


### NVIDIA deployment requirements

The [NVIDIA API trial terms](https://assets.ngc.nvidia.com/products/api-catalog/legal/NVIDIA%20API%20Trial%20Terms%20of%20Service.pdf) restrict use to internal testing and evaluation. Never use trial keys or generated trial content in production.

- For a private evaluation with synthetic data only, set NVIDIA_INTERNAL_EVALUATION=true and a sensitive NVIDIA_API_KEY in an access-controlled nonproduction environment. NVIDIA may record inputs and outputs.
- For production, first obtain an agreement covering the intended service. Set NVIDIA_PRODUCTION_AUTHORIZED=true only after authorization. Supply a sensitive NVIDIA_API_KEY and the approved full HTTPS NVIDIA_CHAT_URL for chat completions. Optionally set NVIDIA_RERANK_URL for an approved ranking service using the same credential. Only configure trusted endpoints covered by the agreement. A custom chat endpoint disables default trial ranking.
- Redeploy, inspect Settings, then verify a cited answer with NVIDIA only. The environment flags are operator declarations and cannot independently verify a license.
