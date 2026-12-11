# Startet die Dienstplan-App lokal am PC (nur zum Testen).
# Doppelklick auf "Start-PC.bat" oder: python start-pc.py
import http.server, functools, os, webbrowser, threading
ORDNER = os.path.dirname(os.path.abspath(__file__))
PORT = 8000
class H(http.server.SimpleHTTPRequestHandler):
    def send_head(self):
        host = (self.headers.get("Host") or "").split(":")[0]
        p = self.path.split("?")[0].lower()
        if host not in ("localhost", "127.0.0.1") or p.endswith(".pdf"):
            self.send_error(403); return None
        if p.endswith("/") and p != "/":
            self.send_error(403); return None
        return super().send_head()
    def list_directory(self, path):
        self.send_error(403); return None
H.extensions_map = dict(http.server.SimpleHTTPRequestHandler.extensions_map)
H.extensions_map.update({".mjs": "text/javascript", ".js": "text/javascript", ".webmanifest": "application/manifest+json"})
server = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(H, directory=ORDNER))
url = f"http://localhost:{PORT}/"
print(f"Dienstplan-App laeuft auf {url}  (nur auf diesem PC erreichbar)")
print("Zum Beenden dieses Fenster schliessen.")
threading.Timer(1.0, lambda: webbrowser.open(url)).start()
server.serve_forever()
