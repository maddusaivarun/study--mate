import os
import sqlite3
import uuid
from pathlib import Path

import requests
import streamlit as st
from dotenv import load_dotenv

from study import (
    Index,
    cards,
    matches_answer,
    extract,
    generate,
    highlights,
    isolated_extract,
    record,
    scope_for,
)
from workspace_ui import heading, hero, restore

load_dotenv()
st.set_page_config(page_title="AI StudyMate", page_icon="📚", layout="wide")
heading()
hosted = os.getenv("STUDYMATE_HOSTED") == "1" or bool(os.getenv("RENDER"))
s = st.session_state
db = Path(os.getenv("STUDYMATE_DB", "data/progress.sqlite"))


def cite(p):
    st.text(p.text)
    st.caption(
        "📄 "
        + p.file.replace("[", "").replace("]", "").replace("<", "").replace(">", "")
        + "   ·   Page "
        + str(p.page)
    )


def save(*args):
    try:
        if hosted:
            if args:
                uid, grades = args
                s.history[uid] = grades
                s.latest = {"id": uid, "grades": grades}
            with sqlite3.connect(":memory:") as conn:
                conn.execute("CREATE TABLE results(topic TEXT, correct INTEGER)")
                conn.executemany(
                    "INSERT INTO results VALUES (?,?)",
                    [g for entry in list(s.history.values())[-100:] for g in entry],
                )
                return conn.execute(
                    "SELECT topic,sum(correct),count(*) FROM results GROUP BY topic ORDER BY avg(correct),topic"
                ).fetchall()
        db.parent.mkdir(exist_ok=True, parents=True)
        return record(db, s.scope, *args)
    except (OSError, sqlite3.Error):
        st.error("Progress storage unavailable. Check write access and try again.")
        st.stop()


@st.cache_resource
def semantic():
    from fastembed import TextEmbedding

    return TextEmbedding("sentence-transformers/all-MiniLM-L6-v2")


welcome = st.empty()
uploads = st.file_uploader(
    "Upload your study material",
    type="pdf",
    accept_multiple_files=True,
    help="Use up to five text PDFs, 12 MB and 250 pages each.",
)
if len(uploads) > 5 or sum(f.size for f in uploads) > 24 * 1024**2:
    st.error("Choose up to five documents totalling 24 MB or less.")
    st.stop()
files = [(f.name, f.getvalue()) for f in uploads]
cloud = False
api_key = None
if files:
    with st.expander("Answer settings · PDF evidence and Gemini"):
        st.caption(
            "Only enable Gemini if you allow your question and matching text to be sent to Google. API usage may be billed to your account."
        )
        api_key = os.getenv("GEMINI_API_KEY") or st.text_input(
            "Gemini API key for this session",
            type="password",
            max_chars=180,
            help="The server processes this key in memory. Only use a server you trust.",
        )
        cloud = st.toggle("Use Gemini explanations", disabled=not api_key) and bool(
            api_key
        )
        if hosted:
            st.caption(
                "The last 100 attempts per document set are stored in this browser. Use a private device."
            )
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
    s.history = {}
    s.latest = None
if not files:
    with welcome.container():
        hero()
    st.caption("Up to 5 text PDFs · 12 MB per file · 24 MB total · 250 pages per file")
    for col, (n, title, body) in zip(
        st.columns(3),
        [
            ("01", "Ask your notes", "Find the exact page behind an answer."),
            ("02", "Test yourself", "Fill gaps from memory or choose a term."),
            ("03", "Review mistakes", "See which topics deserve another look."),
        ],
    ):
        with col.container(border=True):
            st.html(f'<div class="sm-label">STEP {n}</div>')
            st.subheader(title)
            st.write(body)
    st.caption(
        "Use trusted study materials. Uploads are processed on the server. Avoid confidential files."
    )
    st.stop()
if hosted:
    restore(scope)
if len(files) > 5 or len({n for n, _ in files}) != len(files):
    st.error("Choose up to five files with distinct names.")
    st.stop()
if "index" not in s:
    with st.spinner("Reading pages and building your search index…"):
        rows = []
        skipped = []
        try:
            for n, b in files:
                pages, empty = (isolated_extract if hosted else extract)(n, b)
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
                        "Semantic model unavailable. Using local retrieval."
                    )
            try:
                s.index = Index(rows, model)
            except (ValueError, RuntimeError, OSError, requests.RequestException):
                if model is None:
                    raise
                s.index = Index(rows)
                skipped.append("MiniLM could not encode these pages. Using local retrieval.")
            s.skipped = skipped
        except (ValueError, RuntimeError) as err:
            st.error(str(err))
            st.stop()
for warning in s.skipped:
    st.warning(warning)
idx = s.index
page_count = len({(p.file, p.page) for p in idx.rows})
with welcome.container():
    hero(len(files), page_count)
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
                        q or "Summarize these pages", hits[:16], mode, api_key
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
    st.subheader("Test your understanding" if quiz else "Recall before you reveal")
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
        st.caption(
            f"{len(s.quiz)} questions available for this round. Answer briefly using the name or concept in your notes."
        )
        if s.result is None:
            with st.form(s.uid):
                responses = []
                for i, x in enumerate(s.quiz):
                    st.text(f"{i + 1}. " + x["prompt"])
                    k = s.uid + str(i)
                    responses.append(
                        st.radio("Choose one", x["options"], index=None, key=k)
                        if x["mc"]
                        else st.text_input("Your answer", key=k)
                    )
                if st.form_submit_button("Check answers", type="primary"):
                    if not all(v and v.strip() for v in responses):
                        st.warning("Answer each question before submitting.")
                    else:
                        grades = [
                            (x["topic"], matches_answer(v, x["answer"]))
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
                    st.text(x["prompt"])
                    st.caption("Explanation from your notes")
                    cite(x["source"])
    if not quiz and s.get("deck"):
        i = s.position
        x = s.deck[i]
        with st.container(border=True):
            st.caption(f"CARD {i + 1} OF {len(s.deck)}")
            st.text(x["flash"])
            if st.button("Hide answer" if s.reveal else "Reveal answer"):
                s.reveal = not s.reveal
                st.rerun()
            if s.reveal:
                if x["flash"] == x["prompt"]:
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
    if hosted:
        st.caption(
            "Saved in this browser for the current document set. Clearing site data removes saved results."
        )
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
