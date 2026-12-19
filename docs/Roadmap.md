# AI StudyMate • 30-day roadmap and release checklist

This is a work plan mapped to the present build, not a record of elapsed days. Checked tasks have local evidence. Open tasks require further validation or external action.

- [x] 01 • Define the student journey and scope.
- [x] 02 • Set up GitHub and exclude secrets and personal data.
- [x] 03 • Pin Python dependencies and add setup instructions.
- [x] 04 • Build a multi-file Streamlit uploader.
- [x] 05 • Preserve filenames and page positions during text extraction.
- [x] 06 • Detect corrupt files and pages requiring OCR.
- [x] 07 • Split long pages into overlapping chunks.
- [x] 08 • Encode chunks as normalized TF-IDF vectors.
- [x] 09 • Index and rank passages using FAISS.
- [ ] 10 • Benchmark optional MiniLM retrieval on paraphrased questions.
- [x] 11 • Show supporting passages with exact page references.
- [x] 12 • Handle missing evidence and invalid model citations.
- [x] 13 • Integrate Gemini with opt-in and response validation.
- [ ] 14 • Verify live Gemini explanations, supported examples and refusals.
- [x] 15 • Generate page highlights and topic revision notes.
- [x] 16 • Export notes with source references.
- [x] 17 • Build multiple-choice practice from document terms.
- [x] 18 • Add missing-term short answers and mixed practice.
- [x] 19 • Show correct answers and their source context.
- [x] 20 • Build flashcards with reveal and navigation.
- [x] 21 • Store quiz outcomes by attempt in SQLite.
- [x] 22 • Identify weak topics and show accuracy.
- [x] 23 • Verify score restoration and duplicate prevention.
- [x] 24 • Exercise the local browser journey from upload to progress.
- [ ] 25 • Run a clean install on Windows and check small screens.
- [ ] 26 • Review quiz ambiguity and citation accuracy on course PDFs.
- [ ] 27 • Test long documents, memory limits and provider outages under load.
- [ ] 28 • Complete access controls and privacy review before shared hosting.
- [x] 29 • Package the report, diagram, test evidence and demo.
- [ ] 30 • Demonstrate the release to the mentor and record feedback.

## Review routine

Twice each week, show one working flow, list blockers, demonstrate fixes and agree on the next two days. Record the tested commit and feedback. Never put student PDFs or API credentials in the repository.
