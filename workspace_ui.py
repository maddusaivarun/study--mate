"""Shared layout and per-browser progress for hosted sessions."""

import base64

import streamlit as st

STYLE = """<style>
.stMainBlockContainer{max-width:1020px;padding:2.6rem 2rem 5rem}
[data-testid=stHeader]{background:transparent;height:2rem}
[data-testid=stToolbar]{display:none}
.stApp{background:linear-gradient(155deg,#f3f5f0,#fbfaf6 68%)}
[data-testid=stVerticalBlockBorderWrapper],[data-testid=stForm]{background:#ffffffde;border:1px solid #dce4dd;border-radius:18px;padding:1.2rem}
[data-testid=stFileUploaderDropzone]{background:#fcfdfb;border:1.5px dashed #90afa0;border-radius:16px;padding:1.5rem}
.stButton button,.stDownloadButton button{border-radius:12px}
.top{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px}
.word{font-size:21px;font-weight:750;letter-spacing:-.7px;color:#133f37}
.word em{font-style:normal;color:#117962}
.pill{font-size:12px;border-radius:22px;background:#e0ede5;padding:7px 14px;color:#225847}
.hero{position:relative;overflow:hidden;border-radius:23px;padding:40px;background:linear-gradient(120deg,#0c352e,#185c4d);color:#fafbf0}
.hero h1{font:normal clamp(34px,4.2vw,55px)/1.1 Georgia,serif;letter-spacing:-1.5px;color:#fffef2;padding:15px 0}
.hero i{color:#daef99}.hero b,.sm-label{font:bold 11px/1.4 sans-serif;letter-spacing:2px;color:#dbedaa}
.hero p{max-width:65%;font-size:15px;margin:0;color:#def0e6}
.hero img{height:100%;position:absolute;right:0;top:0;width:33%}
.sm-label{color:#19725b}.detail{color:#516760;font-size:14px;line-height:1.55}
.mini{padding:22px 32px}.mini h1{font-size:34px;padding-bottom:0}
[data-testid=stMetric]{padding:16px;border-radius:16px;background:#e2efe6}
@media(max-width:680px){.stMainBlockContainer{padding:2rem 1rem}.hero{padding:22px}.hero p{max-width:100%}.hero img{display:none}.hero h1{font-size:32px}.pill{font-size:10px}.mini h1{font-size:26px}}
</style>"""


def heading():
    st.html(STYLE)
    st.html(
        '<div class="top"><div class="word">◈ &nbsp;StudyMate <em>AI</em></div><div class="pill">● &nbsp; PDF study workspace</div></div>'
    )


def hero(count=0, pages=0):
    art = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 240" aria-hidden="true">
    <circle cx="166" cy="123" r="104" fill="#276d59"/>
    <g fill="none" stroke="#77b294" stroke-width=".7">
    <ellipse cx="154" cy="126" rx="154" ry="50" transform="rotate(-35 154 126)"/>
    <circle cx="166" cy="123" r="119"/></g>
    <g transform="rotate(-9 147 125)">
    <path d="M55 90L147 108L248 90V181L148 201L55 181Z" fill="#a4cc74"/>
    <path d="M62 79Q111 72 150 104V191Q111 161 62 170Z" fill="#faf9df"/>
    <path d="M150 104Q188 71 241 79V170Q188 161 150 191Z" fill="#d9e8bb"/>
    <path d="M150 104Q178 65 217 63V153Q181 157 150 191Z" fill="#fffdeb"/>
    <path d="M81 104Q106 100 134 119M81 119Q106 115 134 134M81 134Q106 130 125 145" stroke="#8caf91" stroke-width="3" fill="none"/>
    <path d="M181 81L195 74V127L188 121L181 131Z" fill="#ec9368"/></g>
    <path d="M111 25L116 45L136 50L116 55L111 75L106 55L86 50L106 45Z" fill="#e0f49f"/>
    <circle cx="261" cy="59" r="5" fill="#efaa87"/></svg>"""
    art = (
        '<img alt="" src="data:image/svg+xml;base64,'
        + base64.b64encode(art.encode()).decode()
        + '">'
    )
    if count:
        st.html(
            f'<div class="hero mini"><b>{count} PDF FILE{"S" if count > 1 else ""} &nbsp; / &nbsp; {pages} READABLE PAGE{"S" if pages > 1 else ""}</b><h1>Study workspace</h1>{art}</div>'
        )
    else:
        st.html(
            f'<div class="hero"><b>YOUR STUDY LIBRARY</b><h1>Turn your notes into<br><i>your next quiz.</i></h1><p>Find answers by page, revise a topic and practise what you missed.</p>{art}</div>'
        )


sync = st.components.v2.component(
    "study_progress_v1",
    js="""
export default function({data, setStateValue, parentElement}) {
 const element=parentElement.host || parentElement;
 const key='studymate.v1.'+data.scope;
 const mark=key+':'+(data.attempt?.id || 'initial');
 if(element.dataset.synced===mark) return;
 element.dataset.synced=mark;
 try {
   const saved=JSON.parse(localStorage.getItem(key)||'[]');
   if(!Array.isArray(saved)) throw Error();
   if(data.attempt && !saved.some(x=>x.id===data.attempt.id)){
      saved.push(data.attempt);
      localStorage.setItem(key,JSON.stringify(saved.slice(-100)));
   }
   setStateValue('history',saved.slice(-100));
 } catch(e) { setStateValue('history','unavailable'); }
}
""",
)


def restore(scope):
    s = st.session_state
    result = sync(
        data={"scope": scope, "attempt": s.get("latest")},
        key="log_" + scope,
        on_history_change=lambda: None,
    )
    history = result.history
    if history == "unavailable":
        st.warning(
            "Browser storage is unavailable. Progress will last for this visit only."
        )
    if isinstance(history, list):
        for item in history[-100:]:
            if (
                not isinstance(item, dict)
                or not isinstance(item.get("id"), str)
                or len(item["id"]) != 32
            ):
                continue
            grades = item.get("grades")
            if (
                isinstance(grades, list)
                and 0 < len(grades) <= 10
                and all(
                    isinstance(g, list)
                    and len(g) == 2
                    and isinstance(g[0], str)
                    and len(g[0]) <= 380
                    and isinstance(g[1], bool)
                    for g in grades
                )
            ):
                s.history[item["id"]] = grades
