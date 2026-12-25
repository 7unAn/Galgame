#!/usr/bin/env python3
"""换声工具：在本机打开一个网页界面，导入声音库，用 GPT-SoVITS 念完全部台词，再一键换进游戏。

双击仓库里的「换声工具.command」，或运行：python3 tools/voice-studio/app.py
只听 127.0.0.1，同一个网络里的其他设备打不开。需要 Python 3.9 以上和 ffmpeg，不用装其他库。
"""
import argparse, json, mimetypes, os, pathlib, re, shutil, subprocess, sys, threading, traceback, urllib.parse, webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import library
from studio import Studio

TYPES = {'.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.flac': 'audio/flac', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.m4a': 'audio/mp4', '.webp': 'image/webp'}


def choose(kind):
    """弹出系统自带的选择窗口，返回路径；取消时返回空。"""
    if sys.platform != 'darwin':
        raise library.Problem('这个按钮只在 Mac 上能用，请把路径贴进输入框')
    what = 'choose folder with prompt "选声音库的文件夹"' if kind == 'folder' else 'choose file with prompt "选声音库的压缩包"'
    p = subprocess.run(['osascript', '-e', 'activate', '-e', f'POSIX path of ({what})'], stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    return p.stdout.decode('utf8').strip()


class Handler(BaseHTTPRequestHandler):
    protocol_version, studio, port = 'HTTP/1.1', None, 0

    def log_message(self, *a):
        pass

    def allowed(self):
        """只接受本机浏览器里这个界面发来的请求，别的网站指使不了它。"""
        if self.headers.get('Host') not in (f'127.0.0.1:{self.port}', f'localhost:{self.port}'):
            self.reply(403, {'error': '只能从本机打开'}); return False
        if self.command != 'GET' and self.headers.get('X-Voice-Studio') != '1':
            self.reply(403, {'error': '请从换声工具的页面操作'}); return False
        return True

    def reply(self, code, data):
        body = json.dumps(data, ensure_ascii=False).encode()
        if code >= 400:
            self.close_connection = True
        self.send_response(code)
        for k, v in (('Content-Type', 'application/json; charset=utf-8'), ('Content-Length', len(body)), ('Cache-Control', 'no-store')):
            self.send_header(k, str(v))
        self.end_headers(); self.wfile.write(body)

    def file(self, path):
        path = pathlib.Path(path)
        if not path.is_file():
            return self.reply(404, {'error': '没有这个文件'})
        size = path.stat().st_size; a, b, code = 0, size - 1, 200
        m = re.fullmatch(r'bytes=(\d*)-(\d*)', self.headers.get('Range', ''))
        if m and (m[1] or m[2]) and size:  # Safari 播放声音一定要支持分段读取
            a, b = (int(m[1]), min(int(m[2] or size), size - 1)) if m[1] else (max(0, size - int(m[2])), size - 1)
            if a > b:
                a, b = 0, size - 1
            else:
                code = 206
        self.send_response(code)
        self.send_header('Content-Type', TYPES.get(path.suffix.lower()) or mimetypes.guess_type(path.name)[0] or 'application/octet-stream')
        self.send_header('Content-Length', str(b - a + 1)); self.send_header('Accept-Ranges', 'bytes'); self.send_header('Cache-Control', 'no-store'); self.send_header('X-Content-Type-Options', 'nosniff')
        if code == 206:
            self.send_header('Content-Range', f'bytes {a}-{b}/{size}')
        self.end_headers()
        with open(path, 'rb') as f:
            f.seek(a); left = b - a + 1
            while left > 0:
                block = f.read(min(1 << 18, left))
                if not block:
                    break
                self.wfile.write(block); left -= len(block)

    def handle_one(self, fn):
        try:
            if self.allowed():
                fn()
        except (BrokenPipeError, ConnectionResetError):
            self.close_connection = True
        except (library.Problem, RuntimeError) as e:
            self.reply(400, {'error': str(e)})
        except (KeyError, TypeError, ValueError, AttributeError) as e:
            traceback.print_exc(); self.reply(400, {'error': f'请求有误：{e}'})
        except Exception as e:
            traceback.print_exc(); self.reply(500, {'error': str(e) or type(e).__name__})

    def do_GET(self):
        self.handle_one(self.get)

    def do_POST(self):
        self.handle_one(self.post)

    def do_PUT(self):
        self.handle_one(self.put)

    def get(self):
        url = urllib.parse.urlsplit(self.path); path = urllib.parse.unquote(url.path); q = dict(urllib.parse.parse_qsl(url.query)); s = self.studio
        if path == '/':
            return self.file(HERE / 'ui.html')
        if path == '/api/state':
            return self.reply(200, s.state())
        if path == '/api/references':
            return self.reply(200, s.references(q['lib'], q['speaker']))
        if path == '/audio/clip':
            return self.file(s.clip_path(q['lib'], int(q['i'])))
        if path == '/audio/take':
            return self.file(s.take_path(q['who'], q['id'], int(q['n']) if q.get('n') else None))
        if path.startswith('/game/'):
            rel = library.safe_rel(path[6:])
            if rel and not any(p.startswith('.') for p in rel.split('/')) and not rel.startswith('assets/voice/studio') and (s.game / rel).resolve().is_relative_to(s.game):
                return self.file(s.game / rel)
        self.reply(404, {'error': '没有这个页面'})

    def put(self):
        q = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(self.path).query)); rel = library.safe_rel(q.get('name', ''))
        left = int(self.headers.get('Content-Length', 0)); d = self.studio.upload_dir(q.get('batch', ''))
        if not rel:
            raise library.Problem('文件名不对')
        d.mkdir(parents=True, exist_ok=True)
        if left > shutil.disk_usage(d).free - (2 << 30):
            raise library.Problem('磁盘空间不够')
        (d / rel).parent.mkdir(parents=True, exist_ok=True)
        with open(d / rel, 'xb') as f:
            while left > 0:
                block = self.rfile.read(min(1 << 20, left))
                if not block:
                    raise library.Problem('上传中断了，请重新选一次')
                f.write(block); left -= len(block)
        self.reply(200, {'ok': True})

    def post(self):
        size = int(self.headers.get('Content-Length', 0))
        if size > 8 << 20:
            raise library.Problem('内容太大')
        b = json.loads(self.rfile.read(size) or b'{}'); s = self.studio; path = self.path; out = {'ok': True}
        if path == '/api/lines':
            s.set_lines(b['names'], b['lines'])
        elif path == '/api/choose':
            p = choose(b.get('kind')); out['path'] = p
            if p:
                s.add(p)
        elif path == '/api/library/add':
            s.add(b['path'])
        elif path == '/api/library/uploaded':
            s.finish_upload(b['batch'])
        elif path == '/api/library/confirm':
            s.confirm(b['lib'], bool(b['yes']))
        elif path == '/api/library/hide':
            s.hide(b['lib'])
        elif path == '/api/library/text':
            s.set_text(b['lib'], int(b['i']), b['text'])
        elif path == '/api/cast':
            s.assign(b['who'], b.get('cast'))
        elif path == '/api/cast/auto':
            out['people'] = s.auto_cast()
        elif path == '/api/line':
            s.set_line(b['id'], b.get('read'), b.get('mood'), b.get('take'))
        elif path == '/api/generate':
            s.generate(b.get('who'), b.get('ids'), bool(b.get('sample')), bool(b.get('again')), bool(b.get('apply')))
        elif path == '/api/stop':
            s.stopping = True
        elif path == '/api/apply':
            out['text'] = s.apply(b.get('people'))
        elif path == '/api/restore':
            out['text'] = s.restore(b['id'])
        elif path == '/api/settings':
            if 'readings' in b:
                s.conf['readings'] = {str(k)[:40]: str(v)[:80] for k, v in b['readings'].items() if k}
            if 'engine' in b:
                s.conf['engine'] = b['engine'].strip().strip('\'"')
            s.keep(); s.locate()
        else:
            return self.reply(404, {'error': '没有这个操作'})
        self.reply(200, out)


def main():
    a = argparse.ArgumentParser(description='夜航书店换声工具')
    a.add_argument('--port', type=int, default=8765); a.add_argument('--game', default=str(HERE.parent.parent)); a.add_argument('--no-browser', action='store_true')
    a = a.parse_args()
    if not (pathlib.Path(a.game) / 'js' / 'story-bookstore.js').exists():
        sys.exit('这个文件夹里没有《夜航书店》：' + a.game)
    for port in [a.port, *range(8766, 8790)]:
        try:
            server = ThreadingHTTPServer(('127.0.0.1', port), Handler); break
        except OSError:
            continue
    else:
        sys.exit('没有空闲的端口')
    server.daemon_threads = True; Handler.studio, Handler.port = Studio(a.game), port
    url = f'http://127.0.0.1:{port}/'
    print(f'换声工具已打开：{url}\n用完按 Ctrl+C 或直接关掉这个窗口。', flush=True)
    if not a.no_browser:
        threading.Timer(0.5, webbrowser.open, [url]).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        Handler.studio.engine.stop()


if __name__ == '__main__':
    main()
