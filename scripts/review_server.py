"""Optional single-admin demo service. Only the assigned evidence is shared."""
import argparse
import base64
import json
import os
import re
import secrets
import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from frontend import ASSETS, PRIVATE, ROOT, review_page, serve_asset

ADMIN_ACTIONS = {'agent-match', 'roster', 'profile', 'removeProfile', 'removeRun', 'list', 'create', 'toggle'}


def check(condition, message='请求内容无效'):
    if not condition:
        raise ValueError(message)


def match_agent(data):
    """Resolve local resource references without accepting files, prompts or credentials."""
    def resolve(key, rows, title):
        check(isinstance(key, str) and len(key) <= 200)
        if not key:
            return ''
        check(isinstance(rows, list) and all(
            isinstance(row, list) and 2 <= len(row) <= 3 and all(isinstance(v, str) for v in row)
            for row in rows))
        if any(row[0] == key for row in rows):
            return key
        matches = [row[0] for row in rows if key in row[1:]]
        check(len(matches) == 1, title + '无法唯一匹配，请检查文件中的资源 ID 或名称')
        return matches[0]

    check(isinstance(data, dict) and data.get('format') in ('zip', 'knowledge', 'json', 'yaml', 'prompt'))
    return dict(kind='resource' if data['format'] in ('zip', 'knowledge') else 'config',
                model=resolve(data.get('model', ''), data.get('models'), '模型'),
                harness=resolve(data.get('harness', ''), data.get('harnesses'), '运行框架'))


def validate_rating(dim, value):
    kind = dim['type']
    if kind == 'number':
        return type(value) is int and dim.get('min', 1) <= value <= 100
    if kind in ('scale', 'scalar'):
        step = dim.get('step', 1)
        return type(value) is int and step <= value <= dim.get('max', 5) and value % step == 0
    if kind == 'binary':
        return type(value) is int and value in (0, 1)
    options = [o['value'] if isinstance(o, dict) else o for o in dim['options']]
    return any(type(value) is type(v) and value == v for v in options)


def submit(item, run, data):
    check(data['version'] == item['version'], '评审记录已变更，请重新登录后再提交')
    key = data['key']
    check(key in item['keys'], '无效的评审范围')
    check(key not in item['reviews'], '该题已提交，不能修改')
    task = next(t for t in run['tasks'] if t['taskKey'] == key)
    stamp = {'updatedAt': datetime.now(timezone.utc).isoformat(), 'reviewer': item['name']}
    incoming = data.get('review')
    check(isinstance(incoming, dict))
    review = dict(stamp, purpose='batch', batchId='HUMAN-' + item['runId'],
                  source={'runId': item['runId'], 'taskKey': key})
    rubric = task.get('humanRubric')
    if rubric:
        review['criteriaVersion'] = rubric.get('version')
        review['ratings'] = {}
        for dim in rubric['dimensions']:
            value = incoming['ratings'][dim['id']]['value']
            check(validate_rating(dim, value), '请按量表填写有效评分')
            review['ratings'][dim['id']] = {'value': value}
    else:
        check(incoming['decision'] in ('acceptable', 'revise', 'reject'))
        review.update(decision=incoming['decision'], criteriaVersion='human-batch-v1')
    item['reviews'][key] = review
    item['updatedAt'] = stamp['updatedAt']
    item['version'] += 1


def new_code(db):
    used = {json.loads(row[0]).get('loginCode') for row in db.execute('SELECT profile FROM experts')}
    while True:
        code = secrets.token_hex(6).upper()
        if code not in used and not db.execute('SELECT 1 FROM assignments WHERE code=?', (code,)).fetchone():
            return code


def save_profile(db, profile, reset=False):
    key = profile['id']
    check(re.fullmatch('EX-[A-Z0-9]{3,12}', key))
    result = {'id': key}
    for field, limit in [('name', 32), ('org', 64)]:
        value = profile[field].strip()
        check(len(value) <= limit and (field != 'name' or value), '请检查专家档案字段')
        result[field] = value
    row = db.execute('SELECT profile FROM experts WHERE id=?', (key,)).fetchone()
    old = json.loads(row[0]) if row else {}
    check(not old.get('removed'), '专家账号已删除')
    result['enabled'] = profile.get('enabled', old.get('enabled', True))
    check(isinstance(result['enabled'], bool))
    check(profile['version'] == old.get('version', 0), '档案已变更，请重新打开后再试')
    result['createdAt'] = old.get('createdAt') if row else datetime.now(timezone.utc).isoformat()
    result['version'] = profile['version'] + 1
    result['loginCode'] = new_code(db) if reset or not row else old['loginCode']
    db.execute('INSERT INTO experts VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET profile=excluded.profile',
               (key, json.dumps(result)))


def overlaps(item, other):
    taken = other['reviews'] if other.get('disabled') else other['keys']
    return (item['runId'] == other['runId'] and item['profileId'] == other.get('profileId')
            and set(item['keys']).intersection(taken))


def inbox_job(db, pk, item):
    # Expose only assigned question summaries. Full evidence stays in open.
    run = json.loads(db.execute('SELECT evidence FROM assignments WHERE code=?', (pk,)).fetchone()[0])
    tasks = {t['taskKey']: t for t in run['tasks']}
    questions = []
    for key in item['keys']:
        task = tasks.get(key, {})
        review = item['reviews'].get(key)
        bench = (task.get('benchmarkId') or task.get('benchmark') or task.get('bench')
                 or (task.get('humanRubric') or {}).get('id') or run.get('bench'))
        prompt = next((task[f] for f in ('prompt', 'businessTask', 'question', 'instruction', 'input')
                       if task.get(f) not in (None, '', [], {})), '—')
        text = prompt if isinstance(prompt, str) else json.dumps(prompt, ensure_ascii=False)
        questions.append(dict(key=key, taskId=task.get('taskId', key), bench=bench, input=text[:320],
                              done=review is not None, updatedAt=(review or {}).get('updatedAt')))
    return dict(id=item['id'], version=item['version'], profileId=item.get('profileId'), title=item.get('title') or item['runId'], createdAt=item.get('createdAt'),
                updatedAt=item.get('updatedAt') or max((q['updatedAt'] for q in questions if q['updatedAt']), default=None),
                total=len(questions), done=len(item['reviews']), questions=questions)


def dispatch(db, action, data):
    db.execute('BEGIN' if action in ('list', 'roster', 'login', 'open') else 'BEGIN IMMEDIATE')
    if action == 'profile':
        save_profile(db, data['profile'], data.get('reset') is True)
    people = [p for (raw,) in db.execute('SELECT profile FROM experts ORDER BY rowid DESC')
              if not (p := json.loads(raw)).get('removed')]
    if action in ('profile', 'roster'):
        return people
    # The legacy primary key is retained for existing databases. New rows use assignment IDs.
    rows = {k: json.loads(v) for k, v in db.execute('SELECT code,item FROM assignments ORDER BY rowid DESC')}
    if action == 'list':
        return list(rows.values())
    if action == 'removeRun':
        run_id = data['runId']
        check(isinstance(run_id, str) and run_id)
        selected = {pk: item for pk, item in rows.items() if item['runId'] == run_id}
        versions = sorted([d['id'], d.get('version', 0)] for d in selected.values())
        check(versions == data['versions'], '分发或评分已更新，请重新确认删除')
        db.executemany('DELETE FROM assignments WHERE code=?', [(pk,) for pk in selected])
        return [item for pk, item in rows.items() if pk not in selected]
    if action == 'removeProfile':
        person = next((p for p in people if p['id'] == data['id']), None)
        check(person and person['version'] == data['version'], '账号已变更，请刷新后重试')
        # Keep a tombstone so a demo seed cannot recreate an account on restart.
        db.execute('UPDATE experts SET profile=? WHERE id=?', (json.dumps({'removed': True}), person['id']))
        for pk, item in rows.items():
            if item.get('profileId') == person['id']:
                item.update(removed=True, disabled=True, version=item['version'] + 1)
                db.execute('UPDATE assignments SET item=? WHERE code=?', (json.dumps(item), pk))
        people.remove(person)
        return {'roster': people, 'items': list(rows.values())}
    if action == 'create':
        run = data['run']
        tasks = {t['taskKey']: t for t in run['tasks']}
        check(tasks and len(tasks) == len(run['tasks']) and data['items'])
        previous = list(rows.values())
        created = []
        for raw in data['items']:
            person = next((p for p in people if p['id'] == raw['profileId']), None)
            check(person and person.get('enabled', True), '专家不可分发，请重新选择')
            key, keys = raw['id'], raw['keys']
            check(re.fullmatch('[A-Z0-9]{20}', key) and raw['runId'] == run['id'])
            check(isinstance(keys, list) and keys and len(keys) == len(set(keys)) and set(keys) <= tasks.keys())
            item = dict(id=key, keys=keys, profileId=person['id'], name=person['name'], runId=run['id'],
                        title=run.get('name', run['id']), createdAt=raw.get('createdAt') or datetime.now(timezone.utc).isoformat(),
                        version=0, reviews={})
            check(not any(d['id'] == key or overlaps(item, d) for d in rows.values()), '该专家已收到部分所选题目')
            evidence = dict(run, tasks=[tasks[k] for k in keys])
            db.execute('INSERT INTO assignments VALUES (?, ?, ?)', (key, json.dumps(item), json.dumps(evidence, ensure_ascii=False)))
            rows[key] = item
            created.append(item)
        return created + previous
    if action != 'toggle':
        code = data['code']
        check(isinstance(code, str) and code, '请输入个人登录码')
        person = next((p for p in people if p['loginCode'] == code), None)
        check(not person or person.get('enabled', True), '登录码无效，请联系管理员')
        rows = {k: d for k, d in rows.items() if not d.get('disabled') and
                (d.get('profileId') == person['id'] if person else not d.get('profileId') and k == code)}
        check(person or rows, '登录码无效，请联系管理员')
        if action == 'login':
            name = person['name'] if person else next(iter(rows.values()))['name']
            # Skip loading full task evidence for unchanged inboxes.
            revision = [name, [[d['id'], d.get('version', 0)] for d in rows.values()]]
            if data.get('known') == revision:
                return {'unchanged': True}
            return {'name': name, 'jobs': [inbox_job(db, pk, d) for pk, d in rows.items()]}
        if action == 'submitMany':
            entries = data['entries']
            check(isinstance(entries, list) and entries, '请选择待提交的题目')
            available = {d['id']: (pk, d) for pk, d in rows.items()}
            evidence = {}
            # All rows refer to the same starting snapshot, even within one assignment.
            for entry in entries:
                check(entry['id'] in available, '分发已变更，请刷新题目列表')
                pk, item = available[entry['id']]
                check(entry['version'] == item['version'], '评审记录已变更，请刷新题目列表')
                if pk not in evidence:
                    raw = db.execute('SELECT evidence FROM assignments WHERE code=?', (pk,)).fetchone()
                    evidence[pk] = json.loads(raw[0])
            for entry in entries:
                pk, item = available[entry['id']]
                submit(item, evidence[pk], dict(entry, version=item['version']))
            db.executemany('UPDATE assignments SET item=? WHERE code=?',
                           [(json.dumps(rows[pk]), pk) for pk in evidence])
            return [inbox_job(db, pk, rows[pk]) for pk in evidence]
    pk = next((k for k, d in rows.items() if d['id'] == data['id']), None)
    check(pk, '此任务已停用或不在你的评审范围内')
    item = rows[pk]
    if action == 'toggle':
        check(not item.get('removed'), '分发记录不可用，请刷新后重试')
        check(type(data['disabled']) is bool)
        if not data['disabled'] and item.get('profileId'):
            check(not any(overlaps(item, d) for k, d in rows.items() if k != pk), '该专家已有相同题目的任务')
        item['disabled'] = data['disabled']
        item['version'] += 1
    else:
        run = json.loads(db.execute('SELECT evidence FROM assignments WHERE code=?', (pk,)).fetchone()[0])
        if action == 'open':
            return {'assignment': item, 'run': run}
        check(action == 'submit')
        submit(item, run, data)
    db.execute('UPDATE assignments SET item=? WHERE code=?', (json.dumps(item), pk))
    return item if action == 'submit' else list(rows.values())


class Handler(BaseHTTPRequestHandler):
    def respond(self, value, status=200, html=False):
        body = (value if html else json.dumps(value, ensure_ascii=False)).encode()
        self.send_response(status)
        if status == 401:
            self.send_header('WWW-Authenticate', 'Basic realm="Review admin", charset="UTF-8"')
        self.send_header('Content-Type', ('text/html' if html else 'application/json') + '; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def admin(self):
        if secrets.compare_digest(self.headers.get('Authorization', '').encode(), self.server.auth):
            return True
        self.respond({'error': '请使用管理员账号登录'}, 401)
        return False

    def do_GET(self):
        route = urlsplit(self.path).path
        if route in ASSETS:
            if route not in PRIVATE or self.admin():
                serve_asset(self, route)
        elif route == '/expert':
            self.respond(self.server.expert, html=True)
        elif route in ('/', '/index.html'):
            if self.admin():
                self.respond(self.server.admin_page, html=True)
        else:
            self.respond({}, 404)

    def do_POST(self):
        action = self.path.removeprefix('/api/')
        if action not in ADMIN_ACTIONS | {'login', 'open', 'submit', 'submitMany'}:
            return self.respond({}, 404)
        if action in ADMIN_ACTIONS and not self.admin():
            return
        try:
            size = int(self.headers.get('Content-Length', 0))
            check(self.headers.get_content_type() == 'application/json' and 0 < size <= 32 * 1024**2)
            data = json.loads(self.rfile.read(size))
            if action == 'agent-match':
                return self.respond(match_agent(data))
            with closing(sqlite3.connect(self.server.database)) as db, db:
                result = dispatch(db, action, data)
            self.respond(result)
        except sqlite3.IntegrityError:
            self.respond({'error': '分发记录重复，请重新预览'}, 409)
        except (KeyError, TypeError, AttributeError, IndexError, ValueError) as exc:
            message = str(exc) if type(exc) is ValueError else '请求内容无效'
            self.respond({'error': message}, 400)


def make_server(address, database, password):
    roster = (ROOT / 'assets/data/experts.js').read_text(encoding='utf8')
    seed = json.loads(roster.strip().removeprefix('const WB_ROSTER_SEED = ').removesuffix(';'))
    with closing(sqlite3.connect(database)) as db, db:
        db.execute('CREATE TABLE IF NOT EXISTS experts(id TEXT PRIMARY KEY, profile TEXT NOT NULL)')
        db.executemany('INSERT OR IGNORE INTO experts VALUES (?, ?)', [(p['id'], json.dumps(p)) for p in reversed(seed)])
        db.execute('CREATE TABLE IF NOT EXISTS assignments(code TEXT PRIMARY KEY, item TEXT, evidence TEXT)')
        # Upgrade saved assignments without changing scores, versions or evidence.
        for pk, raw in db.execute('SELECT code, item FROM assignments').fetchall():
            item = json.loads(raw)
            changed = False
            for review in item.get('reviews', {}).values():
                for field in ('comment', 'note', 'history', 'suggestion'):
                    if field in review:
                        del review[field]
                        changed = True
                for rating in review.get('ratings', {}).values():
                    if 'note' in rating:
                        del rating['note']
                        changed = True
            if changed:
                db.execute('UPDATE assignments SET item=? WHERE code=?', (json.dumps(item), pk))
        created = {p['id']: p['createdAt'] for p in seed}
        for key, value in db.execute('SELECT id, profile FROM experts').fetchall():
            profile = json.loads(value)
            if profile.get('removed'):
                continue
            if not profile.get('createdAt') or not profile.get('loginCode') or 'field' in profile or 'active' in profile:
                profile['createdAt'] = profile.get('createdAt') or created.get(key) or datetime.now(timezone.utc).isoformat()
                profile.pop('active', None)
                profile.setdefault('enabled', True)
                profile.pop('field', None)
                profile['loginCode'] = profile.get('loginCode') or new_code(db)
                db.execute('UPDATE experts SET profile=? WHERE id=?', (json.dumps(profile), key))
    server = ThreadingHTTPServer(address, Handler)
    server.database = database
    server.auth = b'Basic ' + base64.b64encode(('admin:' + password).encode())
    server.admin_page = review_page('admin')
    server.expert = review_page('expert')
    return server


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--bind', default='127.0.0.1')
    parser.add_argument('--port', type=int, default=8785)
    parser.add_argument('--database', type=Path, default=Path.home() / '.agent-eval-platform.sqlite3')
    args = parser.parse_args()
    password = os.getenv('REVIEW_ADMIN_PASSWORD')
    if not password:
        password = secrets.token_urlsafe(12)
        print('本次管理员临时密码', password, flush=True)
    with make_server((args.bind, args.port), args.database, password) as app:
        print(f'管理端 http://{args.bind}:{args.port}/  用户名 admin\n专家端 /expert', flush=True)
        app.serve_forever()
