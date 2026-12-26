"""Optional compatibility checks against the two upstream tools. No real audio is read."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE / 'tools'))
import voice_delta as v


class Project(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.temp = Path(temp.name)
        self.audio = v.mkdir(self.temp / 'assets/voice')
        self.work = self.temp / 'work'

    def cli(self, *args, code=0):
        p = subprocess.run([sys.executable, str(v.HERE / 'voice_delta.py'), *args,
                            '--audio-dir', str(self.audio), '--out', str(self.work),
                            '--root', str(ROOT)], capture_output=True)
        self.assertEqual(p.returncode, code, p.stderr.decode('utf8','replace'))
        return max(self.work.glob('*/complete.json'), key=lambda p:p.stat().st_mtime_ns).parent

    def test_actual_voice_lines(self):
        official = json.loads(v.command(['node', 'tools/voice-lines.js'], ROOT))
        run = self.cli('scan')
        for who in {r['who'] for r in official}:
            rows = json.loads((run / 'pending' / (who+'.json')).read_text('utf8'))
            self.assertEqual(rows, [r for r in official if r['who'] == who])
        self.assertFalse((self.audio / 'env.js').exists())

    def test_pinned_diff(self):
        run = self.cli('diff', '--target', '@dec25')
        counts = json.loads((run / 'diff.json').read_text('utf8'))['counts']
        self.assertEqual([counts[k] for k in ['target','new_ids','retained','tone','expr']],
                         [158,128,30,0,2])
        self.assertFalse((run / 'pending').exists())

    def test_history_if_requested(self):
        if not SOURCES:
            self.skipTest('use --history with both local commits, or --stories OLD NEW')
        actual, _ = v.extract(ROOT, *SOURCES)
        expected, _ = v.extract(ROOT, '@old', '@dec25')
        self.assertEqual(actual, expected)

    @unittest.skipUnless(shutil.which('ffmpeg'), 'requires ffmpeg to create test signals')
    def test_actual_env_and_safety(self):
        rows = json.loads(v.command(['node', 'tools/voice-lines.js'], ROOT))
        self.assertGreater(len(rows), 2)
        for i, (hz, channels) in enumerate([(44100,2),(22050,1)]):
            path = self.temp / rows[i]['file']
            v.mkdir(path.parent)
            subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i',
                            'sine=frequency=520:duration=0.71,afade=t=in:d=0.55',
                            '-ac',str(channels),'-ar',str(hz),str(path)], check=True)
        # The original script executes on import. Run a copy in the temporary project.
        original = v.mkdir(self.temp / 'tools') / 'voice-env.py'
        shutil.copyfile(ROOT / 'tools/voice-env.py', original)
        v.command([sys.executable, str(original)], self.temp)
        dest = self.audio / 'env.js'
        baseline = dest.read_bytes()
        run = self.cli('env', '--apply', code=2)
        self.assertEqual(dest.read_bytes(), baseline)
        def curves(data):
            return json.loads(data.decode('utf8').split(' = ',1)[1].rstrip(';\n'))
        self.assertEqual(curves(baseline), curves((run / 'env.preview.js').read_bytes()))
        dest.write_bytes(b'previous')
        run = self.cli('env', '--apply', '--allow-partial')
        self.assertEqual((run/'env.previous.js').read_bytes(), b'previous')
        self.assertEqual(curves(baseline), curves(dest.read_bytes()))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--root', default='.')
    group = parser.add_mutually_exclusive_group()
    group.add_argument('--history', action='store_true')
    group.add_argument('--stories', nargs=2, metavar=('OLD', 'NEW'))
    options = parser.parse_args()
    ROOT = Path(options.root).resolve()
    SOURCES = ('46913353', '3124c3cc') if options.history else None
    if options.stories:
        SOURCES = ['file:' + str(Path(p).resolve()) for p in options.stories]
    unittest.main(argv=[sys.argv[0]], verbosity=2)
