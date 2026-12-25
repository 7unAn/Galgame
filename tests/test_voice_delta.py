"""Run from the unpacked directory: python3 -m unittest discover -s tests -v"""
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

BASE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASE / 'tools'))
import voice_delta as v


def row(key='a', ja='はい', zh='好', tone='明るく', who='xu', line=1):
    return dict(id=who+'-'+key, who=who, ja=ja, zh=zh, tone=tone,
                line=line, label='start', expr='smile')


def load(path):
    return json.loads(path.read_text('utf8'))


class Comparison(unittest.TestCase):
    def test_dec25(self):
        ref = load(v.HERE / 'voice_reference.json')
        a, b, r = v.compare(ref['@old']['rows'], ref['@dec25']['rows'])
        self.assertEqual((len(a), len(b)), (158, 158))
        c = r['counts']
        self.assertEqual((c['new_ids'], c['retained'], c['retired']), (128, 30, 128))
        self.assertEqual((c['tone'], c['expr'], c['unmatched_new'], c['unmatched_old']), (0, 2, 0, 0))
        self.assertEqual(c['punctuation_only'], 17)
        self.assertEqual({k: (s['new_ids'], s['retained']) for k,s in r['roles'].items()},
                         {'xu':(40,10), 'xinghe':(43,16), 'sumian':(45,4)})

    def test_insert_reorder_edit_and_remove(self):
        one, two, three = row(), row('b','二','二'), row('c','三','三')
        four = row('d','四','四')
        edit = row('e', 'ええ', tone='真面目に')
        _, _, report = v.compare([one,two,three], [four,two,edit])
        self.assertEqual([x['flags'] for x in report['changes']],
                         [['unmatched_new'], [], ['id','ja','tone'], ['unmatched_old']])

    def test_tone_and_expression_not_id(self):
        _, _, r = v.compare([row()], [dict(row(tone=''), expr='sulk')])
        self.assertEqual(r['counts']['tone_only'], 1)
        self.assertEqual(r['counts']['retained'], 1)
        self.assertEqual(r['changes'][0]['flags'], ['tone','expr'])

    def test_punctuation_is_a_cue_not_a_tone_direction(self):
        _, _, r = v.compare([row(ja='はい……')], [row('b', 'はい！')])
        self.assertEqual(r['counts']['tone'], 0)
        self.assertEqual(r['counts']['punctuation_only'], 1)
        self.assertEqual(r['changes'][0]['cue_delta'], {'！':1, '…':-2})

    def test_ambiguous_does_not_guess(self):
        _, b, r = v.compare([row(),row('b','ええ')], [row('c','そう')])
        self.assertEqual(r['counts']['unmatched_old'], 2)
        self.assertEqual(r['counts']['unmatched_new'], 1)
        self.assertEqual(len(b), 1)

    def test_duplicates_and_last_zh(self):
        _, b, _ = v.compare([], [row(),row(zh='好的')])
        self.assertEqual(len(b), 1)
        self.assertEqual(v.task(b['xu-a']), dict(file='assets/voice/xu/xu-a.mp3',
                         who='xu', ja='はい', tone='明るく', zh='好的'))

    def test_collision_and_path(self):
        for bad in (row(ja='いいえ'), row(who='../xu'), row(who='lab')):
            with self.assertRaises(ValueError):
                v.compare([row()], [bad])

    def test_partial_pcm_frame(self):
        self.assertEqual(v.curve([0]*800 + [300]*800 + [300]), '0zz')
        self.assertEqual(v.curve([0]*801), '00')
        with self.assertRaises(ValueError):
            v.curve([])


class Local(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.voices = self.root / 'assets/voice'
        self.work = v.mkdir(self.root / 'work')
        self.run = v.mkdir(self.work / 'run')
        self.file = v.mkdir(self.voices / 'xu') / 'xu-a.mp3'

    def scan(self, old, new, **kw):
        a, b, _ = v.compare(old, new)
        return v.inventory(a, b, self.voices, self.work, **kw)

    @unittest.skipUnless(shutil.which('git'), 'requires git')
    def test_local_git_versions_are_read_only(self):
        def git(*args):
            return v.command(['git','-c','user.name=Fixture','-c','user.email=test@example.invalid',
                              '-c','commit.gpgsign=false','-c','core.hooksPath=/dev/null',*args], self.root)
        git('init', '-q')
        path = v.mkdir(self.root/'js') / 'story-bookstore.js'
        for s in ('旧','新'):
            path.write_text(s, encoding='utf8')
            git('add',v.STORY)
            git('commit','-qm','temporary fixture')
        path.write_text('本地', encoding='utf8')
        self.assertEqual(v.source(self.root,'HEAD~1')['js'],'旧')
        self.assertEqual(v.source(self.root,'HEAD')['js'],'新')
        self.assertEqual(v.source(self.root,'worktree')['js'],'本地')
        with self.assertRaises(ValueError):
            v.source(self.root,'--help')

    def test_old_audio_is_not_new_audio(self):
        self.file.write_bytes(b'old')
        (v.mkdir(self.voices / 'lab') / 'xu-x.mp3').write_bytes(b'lab')
        (self.file.parent / 'extra.mp3').write_bytes(b'extra')
        with patch.object(v, 'decoder', return_value=None):
            r, p, _, levels = self.scan([row()], [row('b','新')])
        self.assertEqual(len(p['xu']), 1)
        self.assertEqual(r['other_mp3'], ['xu/extra.mp3'])
        self.assertIn('xu-a', r['retired'])
        self.assertEqual(levels, {})
        self.assertEqual(self.file.read_bytes(), b'old')

    def test_unchanged_missing_and_empty(self):
        for state in ('missing','empty'):
            if state == 'empty':
                self.file.touch()
            r, p, _, _ = self.scan([row()], [row()])
            self.assertEqual(r['summary']['audio'], {state:1})
            self.assertEqual(p['xu'], [v.task([row()])])

    def test_no_decoder_and_lfs_are_not_synthesis_jobs(self):
        for data, status in [(b'abc','unknown'),(b'version https://git-lfs.github.com/spec/v1','lfs')]:
            self.file.write_bytes(data)
            with patch.object(v,'decoder',return_value=None):
                r, p, reviews, _ = self.scan([], [row()])
            self.assertEqual(r['summary']['audio'], {status:1})
            self.assertFalse(p)
            self.assertEqual(len(reviews['xu']), 1)

    def test_conflicting_tones_not_silently_overwritten(self):
        r,p,review,_ = self.scan([], [row(), row(tone='静かに')])
        self.assertEqual(r['summary']['review'], 1)
        self.assertFalse(p)
        self.assertIsNone(review['xu'][0]['task'])
        self.assertEqual(len(review['xu'][0]['occurrences']), 2)

    @patch.object(v, 'decoder', return_value='ffmpeg')
    @patch.object(v, 'decode', return_value=('0z',1600))
    def test_resume_after_interrupt_and_content_change(self, dec, _):
        self.file.write_bytes(b'first')
        (self.file.parent / 'xu-b.mp3').write_bytes(b'second')
        lines = [row(),row('b','二','二')]
        dec.side_effect = [('0z',1600), KeyboardInterrupt()]
        with self.assertRaises(KeyboardInterrupt):
            self.scan([],lines)
        dec.side_effect = None
        r,p,_,_ = self.scan([],lines)
        self.assertEqual(r['summary']['cache_hits'],1)
        self.assertFalse(p)
        self.file.write_bytes(b'third')
        self.assertEqual(self.scan([],lines)[0]['summary']['cache_hits'],1)
        self.assertEqual(self.scan([],lines,refresh=True)[0]['summary']['cache_hits'],0)
        self.file.unlink()
        self.assertEqual(self.scan([],lines)[1]['xu'],[v.task([row()])])

    @patch.object(v, 'decoder', return_value='ffmpeg')
    @patch.object(v, 'decode', return_value=('z',800))
    def test_tone_approval_invalidated_by_bytes_or_direction(self, *_):
        self.file.write_bytes(b'one')
        new = [row(tone='強く')]
        self.assertEqual(self.scan([row()],new)[0]['summary']['review'],1)
        self.scan([row()],new,accept=['xu-a'])
        self.assertEqual(self.scan([row()],new)[0]['summary']['ready'],1)
        self.assertEqual(self.scan([row()],[row(tone='弱く')])[0]['summary']['review'],1)
        self.file.write_bytes(b'two')
        self.assertEqual(self.scan([row()],new)[0]['summary']['review'],1)

    @patch.object(v, 'decoder', return_value='ffmpeg')
    @patch.object(v, 'decode', return_value=('0z',1600))
    def test_safe_install_backup_partial_and_concurrent_change(self, *_):
        env = self.voices / 'env.js'
        env.write_bytes(b'previous')
        self.file.write_bytes(b'test')
        r,_,_,levels = self.scan([], [row(), row('b','二','二')])
        with self.assertRaises(ValueError):
            v.install(self.voices,self.run,r,levels,False)
        with self.assertRaises(ValueError):
            v.install(self.voices,self.run,r,{},True)
        self.assertEqual(env.read_bytes(), b'previous')
        v.install(self.voices,self.run,r,levels,True)
        self.assertEqual((self.run/'env.previous.js').read_bytes(), b'previous')
        self.assertEqual(env.read_text('utf8'), 'window.VOICE_ENV = {"xu-a": "0z"};\n')
        self.file.write_bytes(b'changed')
        with self.assertRaises(ValueError):
            v.install(self.voices,self.run,r,levels,True)

    def test_broken_link_is_reviewed(self):
        try:
            self.file.symlink_to(self.root / 'absent')
        except OSError:
            self.skipTest('symlinks unavailable')
        self.assertEqual(self.scan([], [row()])[0]['summary']['review'],1)

    @unittest.skipUnless(shutil.which('ffmpeg'), 'requires ffmpeg')
    def test_real_mp3_silent_corrupt_truncated(self):
        for src, expected in [('sine=frequency=440:duration=0.6','valid'),
                              ('anullsrc=r=22050:cl=mono:d=0.6','silent')]:
            subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i',src,
                            str(self.file)], check=True)
            r,_,_,levels = self.scan([], [row()])
            self.assertEqual(r['summary']['audio'], {expected:1})
            if expected == 'valid':
                self.assertIn(len(levels['xu-a']), (12,13))
            data = self.file.read_bytes()
            for broken in [data[:len(data)//2], b'not an mp3']:
                self.file.write_bytes(broken)
                self.assertEqual(self.scan([], [row()])[0]['summary']['audio'], {'invalid':1})


if __name__ == '__main__':
    unittest.main()
