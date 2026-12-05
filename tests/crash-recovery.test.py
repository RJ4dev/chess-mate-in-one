"""Linux process integration. Uses a new 0700 directory and loopback port per test."""
import fcntl
import hashlib
import http.client
import importlib.util
import json
import os
from pathlib import Path
import select
import signal
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
SERVER = ROOT / 'backend/server.mjs'
HTTP = urllib.request.build_opener(urllib.request.ProxyHandler({}))
spec = importlib.util.spec_from_file_location('updater', ROOT / 'ops/upgrade-beginner.py')
updater = importlib.util.module_from_spec(spec)
spec.loader.exec_module(updater)

# Stop the real app at a known write boundary. Only test children load this hook.
PRELOAD = """
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
function checkpoint() {
  fs.writeSync(1, 'CHECKPOINT\\n');
  process.kill(process.pid, 'SIGSTOP');
}
const rename = fs.promises.rename;
fs.promises.rename = async function(src, dest) {
  if (dest === process.env.PAUSE_RENAME) checkpoint();
  return rename(src, dest);
};
syncBuiltinESMExports();
const exec = DatabaseSync.prototype.exec;
DatabaseSync.prototype.exec = function(sql) {
  if (sql === 'COMMIT' && process.env.PAUSE_COMMIT) checkpoint();
  return exec.call(this, sql);
};
"""


class Recovery(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.data = self.root / 'players.json'
        self.db = self.root / 'learning.sqlite'
        self.hook = self.root / 'checkpoint.mjs'
        self.hook.write_text(PRELOAD)

    def launch(self, *, data=None, db=None, code=SERVER, **hooks):
        args = ['node', *(['--import', str(self.hook)] if hooks else []), str(code)]
        env = dict(os.environ, DATA_FILE=str(data or self.data), LEARNING_FILE=str(db or self.db),
                   HOST='127.0.0.1', PORT='0', ALLOWED_ORIGIN='https://test.invalid', **hooks)
        child = subprocess.Popen(args, env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        def reap():
            if child.poll() is None:
                child.kill()
            child.communicate(timeout=10)
        self.addCleanup(reap)
        return child

    def line(self, child):
        self.assertTrue(select.select([child.stdout], [], [], 10)[0], 'child timed out')
        return child.stdout.readline().decode().strip()

    def ready(self, child):
        line = self.line(child)
        self.assertRegex(line, r'^Leaderboard listening on 127\.0\.0\.1:[1-9][0-9]*$')
        return 'http://' + line.split()[-1]

    def refused(self, child):
        _, err = child.communicate(timeout=10)
        self.assertEqual(child.returncode, 1)
        self.assertRegex(err.decode(), '(?i)lock|EEXIST|ELOOP')

    def stop(self, child, sig=signal.SIGTERM):
        child.send_signal(sig)
        self.assertEqual(child.wait(timeout=10), -sig if sig == signal.SIGKILL else 0)

    def request(self, base, path, body=None, token=None):
        headers = {'Content-Type': 'application/json'}
        if token:
            headers['Authorization'] = 'Bearer ' + token
        request = urllib.request.Request(base + path, headers=headers,
                                         data=None if body is None else json.dumps(body).encode())
        with HTTP.open(request, timeout=8) as response:
            return json.load(response)

    def test_competing_processes_and_stable_inodes(self):
        children = [self.launch() for _ in range(4)]
        winners = [child for child in children if self.line(child)]
        self.assertEqual(len(winners), 1)
        holder = winners[0]
        for child in children:
            if child != holder:
                self.refused(child)
        self.refused(self.launch(data=self.root/'other.json'))
        self.refused(self.launch(db=self.root/'other.sqlite'))
        anchors = [Path(str(file) + '.flock') for file in (self.data, self.db)]
        inodes = [p.stat().st_ino for p in anchors]
        for file in (self.data, self.db):
            with self.assertRaises(BlockingIOError):
                updater.clear_candidate_marker(file)
        # Even accidental replacement of the anchor alone cannot admit a writer
        # on the new inode while the original marker is still present.
        displaced = self.root / 'displaced'
        anchors[0].rename(displaced)
        self.refused(self.launch())
        self.assertNotEqual(anchors[0].stat().st_ino, inodes[0])
        displaced.replace(anchors[0])
        self.stop(holder, signal.SIGKILL)
        restarted = self.launch()
        self.ready(restarted)
        self.stop(restarted)
        for file, anchor, inode in zip((self.data, self.db), anchors, inodes):
            self.assertFalse(os.path.lexists(str(file) + '.lock'))
            self.assertEqual(anchor.stat().st_ino, inode)
            with anchor.open() as fd:
                fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)

    def test_foreign_markers_fail_closed(self):
        for file in (self.data, self.db):
            marker = Path(str(file) + '.lock')
            for payload in (b'', b'999999999\n', b'broken\x00'):
                marker.write_bytes(payload)
                inode = marker.stat().st_ino
                self.refused(self.launch())
                with self.assertRaisesRegex(ValueError, 'lock remains'):
                    updater.clear_candidate_marker(file)
                self.assertEqual((inode, payload), (marker.stat().st_ino, marker.read_bytes()))
                marker.unlink()
            marker.symlink_to(self.root/'does-not-exist')
            self.refused(self.launch())
            self.assertTrue(marker.is_symlink())
            marker.unlink()
        anchor = Path(str(self.db) + '.flock')
        anchor.write_bytes(b'unknown')
        self.refused(self.launch())
        self.assertEqual(anchor.read_bytes(), b'unknown')

    def test_interrupted_initial_publication(self):
        for file in (self.data, self.db):
            child = self.launch(PAUSE_RENAME=str(file))
            self.assertEqual(self.line(child), 'CHECKPOINT')
            self.stop(child, signal.SIGKILL)
        child = self.launch()
        self.assertEqual(self.request(self.ready(child), '/leaderboard'), {'players': []})
        self.stop(child)

    def test_interrupted_app_writes_and_legacy_roundtrip(self):
        ref = '7b3373f30446459a2b41b84643fc6a086ab3f50b'
        legacy = self.root / 'old/backend/server.mjs'
        legacy.parent.mkdir(parents=True)
        source = subprocess.check_output(['git', 'show', ref + ':backend/server.mjs'], cwd=ROOT)
        self.assertEqual(hashlib.sha256(source).hexdigest(),
                         '1c8ec8d7fdc29ce39c63cc50fa521f8ada51629143f68d653cef070a23d5d3fe')
        legacy.write_bytes(source)
        child = self.launch(code=legacy)
        base = self.ready(child)
        account = self.request(base, '/players', {'name': 'Fixture', 'pin': '310854'})
        token = account['token']
        self.request(base, '/results', {'roundId': 'committed', 'score': 17}, token)
        event = dict(eventId='committed', contentVersion=1, lessonId='check', exerciseId='check-rook-w',
                     skillId='give-check', assistance='independent')
        learning = self.request(base, '/learning/events', {'events': [event]}, token)['learning']
        self.refused(self.launch())
        self.stop(child)
        for hook, path, body in [
            ({'PAUSE_RENAME': str(self.data)}, '/results', {'roundId': 'interrupted', 'score': 10}),
            ({'PAUSE_COMMIT': '1'}, '/learning/events',
             {'events': [dict(event, eventId='interrupted', exerciseId='check-bishop-w')]})
        ]:
            child = self.launch(**hook)
            base = self.ready(child)
            self.refused(self.launch(code=legacy))
            # Send the real request without blocking on its deliberately paused reply.
            conn = http.client.HTTPConnection('127.0.0.1', int(base.rsplit(':', 1)[1]), timeout=8)
            try:
                conn.request('POST', path, body=json.dumps(body),
                             headers={'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'})
                self.assertEqual(self.line(child), 'CHECKPOINT')
                self.stop(child, signal.SIGKILL)
            finally:
                conn.close()
        # The updater may safely return to legacy even after a candidate SIGKILL.
        for file in (self.data, self.db):
            updater.clear_candidate_marker(file)
        child = self.launch(code=legacy)
        base = self.ready(child)
        self.assertEqual(self.request(base, '/me', token=token)['player']['stars'], 17)
        self.assertEqual(self.request(base, '/learning', token=token)['learning'], learning)
        self.assertTrue(self.request(base, '/results', {'roundId': 'committed', 'score': 17}, token)['duplicate'])
        self.stop(child)
        with sqlite3.connect(self.db) as db:
            self.assertEqual(db.execute('SELECT id FROM events').fetchall(), [('committed',)])
            self.assertEqual(db.execute('PRAGMA integrity_check').fetchone(), ('ok',))

    def test_hot_journal_recovery(self):
        child = self.launch()
        self.ready(child)
        self.stop(child)
        with sqlite3.connect(self.db) as db:
            db.execute("INSERT INTO events VALUES ('p','committed','before')")
        # Force dirty pages to spill so restart actually has a hot rollback journal.
        code = """
import sqlite3, sys, signal
db = sqlite3.connect(sys.argv[1])
db.execute('PRAGMA synchronous=FULL')
db.execute('PRAGMA cache_size=2')
db.execute("UPDATE events SET digest='partial'")
db.executemany("INSERT INTO events VALUES ('p',?,?)", ((str(i), 'x'*2000) for i in range(500)))
print('DIRTY', flush=True)
signal.pause()
"""
        with subprocess.Popen([sys.executable, '-c', code, str(self.db)], stdout=subprocess.PIPE) as writer:
            try:
                self.assertEqual(self.line(writer), 'DIRTY')
                with Path(str(self.db) + '-journal').open('rb') as journal:
                    self.assertEqual(journal.read(8), bytes.fromhex('d9d505f920a163d7'))
                with self.assertRaisesRegex(ValueError, 'sidecar'):
                    with patch.object(updater, "LEARNING", self.db):
                        updater.backup_state(self.root, b'')
            finally:
                writer.kill()
                writer.wait(timeout=10)
        child = self.launch()
        self.ready(child)
        self.stop(child)
        self.assertFalse(Path(str(self.db) + '-journal').exists())
        with sqlite3.connect(self.db) as db:
            self.assertEqual(db.execute('PRAGMA integrity_check').fetchone(), ('ok',))
            self.assertEqual(db.execute('SELECT id,digest FROM events').fetchall(), [('committed', 'before')])


if __name__ == '__main__':
    unittest.main()
