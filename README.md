# AI StudyMate

Study from your PDFs with page-linked answers, revision notes, practice questions, flashcards and a local progress tracker.

## Run on your computer

Use Python 3.12. On Windows, extract the project and double-click **Start-StudyMate.bat**. On macOS or Linux, run these commands inside the project folder.

```sh
python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python -m streamlit run app.py --server.address 127.0.0.1
```

Open http://127.0.0.1:8501 and enable **Use sample chapter**. Ask “What is a stack?” and check page 1. Ask about photosynthesis to see a refusal. Open Revision for an overview or type a topic. Try a mixed quiz, reveal a flashcard and check Progress. Close the terminal to stop the server. The first install needs internet access.

## Choose your study mode

- Local mode needs no key. PyMuPDF reads text by physical PDF page. Overlapping chunks feed a TF-IDF embedding model and in-memory FAISS index. Search returns matching sentences. The revision overview selects a sentence per readable page where possible. Use specific English keywords. Scans need OCR first. Diagrams, equations, columns and tables may lose meaning.
- For optional Gemini explanations, copy .env.example to .env, set GEMINI_API_KEY privately and select an available GEMINI_MODEL for your account. Restart and enable Gemini in the sidebar. It sends the question and selected sentences to Google, then may send an explanation and evidence for a second check. Usage may incur charges. Never commit a key. For broad summaries Gemini considers at most the first 16 highlights. Turn Gemini off for the full local list.
- For optional neural embeddings, install fastembed==0.10.0 and set SEMANTIC=1 in .env before launch. MiniLM downloads on first use. Search still requires matching terms for evidence. The default setup does not download neural weights.
- Quiz and flashcard generation removes a term from a source sentence. Choices come from the loaded documents. Short answers match the missing term ignoring case and outer spaces. Source sentences explain the answer in context. Check ambiguous questions against the cited page. A topic filter overrides the automatic keyword label.
- SQLite saves correctness by attempt and topic in data/progress.sqlite. Reopen the same files with unchanged names to recover results. Scores below 70% trigger review. The index and PDF bytes are session data. To reset all results, stop the app and remove the local database after backing it up.

## Verification and limits

Run `python -m pip install pytest` and `python -m pytest -q`. Use trusted PDFs only. This is a single-user local app. Anyone with access to the same instance and files can see the same results. Keep it on loopback. Before public hosting, add authentication, per-user isolation, file processing isolation, quotas, backups, monitoring and live provider tests. Evidence checks reduce unsupported output but cannot guarantee factual correctness. Always inspect the supporting passage.

## Review materials

[Project report](docs/StudyMate-Report.pdf) · [30-day checklist](docs/Roadmap.md) · [Test results](docs/Test-results.md) · [36-second walkthrough](docs/StudyMate-Demo.mp4)

![StudyMate architecture](docs/Architecture.png)
