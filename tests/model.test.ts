import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { URL as NodeURL } from 'node:url';
import { assignCollection, deleteCollection, emptyLibrary, folderPath, parseLibrary, toggleBookmark, type Catalog } from '../src/model.ts';

const catalog = JSON.parse(readFileSync(new NodeURL('../data/catalog.json', import.meta.url), 'utf8')) as Catalog;
test('every map folder is reachable and parent relationships agree', () => {
  const visited = new Set<string>();
  function walk(id: string) {
    assert.ok(!visited.has(id)); visited.add(id);
    const f = catalog.folders[id];
    for (const child of f.folderIds) { assert.equal(catalog.folders[child].parentId, id); walk(child); }
    for (const cid of f.channelIds) assert.ok(catalog.channels[cid].folderIds.includes(id));
    assert.equal(f.channelCount, f.channelIds.length + f.folderIds.reduce((n, fid) => n + catalog.folders[fid].channelCount, 0));
    assert.equal(folderPath(catalog, id)[0].id, catalog.rootId);
  }
  walk(catalog.rootId); assert.equal(visited.size, catalog.stats.folders);
});
test('all channel memberships resolve; direct links stay on YouTube', () => {
  for (const channel of Object.values(catalog.channels)) {
    assert.ok(channel.folderIds.length);
    for (const id of channel.folderIds) assert.ok(catalog.folders[id].channelIds.includes(channel.id));
    if (channel.url) { const url = new URL(channel.url); assert.equal(url.protocol, 'https:'); assert.equal(url.hostname, 'www.youtube.com'); }
  }
  assert.equal(Object.keys(catalog.channels).length, catalog.stats.channels);
});
test('bookmark toggling is immutable and removes assignments on removal', () => {
  const initial = emptyLibrary(); const saved = toggleBookmark(initial, 'channel');
  assert.deepEqual(initial.bookmarks, {}); assert.deepEqual(saved.bookmarks.channel, []);
  assert.deepEqual(toggleBookmark(saved, 'channel'), initial);
});
test('assigning to multiple folders bookmarks once and toggles membership', () => {
  const initial = { ...emptyLibrary(), collections: [{ id: 'a', name: 'A', parentId: null }, { id: 'b', name: 'B', parentId: null }] };
  const assigned = assignCollection(assignCollection(initial, 'c', 'a'), 'c', 'b');
  assert.deepEqual(assigned.bookmarks.c, ['a', 'b']);
  assert.deepEqual(assignCollection(assigned, 'c', 'a').bookmarks.c, ['b']);
  assert.equal(assignCollection(initial, 'c', 'missing'), initial);
});
test('deleting a folder removes descendants but keeps bookmarks and other memberships', () => {
  const value = { ...emptyLibrary(), collections: [{ id: 'a', name: 'A', parentId: null }, { id: 'b', name: 'B', parentId: 'a' }, { id: 'z', name: 'Z', parentId: null }], bookmarks: { c: ['a', 'b', 'z'], d: ['b'] } };
  const result = deleteCollection(value, 'a');
  assert.deepEqual(result.collections.map(c => c.id), ['z']); assert.deepEqual(result.bookmarks, { c: ['z'], d: [] });
});
test('library serialization round trips and rejects corrupt storage', () => {
  assert.deepEqual(parseLibrary(JSON.stringify(emptyLibrary())), emptyLibrary());
  assert.throws(() => parseLibrary('{broken'));
  assert.throws(() => parseLibrary(JSON.stringify({ version: 1, bookmarks: {}, collections: [{ id: 'a', name: 'Cycle', parentId: 'a' }] })));
  assert.throws(() => parseLibrary(JSON.stringify({ version: 1, bookmarks: { c: ['missing'] }, collections: [] })));
});
