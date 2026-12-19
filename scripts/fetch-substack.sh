#!/usr/bin/env bash
# Best-effort refresh of the Substack feed for the home page "Writing" card.
# Never fails: on any problem it leaves portfolio/data/substack-feed.xml absent
# and Hugo falls back to portfolio/data/substack.json, then to plain links.
# Override the feed with FEED_URL (used to test the failure path).
url="${FEED_URL:-https://arnejaarnav.substack.com/feed}"
out="$(dirname "$0")/../portfolio/data/substack-feed.xml"
tmp="$(mktemp)"
rm -f "$out"
if curl -fsSL -m 20 -A "Mozilla/5.0 (portfolio build)" "$url" -o "$tmp" \
   && python3 -c 'import sys,xml.etree.ElementTree as E; r=E.parse(sys.argv[1]).getroot(); sys.exit(0 if r.tag=="rss" else 1)' "$tmp" 2>/dev/null; then
  mv "$tmp" "$out"; echo "substack feed: ok"
else
  rm -f "$tmp"; echo "substack feed: unavailable, using fallback"
fi
exit 0
