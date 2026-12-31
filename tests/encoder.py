import base64, sys
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from cryptography.hazmat.primitives.serialization import load_pem_public_key
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"inference"))
from encode import encode

public = load_pem_public_key(Path(sys.argv[1]).read_bytes())
def authorize(headers, data):
    public.verify(base64.b64decode(headers["X-Proof"]), headers["X-Time"].encode()+b"."+data)

class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        if not self.headers.get("X-Proof"):
            return self.send_error(403)
        encode(self, authorize)

server=HTTPServer(("127.0.0.1",14481),Handler)
print("Ready",flush=True)
server.serve_forever()

