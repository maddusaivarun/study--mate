import os
import sqlite3
import uuid
from pathlib import Path

import requests
import streamlit as st
from dotenv import load_dotenv

from study import Index, cards, extract, generate, highlights, record, scope_for

load_dotenv()
st.set_page_config(page_title="AI StudyMate", page_icon="📚", layout="wide")
st.html("""<style>
.stMainBlockContainer{max-width:1080px;padding-top:3.8rem}
[data-testid=stHeader]{background:transparent}
[data-testid=stSidebar]{border-right:1px solid #d5dfd9}
[data-testid=stVerticalBlockBorderWrapper]{background:white;border-radius:18px}
.banner{color:#f9fff9;padding:29px 34px;border-radius:22px;background:radial-gradient(circle at 95% 130%,#d6ef82 0 14%,transparent 14.2%),radial-gradient(circle at 95% 130%,#6baf91 0 23%,transparent 23.2%),#103f38;margin-bottom:10px}
.banner b,.brand{letter-spacing:2px;font-size:12px;font-weight:750}
.banner h1{font-family:Georgia,serif;font-weight:400;color:white;letter-spacing:-1px;padding:10px 0;font-size:clamp(28px,4vw,42px)}
.banner p{color:#deeee7;margin:0;width:75%}
.brand{color:#13685a}.stButton button{border-radius:12px}
</style>""")
s = st.session_state
db = Path(os.getenv("STUDYMATE_DB", "data/progress.sqlite"))


def cite(p):
    st.text(p.text)
    st.caption(
        "📄 " + p.file.replace("[", "").replace("]", "") + "   ·   Page " + str(p.page)
    )


def save(*args):
    try:
        db.parent.mkdir(exist_ok=True, parents=True)
        return record(db, s.scope, *args)
    except (OSError, sqlite3.Error):
        st.error("Progress storage unavailable. Check write access and try again.")
        st.stop()


@st.cache_resource
def semantic():
    from fastembed import TextEmbedding

    return TextEmbedding("sentence-transformers/all-MiniLM-L6-v2")


with st.sidebar:
    st.html('<div class="brand">◈ &nbsp; AI STUDYMATE</div>')
    st.subheader("Study library")
    uploads = st.file_uploader("Add study PDFs", type="pdf", accept_multiple_files=True)
    demo = st.toggle("Use sample chapter", disabled=bool(uploads))
    files = [(f.name, f.getvalue()) for f in uploads]
    if not files and demo:
        files = [
            ("Data Structures.pdf", Path("samples/Data Structures.pdf").read_bytes())
        ]
    st.caption("Up to 5 PDFs · 12 MB each · 250 pages each. Text-based PDFs only.")
    st.divider()
    enabled = bool(os.getenv("GEMINI_API_KEY"))
    cloud = st.toggle("Gemini explanations", disabled=not enabled)
    st.caption(
        "When enabled, your query and selected text go to Gemini."
        if enabled
        else "Local mode · Add GEMINI_API_KEY in .env for optional explanations."
    )
    st.caption("For private, single-user study. Quiz results stay on this computer.")
scope = scope_for(files)
if s.get("scope") != scope:
    for k in (
        "index",
        "quiz",
        "result",
        "deck",
        "answer",
        "focus",
        "position",
        "skipped",
        "question",
        "topic",
        "reveal",
    ):
        s.pop(k, None)
    s.scope = scope
if not files:
    st.html(
        '<div class="banner"><b>YOUR STUDY SPACE</b><h1>What are we learning today?</h1><p>Add your notes in the sidebar or open the sample chapter to get started.</p></div>'
    )
    for col, (n, title, body) in zip(
        st.columns(3),
        [
            ("01", "Ask your notes", "Find the exact page behind an answer."),
            ("02", "Test yourself", "Fill gaps from memory or choose a term."),
            ("03", "Review mistakes", "See which topics deserve another look."),
        ],
    ):
        with col.container(border=True):
            st.caption(n)
            st.subheader(title)
            st.write(body)
    st.stop()
if len(files) > 5 or len({n for n, _ in files}) != len(files):
    st.error("Choose up to five files with distinct names.")
    st.stop()
if "index" not in s:
    with st.spinner("Reading pages and building your search index…"):
        rows = []
        skipped = []
        try:
            for n, b in files:
                pages, empty = extract(n, b)
                rows.extend(pages)
                if empty:
                    skipped.append(f"{n} · skipped {len(empty)} pages without text")
            model = None
            if os.getenv("SEMANTIC") == "1":
                try:
                    model = semantic()
                except (
                    ImportError,
                    OSError,
                    ValueError,
                    RuntimeError,
                    requests.RequestException,
                ):
                    skipped.append(
                        "Semantic model unavailable. Using local keyword vectors."
                    )
            s.index = Index(rows, model)
            s.skipped = skipped
        except ValueError as err:
            st.error(str(err))
            st.stop()
for warning in s.skipped:
    st.warning(warning)
idx = s.index
page_count = len({(p.file, p.page) for p in idx.rows})
st.html(
    f'<div class="banner"><b>{len(files)} PDF &nbsp; / &nbsp; {page_count} READABLE PAGES</b><h1>Study with your sources.</h1><p>Ask a question, practise recall and review your progress.</p></div>'
)
mode = (
    st.segmented_control(
        "Workspace",
        ["Ask", "Revision", "Quiz", "Flashcards", "Progress"],
        default="Ask",
        selection_mode="single",
        label_visibility="collapsed",
        width="stretch",
    )
    or "Ask"
)
missing = "The uploaded material does not provide enough information to answer this. Try a more specific term or add a relevant PDF."
if mode in ("Ask", "Revision"):
    revise = mode == "Revision"
    with st.form("search" + mode):
        q = st.text_input(
            "Topic for your notes" if revise else "Ask a question",
            placeholder="Leave blank for a page-by-page overview"
            if revise
            else "What is a stack?",
            max_chars=350,
            key="topic" if revise else "question",
        ).strip()
        submit = st.form_submit_button(
            "Create revision notes" if revise else "Find answer", type="primary"
        )
    if submit:
        hits = highlights(idx.rows) if revise and not q else idx.search(q)
        simple = ""
        warning = ""
        if cloud and hits:
            try:
                with st.spinner("Checking your sources…"):
                    simple, hits = generate(
                        q or "Summarize these pages", hits[:16], mode
                    )
            except (
                ValueError,
                KeyError,
                IndexError,
                TypeError,
                requests.RequestException,
            ):
                warning = "Gemini unavailable or response invalid. Showing local excerpts only."
        s.answer = (mode, cloud, q, simple, hits, warning)
    if s.get("answer", ())[:2] == (mode, cloud):
        _, _, query, simple, hits, warning = s.answer
        if warning:
            st.warning(warning)
        if not hits:
            st.info(missing)
        else:
            if simple:
                st.subheader("In simple words")
                st.text(simple)
            st.subheader("Revision notes" if revise else "From your PDF")
            if query:
                st.text(query)
            for p in hits:
                with st.container(border=True):
                    cite(p)
            st.download_button(
                "Save notes",
                "\n\n".join(f"{p.text}\n{p.file} · Page {p.page}" for p in hits),
                "StudyMate-notes.txt",
            )
    else:
        st.caption(
            "Use terms from the document. Local search returns matching sentences with physical PDF page numbers."
        )
elif mode in ("Quiz", "Flashcards"):
    quiz = mode == "Quiz"
    st.subheader("Complete the missing term" if quiz else "Recall before you reveal")
    focus = st.text_input(
        "Topic filter", placeholder="All topics", max_chars=70, key="focus"
    )
    if quiz:
        kind = st.radio(
            "Question format",
            ["Mixed", "Multiple choice", "Short answer"],
            horizontal=True,
        )
        count = st.slider("Questions", 1, 10, 3)
    if st.button("Start quiz" if quiz else "Build deck", type="primary"):
        uid = uuid.uuid4().hex
        deck = cards(idx.rows, focus, uid)
        if quiz:
            if kind == "Multiple choice":
                deck = [x for x in deck if len(x["options"]) >= 2]
            for j, x in enumerate(deck):
                x["mc"] = len(x["options"]) >= 2 and (
                    kind == "Multiple choice" or kind == "Mixed" and j % 2 == 0
                )
            s.quiz = deck[:count]
            s.uid = uid
            s.result = None
        else:
            s.deck = deck
            s.position = 0
            s.reveal = False
        if not deck:
            st.info("No suitable sentences. Broaden the topic or try short answers.")
    if quiz and s.get("quiz"):
        if s.result is None:
            with st.form(s.uid):
                responses = []
                for i, x in enumerate(s.quiz):
                    st.text(f"{i + 1}. " + x["prompt"])
                    k = s.uid + str(i)
                    responses.append(
                        st.radio("Choose one", x["options"], index=None, key=k)
                        if x["mc"]
                        else st.text_input("Missing term", key=k)
                    )
                if st.form_submit_button("Check answers", type="primary"):
                    if not all(v and v.strip() for v in responses):
                        st.warning("Answer each question before submitting.")
                    else:
                        grades = [
                            (x["topic"], v.strip().casefold() == x["answer"].casefold())
                            for x, v in zip(s.quiz, responses)
                        ]
                        save(s.uid, grades)
                        s.result = (responses, grades)
                        st.rerun()
        else:
            responses, grades = s.result
            st.subheader(f"{sum(ok for _, ok in grades)} / {len(grades)} correct")
            for x, v, (_, ok) in zip(s.quiz, responses, grades):
                with st.container(border=True):
                    st.text(
                        ("✓ Correct" if ok else "Review · You entered " + v)
                        + "   /   Answer: "
                        + x["answer"]
                    )
                    st.caption("Why this term fits")
                    cite(x["source"])
    if not quiz and s.get("deck"):
        i = s.position
        x = s.deck[i]
        with st.container(border=True):
            st.caption(f"CARD {i + 1} OF {len(s.deck)}")
            st.text(x["prompt"])
            if st.button("Hide answer" if s.reveal else "Reveal answer"):
                s.reveal = not s.reveal
                st.rerun()
            if s.reveal:
                st.text(x["answer"])
                cite(x["source"])
        a, b = st.columns(2)
        if a.button("Previous", disabled=i == 0):
            s.position -= 1
            s.reveal = False
            st.rerun()
        if b.button("Next card", disabled=i == len(s.deck) - 1):
            s.position += 1
            s.reveal = False
            st.rerun()
else:
    stats = save()
    st.subheader("Your progress")
    if not stats:
        st.info("Complete a quiz to see your topic breakdown.")
    else:
        total = sum(t for _, _, t in stats)
        right = sum(c for _, c, _ in stats)
        a, b, c = st.columns(3)
        a.metric("Accuracy", f"{right / total:.0%}")
        b.metric("Answered", total)
        c.metric("To review", sum(c / t < 0.7 for _, c, t in stats))
        st.caption(
            "Lowest scores first · Review topics below 70%. A single attempt is only an early signal."
        )
        for topic, correct, n in stats:
            st.text(
                f"{topic.title()}   ·   {correct}/{n} correct   "
                + (" Review" if correct / n < 0.7 else "")
            )
            st.progress(correct / n)
        st.caption(
            "Reopen the same files with their original names to see these results again."
        )
