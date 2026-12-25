"""Regression tests for the pinned 6/5/6 plan, using temporary files only."""
import contextlib
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
import voice_delta as v
import voice_reuse as reuse


class Reuse(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name) / 'voice'
        self.work = v.mkdir(Path(tmp.name) / 'work')
        refs = json.loads((v.HERE/'voice_reference.json').read_text('utf8'))
        self.old, self.new, _ = v.compare(refs['@old']['rows'], refs['@dec25']['rows'])
        self.rules = {r['no']: r for r in reuse.matching_rules(self.old, self.new)}
        for key, rows in self.old.items():
            path = v.audio_path(self.folder, rows[0])
            v.mkdir(path.parent)
            path.write_bytes(key.encode())
        self.files = {p: p.read_bytes() for p in self.folder.glob('*/*.mp3')}

    def path(self, no, side='new'):
        key = self.rules[no][side]
        rows = self.old if side == 'old' else self.new
        return v.audio_path(self.folder, rows[key][0])

    def scan(self, mode='scan', **kw):
        with patch.object(v, 'decoder', return_value='ffmpeg'), \
             patch.object(v, 'decode', return_value=('0z', 1600)), \
             contextlib.redirect_stdout(io.StringIO()):
            return v.inventory(self.old, self.new, self.folder, self.work, mode=mode, **kw)

    def test_plan_and_idempotence(self):
        result, pending, review, levels = self.scan()
        self.assertEqual(result['summary']['reuse'], {'copied':6, 'awaiting_listen':5, 'synthesize':6})
        self.assertEqual(len(levels), 36)
        tasks = {Path(t['file']).stem for items in pending.values() for t in items}
        self.assertEqual(len(tasks), 117)
        waiting = {t['id'] for items in review.values() for t in items}
        self.assertEqual(waiting, {self.rules[n]['new'] for n in (1,2,4,9,10)})
        for n in (3,5,8,15,16,17):
            self.assertIn(self.rules[n]['new'], tasks)
            self.assertFalse(self.path(n).exists())
        for n in (6,7,11,12,13,14):
            self.assertEqual(self.path(n).read_bytes(), self.path(n,'old').read_bytes())
            self.assertFalse(self.path(n).samefile(self.path(n,'old')))
            self.assertIn(self.rules[n]['new'], levels)
        with patch.object(reuse,'publish',side_effect=AssertionError):
            self.assertEqual(self.scan()[0]['summary']['reuse']['exists'],6)
        self.assertTrue(all(p.read_bytes() == data for p,data in self.files.items()))

    def test_no_copy_during_preview_and_env(self):
        for mode in ('preview','env'):
            self.assertEqual(self.scan(mode)[0]['summary']['reuse']['would_copy'],6)
            self.assertEqual(set(self.folder.glob('*/*.mp3')), set(self.files))

    def test_protect_existing_even_empty(self):
        for n in (1,3,6):
            self.path(n).write_bytes(b'new take')
        self.path(7).touch()
        result, _, _, _ = self.scan()
        for n in (1,3,6):
            self.assertEqual(self.path(n).read_bytes(), b'new take')
            self.assertEqual(result['target'][self.rules[n]['new']]['action'], 'ready')
        self.assertEqual(self.path(7).read_bytes(), b'')
        self.assertEqual(result['target'][self.rules[7]['new']]['action'], 'review')

    def test_racing_new_take_wins(self):
        dest = self.path(6)
        link = os.link
        def race(src, path):
            if path == dest:
                path.write_bytes(b'new arrival')
            return link(src, path)
        with patch.object(os, 'link', side_effect=race):
            result = self.scan()[0]
        self.assertEqual(dest.read_bytes(), b'new arrival')
        self.assertEqual(result['reuse'][self.rules[6]['new']]['result'], 'exists')

    def test_missing_or_empty_source_falls_back(self):
        self.path(6,'old').unlink()
        self.path(1,'old').write_bytes(b'')
        result = self.scan()[0]
        for n in (6,1):
            self.assertFalse(self.path(n).exists())
            self.assertEqual(result['target'][self.rules[n]['new']]['action'],'pending')

    def test_wrong_direction_and_tone_do_not_trigger_reuse(self):
        self.assertEqual(list(reuse.matching_rules(self.new, self.old)), [])
        self.new[self.rules[6]['new']][0]['tone'] = '違う指示'
        self.scan()
        self.assertFalse(self.path(6).exists())

    def test_audition_replay_reject_resume_and_reconsider(self):
        with patch.object(reuse,'play') as play, patch('builtins.input', side_effect=['r','y','n','','q']):
            result = self.scan('listen')[0]
        self.assertEqual(play.call_count, 5)
        self.assertEqual(self.path(1).read_bytes(), self.path(1,'old').read_bytes())
        self.assertEqual(result['summary']['pending'],118)
        self.assertEqual(result['summary']['review'],3)
        self.assertFalse(self.path(2).exists())
        self.assertEqual(self.scan()[0]['summary']['review'],3)
        with patch.object(reuse,'play'), patch('builtins.input',side_effect=['y','q']):
            self.scan('listen',reconsider=True)
        self.assertEqual(self.path(2).read_bytes(),self.path(2,'old').read_bytes())

    def test_change_during_playback_cannot_approve(self):
        def change(src, digest):
            src.write_bytes(b'changed')
        with patch.object(reuse,'play',side_effect=change), patch('builtins.input',return_value='y'):
            result = self.scan('listen')[0]
        self.assertEqual(result['summary']['reuse']['error'],5)
        self.assertFalse(self.path(1).exists())
        self.assertEqual(self.scan()[0]['summary']['review'],5)

    def test_failed_playback_never_approves(self):
        with patch.object(reuse.shutil,'which',return_value=None), \
             patch('builtins.input',side_effect=AssertionError):
            result = self.scan('listen')[0]
        self.assertEqual(result['summary']['reuse']['error'],5)
        self.assertFalse(self.path(1).exists())

    def test_changed_source_invalidates_rejection(self):
        with patch.object(reuse,'play'), patch('builtins.input',side_effect=['n','q']):
            self.scan('listen')
        self.path(1,'old').write_bytes(b'new source')
        self.assertEqual(self.scan()[0]['summary']['reuse']['awaiting_listen'],5)

    def test_dangling_link_never_followed(self):
        other = self.work/'other.mp3'
        try:
            self.path(6).symlink_to(other)
        except OSError:
            self.skipTest('symlinks unavailable')
        self.scan()
        self.assertTrue(self.path(6).is_symlink())
        self.assertFalse(other.exists())


if __name__ == '__main__':
    unittest.main()
