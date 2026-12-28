// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 BANKON. All rights preserved.
/* scalp-files.js: an imported site, handed from permascalp.html to the minter inside this browser (IndexedDB). One at a time. */
const open = () => new Promise((res, rej) => { const r = indexedDB.open('permascalp', 1); r.onupgradeneeded = () => r.result.createObjectStore('site'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const run = async (mode, f) => { const db = await open(); try { return await new Promise((res, rej) => { const t = db.transaction('site', mode), q = f(t.objectStore('site')); t.oncomplete = () => res(q.result); t.onerror = t.onabort = () => rej(t.error); }); } finally { db.close(); } };
/** site = { source, files: [{ path, type, size, blob }] } */
export const save = (site) => run('readwrite', (s) => s.put(site, 'last'));
export const load = async () => { try { return (await run('readonly', (s) => s.get('last'))) || null; } catch (e) { return null; } };
export const forget = () => run('readwrite', (s) => s.delete('last'));
