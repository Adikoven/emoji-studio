/*
 * Emoji Studio — persistent state & media storage.
 *
 * Premiere Pro only accepts drag-and-drop from plugins that use the
 * "localFileSystem": "request" permission, so Emoji Studio cannot write
 * anywhere on disk by itself. Instead, the user chooses a folder ONCE; Emoji
 * Studio creates "Emoji Studio" inside it and keeps access with a UXP
 * persistent token. All emoji media used in projects lives there, so saved
 * Premiere projects keep working after the plugin is updated or reinstalled.
 *
 * Settings/favourites/recents/collections are stored in that folder
 * ("Emoji Studio settings.json"), in Adobe's plugin-data folder, and in
 * localStorage.
 */
"use strict";
(function () {
  const fs = require("fs");
  const uxp = require("uxp");
  const lfs = uxp.storage.localFileSystem;
  const formats = uxp.storage.formats;

  const STATE_FILE = "plugin-data:/state.json";
  const LS_KEY = "emojiStudio.state.v1";
  const ROOT_KEY = "emojiStudio.root.v1"; // { token, internal }
  const ROOT_FILE = "plugin-data:/root.json";
  const SETTINGS_NAME = "Emoji Studio settings.json";

  const DEFAULTS = {
    settings: {
      style: "fluent3d",
      duration: 3,
      size: 25, // % of the frame's short side
      track: -1, // -1 = automatic
      thumb: 56,
      tone: 0,
      storage: "",
    },
    favorites: [],
    recents: [],
    collections: [{ id: "c1", name: "My Collection", items: [] }],
    packs: [],
    savedAt: 0,
  };

  let state = JSON.parse(JSON.stringify(DEFAULTS));
  let saveTimer = null;
  let rootEntry = null; // Folder entry of "...\Emoji Studio"

  function merge(raw) {
    const s = JSON.parse(JSON.stringify(DEFAULTS));
    if (!raw || typeof raw !== "object") return s;
    Object.assign(s.settings, raw.settings || {});
    for (const k of ["favorites", "recents", "collections", "packs"]) if (Array.isArray(raw[k])) s[k] = raw[k];
    s.savedAt = raw.savedAt || 0;
    if (!s.collections.length) s.collections = JSON.parse(JSON.stringify(DEFAULTS.collections));
    return s;
  }

  async function load() {
    let raw = null;
    try {
      raw = JSON.parse(await fs.readFile(STATE_FILE, { encoding: "utf-8" }));
    } catch (e) {
      raw = null;
    }
    try {
      const ls = JSON.parse(localStorage.getItem(LS_KEY) || "null");
      if (ls && (!raw || (ls.savedAt || 0) > (raw.savedAt || 0))) raw = ls;
    } catch (e) {
      /* ignore */
    }
    state = merge(raw);
    return state;
  }

  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 300);
  }

  async function flush() {
    state.savedAt = Date.now();
    const text = JSON.stringify(state);
    try {
      localStorage.setItem(LS_KEY, text);
    } catch (e) {
      /* ignore */
    }
    try {
      await fs.writeFile(STATE_FILE, text, { encoding: "utf-8" });
    } catch (e) {
      /* ignore */
    }
    if (rootEntry) {
      try {
        const f = await rootEntry.createFile(SETTINGS_NAME, { overwrite: true });
        await f.write(text);
      } catch (e) {
        /* ignore */
      }
    }
  }

  // ------------------------------------------------------------ media folder (root)
  function hasRoot() {
    return !!rootEntry;
  }
  function rootPath() {
    return rootEntry ? rootEntry.nativePath.replace(/\\+$/, "") : "";
  }

  async function child(folder, name) {
    try {
      return await folder.getEntry(name);
    } catch (e) {
      return null;
    }
  }
  async function childFolder(folder, name) {
    const c = await child(folder, name);
    if (c && c.isFolder) return c;
    return folder.createFolder(name);
  }

  async function rememberRoot(info) {
    const text = JSON.stringify(info);
    try {
      localStorage.setItem(ROOT_KEY, text);
    } catch (e) {}
    try {
      await fs.writeFile(ROOT_FILE, text, { encoding: "utf-8" });
    } catch (e) {}
  }
  async function recallRoot() {
    let info = null;
    try {
      info = JSON.parse(localStorage.getItem(ROOT_KEY) || "null");
    } catch (e) {}
    if (!info) {
      try {
        info = JSON.parse(await fs.readFile(ROOT_FILE, { encoding: "utf-8" }));
      } catch (e) {}
    }
    return info;
  }

  /** After a root is set: adopt settings saved there if they are newer (e.g. after a reinstall). */
  async function adoptRootSettings() {
    state.settings.storage = rootPath();
    try {
      const f = await child(rootEntry, SETTINGS_NAME);
      if (f) {
        const raw = JSON.parse(await f.read());
        if (raw && (raw.savedAt || 0) > (state.savedAt || 0)) {
          state = merge(raw);
          state.settings.storage = rootPath();
        }
      }
    } catch (e) {}
    save();
  }

  /** Restores access to the chosen media folder from the saved persistent token. */
  async function initRoot() {
    rootEntry = null;
    const info = await recallRoot();
    if (!info) return false;
    try {
      let base;
      if (info.internal) base = await lfs.getDataFolder();
      else base = await lfs.getEntryForPersistentToken(info.token);
      if (!base || !base.isFolder) return false;
      rootEntry = info.sub ? await childFolder(base, info.sub) : base;
      await rootEntry.getEntries(); // verifies access
      await adoptRootSettings();
      return true;
    } catch (e) {
      rootEntry = null;
      return false;
    }
  }

  let picking = false; // guard against repeated click events (UXP known issue)
  async function guarded(fn) {
    if (picking) return null;
    picking = true;
    try {
      return await fn();
    } finally {
      picking = false;
    }
  }

  /** Asks the user for a folder; Emoji Studio keeps its files in "<folder>\Emoji Studio". */
  async function chooseRoot() {
    return guarded(async () => {
      const picked = await lfs.getFolder();
      if (!picked) return false;
      const token = await lfs.createPersistentToken(picked);
      const sub = picked.name === "Emoji Studio" ? "" : "Emoji Studio";
      rootEntry = sub ? await childFolder(picked, sub) : picked;
      await rememberRoot({ token, sub });
      await adoptRootSettings();
      ready.clear();
      return true;
    });
  }

  /** Fallback: Adobe's private plugin data folder (removed if the plugin is uninstalled). */
  async function useInternalRoot() {
    const base = await lfs.getDataFolder();
    rootEntry = await childFolder(base, "Media");
    await rememberRoot({ internal: true, sub: "Media" });
    await adoptRootSettings();
    ready.clear();
    return true;
  }

  function requireRoot() {
    if (!rootEntry) {
      const e = new Error("Choose a folder for your emoji files first (Settings › Storage).");
      e.needsRoot = true;
      throw e;
    }
  }

  /** Folder entry for a list of sub-folder names under the root (created if missing). */
  async function dirOf(parts) {
    requireRoot();
    let f = rootEntry;
    for (const p of parts) f = await childFolder(f, p);
    return f;
  }

  /** Reads a file that lives inside the media folder, by native path. */
  async function readBinaryByPath(p) {
    requireRoot();
    const root = rootPath();
    if (!p.toLowerCase().startsWith(root.toLowerCase() + "\\")) throw new Error("File is outside the Emoji Studio folder: " + p);
    const parts = p.slice(root.length + 1).split("\\");
    const name = parts.pop();
    let f = rootEntry;
    for (const d of parts) {
      f = await child(f, d);
      if (!f) throw new Error("Missing folder: " + d);
    }
    const file = await child(f, name);
    if (!file) throw new Error("Missing file: " + p);
    return file.read({ format: formats.binary });
  }

  // ------------------------------------------------------------ favourites/recents
  function isFav(key) {
    return state.favorites.includes(key);
  }
  function toggleFav(key) {
    const i = state.favorites.indexOf(key);
    if (i >= 0) state.favorites.splice(i, 1);
    else state.favorites.unshift(key);
    save();
    return i < 0;
  }
  function addRecent(ref) {
    const id = refId(ref);
    state.recents = [ref].concat(state.recents.filter((r) => refId(r) !== id)).slice(0, 80);
    save();
  }
  function refId(r) {
    return r.f ? "f:" + r.f : r.s + ":" + r.k;
  }

  // ------------------------------------------------------------ paths & files
  function slug(s) {
    return String(s || "emoji")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "emoji";
  }
  function join() {
    return Array.from(arguments).join("\\").replace(/\\{2,}/g, "\\");
  }
  function safeName(n) {
    return String(n).replace(/[<>:"/\\|?*]+/g, "_");
  }

  /** Stable on-disk location for a library emoji (style folder + readable name). */
  function mediaPath(style, key, label) {
    return join(rootPath(), style.name, `${slug(label)}_${key}.${style.ext}`);
  }

  const inflight = new Map();
  const ready = new Set(); // media files known to exist (no sync file APIs in Premiere's UXP)

  /** Writes a library asset to the media folder if it is not there yet. */
  async function ensureMedia(style, key, label) {
    requireRoot();
    const dest = mediaPath(style, key, label);
    if (ready.has(dest)) return dest;
    if (inflight.has(dest)) return inflight.get(dest);
    const job = (async () => {
      const dir = await dirOf([style.name]);
      const name = dest.split("\\").pop();
      const existing = await child(dir, name);
      if (!existing) {
        const bytes = await window.ES.pak.assetBytes(style.id, key);
        const f = await dir.createFile(name, { overwrite: true });
        await f.write(bytes, { format: formats.binary });
      }
      ready.add(dest);
      return dest;
    })();
    inflight.set(dest, job);
    try {
      return await job;
    } finally {
      inflight.delete(dest);
    }
  }

  /** For drag-start (which cannot wait): the file must already have been written on hover. */
  function readyMediaSync(style, key, label) {
    if (!rootEntry) return null;
    const dest = mediaPath(style, key, label);
    return ready.has(dest) ? dest : null;
  }
  function markReady(p) {
    ready.add(p);
  }

  // ------------------------------------------------------------ image helpers
  /** Reads width/height from a PNG or GIF header. */
  async function imageSize(p) {
    try {
      const buf = new Uint8Array(await readBinaryByPath(p));
      if (buf[0] === 0x89 && buf[1] === 0x50) {
        const dv = new DataView(buf.buffer, buf.byteOffset);
        return { w: dv.getUint32(16), h: dv.getUint32(20) };
      }
      if (buf[0] === 0x47 && buf[1] === 0x49) return { w: buf[6] | (buf[7] << 8), h: buf[8] | (buf[9] << 8) };
      if (buf[0] === 0xff && buf[1] === 0xd8) {
        let i = 2;
        while (i < buf.length) {
          if (buf[i] !== 0xff) break;
          const m = buf[i + 1];
          const len = (buf[i + 2] << 8) | buf[i + 3];
          if (m >= 0xc0 && m <= 0xc3) return { h: (buf[i + 5] << 8) | buf[i + 6], w: (buf[i + 7] << 8) | buf[i + 8] };
          i += 2 + len;
        }
      }
    } catch (e) {
      /* unknown */
    }
    return { w: 512, h: 512 };
  }

  const dataUrlCache = new Map();
  /** Returns a data: URL for an image in the media folder (custom/pack thumbnails). */
  async function dataUrl(p) {
    if (dataUrlCache.has(p)) return dataUrlCache.get(p);
    const buf = new Uint8Array(await readBinaryByPath(p));
    let bin = "";
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    const ext = p.toLowerCase().split(".").pop();
    const mime = ext === "gif" ? "image/gif" : ext === "jpg" || ext === "jpeg" ? "image/jpeg" : "image/png";
    const url = `data:${mime};base64,${btoa(bin)}`;
    if (dataUrlCache.size > 400) dataUrlCache.delete(dataUrlCache.keys().next().value);
    dataUrlCache.set(p, url);
    return url;
  }

  function contentType(p) {
    const ext = p.toLowerCase().split(".").pop();
    return { png: "image/png", gif: "image/gif", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", mov: "video/quicktime", mp4: "video/mp4" }[ext] || "image/png";
  }

  // Same form Premiere's own Creative Copilot panel uses for drag-and-drop:
  // file:///C:/path/with spaces/file.png
  function fileUri(p) {
    const s = String(p).replace(/\\/g, "/");
    return "file://" + (s.startsWith("/") ? "" : "/") + s;
  }

  // ------------------------------------------------------------ pickers & imports
  async function pickFolderEntry() {
    return guarded(() => lfs.getFolder());
  }

  async function pickImages() {
    const r = await guarded(() => lfs.getFileForOpening({ allowMultiple: true, types: ["png", "gif", "jpg", "jpeg"] }));
    return Array.isArray(r) ? r : r ? [r] : [];
  }

  async function uniqueName(dir, name) {
    let base = safeName(name);
    let cand = base;
    let n = 1;
    while (await child(dir, cand)) {
      const dot = base.lastIndexOf(".");
      cand = `${base.slice(0, dot)} (${n++})${base.slice(dot)}`;
    }
    return cand;
  }

  /** Imports user PNG/GIF/JPG file entries into a custom collection. */
  async function importCustomFiles(collection, entries) {
    const dir = await dirOf(["Custom", slug(collection.name)]);
    const added = [];
    for (const e of entries) {
      const bytes = await e.read({ format: formats.binary });
      const name = await uniqueName(dir, e.name);
      const f = await dir.createFile(name, { overwrite: true });
      await f.write(bytes, { format: formats.binary });
      const item = { f: join(rootPath(), "Custom", slug(collection.name), name), n: e.name.replace(/\.[^.]+$/, "") };
      collection.items.unshift(item);
      added.push(item);
    }
    save();
    return added;
  }

  /** Maps a file name such as "1f602.png", "emoji_u1f44d_1f3fb.png" or "😂.png" to a library key. */
  function keyFromFileName(name) {
    const base = name.replace(/\.[^.]+$/, "");
    const cps = Array.from(base).map((c) => c.codePointAt(0));
    if (cps.some((c) => c > 0x2000)) {
      return cps
        .filter((c) => c !== 0xfe0f && c > 0x7f)
        .map((c) => c.toString(16))
        .join("-");
    }
    const m = base.toLowerCase().match(/([0-9a-f]{2,6}(?:[-_ ][0-9a-f]{2,6})*)$/) || base.toLowerCase().match(/u?([0-9a-f]{4,6}(?:[-_ ]u?[0-9a-f]{2,6})*)/);
    if (!m) return null;
    return m[1]
      .split(/[-_ ]+/)
      .map((h) => h.replace(/^u/, ""))
      .filter((h) => h && h !== "fe0f")
      .map((h) => parseInt(h, 16).toString(16))
      .join("-");
  }

  /** Imports a folder of emoji images the user owns (e.g. Apple/WhatsApp) as a style pack. */
  async function importPack(folder, name, validKeys, onProgress) {
    const entries = (await folder.getEntries()).filter((e) => e.isFile && /\.(png|gif)$/i.test(e.name));
    const id = "pack" + Date.now().toString(36);
    const dir = await dirOf(["Packs", slug(name)]);
    const keys = {};
    let i = 0;
    for (const e of entries) {
      i++;
      const key = keyFromFileName(e.name);
      if (!key || !validKeys.has(key) || keys[key]) continue;
      const fname = key + "." + e.name.split(".").pop().toLowerCase();
      const bytes = await e.read({ format: formats.binary });
      const f = await dir.createFile(fname, { overwrite: true });
      await f.write(bytes, { format: formats.binary });
      keys[key] = fname;
      if (onProgress && i % 50 === 0) onProgress(i, entries.length);
    }
    const pack = { id, name, dir: join(rootPath(), "Packs", slug(name)), keys };
    if (Object.keys(keys).length) {
      state.packs.push(pack);
      save();
    }
    return { pack, matched: Object.keys(keys).length, total: entries.length };
  }

  window.ES = window.ES || {};
  window.ES.store = {
    load,
    save,
    flush,
    get state() {
      return state;
    },
    hasRoot,
    rootPath,
    initRoot,
    chooseRoot,
    useInternalRoot,
    isFav,
    toggleFav,
    addRecent,
    refId,
    mediaPath,
    ensureMedia,
    readyMediaSync,
    markReady,
    imageSize,
    dataUrl,
    contentType,
    fileUri,
    pickFolderEntry,
    pickImages,
    importCustomFiles,
    importPack,
    keyFromFileName,
    join,
    slug,
  };
})();
