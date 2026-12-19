@echo off
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
 py -3.12 -m venv .venv || goto fail
)
if not exist ".venv\studymate-ready" (
 ".venv\Scripts\python.exe" -m pip install -r requirements.txt || goto fail
 echo ready > ".venv\studymate-ready"
)
start "" http://127.0.0.1:8501
".venv\Scripts\python.exe" -m streamlit run app.py --server.address 127.0.0.1
if errorlevel 1 goto fail
exit /b 0
:fail
echo Check that Python 3.12 with the py launcher is installed and internet works for setup.
pause
exit /b 1
