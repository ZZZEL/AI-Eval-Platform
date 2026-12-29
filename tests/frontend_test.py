"""Regression checks for the static entry point and collaboration server."""
from html.parser import HTMLParser
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from frontend import ASSETS, ENTRY, ROOT
from review_server import make_server


class PageAssets(HTMLParser):
    def __init__(self, page):
        super().__init__()
        self.paths = []
        self.feed(page)
        self.close()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'style' or any(k.startswith('on') or k == 'style' for k in attrs):
            raise AssertionError('Keep the page shell free of inline styles and handlers')
        if tag == 'script':
            if 'defer' not in attrs or 'async' in attrs:
                raise AssertionError('Scripts must run in document order')
            self.paths.append(attrs['src'])
        if tag == 'link' and attrs.get('rel') == 'stylesheet':
            self.paths.append(attrs['href'])


class FrontendTests(unittest.TestCase):
    def test_entry_links_every_local_resource_once(self):
        paths = PageAssets(ENTRY).paths
        self.assertEqual(paths[-1], './assets/js/app.js')
        files = [f'./{file.relative_to(ROOT).as_posix()}' for file in (ROOT / 'assets').rglob('*')
                 if file.suffix in {'.css', '.js'}]
        self.assertCountEqual(paths, files)
        self.assertCountEqual(paths, ['.' + route for route in ASSETS])

    def test_review_routes(self):
        with tempfile.TemporaryDirectory() as folder:
            with make_server(('127.0.0.1', 0), Path(folder) / 'demo.db', 'demo') as server:
                threading.Thread(target=server.serve_forever, daemon=True).start()
                try:
                    def get(route, admin=False):
                        headers = {'Authorization': server.auth.decode()} if admin else {}
                        with urlopen(Request(f'http://127.0.0.1:{server.server_port}{route}',
                                             headers=headers), timeout=5) as response:
                            return response.headers.get_content_type(), response.read()

                    admin = get('/', True)[1].decode()
                    expert = get('/expert')[1].decode()
                    self.assertIn('data-service="admin"', admin)
                    self.assertIn('data-service="expert"', expert)
                    self.assertEqual(get('/assets/css/base.css')[0], 'text/css')
                    self.assertEqual(get('/assets/js/app.js')[0], 'text/javascript')
                    for path in ['/assets/data/imported-runs.js', '/assets/data/experts.js']:
                        self.assertIn('.' + path, PageAssets(admin).paths)
                        self.assertNotIn('.' + path, PageAssets(expert).paths)
                        with self.assertRaises(HTTPError) as error:
                            get(path)
                        self.assertEqual(error.exception.code, 401)
                        self.assertEqual(get(path, True)[1], ASSETS[path].read_bytes())
                finally:
                    server.shutdown()
