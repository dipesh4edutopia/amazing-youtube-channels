export type Channel = { id: string; name: string; url: string | null; folderIds: string[]; aliases: string[] };
export type Folder = { id: string; name: string; parentId: string | null; folderIds: string[]; channelIds: string[]; channelCount: number };
export type Catalog = { rootId: string; folders: Record<string, Folder>; channels: Record<string, Channel>; stats: { channels: number; folders: number; channelOccurrences: number; unrecognizedLinks: number } };
export type Collection = { id: string; name: string; parentId: string | null };
export type Library = { version: 1; bookmarks: Record<string, string[]>; collections: Collection[] };
export const emptyLibrary = (): Library => ({ version: 1, bookmarks: {}, collections: [] });

export function folderPath(catalog: Catalog, id: string): Folder[] {
  const path: Folder[] = [];
  const visited = new Set<string>();
  while (catalog.folders[id] && !visited.has(id)) {
    visited.add(id);
    const folder = catalog.folders[id];
    path.unshift(folder);
    if (!folder.parentId) break;
    id = folder.parentId;
  }
  return path;
}

export function toggleBookmark(library: Library, channelId: string): Library {
  const bookmarks = { ...library.bookmarks };
  if (Object.hasOwn(bookmarks, channelId)) delete bookmarks[channelId];
  else bookmarks[channelId] = [];
  return { ...library, bookmarks };
}

export function assignCollection(library: Library, channelId: string, collectionId: string): Library {
  if (!library.collections.some(c => c.id === collectionId)) return library;
  const ids = library.bookmarks[channelId] ?? [];
  return { ...library, bookmarks: { ...library.bookmarks, [channelId]: ids.includes(collectionId) ? ids.filter(id => id !== collectionId) : [...ids, collectionId] } };
}

export function deleteCollection(library: Library, collectionId: string): Library {
  const removed = new Set([collectionId]);
  for (let changed = true; changed;) {
    changed = false;
    for (const c of library.collections) if (c.parentId && removed.has(c.parentId) && !removed.has(c.id)) { removed.add(c.id); changed = true; }
  }
  return { ...library, collections: library.collections.filter(c => !removed.has(c.id)), bookmarks: Object.fromEntries(Object.entries(library.bookmarks).map(([id, folders]) => [id, folders.filter(f => !removed.has(f))])) };
}

export function parseLibrary(raw: string): Library {
  const data = JSON.parse(raw);
  if (data?.version !== 1 || !Array.isArray(data.collections) || !data.bookmarks || typeof data.bookmarks !== 'object' || Array.isArray(data.bookmarks)) throw Error('Invalid library file');
  const ids = new Set<string>();
  for (const c of data.collections) {
    if (typeof c.id !== 'string' || !c.id || ids.has(c.id) || typeof c.name !== 'string' || !c.name.trim() || !(c.parentId === null || typeof c.parentId === 'string')) throw Error('Invalid folder');
    ids.add(c.id);
  }
  for (const c of data.collections) {
    const seen = new Set([c.id]);
    let parent = c.parentId;
    while (parent !== null) {
      if (!ids.has(parent) || seen.has(parent)) throw Error('Invalid folder hierarchy');
      seen.add(parent);
      parent = data.collections.find((p: Collection) => p.id === parent).parentId;
    }
  }
  for (const folders of Object.values(data.bookmarks)) if (!Array.isArray(folders) || folders.some(f => typeof f !== 'string' || !ids.has(f))) throw Error('Invalid bookmark');
  return data as Library;
}
