import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from import_mindmap import canonical_channel, convert

class ImportTests(unittest.TestCase):
    def test_channel_urls(self):
        for path in ('channel/UC123', 'user/hello', 'c/hello', '@hello', 'legacyname'):
            self.assertEqual(canonical_channel('http://www.youtube.com/' + path), 'https://www.youtube.com/' + path)
        for link in ('javascript:alert(1)', 'https://youtube.com.evil.com/a', 'http://B+', 'https://www.youtube.com/watch?v=x', 'https://www.youtube.com/results?q=x'):
            self.assertIsNone(canonical_channel(link))

    def test_paths_deduplication_and_unresolved_links(self):
        xml = b'<map><node TEXT="Root"><node TEXT="Science"><node TEXT="First" LINK="http://youtube.com/channel/UC1"/><node TEXT="Lost" LINK="http://B+"/></node><node TEXT="Arts"><node TEXT="Alias" LINK="https://www.youtube.com/channel/UC1"/></node><node TEXT="Empty"/></node></map>'
        db, issues = convert(xml)
        self.assertEqual(db['stats']['folders'], 4)
        self.assertEqual(db['stats']['channels'], 2)
        channel = next(c for c in db['channels'].values() if c['url'])
        self.assertEqual(len(channel['folderIds']), 2)
        self.assertEqual(channel['aliases'], ['Alias'])
        self.assertEqual(len(issues), 1)
        self.assertEqual(db['folders'][db['rootId']]['channelCount'], 3)

    def test_rejects_entities(self):
        with self.assertRaises(ValueError):
            convert(b'<!DOCTYPE map [<!ENTITY x SYSTEM "file:///secret">]><map><node TEXT="&x;"/></map>')

if __name__ == '__main__':
    unittest.main()
