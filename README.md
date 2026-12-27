# StudyMate · Private evaluation

This protected preview uses Gemini and NVIDIA Nemotron with Rerank 8B. Use synthetic material only and keep trial outputs internal. Preview builds check both providers against two sample passages. Do not promote this branch to production.

[Public app](https://studymate-varun.vercel.app) · [Project report](docs/StudyMate-Report.pdf) · [Architecture](docs/Architecture.png) · [Test results](docs/Test-results.md) · [Video walkthrough](docs/StudyMate-Demo.mp4)

StudyMate helps students find answers in their own PDFs, check the original pages and practise topics they missed.

![StudyMate upload screen](docs/Workspace.png)

## Try it with a sample

Upload [Data Structures.pdf](samples/Data%20Structures.pdf) and ask **What is a stack?** Open the page 1 citation to check the definition. Ask about photosynthesis to see how the app handles a question outside the notes.

Use **Revision** to export passages with page references. **Quiz** asks multiple-choice and short-answer questions. **Flashcards** present a complete question before revealing the answer and source page. Online practice uses the provider selected in Settings. If the provider fails, local rules build questions from supported sentence patterns. Short answers use phrase matching and may reject synonyms. Choose **Quiz me on this** or **Make flashcards** on a result to practise the passages you just read. **Progress** charts your last eight attempts, flags topics below 70% accuracy and offers **Study missed cards** for unresolved mistakes.

## Web app

Automatic mode tries NVIDIA first and falls back to Gemini on service errors. The public site uses Gemini. Choose **PDF only** in Settings to keep questions and text on your device. When online explanations are enabled, the server sends your question and up to 16 passages to the selected provider. Check the cited pages before relying on an answer.

- **Documents** — Open up to five PDFs, 32 MB each and 64 MB combined. Each file can contain up to 600 pages and three million extracted characters.
- **Scans** — PDF.js extracts text. Tesseract.js runs locally on pages with little text. Use Scan settings for image-heavy PDFs and inspect the page count for unreadable pages. Clear printed English works best.
- **History** — The browser stores up to 100 quiz attempts per set of PDFs. Reopen the same files in the same browser profile to recover scores. For optional encrypted sync, open Progress and create a device code. On your other device, open the same PDFs and link the code. Sync runs after quizzes and when you open Progress. Keep your code private. Clearing site data removes your local history and code. Deleting the cloud copy leaves local scores intact.

### Local web build

Use Node.js 24 and Python 3.12 from the repository root.

```sh
npm ci
npm ci --prefix web
npm run build --prefix web
python -m http.server 8198 --directory web/dist
```

Open [localhost:8198](http://localhost:8198) in Chromium and choose **PDF only**. The static server does not run the Vercel function.

### Vercel configuration

Deploy the repository root using the Other preset and the included `vercel.json`. Set `GEMINI_API_KEY` as a sensitive environment variable and redeploy. Keep credentials out of client files and Git. Configure provider quotas because request limits apply per server instance.

## Python app

The Streamlit edition uses PyMuPDF for extraction, TF-IDF with locally learned LSA embeddings and FAISS for retrieval, and SQLite for local scores. The search checks ranked passages across the index until it finds eight supporting sentences or runs out of candidates. Very small inputs use TF-IDF alone. Scanned PDFs need text recognition before upload in this edition.

On Windows, run **Start-StudyMate.bat**. On macOS or Linux, run these commands from the project folder.

```sh
python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python -m streamlit run app.py --server.address 127.0.0.1
```

Open [localhost:8501](http://127.0.0.1:8501). Local search works without a key. For Gemini, copy `.env.example` to `.env`, set `GEMINI_API_KEY` and `GEMINI_MODEL`, restart and enable Gemini in Settings. Optional MiniLM retrieval requires `fastembed==0.10.0` and `SEMANTIC=1`.

## Tests

```sh
python -m pip install pytest playwright
python -m playwright install chromium
python -m pytest -q
node --test tests/providers.test.cjs
```

With the local web build running on port 8198, run `python tests/web_flow.py`, `python tests/coverage_flow.py` and `python tests/notebook_flow.py`. The separate Streamlit browser test expects hosted mode with `STUDYMATE_HOSTED=1` on port 8502.

## NVIDIA access

The [NVIDIA API trial terms](https://assets.ngc.nvidia.com/products/api-catalog/legal/NVIDIA%20API%20Trial%20Terms%20of%20Service.pdf) restrict use to internal testing and evaluation. Never use trial keys or generated trial content in production.

- For a private evaluation with synthetic data only, set NVIDIA_INTERNAL_EVALUATION=true and a sensitive NVIDIA_API_KEY in an access-controlled nonproduction environment. NVIDIA may record inputs and outputs.
- The public gateway route uses Vercel OIDC and the free Nemotron 3.5 Lightning model. Connect a private Vercel Blob store for progress sync. For direct NVIDIA production access, first obtain an agreement covering the intended service. Set NVIDIA_PRODUCTION_AUTHORIZED=true only after authorization. Supply a sensitive NVIDIA_API_KEY and the approved full HTTPS NVIDIA_CHAT_URL for chat completions. Optionally set NVIDIA_RERANK_URL for an approved ranking service using the same credential. Only configure trusted endpoints covered by the agreement. A custom chat endpoint disables default trial ranking.
- Redeploy, inspect Settings, then verify a cited answer with NVIDIA only. The environment flags are operator declarations and cannot independently verify a license.
