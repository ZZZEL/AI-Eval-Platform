"""Run with python3 tests/review_server_test.py. No external dependencies."""
from pathlib import Path
import json
import sqlite3
from contextlib import closing
import sys
import tempfile
import threading
import unittest
from urllib.request import Request, urlopen
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from review_server import make_server


class ReviewDemo(unittest.TestCase):
    def test_assignment_lifecycle(self):
        with tempfile.TemporaryDirectory() as directory:
            server = make_server(('127.0.0.1', 0), Path(directory) / 'demo.db', 'test')
            threading.Thread(target=server.serve_forever, daemon=True).start()
            self.addCleanup(server.server_close)
            self.addCleanup(server.shutdown)

            def send(action, payload, admin=False, status=200):
                headers = {'Content-Type': 'application/json'}
                if admin:
                    headers['Authorization'] = server.auth.decode()
                request = Request('http://127.0.0.1:%d/api/%s' % (server.server_port, action),
                                  json.dumps(payload).encode(), headers)
                try:
                    result = urlopen(request, timeout=5)
                except HTTPError as error:
                    result = error
                with result:
                    self.assertEqual(result.status, status)
                    return json.load(result)

            task = {'taskKey': 'q1', 'benchmarkId': 'bench', 'prompt': '题干', 'finalAnswer': '回答', 'humanRubric': {'dimensions': [{'type': 'number', 'id': 'overall'}]}}
            record = {'runId': 'r1', 'keys': ['q1'], 'name': 'A', 'version': 0, 'reviews': {}}
            items = [dict(record, id=c*20, name=c, profileId='EX-00'+str(i)) for i, c in enumerate('AB', 1)]
            payload = {'run': {'id': 'r1', 'tasks': [task, dict(task, taskKey='q2')]}, 'items': items}
            match = dict(format='yaml', model='研究模型', models=[['one', '研究模型', 'svc']],
                         harness='h1', harnesses=[['h1', 'Research']])
            send('agent-match', match, status=401)
            self.assertEqual(send('agent-match', match, True), dict(kind='config', model='one', harness='h1'))
            self.assertEqual(send('agent-match', {'format': 'zip'}, True)['kind'], 'resource')
            self.assertEqual(send('agent-match', {'format': 'knowledge'}, True)['kind'], 'resource')
            send('agent-match', dict(match, model='missing'), True, 400)
            send('agent-match', dict(match, models=[['one', '研究模型'], ['two', '研究模型']]), True, 400)
            send('list', {}, status=401)
            send('roster', {}, status=401)
            send('profile', {}, status=401)
            roster = send('roster', {}, True)
            old = roster[0]
            self.assertNotIn('active', old)
            paused = send('profile', {'profile': dict(old, enabled=False)}, True)[0]
            send('create', payload, True, 400)
            send('profile', {'profile': old}, True, 400)
            updated = send('profile', {'profile': dict(paused, enabled=True, name='A')}, True)[0]
            send('create', payload, True)
            send('create', payload, True, 400)
            extra = dict(items[0], id='C'*20, keys=['q2'])
            for keys in ([], ['q2', 'q2'], ['q3']):
                send('create', dict(payload, items=[dict(extra, keys=keys)]), True, 400)
            send('create', dict(payload, items=[extra]), True)
            login = {'code': old['loginCode']}
            access = dict(login, id=items[0]['id'])
            self.assertEqual(len(send('login', login)['jobs']), 2)
            inbox = send('login', login)
            check_inbox = dict(login, known=[inbox['name'], [[job['id'], job['version']] for job in inbox['jobs']]])
            self.assertEqual(send('login', check_inbox), {'unchanged': True})
            assigned = send('login', {'code': roster[1]['loginCode']})['jobs']
            self.assertEqual(len(assigned), 1)
            self.assertEqual(assigned[0]['questions'], [
                dict(key='q1', taskId='q1', input='题干', bench='bench', done=False, updatedAt=None)])
            self.assertEqual(send('open', access)['run']['tasks'], [task])
            send('open', dict(login, id=items[1]['id']), status=400)
            send('submit', dict(access, version=0, key='q1'), status=400)
            submit = dict(access, version=0, key='q1', review={'ratings': {'overall': {'value': 92}}})
            blocked = send('profile', {'profile': dict(updated, enabled=False)}, True)[0]
            self.assertNotIn('禁用', send('login', login, status=400)['error'])
            send('open', access, status=400)
            send('submit', submit, status=400)
            other_run = {'id': 'r2', 'tasks': [task]}
            send('create', {'run': other_run, 'items': [dict(items[0], runId='r2', id='D'*20)]}, True, 400)
            paused = send('profile', {'profile': dict(blocked, enabled=True)}, True)[0]
            self.assertEqual(len(send('login', login)['jobs']), 2)
            send('submit', dict(submit, key='q2'), status=400)
            send('submit', dict(submit, review={'ratings': {'overall': {'value': -1}}}), status=400)
            score = send('submit', submit)['reviews']['q1']
            self.assertIn('jobs', send('login', check_inbox))
            self.assertEqual(score['reviewer'], 'A')
            self.assertNotIn('comment', score)
            self.assertEqual(score['ratings'], {'overall': {'value': 92}})
            send('submit', submit, status=400)
            send('submit', dict(submit, version=1), status=400)
            other = {'id': items[1]['id'], 'code': roster[1]['loginCode']}
            self.assertEqual(send('open', other)['assignment']['reviews'], {})
            summaries = {q['key']: q for job in send('login', login)['jobs'] for q in job['questions']}
            self.assertTrue(summaries['q1']['done'])
            self.assertIsNotNone(summaries['q1']['updatedAt'])
            self.assertFalse(summaries['q2']['done'])
            send('toggle', {'id': items[0]['id'], 'disabled': True}, True)
            self.assertEqual(len(send('login', login)['jobs']), 1)
            send('open', access, status=400)
            send('submit', dict(submit, version=2), status=400)
            new = send('profile', {'profile': paused, 'reset': True}, True)[0]
            self.assertNotIn('禁用', send('login', login, status=400)['error'])
            self.assertEqual(send('login', {'code': new['loginCode']})['jobs'][0]['id'], extra['id'])
            self.assertEqual(len(send('list', {}, True)), 3)
            remove = {'id': old['id'], 'version': new['version']}
            send('removeProfile', remove, status=401)
            send('removeProfile', dict(remove, version=0), True, 400)
            result = send('removeProfile', remove, True)
            self.assertNotIn(old['id'], [p['id'] for p in result['roster']])
            self.assertTrue(all(d['disabled'] for d in result['items'] if d['profileId'] == old['id']))
            self.assertEqual(next(d for d in result['items'] if d['id'] == access['id'])['reviews']['q1']['ratings'], {'overall': {'value': 92}})
            send('login', {'code': new['loginCode']}, status=400)
            send('toggle', {'id': extra['id'], 'disabled': False}, True, 400)
            send('profile', {'profile': new}, True, 400)
            send('open', other)
            with closing(sqlite3.connect(server.database)) as db, db:
                pk = access['id']
                item = json.loads(db.execute('SELECT item FROM assignments WHERE code=?', (pk,)).fetchone()[0])
                item['reviews']['q1']['comment'] = '旧值'
                item['reviews']['q1']['ratings']['overall']['note'] = '旧值'
                db.execute('UPDATE assignments SET item=? WHERE code=?', (json.dumps(item), pk))
            with make_server(('127.0.0.1', 0), server.database, 'test'):
                restored = next(d for d in send('list', {}, True) if d['id'] == pk)
                self.assertEqual(restored['reviews']['q1'], score)
                self.assertEqual(restored['version'], item['version'])
                self.assertNotIn(old['id'], [p['id'] for p in send('roster', {}, True)])
            self.assertEqual(updated['createdAt'], old['createdAt'])
            self.assertEqual(len({p['createdAt'] for p in roster}), len(roster))
            profile = dict(id='EX-NEW', name='新增', org='', version=0, createdAt='fake')
            fresh = send('profile', {'profile': profile}, True)[0]
            self.assertRegex(fresh['createdAt'], r'^\d{4}-\d{2}-\d{2}T')
            edited = send('profile', {'profile': dict(fresh, createdAt='fake'), 'reset': True}, True)[0]
            self.assertEqual(edited['createdAt'], fresh['createdAt'])
            send('clear', {}, True, 404)
            self.assertEqual(len(send('list', {}, True)), 3)

            # A later dispatch leaves the original assignment and its submitted scores intact.
            source = dict(items[1], id='F'*20, keys=['q1', 'q2'], runId='r3')
            other = dict(other, id=source['id'])
            payload = dict(payload, run=dict(payload['run'], id='r3'))
            send('create', dict(payload, items=[source]), True)
            legacy = {'comment': '旧值', 'ratings': {'overall': {'value': 92, 'note': '旧值'}}}
            response = send('submit', dict(submit, review=legacy, **other))
            self.assertNotIn('comment', response['reviews']['q1'])
            original = send('open', other)
            self.assertEqual(original['run']['tasks'], payload['run']['tasks'])
            self.assertEqual(original['assignment']['reviews']['q1']['ratings'], {'overall': {'value': 92}})
            extra = dict(source, id='E'*20, profileId=roster[2]['id'], keys=['q2'])
            send('create', dict(payload, items=[extra]), True)
            self.assertEqual(send('open', other), original)
            target = dict(code=roster[2]['loginCode'], id=extra['id'])
            self.assertEqual(send('open', target)['run']['tasks'], [dict(task, taskKey='q2')])
            send('submit', dict(submit, **other, key='q2', version=1))
            send('submit', dict(submit, **target, key='q2'))

            remove = {'runId': 'r3', 'versions': [[extra['id'], 1], [source['id'], 2]]}
            send('removeRun', remove, status=401)
            send('removeRun', dict(remove, versions=[]), True, 400)
            self.assertEqual(len(send('list', {}, True)), 5)
            remaining = send('removeRun', remove, True)
            self.assertEqual(len(remaining), 3)
            self.assertTrue(all(job['runId'] != 'r3' for job in remaining))
            send('open', target, status=400)
            self.assertEqual(send('list', {}, True), remaining)

            # Atomic submission spans multiple questions per assignment and multiple tasks.
            a = dict(source, id='X'*20, runId='r4')
            b = dict(source, id='Y'*20, runId='r5')
            for job in [a, b]:
                send('create', dict(payload, run=dict(payload['run'], id=job['runId']), items=[job]), True)
            entries = [dict(id=job['id'], version=0, key=k, review=submit['review'])
                       for job, k in [(a, 'q1'), (a, 'q2'), (b, 'q1')]]
            batch = dict(code=other['code'], entries=entries)
            send('submitMany', dict(batch, code=target['code']), status=400)
            for invalid in [dict(entries[-1], version=1), dict(entries[-1], review={}), entries[0]]:
                send('submitMany', dict(batch, entries=entries[:2] + [invalid]), status=400)
                self.assertEqual(send('open', dict(other, id=a['id']))['assignment']['reviews'], {})
            result = send('submitMany', batch)
            self.assertEqual([row['done'] for row in result], [2, 1])
            self.assertEqual([row['version'] for row in result], [2, 1])
            send('submitMany', dict(batch, entries=[dict(entries[0], version=2)]), status=400)
            send('submit', dict(submit, code=other['code'], id=a['id'], version=2), status=400)


if __name__ == '__main__':
    unittest.main()
