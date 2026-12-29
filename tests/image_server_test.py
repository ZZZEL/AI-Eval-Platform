import json
import os
from pathlib import Path
import sys
import tarfile
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from image_server import normalize, put, read_answer, ROOT, smoke

SAMPLE = ROOT/'examples/image-agent/agent-review-example.tar'


class ImageTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)

    def test_single_image_and_identity(self):
        target = self.root/'local.tar'
        tag = 'local/probe:only'
        config_id = normalize(SAMPLE, target, tag)
        with tarfile.open(target) as tar:
            manifest, = json.load(tar.extractfile('manifest.json'))
            self.assertEqual(manifest['RepoTags'], [tag])
            self.assertEqual(manifest['Config'], config_id+'.json')
            self.assertEqual(len(tar.getnames()),len(manifest['Layers'])+2)
        with self.assertRaisesRegex(ValueError, '预览不一致'):
            smoke(SAMPLE, expected='0'*64)

    def test_archive_validation(self):
        archive = self.root/'bad.tar'
        for path, data, error in [('manifest.json', b'[]', '单个镜像'),('../bad', b'test', '目录'),('run.sh', b'echo', '缺少配置')]:
            with tarfile.open(archive,'w') as tar:
                put(tar,path,data)
            with self.assertRaisesRegex(ValueError,error):
                normalize(archive,self.root/'out.tar','local/test:v1')

    def test_result(self):
        output = self.root/'result.json'
        for raw in [b'broken',b'{}',b'{"final_answer":" "}',b'[]',b'{"final_answer":1}']:
            output.write_bytes(raw)
            with self.assertRaises(ValueError):
                read_answer(output)
        output.write_text('{"final_answer":"ok"}')
        self.assertEqual(read_answer(output),'ok')
        link = self.root/'link'
        link.symlink_to(output)
        with self.assertRaises(ValueError):
            read_answer(link)

    @unittest.skipUnless(os.environ.get('RUN_DOCKER_TEST')=='1','local Docker opt-in')
    def test_docker(self):
        self.assertEqual(smoke(SAMPLE)['answer'],'已读取任务并生成回执。')
        with self.assertRaisesRegex(ValueError,'退出码'):
            smoke(SAMPLE,entry='/app/nonexistent')


if __name__=='__main__':
    unittest.main()
