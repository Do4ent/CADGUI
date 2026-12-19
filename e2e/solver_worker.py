import subprocess
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

ROOT = Path(__file__).resolve().parents[1]


def run_comparison(browser, tmp_path_factory, build_script):
    output = tmp_path_factory.mktemp('solver-evaluation')
    subprocess.run(['npm', 'run', build_script, '--', '--outDir', str(output)],
                   cwd=ROOT, check=True, timeout=120)
    handler = partial(SimpleHTTPRequestHandler, directory=str(output))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            page = browser.new_page()
            try:
                page.goto(f'http://127.0.0.1:{server.server_port}/')
                results = page.evaluate('window.compare()')
            finally:
                page.close()
        finally:
            server.shutdown()
            thread.join()
    return results
