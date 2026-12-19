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
4. Gemini is enabled by default for questions and revision. Choose PDF only in Settings to opt out before asking anything. Set GEMINI_API_KEY as a sensitive production variable on Vercel and redeploy after changes. Only selected text and questions go to the same-origin API and Google. The server checks citation indices and numbers. This cannot guarantee semantic accuracy. Per-instance throttling is best effort. Configure provider quotas to cap usage. Static local testing alone does not serve the API.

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
