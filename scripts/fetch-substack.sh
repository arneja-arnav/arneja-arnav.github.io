#!/usr/bin/env bash
# Best-effort refresh of the Substack list for the home page "Writing" card.
# Substack refuses GitHub's servers (403), so we ask two public feed-to-JSON
# services instead: (1) rss2json, (2) feed2json. Third-party data is validated
# and normalised to the shape of portfolio/data/substack.json into the
# git-ignored portfolio/data/substacklive.json. If neither source gives a valid
# item the file is absent and Hugo uses the committed portfolio/data/substack.json,
# then plain links. This script never fails the build.
# RSS2JSON_URL / FEED2JSON_URL override the sources (used for testing).
feed="https%3A%2F%2Farnejaarnav.substack.com%2Ffeed"
src1="${RSS2JSON_URL:-https://api.rss2json.com/v1/api.json?rss_url=$feed}"
src2="${FEED2JSON_URL:-https://feed2json.org/convert?url=$feed}"
out="$(dirname "$0")/../portfolio/data/substacklive.json"
tmp="$(mktemp)"; res="$(mktemp)"
rm -f "$out"

normalise() { # $1 = kind, reads $tmp, writes $res; exit 0 only with >=1 valid post
python3 - "$1" "$tmp" "$res" <<'PY'
import json, re, sys, html
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit
kind, src, dst = sys.argv[1:4]
HOST = "arnejaarnav.substack.com"
try:
    data = json.load(open(src, encoding="utf-8"))
    if kind == "rss2json":
        if data.get("status") != "ok": sys.exit(1)
        items, ukey, dkeys = data["items"], "link", ("pubDate",)
    else:
        items, ukey, dkeys = data["items"], "url", ("date_published", "date_modified")
    assert isinstance(items, list)
except Exception:
    sys.exit(1)
def parse_date(v):
    if not isinstance(v, str): return None
    v = v.strip()
    for f in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S%z", "%Y-%m-%dT%H:%M:%S.%f%z", "%Y-%m-%dT%H:%M:%SZ", "%a, %d %b %Y %H:%M:%S %Z", "%a, %d %b %Y %H:%M:%S %z"):
        try:
            d = datetime.strptime(v, f)
            if d.tzinfo is None: d = d.replace(tzinfo=timezone.utc)
            return d
        except ValueError: pass
    return None
now = datetime.now(timezone.utc)
posts = []
for it in items:
    try:
        u = urlsplit(it[ukey])
        if u.scheme != "https" or u.hostname != HOST or u.netloc != HOST or not u.path.startswith("/p/"): continue
        t = re.sub(r"<[^>]*>", "", html.unescape(str(it["title"])))
        t = re.sub(r"\s+", " ", t).strip()
        if not t or len(t) > 150 or re.search(r"[<>\x00-\x1f]", t): continue
        d = next((x for x in (parse_date(it.get(k)) for k in dkeys) if x), None)
        if not d or d.year < 2015 or d > now + timedelta(days=1): continue
        posts.append({"title": t, "url": it[ukey], "date": d.strftime("%Y-%m-%d"), "_d": d})
    except Exception: continue
posts.sort(key=lambda p: p["_d"], reverse=True)
posts = [{k: v for k, v in p.items() if k != "_d"} for p in posts[:5]]
if not posts: sys.exit(1)
json.dump({"posts": posts}, open(dst, "w"), ensure_ascii=False)
PY
}

for pair in "rss2json|$src1" "feed2json|$src2"; do
  kind="${pair%%|*}"; url="${pair#*|}"
  if curl -fsSL -m 20 --max-filesize 2000000 -A "Mozilla/5.0 (portfolio build)" "$url" -o "$tmp" 2>/dev/null && normalise "$kind"; then
    mv "$res" "$out"; rm -f "$tmp"
    echo "substack posts: source=$kind ($(python3 -c 'import json,sys;print(len(json.load(open(sys.argv[1]))["posts"]))' "$out") posts)"
    exit 0
  fi
  echo "substack posts: $kind unavailable or invalid"
done
rm -f "$tmp" "$res"
echo "substack posts: source=committed list (portfolio/data/substack.json)"
exit 0
