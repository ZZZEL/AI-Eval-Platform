"""Static resources shared by the optional demo servers."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
ENTRY = (ROOT / 'index.html').read_text(encoding='utf8')
TYPES = {'.css': 'text/css', '.js': 'text/javascript'}
# Only serve resources explicitly linked by the entry point, never arbitrary paths.
ASSETS = {
    route: ROOT / route[1:]
    for route in re.findall(r'(?:src|href)="\.(/assets/[a-z0-9/-]+(?:\.min)?\.(?:css|js))"', ENTRY)
}
PRIVATE = {'/assets/data/imported-runs.js', '/assets/data/experts.js'}


def review_page(role):
    page = ENTRY.replace('<html ', f'<html data-service="{role}" ', 1)
    if role == 'expert':
        page = re.sub(r'<script\b[^>]*src="\.([^"]+)"[^>]*></script>',
                      lambda match: '' if match[1] in PRIVATE else match[0], page)
    return page


def serve_asset(handler, route):
    path = ASSETS[route]
    body = path.read_bytes()
    handler.send_response(200)
    handler.send_header('Content-Type', TYPES[path.suffix] + '; charset=utf-8')
    handler.send_header('Content-Length', str(len(body)))
    handler.send_header('Cache-Control', 'no-store')
    handler.end_headers()
    handler.wfile.write(body)
