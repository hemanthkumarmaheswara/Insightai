import sys
import asyncio
import traceback
import uvicorn
import uvicorn.loops.asyncio

log_file = open("backend_stderr.log", "a", buffering=1, encoding="utf-8")
sys.stderr = log_file

def handle_exception(exc_type, exc_value, exc_traceback):
    traceback.print_exception(exc_type, exc_value, exc_traceback, file=log_file)

sys.excepthook = handle_exception

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    uvicorn.loops.asyncio.asyncio_loop_factory = lambda use_subprocess=False: asyncio.SelectorEventLoop

if __name__ == "__main__":
    try:
        uvicorn.run("app.main:app", host="0.0.0.0", port=8000, loop="asyncio")
    except Exception as e:
        traceback.print_exc(file=log_file)
