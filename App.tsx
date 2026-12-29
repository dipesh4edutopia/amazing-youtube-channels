import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, FlatList, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import createIconSet from '@expo/vector-icons/createIconSet';
import featherGlyphs from '@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Feather.json';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthProvider, useAuth } from './src/auth/AuthContext';
import { libraryStorageKey } from './src/auth/core';
import LoginScreen from './src/auth/LoginScreen';
import AccountButton from './src/auth/AccountButton';
import { Action } from './src/auth/ui';
import { C } from './src/theme';
import { assignCollection, Catalog, Channel, Collection, deleteCollection, emptyLibrary, folderPath, Library, parseLibrary, toggleBookmark } from './src/model';

const catalog: Catalog = require('./data/catalog.json');
// Keep the font asset local: exported Windows paths through pnpm can exceed MAX_PATH.
const Feather = createIconSet(featherGlyphs, 'atlas-feather', require('./assets/Feather.ttf'));
const ROOT = catalog.rootId;
const fmt = (n: number) => n.toLocaleString();
type IconName = React.ComponentProps<typeof Feather>['name'];
type Row = { kind: 'folder'; id: string } | { kind: 'channel'; id: string };
type Dialog = { type: 'create' | 'rename'; folder?: Collection; channel?: Channel } | { type: 'assign'; channel: Channel } | { type: 'delete'; folder: Collection };
const searchable = Object.values(catalog.channels).map(c => ({ channel: c, text: [c.name, ...c.aliases, ...c.folderIds.map(id => folderPath(catalog, id).map(f => f.name).join(' '))].join(' ').toLocaleLowerCase() }));

function Icon({ name, color = C.muted, size = 20 }: { name: IconName; color?: string; size?: number }) {
  return <Feather name={name} size={size} color={color} accessible={false} />;
}
function Button({ label, onPress, icon, subtle = false, danger = false, disabled = false }: { label: string; onPress: () => void; icon?: IconName; subtle?: boolean; danger?: boolean; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={({ pressed }) => [s.button, subtle ? s.subtle : s.primary, danger && { backgroundColor: C.red }, disabled && { opacity: 0.45 }, pressed && s.pressed]}>
    {icon && <Icon name={icon} color={subtle ? C.accent : C.paper} size={18} />}<Text style={[s.buttonText, { color: subtle ? C.accent : C.paper }]}>{label}</Text>
  </Pressable>;
}
function IconButton({ name, label, onPress, active = false }: { name: IconName; label: string; onPress: () => void; active?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: active }} onPress={onPress} style={({ pressed }) => [s.iconButton, active && { backgroundColor: C.pale }, pressed && s.pressed]}><Icon name={name} color={active ? C.accent : C.muted} /></Pressable>;
}

export default function App() { return <SafeAreaProvider><AuthProvider><AuthGate /></AuthProvider></SafeAreaProvider>; }
function AuthGate() {
  const auth = useAuth();
  const [error, setError] = useState('');
  if (auth.loading) return <SafeAreaView style={s.loading}><ActivityIndicator color={C.accent} /><Text style={s.sectionTitle}>Channel Atlas</Text><Text style={s.body}>Checking your saved session…</Text>{!!error && <Text accessibilityRole="alert" style={s.body}>{error}</Text>}<Action label="Continue as guest" onPress={() => { void auth.enterGuest().catch(e => setError(e.message)); }} /></SafeAreaView>;
  if (!auth.session && !auth.guest) return <LoginScreen />;
  return <Atlas key={auth.session?.user.id || 'guest'} />;
}

function Atlas() {
  const auth = useAuth();
  const STORAGE_KEY = libraryStorageKey(auth.session?.user.id);
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const [tab, setTab] = useState<'browse' | 'library'>('browse');
  const [folderId, setFolderId] = useState(ROOT);
  const [collectionId, setCollectionId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const hasQuery = query.trim().length > 0;
  const deferredQuery = useDeferredValue(query.trim().toLocaleLowerCase());
  const [localSearch, setLocalSearch] = useState(false);
  const [library, setLibrary] = useState<Library>(emptyLibrary);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [name, setName] = useState('');
  const [formError, setFormError] = useState('');
  const [retry, setRetry] = useState(0);
  const persisted = useRef<Library | null>(null);
  const saveQueue = useRef(Promise.resolve());
  const revision = useRef(0);
  const list = useRef<FlatList<Row>>(null);

  useEffect(() => {
    let alive = true;
    setLoadError(false);
    AsyncStorage.getItem(STORAGE_KEY).then(raw => {
      if (!alive) return;
      const value = raw ? parseLibrary(raw) : emptyLibrary();
      persisted.current = value; setLibrary(value); setLoaded(true);
    }).catch(() => { if (alive) setLoadError(true); });
    return () => { alive = false; };
  }, [retry]);

  useEffect(() => {
    if (!loaded || library === persisted.current) return;
    const current = ++revision.current;
    setSaving(true);
    saveQueue.current = saveQueue.current.catch(() => {}).then(() => AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(library))).then(() => {
      persisted.current = library;
      if (current === revision.current) { setSaving(false); setSaveError(false); }
    }).catch(() => { if (current === revision.current) { setSaving(false); setSaveError(true); } });
  }, [library, loaded]);

  useEffect(() => { if (message) { const timeout = setTimeout(() => setMessage(''), 2800); return () => clearTimeout(timeout); } }, [message]);
  useEffect(() => { list.current?.scrollToOffset({ offset: 0, animated: false }); }, [tab, folderId, collectionId, deferredQuery, localSearch]);

  function back() {
    if (dialog) { setDialog(null); return true; }
    if (query) { setQuery(''); return true; }
    if (tab === 'browse' && folderId !== ROOT) { setFolderId(catalog.folders[folderId].parentId || ROOT); return true; }
    if (tab === 'library' && collectionId) { setCollectionId(library.collections.find(c => c.id === collectionId)?.parentId ?? null); return true; }
    if (tab === 'library') { setTab('browse'); return true; }
    return false;
  }
  useEffect(() => { const sub = BackHandler.addEventListener('hardwareBackPress', back); return () => sub.remove(); }, [dialog, query, tab, folderId, collectionId, library.collections]);

  const folder = catalog.folders[folderId];
  const collection = library.collections.find(c => c.id === collectionId);
  const browsePath = folderPath(catalog, folderId);
  const collectionPath: Collection[] = [];
  let cursor = collection;
  while (cursor) { collectionPath.unshift(cursor); cursor = library.collections.find(c => c.id === cursor!.parentId); }

  const rows = useMemo<Row[]>(() => {
    if (deferredQuery) {
      const terms = deferredQuery.split(/\s+/);
      const scope = new Set<string>();
      if (tab === 'browse' && localSearch) {
        const collect = (id: string) => { scope.add(id); catalog.folders[id].folderIds.forEach(collect); };
        collect(folderId);
      }
      return searchable.filter(({ channel: c, text }) => terms.every(t => text.includes(t)) && (tab === 'library' ? Object.hasOwn(library.bookmarks, c.id) && (!collectionId || library.bookmarks[c.id].includes(collectionId)) : !localSearch || c.folderIds.some(f => scope.has(f)))).map(({ channel }) => ({ kind: 'channel', id: channel.id }));
    }
    if (tab === 'browse') return [...folder.folderIds.map(id => ({ kind: 'folder' as const, id })), ...folder.channelIds.map(id => ({ kind: 'channel' as const, id }))];
    return [...library.collections.filter(c => c.parentId === collectionId).map(c => ({ kind: 'folder' as const, id: c.id })), ...Object.keys(library.bookmarks).filter(id => catalog.channels[id] && (!collectionId || library.bookmarks[id].includes(collectionId))).map(id => ({ kind: 'channel' as const, id }))];
  }, [tab, folderId, collectionId, folder, library, deferredQuery, localSearch]);

  function switchTab(next: 'browse' | 'library') { setTab(next); setQuery(''); }
  function openFolder(id: string) { if (tab === 'browse') setFolderId(id); else setCollectionId(id); setQuery(''); }
  function openDialog(value: Dialog) { setDialog(value); setName(value.type === 'rename' ? value.folder?.name ?? '' : ''); setFormError(''); }
  function submitFolder() {
    if (!dialog || (dialog.type !== 'create' && dialog.type !== 'rename')) return;
    const clean = name.trim();
    const parentId = dialog.type === 'rename' ? dialog.folder!.parentId : collectionId;
    if (!clean) { setFormError('Give this folder a name.'); return; }
    if (library.collections.some(c => c.parentId === parentId && c.name.toLocaleLowerCase() === clean.toLocaleLowerCase() && c.id !== dialog.folder?.id)) { setFormError('A folder with that name already exists here.'); return; }
    if (dialog.type === 'create') {
      const newFolder = { id: `u_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`, name: clean, parentId };
      setLibrary(l => {
        const next = { ...l, collections: [...l.collections, newFolder] };
        return dialog.channel ? assignCollection(next, dialog.channel.id, newFolder.id) : next;
      });
    } else setLibrary(l => ({ ...l, collections: l.collections.map(c => c.id === dialog.folder!.id ? { ...c, name: clean } : c) }));
    setDialog(dialog.channel ? { type: 'assign', channel: dialog.channel } : null);
  }
  async function openChannel(channel: Channel) {
    try { await Linking.openURL(channel.url || `https://www.youtube.com/results?search_query=${encodeURIComponent(channel.name)}&sp=EgIQAg%253D%253D`); }
    catch { setMessage('Could not open YouTube. Please try again.'); }
  }

  const rootFolders = catalog.folders[ROOT].folderIds;
  const title = deferredQuery ? 'A little curiosity goes a long way.' : tab === 'library' ? collection?.name ?? 'Your corner of YouTube.' : folderId === ROOT ? 'Find your next rabbit hole.' : folder.name;
  const subtitle = tab === 'library' ? 'Good channels deserve a place of their own.' : folderId === ROOT ? 'A hand-organized map of channels. Follow what interests you.' : 'Follow the original mindmap, one folder at a time.';
  const channelRows = rows.filter(r => r.kind === 'channel').length;

  if (!loaded) return <SafeAreaView style={s.loading}><Icon name="compass" color={C.accent} size={40} /><Text style={s.title}>Channel Atlas</Text>{loadError ? <><Text style={s.body}>Your saved library couldn’t be read. Retry to protect your existing bookmarks.</Text><Button label="Retry loading" onPress={() => setRetry(n => n + 1)} /></> : <><ActivityIndicator color={C.accent} /><Text style={s.body}>Opening your library…</Text></>}</SafeAreaView>;

  return <SafeAreaView style={s.safe}>
    <StatusBar style="dark" />
    <View style={s.shell}>
      {wide && <View style={s.sidebar}>
        <View style={s.brand}><View style={s.brandMark}><Icon name="compass" color={C.paper} size={24} /></View><View><Text style={s.brandName}>Channel Atlas</Text><Text style={s.eyebrow}>FOLLOW YOUR CURIOSITY</Text></View></View>
        <View style={s.navGroup}>{(['browse', 'library'] as const).map(t => <Pressable key={t} accessibilityRole="tab" accessibilityState={{ selected: tab === t }} onPress={() => switchTab(t)} style={({ pressed }) => [s.navItem, tab === t && s.navActive, pressed && s.pressed]}><Icon name={t === 'browse' ? 'compass' : 'bookmark'} color={tab === t ? C.accent : C.muted} /><Text style={[s.navText, tab === t && { color: C.accent }]}>{t === 'browse' ? 'Explore the map' : 'My library'}</Text>{t === 'library' && <Text style={s.count}>{Object.keys(library.bookmarks).length}</Text>}</Pressable>)}</View>
        <Text style={[s.eyebrow, { marginTop: 32, marginBottom: 12 }]}>THE ORIGINAL MAP</Text>
        <ScrollView showsVerticalScrollIndicator={false}>{rootFolders.map(id => <Pressable key={id} accessibilityRole="button" onPress={() => { setTab('browse'); setFolderId(id); setQuery(''); }} style={({ pressed }) => [s.sidebarFolder, browsePath.some(f => f.id === id) && tab === 'browse' && { backgroundColor: C.pale }, pressed && s.pressed]}><Icon name="folder" size={16} /><Text style={s.sidebarLabel}>{catalog.folders[id].name.replace(/\//g, ' / ')}</Text></Pressable>)}</ScrollView>
        <View style={s.sidebarFoot}><Icon name="database" size={16} color={C.accent} /><Text style={s.small}>Your atlas is available offline</Text></View>
      </View>}

      <View style={s.main}>
        <View style={[s.topbar, !wide && { paddingHorizontal: 20 }]}>
          <View style={s.inline}>{!wide && <Icon name="compass" color={C.accent} size={24} />}<Text style={s.topbarTitle}>{wide ? (tab === 'browse' ? 'Explore / The channel map' : 'Personal / My library') : 'Channel Atlas'}</Text></View>
          <View style={s.inline}>{wide && <><View style={s.onlineDot} /><Text style={s.small}>{saveError ? 'Save failed' : saving ? 'Saving…' : 'On this device'}</Text></>}<AccountButton /></View>
        </View>
        {saveError && <Pressable accessibilityRole="button" onPress={() => setLibrary(l => ({ ...l }))} style={s.errorBanner}><Text style={{ color: C.red }}>Changes haven’t saved. Tap to retry.</Text></Pressable>}
        <FlatList ref={list} key={`${tab}-${folderId}-${collectionId}`} data={rows} keyExtractor={r => `${r.kind}-${r.id}`} initialNumToRender={16} maxToRenderPerBatch={16} windowSize={5} keyboardShouldPersistTaps="handled" contentContainerStyle={[s.listContent, { paddingHorizontal: wide ? 40 : 20 }]}
          ListHeaderComponent={<View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.breadcrumbs}>
              {(tab === 'browse' ? browsePath : [{ id: 'library', name: 'My library' }, ...collectionPath]).map((f, i, all) => <View key={f.id} style={s.inline}>{i > 0 && <Icon name="chevron-right" size={14} />}<Pressable accessibilityRole="button" onPress={() => { if (tab === 'browse') setFolderId(f.id); else setCollectionId(f.id === 'library' ? null : f.id); setQuery(''); }} style={s.crumb}><Text style={[s.small, i === all.length - 1 && { color: C.accent, fontWeight: '600' }]}>{i === 0 && tab === 'browse' ? 'All topics' : f.name}</Text></Pressable></View>)}
            </ScrollView>
            <View style={s.hero}><Text style={s.kicker}>{tab === 'browse' ? 'LESS SCROLLING. MORE DISCOVERY.' : 'COLLECT WHAT MOVES YOU.'}</Text><Text style={[s.title, !wide && { fontSize: 34, lineHeight: 41 }]}>{title}</Text><Text style={s.body}>{subtitle}</Text>
              {tab === 'browse' && folderId === ROOT && !hasQuery && <View style={s.stats}><View style={s.stat}><Text style={s.statNumber}>{fmt(catalog.stats.channels)}</Text><Text style={s.small}>channels to discover</Text></View><View style={s.statDivider} /><View style={s.stat}><Text style={s.statNumber}>{fmt(catalog.stats.folders - 1)}</Text><Text style={s.small}>organized folders</Text></View><View style={[s.heroCompass, !wide && { display: 'none' }]}><Icon name="compass" size={64} color={C.accent} /></View></View>}
            </View>
            <View style={s.search}><Icon name="search" /><TextInput accessibilityLabel={tab === 'browse' ? 'Search channels and topics' : 'Search bookmarked channels'} placeholder={tab === 'browse' ? 'Search channels, topics, or a new obsession…' : 'Search your saved channels…'} placeholderTextColor={C.muted} value={query} onChangeText={setQuery} style={s.searchInput} autoCapitalize="none" autoCorrect={false} returnKeyType="search" />{query !== '' && <IconButton name="x" label="Clear search" onPress={() => setQuery('')} />}</View>
            {hasQuery && tab === 'browse' && <View style={[s.inline, { marginTop: 12 }]}><Button label="Entire map" subtle={!localSearch ? false : true} onPress={() => setLocalSearch(false)} /><Button label="This folder & subfolders" subtle={localSearch ? false : true} onPress={() => setLocalSearch(true)} /></View>}
            <View style={s.sectionHeading}><View style={{ flex: 1 }}><Text style={s.sectionTitle}>{hasQuery ? `${fmt(channelRows)} results` : tab === 'browse' ? (folderId === ROOT ? 'Pick a direction' : 'Inside this folder') : collection?.name ?? 'Saved for later'}</Text><Text style={s.small}>{hasQuery ? 'Matches channel names, aliases, and mindmap paths' : `${fmt(rows.filter(r => r.kind === 'folder').length)} folders · ${fmt(channelRows)} ${tab === 'library' ? 'saved channels' : 'channels'}`}</Text></View>{tab === 'library' && <IconButton name="folder-plus" label="Create folder" onPress={() => openDialog({ type: 'create' })} />}{tab === 'library' && collection && <><IconButton name="edit-2" label="Rename folder" onPress={() => openDialog({ type: 'rename', folder: collection })} /><IconButton name="trash-2" label="Delete folder" onPress={() => openDialog({ type: 'delete', folder: collection })} /></>}</View>
          </View>}
          renderItem={({ item, index }) => {
            if (item.kind === 'folder') {
              const f = tab === 'browse' ? catalog.folders[item.id] : library.collections.find(c => c.id === item.id)!;
              const count = tab === 'browse' ? catalog.folders[item.id].channelCount : Object.values(library.bookmarks).filter(ids => ids.includes(item.id)).length;
              return <Pressable accessibilityRole="button" accessibilityLabel={`Open ${f.name}, ${fmt(count)} channels`} onPress={() => openFolder(item.id)} style={({ pressed }) => [s.folderRow, pressed && s.pressed]}><View style={[s.folderIcon, { backgroundColor: index % 3 === 0 ? C.soft : C.pale }]}><Icon name="folder" size={24} color={C.accent} /></View><View style={s.rowText}><Text style={s.rowTitle}>{f.name}</Text><Text style={s.small}>{fmt(count)} {tab === 'browse' ? 'channel listings in this branch' : 'saved channels'}{tab === 'browse' && catalog.folders[item.id].folderIds.length > 0 ? ` · ${catalog.folders[item.id].folderIds.length} subfolders` : ''}</Text></View><Icon name="chevron-right" size={18} /></Pressable>;
            }
            const channel = catalog.channels[item.id];
            const saved = Object.hasOwn(library.bookmarks, channel.id);
            const path = folderPath(catalog, channel.folderIds[0]).slice(1).map(f => f.name).join(' / ');
            return <View style={s.channelRow}><Pressable accessibilityRole="link" accessibilityLabel={`${channel.url ? 'Open' : 'Find'} ${channel.name} on YouTube`} onPress={() => openChannel(channel)} style={({ pressed }) => [s.channelMain, pressed && s.pressed]}><View style={s.avatar}><Text style={s.avatarText}>{channel.name.slice(0, 1).toLocaleUpperCase()}</Text></View><View style={s.rowText}><Text style={s.rowTitle}>{channel.name}</Text><Text numberOfLines={2} style={s.small}>{path || 'Channel map'}</Text><Text style={[s.channelLink, !channel.url && { color: C.red }]}>{channel.url ? 'Open channel' : 'Source link missing · Find on YouTube'}<Text> ↗</Text></Text></View></Pressable><View style={s.channelActions}><IconButton name="folder-plus" label={`Add ${channel.name} to folders`} onPress={() => openDialog({ type: 'assign', channel })} /><IconButton name="bookmark" active={saved} label={`${saved ? 'Remove bookmark for' : 'Bookmark'} ${channel.name}`} onPress={() => { setLibrary(l => toggleBookmark(l, channel.id)); setMessage(saved ? 'Bookmark removed' : 'Saved to your library'); }} /></View></View>;
          }}
          ListEmptyComponent={<View style={s.empty}><View style={s.emptyIcon}><Icon name={hasQuery ? 'search' : 'bookmark'} size={32} color={C.accent} /></View><Text style={s.sectionTitle}>{hasQuery ? 'No channels found' : tab === 'library' ? 'Make room for your favorites.' : 'This branch has no channels yet.'}</Text><Text style={[s.body, { textAlign: 'center' }]}>{hasQuery ? 'Try a channel name or a broader topic.' : tab === 'library' ? 'Tap the bookmark beside any channel, then organize it into folders.' : 'The original mindmap includes this empty folder.'}</Text>{tab === 'library' && !hasQuery && <Button label="Explore channels" icon="compass" onPress={() => switchTab('browse')} />}</View>}
          ListFooterComponent={<View style={s.listFoot}><Icon name="git-branch" size={14} /><Text style={s.small}>Organized from the original FreeMind map</Text></View>}
        />
        {!!message && <View accessibilityLiveRegion="polite" style={s.toast}><Text style={{ color: C.paper }}>{message}</Text></View>}
        {!wide && <View style={s.bottomNav}>{(['browse', 'library'] as const).map(t => <Pressable key={t} accessibilityRole="tab" accessibilityState={{ selected: tab === t }} onPress={() => switchTab(t)} style={({ pressed }) => [s.bottomTab, pressed && s.pressed]}><Icon name={t === 'browse' ? 'compass' : 'bookmark'} color={tab === t ? C.accent : C.muted} /><Text style={[s.small, tab === t && { color: C.accent, fontWeight: '700' }]}>{t === 'browse' ? 'Explore' : `My library (${Object.keys(library.bookmarks).length})`}</Text></Pressable>)}</View>}
      </View>
    </View>

    <Modal visible={!!dialog} transparent animationType="none" onRequestClose={() => setDialog(null)}>
      <KeyboardAvoidingView style={s.scrim} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View accessibilityViewIsModal style={s.dialog}>
          <View style={s.sectionHeading}><Text accessibilityRole="header" style={[s.sectionTitle, { flex: 1 }]}>{dialog?.type === 'assign' ? 'Give it a home' : dialog?.type === 'delete' ? 'Delete folder?' : dialog?.type === 'rename' ? 'Rename folder' : 'A new collection'}</Text><IconButton name="x" label="Close dialog" onPress={() => setDialog(null)} /></View>
          {(dialog?.type === 'create' || dialog?.type === 'rename') && <><Text style={s.body}>In {dialog.type === 'rename' ? 'your library' : collection?.name ?? 'My library'}</Text><Text style={[s.small, { marginTop: 20, marginBottom: 8 }]}>Folder name</Text><TextInput autoFocus accessibilityLabel="Folder name" value={name} maxLength={80} onChangeText={v => { setName(v); setFormError(''); }} onSubmitEditing={submitFolder} style={s.nameInput} placeholder="e.g. Weekend rabbit holes" placeholderTextColor={C.muted} />{!!formError && <Text accessibilityRole="alert" style={{ color: C.red, marginTop: 8 }}>{formError}</Text>}<View style={s.dialogButtons}><Button label="Cancel" subtle onPress={() => setDialog(null)} /><Button label={dialog.type === 'rename' ? 'Save name' : 'Create folder'} onPress={submitFolder} /></View></>}
          {dialog?.type === 'delete' && <><Text style={s.body}>Delete “{dialog.folder.name}” and its subfolders? Your channel bookmarks will stay in My library.</Text><View style={s.dialogButtons}><Button label="Keep folder" subtle onPress={() => setDialog(null)} /><Button label="Delete folder" danger onPress={() => { const id = dialog.folder.id; setLibrary(l => deleteCollection(l, id)); setCollectionId(dialog.folder.parentId); setDialog(null); }} /></View></>}
          {dialog?.type === 'assign' && <><Text style={s.body}>{dialog.channel.name}</Text><Text style={[s.small, { marginTop: 8, marginBottom: 16 }]}>Choose as many folders as you like. Selecting a folder also bookmarks this channel.</Text><FlatList style={{ maxHeight: 330 }} data={library.collections} keyExtractor={c => c.id} ListEmptyComponent={<Text style={s.body}>Create a folder in My library to start organizing.</Text>} renderItem={({ item }) => {
            const selected = library.bookmarks[dialog.channel.id]?.includes(item.id) ?? false;
            const parts = [item.name]; let p = item.parentId;
            while (p) { const parent = library.collections.find(c => c.id === p); if (!parent) break; parts.unshift(parent.name); p = parent.parentId; }
            return <Pressable accessibilityRole="checkbox" accessibilityLabel={parts.join(' / ')} accessibilityState={{ checked: selected }} onPress={() => setLibrary(l => assignCollection(l, dialog.channel.id, item.id))} style={({ pressed }) => [s.choice, pressed && s.pressed]}><Icon name="folder" color={C.accent} /><Text style={[s.body, { flex: 1 }]}>{parts.join(' / ')}</Text><Icon name={selected ? 'check-square' : 'square'} color={C.accent} /></Pressable>;
          }} /><View style={s.dialogButtons}>{library.collections.length === 0 && <Button label="Create a folder" subtle onPress={() => { setCollectionId(null); openDialog({ type: 'create', channel: dialog.channel }); }} />}<Button label="Done" onPress={() => setDialog(null)} /></View></>}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  </SafeAreaView>;
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg }, shell: { flex: 1, flexDirection: 'row' }, main: { flex: 1, minWidth: 0 }, loading: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 24, backgroundColor: C.bg },
  sidebar: { width: 272, backgroundColor: C.bg, borderRightWidth: 1, borderColor: C.line, padding: 24 }, brand: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 }, brandMark: { width: 40, height: 40, borderRadius: 12, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' }, brandName: { fontSize: 22, letterSpacing: -0.9, fontWeight: '700', color: C.ink }, eyebrow: { fontSize: 10, fontWeight: '700', color: C.muted, letterSpacing: 1.4, marginTop: 4 },
  navGroup: { marginTop: 32, gap: 8 }, navItem: { minHeight: 52, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 10 }, navActive: { backgroundColor: C.pale }, navText: { flex: 1, fontSize: 15, fontWeight: '600', color: C.muted }, count: { fontSize: 12, color: C.accent, fontWeight: '700' }, sidebarFolder: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, paddingHorizontal: 8, borderRadius: 8 }, sidebarLabel: { flex: 1, fontSize: 13, lineHeight: 20, color: C.muted }, sidebarFoot: { flexDirection: 'row', gap: 8, alignItems: 'center', paddingTop: 20, borderTopWidth: 1, borderColor: C.line, marginTop: 16 },
  topbar: { paddingHorizontal: 40, minHeight: 76, gap: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderColor: C.line }, topbarTitle: { fontSize: 13, color: C.muted, fontWeight: '500' }, inline: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }, onlineDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: C.accent },
  listContent: { paddingBottom: 20, width: '100%', maxWidth: 1180, alignSelf: 'center' }, breadcrumbs: { alignItems: 'center', paddingTop: 16, paddingBottom: 8 }, crumb: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 4 }, hero: { paddingTop: 20, paddingBottom: 28 }, kicker: { color: C.accent, fontSize: 10, letterSpacing: 1.8, fontWeight: '700', marginBottom: 16 }, title: { fontSize: 43, lineHeight: 50, letterSpacing: -1.8, color: C.ink, fontWeight: '600', marginBottom: 12 }, body: { color: C.muted, fontSize: 16, lineHeight: 25 }, small: { color: C.muted, fontSize: 12, lineHeight: 19 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 24, marginTop: 28, borderRadius: 16, padding: 24, backgroundColor: C.pale, overflow: 'hidden' }, stat: { gap: 3 }, statNumber: { color: C.accent, fontSize: 28, fontWeight: '600', letterSpacing: -1 }, statDivider: { height: 40, width: 1, backgroundColor: '#F1C8CB' }, heroCompass: { flex: 1, alignItems: 'flex-end', minWidth: 64 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: '#ADB3BC', borderRadius: 12, paddingLeft: 16, paddingRight: 6, backgroundColor: C.paper, minHeight: 58 }, searchInput: { flex: 1, minWidth: 0, fontSize: 15, color: C.ink, minHeight: 56, paddingVertical: 12 }, sectionHeading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4, marginTop: 28, marginBottom: 16 }, sectionTitle: { fontSize: 21, fontWeight: '600', color: C.ink, lineHeight: 28, marginBottom: 4 },
  folderRow: { flexDirection: 'row', alignItems: 'center', gap: 16, backgroundColor: C.paper, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 16, marginBottom: 10, minHeight: 88 }, folderIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 12 }, rowText: { flex: 1, minWidth: 0, gap: 4 }, rowTitle: { color: C.ink, fontSize: 16, lineHeight: 23, fontWeight: '600' },
  channelRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.paper, borderWidth: 1, borderColor: C.line, borderRadius: 12, marginBottom: 10, paddingRight: 4 }, channelMain: { flex: 1, minWidth: 0, flexDirection: 'row', gap: 12, alignItems: 'center', padding: 14 }, avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: C.pale, justifyContent: 'center', alignItems: 'center' }, avatarText: { fontSize: 20, color: C.accent, fontWeight: '600' }, channelLink: { fontSize: 12, lineHeight: 18, color: C.accent, fontWeight: '600', marginTop: 3 }, channelActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', maxWidth: 96 },
  button: { minHeight: 48, borderRadius: 9, paddingVertical: 12, paddingHorizontal: 16, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 }, primary: { backgroundColor: C.accent }, subtle: { backgroundColor: C.pale }, buttonText: { fontWeight: '600', fontSize: 14 }, pressed: { opacity: 0.65 }, iconButton: { minWidth: 48, minHeight: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  empty: { paddingVertical: 44, paddingHorizontal: 12, alignItems: 'center', gap: 16 }, emptyIcon: { width: 72, height: 72, borderRadius: 24, backgroundColor: C.pale, alignItems: 'center', justifyContent: 'center' }, listFoot: { flexDirection: 'row', gap: 8, justifyContent: 'center', alignItems: 'center', paddingVertical: 24 }, bottomNav: { flexDirection: 'row', backgroundColor: C.paper, borderTopWidth: 1, borderColor: C.line, paddingVertical: 8 }, bottomTab: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', gap: 4 },
  toast: { position: 'absolute', bottom: 92, alignSelf: 'center', maxWidth: '90%', paddingHorizontal: 24, paddingVertical: 14, backgroundColor: C.ink, borderRadius: 12 }, errorBanner: { padding: 12, backgroundColor: '#FFF0F0' }, scrim: { flex: 1, backgroundColor: 'rgba(25,20,20,0.5)', justifyContent: 'center', alignItems: 'center', padding: 20 }, dialog: { backgroundColor: C.paper, borderRadius: 20, padding: 24, width: '100%', maxWidth: 500, maxHeight: '90%' }, nameInput: { minHeight: 52, borderWidth: 1, borderColor: C.muted, borderRadius: 8, padding: 14, fontSize: 16, color: C.ink }, dialogButtons: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 12, marginTop: 24 }, choice: { minHeight: 56, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderColor: C.line },
});
