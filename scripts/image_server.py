"""Loopback-only Docker smoke test for trusted single-image docker save archives."""
import argparse
import gzip
import hashlib
import io
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import tarfile
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from frontend import ASSETS, ENTRY, ROOT, serve_asset

LIMIT = 256 * 1024 * 1024
TOKEN = secrets.token_hex(24)
LOCK = threading.Lock()


def check(ok, message):
    if not ok:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def docker(*args, timeout=45):
    result = subprocess.run(['docker', *args], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=timeout)
    check(result.returncode == 0, 'Docker 操作失败，请确认本机 Docker 正在运行，镜像平台与启动入口可用。')
    return result.stdout.decode('utf8', errors='replace').strip()


def put(archive, name, data):
    info = tarfile.TarInfo(name)
    info.size = len(data)
    archive.addfile(info, io.BytesIO(data))


def normalize(source, target, tag):
    # Rebuild a single-image archive. Do not load unrelated images or replace existing tags.
    with tarfile.open(source, 'r:') as archive, tarfile.open(target, 'w') as packed:
        files = {}
        for item in archive:
            check(not item.name.startswith('/') and '..' not in item.name.split('/') and not item.issparse(), '镜像归档目录或文件类型无效')
            if not item.isfile():
                continue
            check(item.name not in files and len(files) < 5000, '包内文件重复或数量超限')
            files[item.name] = item
        def read(name, limit):
            item = files.get(name)
            check(item and 0 < item.size <= limit, '镜像包缺少配置或镜像层超限')
            return archive.extractfile(item).read()
        manifests = json.loads(read('manifest.json', 1024**2))
        check(isinstance(manifests,list) and len(manifests) == 1, '请选择单个镜像的导出包')
        manifest = manifests[0]
        config = read(manifest['Config'], 4*1024**2)
        cfg = json.loads(config)
        path = manifest['Config']
        if path.startswith('blobs/sha256/') or re.fullmatch(r'[a-f0-9]{64}\.json', path):
            check(path in ('blobs/sha256/'+digest(config), digest(config)+'.json'), '镜像配置摘要不匹配')
        check(cfg['os'] == 'linux' and not cfg['config'].get('Volumes'), '本地试运行仅支持未声明额外卷的 Linux 镜像')
        layers = manifest['Layers']
        hashes = cfg['rootfs']['diff_ids']
        check(isinstance(layers,list) and isinstance(hashes,list) and 0 < len(layers) == len(hashes) <= 128, '镜像层信息不完整')
        config_name = digest(config)+'.json'
        put(packed, config_name, config)
        names, remaining = [], 2*LIMIT
        for i, name in enumerate(layers):
            data = read(name, LIMIT)
            if data.startswith(b'\x1f\x8b'):
                with gzip.GzipFile(fileobj=io.BytesIO(data)) as stream:
                    data = stream.read(min(LIMIT, remaining)+1)
            remaining -= len(data)
            check(remaining >= 0 and len(data) <= LIMIT and 'sha256:'+digest(data) == hashes[i], '镜像层摘要不符或解压后超限')
            names.append(f'{i}/layer.tar')
            put(packed, names[-1], data)
        put(packed, 'manifest.json', json.dumps([{'Config':config_name,'Layers':names,'RepoTags':[tag]}]).encode())
        return digest(config)


def read_answer(answer):
    check(not answer.is_symlink() and answer.is_file() and answer.stat().st_size<=1024**2, '未生成有效的 /output/result.json')
    try:
        value=json.loads(answer.read_text(encoding='utf8'))
    except (ValueError, RecursionError) as exc:
        raise ValueError('result.json 应为 UTF-8 JSON 对象') from exc
    check(isinstance(value,dict) and isinstance(value.get('final_answer'),str) and value['final_answer'].strip(), 'result.json 缺少非空的 final_answer')
    return value['final_answer'][:300]


def smoke(source, entry='', expected=''):
    check(not entry or re.fullmatch(r'/?[\w.-]+(?:/[\w.-]+)*', entry, re.ASCII), '启动入口应为可执行文件路径')
    name = 'agent-probe-'+secrets.token_hex(12)
    tag = 'local/'+name+':probe'
    with tempfile.TemporaryDirectory() as folder:
        root = Path(folder).resolve()
        packed = root/'single.tar'
        config_id = normalize(source, packed, tag)
        check(not expected or config_id == expected, '送测镜像与预览不一致')
        host = os.environ.get('DOCKER_HOST') if not os.environ.get('DOCKER_CONTEXT') else None
        endpoint = host or docker('context', 'inspect', '--format', '{{.Endpoints.docker.Host}}')
        check(endpoint.startswith(('unix://','npipe://')), '请切换到本机 Docker 后试运行。')
        incoming, output = root/'input', root/'output'
        incoming.mkdir(); incoming.chmod(0o755); output.mkdir(); output.chmod(0o777)
        (incoming/'task.json').write_text(json.dumps({'id':'probe-1','instruction':'确认收到任务，返回一句简短回执。','attachments':[]},ensure_ascii=False))
        (incoming/'task.json').chmod(0o444)
        try:
            docker('load','-i',str(packed),timeout=90)
            args=['run','--name',name,'--pull=never','--network=none','--read-only','--cap-drop=ALL',
                  '--security-opt=no-new-privileges','--memory=512m','--cpus=1','--pids-limit=64',
                  '--log-driver=none','--no-healthcheck','--user','10001:10001','--ulimit','fsize=8388608:8388608',
                  '--tmpfs','/tmp:rw,nosuid,nodev,size=32m,mode=1777','--tmpfs','/workspace:rw,nosuid,nodev,size=64m,mode=1777',
                  '-v',str(incoming)+':/input:ro','-v',str(output)+':/output:rw']
            if entry:
                args+=['--entrypoint',entry]
            result = subprocess.run(['docker',*args,tag],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=30)
            check(result.returncode == 0, f'容器启动或执行失败（退出码 {result.returncode}），请检查入口、权限及离线依赖。')
            return {'configId':config_id,'answer':read_answer(output/'result.json')}
        finally:
            for args in [('rm','-f','-v',name),('image','rm',tag)]:
                subprocess.run(['docker',*args],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=15)


class Handler(BaseHTTPRequestHandler):
    def send_data(self, code, data, kind='application/json'):
        if isinstance(data,dict):
            data=json.dumps(data).encode()
        self.send_response(code)
        self.send_header('Content-Type',kind)
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Frame-Options','DENY')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def valid_host(self):
        return self.headers.get('Host')==f'127.0.0.1:{self.server.server_port}'

    def do_GET(self):
        if not self.valid_host():
            return self.send_error(403)
        route = self.path.split('?')[0]
        if route in ASSETS:
            return serve_asset(self, route)
        if route in ('/', '/index.html'):
            page=ENTRY.replace('<head>',f'<head><meta name="image-probe" content="{TOKEN}">',1)
            return self.send_data(200,page.encode(),'text/html; charset=utf-8')
        if self.path=='/agent-review-example.tar':
            return self.send_data(200,(ROOT/'examples/image-agent/agent-review-example.tar').read_bytes(),'application/x-tar')
        self.send_error(404)

    def do_POST(self):
        if not (self.valid_host() and self.path=='/image-probe' and self.headers.get('X-Probe')==TOKEN and self.headers.get('Origin')=='http://'+self.headers['Host']):
            return self.send_error(403)
        if not LOCK.acquire(False):
            return self.send_data(409,{'error':'另一项试运行正在进行'})
        try:
            check(re.fullmatch('[0-9a-f]{64}', self.headers.get('X-Config','')), '缺少镜像配置摘要')
            size=int(self.headers.get('Content-Length','0'))
            check(0<size<=LIMIT,'镜像包大小超限')
            with tempfile.TemporaryDirectory() as folder:
                file=Path(folder)/'probe.tar'
                self.connection.settimeout(45)
                with file.open('wb') as stream:
                    while size:
                        chunk=self.rfile.read(min(size,1024**2))
                        check(chunk,'上传中断')
                        stream.write(chunk)
                        size-=len(chunk)
                data=smoke(file,self.headers.get('X-Entry',''),self.headers.get('X-Config',''))
            self.send_data(200,data)
        except subprocess.TimeoutExpired:
            self.send_data(400,{'error':'试运行超时，请检查容器能否独立完成任务并退出。'})
        except ValueError as error:
            self.send_data(400,{'error':str(error)[:180]})
        except Exception:
            self.send_data(400,{'error':'无法读取镜像或运行 Docker，请检查包格式和本地服务。'})
        finally:
            LOCK.release()


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--port',type=int,default=8871)
    args=parser.parse_args()
    ThreadingHTTPServer(('127.0.0.1',args.port),Handler).serve_forever()
