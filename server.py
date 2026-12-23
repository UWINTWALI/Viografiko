"""Folio WSGI application. Use python server.py to run locally."""
import hashlib
from http import HTTPStatus
from http.cookies import SimpleCookie, CookieError
import json
import os
from pathlib import Path
import re
import secrets
import sqlite3
import time
from wsgiref.simple_server import make_server
from contextlib import closing

ROOT = Path(__file__).resolve().parent
DB = Path(os.getenv("FOLIO_DB", ROOT / "data" / "folio.sqlite3"))
ORIGIN = os.getenv("FOLIO_ORIGIN", "").rstrip("/")
COOKIE = "folio_id"
MAX = 1_500_000

def connect():
    DB.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DB, timeout=10)
    db.execute("""CREATE TABLE IF NOT EXISTS drafts(
       owner TEXT, id TEXT, body TEXT NOT NULL, revision INTEGER NOT NULL,
       updated INTEGER NOT NULL, PRIMARY KEY(owner,id))""")
    return db

def application(env, start_response):
    path, verb = env.get("PATH_INFO",""), env.get("REQUEST_METHOD","")
    headers = [("Cache-Control","no-store"), ("X-Content-Type-Options","nosniff"),
               ("Referrer-Policy","no-referrer"),("X-Frame-Options","DENY")]
    def respond(data, status=200, mime="application/json"):
        data = data if isinstance(data,bytes) else json.dumps(data).encode()
        start_response(f"{status} {HTTPStatus(status).phrase}",
                       headers+[("Content-Type",mime),("Content-Length",str(len(data)))])
        return [data]
    if path == "/health" and verb=="GET":
        return respond({"status":"ok"})
    host = env.get("HTTP_HOST","")
    if not ORIGIN and not re.fullmatch(r"(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?",host,re.I):
        return respond({"error":"Set FOLIO_ORIGIN for this host."},403)
    if path in ("/","/index.html") and verb=="GET":
        return respond((ROOT/"Folio.html").read_bytes(),mime="text/html; charset=utf-8")
    item = re.fullmatch(r'/api/drafts/([0-9]{1,10}-[0-9]{1,10}-[0-9]{1,10})',path)
    if not item and path!="/api/drafts":
        return respond({"error":"Unknown route"},404)
    if env.get('HTTP_X_FOLIO')!='1' or env.get("HTTP_SEC_FETCH_SITE")=="cross-site":
        return respond({"error":"Open Folio in the same browser."},403)
    if verb!="GET" and env.get("HTTP_ORIGIN")!=(ORIGIN or "http://"+host):
        return respond({"error":"Origin mismatch"},403)
    jar=SimpleCookie()
    try:
        jar.load(env.get("HTTP_COOKIE",""))
    except CookieError:
        pass
    token=jar[COOKIE].value if COOKIE in jar else ""
    if not re.fullmatch(r'[A-Za-z0-9_-]{43}',token):
        if verb!="GET":
            return respond({"error":"Reopen Folio to begin a session."},401)
        token=secrets.token_urlsafe(32)
        secure="; Secure" if ORIGIN.startswith("https://") else ""
        headers.append(("Set-Cookie",f"{COOKIE}={token}; HttpOnly; Path=/; SameSite=Strict; Max-Age=31536000{secure}"))
    owner=hashlib.sha256(token.encode()).hexdigest()
    try:
        with closing(connect()) as db, db:
            if not item and verb=="GET":
                rows=db.execute("SELECT body,revision FROM drafts WHERE owner=? ORDER BY updated DESC",(owner,))
                return respond([{"doc":json.loads(s),"revision":v} for s,v in rows])
            if not item or verb not in ("PUT","DELETE"):
                return respond({"error":"Method not allowed"},405)
            key=item.group(1)
            expected=int(env.get("HTTP_X_REVISION","-1"))
            if verb=="PUT":
                size=int(env.get("CONTENT_LENGTH","0"))
                if not 0<size<=MAX:
                    return respond({"error":"Draft must be below 1.5 MB"},413)
                if env.get("CONTENT_TYPE","").split(";")[0]!="application/json":
                    return respond({"error":"Expected JSON"},415)
                doc=json.loads(env["wsgi.input"].read(size))
                if (not isinstance(doc,dict) or doc.get("id")!=key or
                    doc.get("type") not in ("cv","resume") or not isinstance(doc.get("about"),list)):
                    return respond({"error":"Invalid draft"},400)
                body=json.dumps(doc,ensure_ascii=False,separators=(',',':'),allow_nan=False)
            db.execute("BEGIN IMMEDIATE")
            row=db.execute("SELECT revision FROM drafts WHERE owner=? AND id=?",(owner,key)).fetchone()
            revision=row[0] if row else 0
            if expected!=revision:
                return respond({"error":"This draft changed. Download your backup and reload."},409)
            if verb=="DELETE":
                db.execute("DELETE FROM drafts WHERE owner=? AND id=?",(owner,key))
                return respond({"deleted":True})
            if row is None and db.execute("SELECT COUNT(*) FROM drafts WHERE owner=?",(owner,)).fetchone()[0]>=40:
                return respond({"error":"Remove an old draft before saving more."},409)
            db.execute("INSERT OR REPLACE INTO drafts VALUES(?,?,?,?,?)",
                       (owner,key,body,revision+1,int(time.time()*1000)))
            return respond({"revision":revision+1})
    except (ValueError,TypeError,RecursionError):
        return respond({"error":"Invalid data"},400)
    except (sqlite3.Error,OSError):
        return respond({"error":"Draft storage unavailable"},503)

if __name__ == "__main__":
    port=int(os.getenv("PORT","8000"))
    with make_server("127.0.0.1",port,application) as httpd:
        print(f"Open http://127.0.0.1:{port}/ in your browser. Press Ctrl+C to stop.",flush=True)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass
