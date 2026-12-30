/* Emoji Studio — panel UI. */
"use strict";
(function () {
  const ES = window.ES;
  const store = ES.store;
  const pr = ES.premiere;
  const $ = (id) => document.getElementById(id);

  // ------------------------------------------------------------ state
  let lib = null; // library.json
  let styleById = {};
  let byKey = {}; // key -> emoji (base and skin variants -> base)
  let validKeys = new Set();
  let category = "all";
  let animatedOnly = false;
  let query = "";
  let items = []; // current grid items: { e, s, k, f?, n?, fb? }
  let selected = -1;
  let hovered = -1;
  let busy = false;
  let collectionId = null;
  let nameMode = null; // "new" | "rename"
  const FALLBACK = ["noto", "twemoji", "openmoji", "fluent3d", "noto3d", "fluentcolor", "fluentflat"];

  const CATS = [
    { id: "favorites", icon: "2b50", tip: "Favourites" },
    { id: "recent", icon: "1f552", tip: "Recently used" },
    { id: "all", label: "All", tip: "All emojis" },
    { id: "smileys", g: 0, icon: "1f600", tip: "Smileys & emotions" },
    { id: "people", g: 1, icon: "1f44b", tip: "People & gestures" },
    { id: "animals", g: 3, icon: "1f43b", tip: "Animals & nature" },
    { id: "hearts", icon: "2764", tip: "Hearts & love" },
    { id: "food", g: 4, icon: "1f354", tip: "Food & drinks" },
    { id: "travel", g: 5, icon: "2708", tip: "Travel & places" },
    { id: "activities", g: 6, icon: "26bd", tip: "Activities" },
    { id: "objects", g: 7, icon: "1f4a1", tip: "Objects" },
    { id: "symbols", g: 8, icon: "1f523", tip: "Symbols" },
    { id: "flags", g: 9, icon: "1f3c1", tip: "Flags" },
    { id: "collections", icon: "1f4c1", tip: "My collections & custom images" },
  ];
  const TONES = ["#ffcb3d", "#f7dece", "#e0bb95", "#bf8f68", "#9b643d", "#594539"];
  const TONE_NAMES = ["Default", "Light", "Medium-light", "Medium", "Medium-dark", "Dark"];

  const S = () => store.state.settings;

  // ------------------------------------------------------------ status
  let statusTimer = null;
  function status(msg, kind) {
    const el = $("status");
    el.textContent = msg || "";
    el.className = "status" + (kind ? " " + kind : "");
    clearTimeout(statusTimer);
    if (msg && kind !== "err") statusTimer = setTimeout(() => (el.textContent = ""), 6000);
  }
  function errText(e) {
    if (!e) return "Unknown error";
    return e.message || String(e);
  }

  // ------------------------------------------------------------ styles
  function allStyles() {
    const packs = store.state.packs.map((p) => ({ id: p.id, name: p.name, ext: "png", size: 0, pack: p }));
    return lib.styles.concat(packs);
  }
  function currentStyleId() {
    return animatedOnly ? "animated" : S().style;
  }
  function styleHas(styleId, key) {
    const st = styleById[styleId];
    if (!st) return false;
    if (st.pack) return !!st.pack.keys[key];
    const e = byKey[key];
    if (!e) return false;
    if (e.k === key) return (e.m & st.bit) !== 0;
    const v = (e.sk || []).find((x) => x.k === key);
    return !!v && (v.m & st.bit) !== 0;
  }
  /** Resolves which style/key to show for an emoji given style, tone and fallbacks. */
  function resolve(e) {
    const sid = currentStyleId();
    let key = e.k;
    const tone = S().tone;
    if (tone && e.sk) {
      const v = e.sk.find((x) => x.tone === tone);
      if (v && (styleHas(sid, v.k) || FALLBACK.some((f) => styleHas(f, v.k)))) key = v.k;
    }
    if (styleHas(sid, key)) return { s: sid, k: key, fb: false };
    if (animatedOnly) return null;
    if (key !== e.k && styleHas(sid, e.k)) return { s: sid, k: e.k, fb: false };
    for (const f of FALLBACK) if (styleHas(f, key)) return { s: f, k: key, fb: true };
    return null;
  }
  /** Synchronous thumbnail if already decoded, else null (loaded async). */
  function thumbSrc(it) {
    const st = styleById[it.s];
    if (st && st.pack) return null;
    return ES.pak.cachedThumb(it.s, it.k);
  }

  // ------------------------------------------------------------ list building
  function buildItems() {
    let list;
    const sid = currentStyleId();
    if (category === "recent") {
      items = store.state.recents
        .map((r) => {
          if (r.f) return { f: r.f, n: r.n };
          const e = byKey[r.k];
          if (!e || !styleById[r.s]) return null;
          return { e, s: r.s, k: r.k };
        })
        .filter(Boolean);
      if (query) items = items.filter((it) => (it.e ? ES.search.search(lib, query, [it.e]).length : it.n.toLowerCase().includes(query.toLowerCase())));
      return finish();
    }
    if (category === "collections") {
      const col = currentCollection();
      items = (col ? col.items : [])
        .map((r) => {
          if (r.f) return { f: r.f, n: r.n };
          const e = byKey[r.k];
          if (!e) return null;
          const s = styleById[r.s] ? r.s : sid;
          return { e, s, k: r.k };
        })
        .filter(Boolean);
      if (query) items = items.filter((it) => (it.e ? ES.search.search(lib, query, [it.e]).length : it.n.toLowerCase().includes(query.toLowerCase())));
      return finish();
    }
    if (category === "favorites") list = store.state.favorites.map((k) => byKey[k]).filter(Boolean);
    else if (category === "hearts") list = lib.emojis.filter((e) => e._heart);
    else {
      const c = CATS.find((x) => x.id === category);
      list = c && c.g !== undefined ? lib.emojis.filter((e) => e.g === c.g) : lib.emojis;
    }
    if (query) list = ES.search.search(lib, query, list);
    items = [];
    for (const e of list) {
      const r = resolve(e);
      if (r) items.push({ e, s: r.s, k: r.k, fb: r.fb });
    }
    return finish();

    function finish() {
      selected = -1;
      $("count").textContent = items.length.toLocaleString() + (items.length === 1 ? " emoji" : " emojis");
      const emptyEl = $("empty");
      if (!items.length) {
        emptyEl.classList.remove("hidden");
        emptyEl.textContent =
          category === "favorites" ? "No favourites yet. Select an emoji and click ☆ to add it."
          : category === "recent" ? "Emojis you place will appear here."
          : category === "collections" ? "This collection is empty. Use “Import images…” to add your own PNGs, or click ＋ on any emoji."
          : query ? `No emojis match “${query}”. Try a simpler word.`
          : "No emojis available in this style.";
      } else emptyEl.classList.add("hidden");
      $("grid").scrollTop = 0;
      layout(true);
    }
  }

  // ------------------------------------------------------------ virtual grid
  const pool = [];
  let pressedIndex = -1;
  let cols = 1;
  let cellSize = 56;
  let lastWidth = 0;

  function makeCell() {
    const d = document.createElement("div");
    d.className = "cell";
    d.setAttribute("draggable", "true");
    const img = document.createElement("img");
    d.appendChild(img);
    const fb = document.createElement("div");
    fb.className = "fb";
    d.appendChild(fb);
    const badge = document.createElement("div");
    badge.className = "badge";
    badge.textContent = "GIF";
    d.appendChild(badge);
    // Manual double-click detection (works the same in every UXP version).
    let lastClick = 0;
    let lastIdx = -1;
    d.addEventListener("click", () => {
      const now = Date.now();
      if (now - lastClick < 450 && lastIdx === d._i) {
        lastClick = 0;
        if (Date.now() - lastInsertAt > 600) insertIndex(d._i);
        return;
      }
      lastClick = now;
      lastIdx = d._i;
      select(d._i, true);
    });
    // UXP delivers a native dblclick instead of a second click.
    d.addEventListener("dblclick", () => {
      if (Date.now() - lastInsertAt > 600) insertIndex(d._i);
    });
    d.addEventListener("mouseover", () => {
      if (hovered !== d._i) hover(d._i);
    });
    // UXP fires dragstart on whatever cell is under the pointer once the drag
    // begins, so remember the cell that was actually pressed.
    d.addEventListener("mousedown", () => {
      pressedIndex = d._i;
      prepareDrag(d._i);
    });
    d.addEventListener("dragstart", (ev) => dragStart(ev, pressedIndex >= 0 ? pressedIndex : d._i));
    d.addEventListener("dragend", () => (pressedIndex = -1));
    $("grid").appendChild(d);
    return d;
  }

  function layout(force) {
    const grid = $("grid");
    const w = grid.clientWidth || grid.offsetWidth || 300;
    cellSize = S().thumb + 12;
    cols = Math.max(1, Math.floor((w - 4) / cellSize));
    const rows = Math.ceil(items.length / cols);
    $("spacer").style.height = rows * cellSize + 8 + "px";
    lastWidth = w;
    render(force);
  }

  let lastRange = "";
  function render(force) {
    const grid = $("grid");
    const h = grid.clientHeight || 400;
    const top = grid.scrollTop;
    const firstRow = Math.max(0, Math.floor(top / cellSize) - 2);
    const lastRow = Math.ceil((top + h) / cellSize) + 2;
    const start = firstRow * cols;
    const end = Math.min(items.length, lastRow * cols);
    const range = start + ":" + end + ":" + cols + ":" + cellSize;
    if (!force && range === lastRange) return;
    lastRange = range;
    const needed = end - start;
    while (pool.length < needed) pool.push(makeCell());
    const img = S().thumb;
    for (let p = 0; p < pool.length; p++) {
      const d = pool[p];
      const i = start + p;
      if (p >= needed) {
        d.style.display = "none";
        continue;
      }
      const it = items[i];
      d.style.display = "flex";
      d._i = i;
      d.style.left = (i % cols) * cellSize + 2 + "px";
      d.style.top = Math.floor(i / cols) * cellSize + 2 + "px";
      d.style.width = cellSize - 4 + "px";
      d.style.height = cellSize - 4 + "px";
      d.className = "cell" + (i === selected ? " sel" : "");
      const im = d.firstChild;
      im.style.width = img + "px";
      im.style.height = img + "px";
      const src = it.f ? null : thumbSrc(it);
      const want = it.f || it.s + "/" + it.k;
      if (im._src !== want) {
        im._src = want;
        if (src) im.src = src;
        else {
          im.src = "";
          loadAsyncThumb(im, it, want);
        }
      }
      d.children[1].style.display = it.fb ? "block" : "none";
      d.children[2].style.display = it.s === "animated" ? "block" : "none";
      d.title = (it.e ? it.e.n : it.n) + (it.fb ? `  (shown in ${styleById[it.s].name} — not available in the selected style)` : "");
    }
  }

  let loggedThumbErr = false;
  async function loadAsyncThumb(im, it, want) {
    try {
      const url = it.f || styleById[it.s].pack ? await store.dataUrl(it.f || assetFilePath(it)) : await ES.pak.thumbUrl(it.s, it.k);
      if (im._src === want) im.src = url;
    } catch (e) {
      if (!loggedThumbErr) {
        loggedThumbErr = true;
        window.ES.dbg("thumbnail failed: " + (e && e.stack ? e.stack : e));
      }
    }
  }

  function assetFilePath(it) {
    const st = styleById[it.s];
    if (st && st.pack) return store.join(st.pack.dir, st.pack.keys[it.k]);
    return null;
  }

  // ------------------------------------------------------------ selection/preview
  function labelOf(it) {
    if (it.f) return it.n;
    const e = it.e;
    if (it.k === e.k) return e.n;
    const v = (e.sk || []).find((x) => x.k === it.k);
    return e.n + (v ? " (" + TONE_NAMES[v.tone].toLowerCase() + " skin tone)" : "");
  }
  function showPreview(i) {
    const it = items[i];
    if (!it) return;
    const im = $("pvImg");
    if (it.f || styleById[it.s].pack) {
      im.src = "";
      store.dataUrl(it.f || assetFilePath(it)).then((u) => (im.src = u)).catch(() => {});
    } else {
      im.src = ES.pak.cachedThumb(it.s, it.k) || "";
      const want = it.s + "/" + it.k;
      im._want = want;
      (it.s === "animated" ? ES.pak.assetUrl("animated", it.k, "image/gif") : ES.pak.thumbUrl(it.s, it.k))
        .then((u) => {
          if (im._want === want) im.src = u;
        })
        .catch(() => {});
    }
    $("pvName").textContent = labelOf(it);
    $("pvMeta").textContent = it.f ? "Custom image" : `${styleById[it.s].name}${it.fb ? " (fallback)" : ""} · ${it.e.c}  · double-click to place · drag to timeline`;
    const fav = it.e && store.isFav(it.e.k);
    $("pvFav").textContent = fav ? "★" : "☆";
    $("pvFav").className = "iconBtn" + (fav ? " on" : "");
    $("pvFav").title = fav ? "Remove from favourites" : "Add to favourites";
    $("pvCollect").title = category === "collections" ? "Remove from this collection" : "Add to collection “" + (currentCollection() || {}).name + "”";
    $("pvCollect").textContent = category === "collections" ? "－" : "＋";
  }
  let dwellTimer = null;
  function hover(i) {
    hovered = i;
    showPreview(i);
    // Write the media file only when the pointer rests on an emoji (likely to be used).
    clearTimeout(dwellTimer);
    dwellTimer = setTimeout(() => {
      if (hovered === i) prefetch(i);
    }, 400);
  }
  function select(i, fromClick) {
    selected = i;
    showPreview(i);
    render(true);
  }
  function activeIndex() {
    return selected >= 0 ? selected : hovered;
  }

  // ------------------------------------------------------------ media resolution
  /** Returns { path, w, h, animated, name, sub } for a grid item, copying media if needed. */
  async function mediaFor(it) {
    if (it.f) {
      const sz = await store.imageSize(it.f);
      return { path: it.f, w: sz.w, h: sz.h, animated: /\.gif$/i.test(it.f), name: it.n, sub: "Custom" };
    }
    const st = styleById[it.s];
    const label = labelOf(it);
    if (st.pack) {
      const src = assetFilePath(it);
      const sz = await store.imageSize(src);
      return { path: src, w: sz.w, h: sz.h, animated: /\.gif$/i.test(src), name: `${label} (${st.name})`, sub: st.name };
    }
    const path = await store.ensureMedia(st, it.k, label);
    return { path, w: st.size, h: st.size, animated: !!st.animated, name: `${label} (${st.name})`, sub: st.name };
  }

  const prefetched = new Set();
  function prefetch(i) {
    const it = items[i];
    if (!it || it.f || prefetched.has(it.s + it.k)) return;
    const st = styleById[it.s];
    if (!st || st.pack) return;
    prefetched.add(it.s + it.k);
    ES.dbg("prefetch start " + it.s + "/" + it.k);
    store
      .ensureMedia(st, it.k, labelOf(it))
      .then((p) => ES.dbg("prefetch ok " + p))
      .catch((e) => {
        ES.dbg("prefetch FAILED " + it.s + "/" + it.k + ": " + (e && e.message ? e.message : e));
        prefetched.delete(it.s + it.k);
      });
  }
  function prepareDrag(i) {
    prefetch(i);
  }

  function dragStart(ev, i) {
    const it = items[i];
    if (!it || !ev.dataTransfer) return;
    try {
      let path, name;
      if (it.f) {
        path = it.f;
        name = it.n;
      } else {
        const st = styleById[it.s];
        name = `${labelOf(it)} (${st.name})`;
        path = st.pack ? assetFilePath(it) : store.readyMediaSync(st, it.k, labelOf(it));
        ES.dbg("dragstart " + it.s + "/" + it.k + " ready=" + path);
        if (!path) {
          prefetch(i);
          ev.preventDefault();
          status("Preparing this emoji — please drag it again.", "warn");
          return;
        }
      }
      const fileName = path.split("\\").pop();
      // Payload format identical to Premiere's own UXP drag source (Creative Copilot).
      const payload = {
        version: "1.0.0",
        source: "com.emojistudio.premiere",
        items: [{ name: fileName, display_name: name, content_type: store.contentType(path), uri: store.fileUri(path) }],
      };
      ev.dataTransfer.setData("text/plain", JSON.stringify(payload));
      ev.dataTransfer.effectAllowed = "copy";
      if (it.e) store.addRecent({ s: it.s, k: it.k });
      else store.addRecent({ f: it.f, n: it.n });
      status("Drop onto the Timeline or Project panel.", "info");
    } catch (e) {
      status("Could not prepare drag: " + errText(e), "err");
    }
  }

  // ------------------------------------------------------------ actions
  let lastInsertAt = 0;
  async function insertIndex(i, importOnly) {
    lastInsertAt = Date.now();
    const it = items[i];
    if (!it) return;
    if (!pr.hasHost()) {
      status("Premiere Pro API not available.", "err");
      return;
    }
    if (busy) {
      status("Still working on the previous emoji…", "warn");
      return;
    }
    busy = true;
    status(importOnly ? "Importing…" : "Placing emoji…", "info");
    ES.dbg("insert start " + (it.f || it.s + "/" + it.k) + " importOnly=" + !!importOnly);
    // Never leave the panel waiting forever: give up after 25 s and recover.
    const withTimeout = (p) =>
      Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("Premiere Pro did not respond in time. Please try again.")), 25000))]);
    try {
      const m = await withTimeout(mediaFor(it));
      ES.dbg("insert media " + m.path);
      if (importOnly) {
        const r = await withTimeout(pr.importToBin(m.path, m.sub, m.name));
        status(r.reused ? "Already in the Emoji Studio bin." : "Imported into the Emoji Studio bin.");
      } else {
        const r = await withTimeout(pr.placeEmoji(m.path, {
          durationSec: S().duration,
          sizePercent: S().size,
          imageWidth: m.w,
          imageHeight: m.h,
          track: S().track,
          subBin: m.sub,
          isAnimated: m.animated,
          displayName: m.name,
        }));
        ES.dbg("insert done " + r.message);
        status(r.message, r.warning ? "warn" : "");
      }
      if (it.e) store.addRecent({ s: it.s, k: it.k });
      else store.addRecent({ f: it.f, n: it.n });
    } catch (e) {
      const msg = errText(e);
      ES.dbg("insert FAILED " + (e && e.stack ? e.stack : msg));
      if (e && e.needsRoot) showSetup();
      status(msg + (e instanceof pr.UserError || (e && e.needsRoot) ? "" : "  — try again, or check Settings › Storage."), "err");
      console.error(e);
    } finally {
      busy = false;
    }
  }

  function currentCollection() {
    const cs = store.state.collections;
    return cs.find((c) => c.id === collectionId) || cs[0];
  }

  function toggleCollect() {
    const i = activeIndex();
    const it = items[i];
    if (!it) return;
    const col = currentCollection();
    if (category === "collections") {
      const id = it.f ? "f:" + it.f : it.s + ":" + it.k;
      col.items = col.items.filter((r) => store.refId(r) !== id);
      store.save();
      buildItems();
      status("Removed from “" + col.name + "”.");
      return;
    }
    const ref = it.f ? { f: it.f, n: it.n } : { s: it.s, k: it.k };
    if (!col.items.some((r) => store.refId(r) === store.refId(ref))) col.items.unshift(ref);
    store.save();
    status("Added to “" + col.name + "”.");
  }

  function toggleFav() {
    const it = items[activeIndex()];
    if (!it || !it.e) {
      status("Custom images can be kept in collections.", "warn");
      return;
    }
    const on = store.toggleFav(it.e.k);
    showPreview(activeIndex());
    status(on ? "Added to favourites." : "Removed from favourites.");
    if (category === "favorites") buildItems();
  }

  // ------------------------------------------------------------ UI setup
  function fillStyleSelects() {
    for (const id of ["styleSelect", "setStyle"]) {
      const sel = $(id);
      sel.innerHTML = "";
      for (const st of allStyles()) {
        if (st.animated && id === "setStyle") continue;
        const o = document.createElement("option");
        o.value = st.id;
        o.textContent = st.name + (st.pack ? " (imported)" : "");
        if (st.id === (id === "styleSelect" ? currentStyleId() : S().style)) o.setAttribute("selected", "selected");
        sel.appendChild(o);
      }
      sel.value = id === "styleSelect" ? currentStyleId() : S().style;
    }
  }

  function buildCats() {
    const wrap = $("cats");
    wrap.innerHTML = "";
    for (const c of CATS) {
      const d = document.createElement("div");
      d.className = "cat" + (c.id === category ? " active" : "");
      d.title = c.tip;
      if (c.icon) {
        const im = document.createElement("img");
        im.width = 20;
        im.height = 20;
        im.style.width = "20px";
        im.style.height = "20px";
        const iconStyle = styleHas(S().style, c.icon) && !styleById[S().style].pack ? S().style : "noto";
        ES.pak.thumbUrl(iconStyle, c.icon).then((u) => (im.src = u)).catch(() => {});
        d.appendChild(im);
      } else {
        const t = document.createElement("div");
        t.className = "txt";
        t.textContent = c.label;
        d.appendChild(t);
      }
      d.addEventListener("click", () => {
        category = c.id;
        buildCats();
        if (category === "collections") $("collectionBar").classList.remove("hidden");
        else $("collectionBar").classList.add("hidden");
        if (category !== "collections") hideNameBar();
        if (category === "collections") fillCollections();
        buildItems();
      });
      wrap.appendChild(d);
    }
  }

  function buildTones() {
    const wrap = $("tones");
    wrap.innerHTML = "";
    TONES.forEach((col, t) => {
      const d = document.createElement("div");
      d.className = "tone" + (S().tone === t ? " active" : "");
      d.style.backgroundColor = col;
      d.title = TONE_NAMES[t] + " skin tone";
      d.addEventListener("click", () => {
        S().tone = t;
        store.save();
        buildTones();
        buildItems();
      });
      wrap.appendChild(d);
    });
  }

  function fillCollections() {
    const sel = $("collectionSelect");
    sel.innerHTML = "";
    const cur = currentCollection();
    collectionId = cur.id;
    for (const c of store.state.collections) {
      const o = document.createElement("option");
      o.value = c.id;
      o.textContent = `${c.name} (${c.items.length})`;
      if (c.id === cur.id) o.setAttribute("selected", "selected");
      sel.appendChild(o);
    }
    sel.value = cur.id;
  }

  function showNameBar(mode) {
    nameMode = mode;
    $("nameBar").classList.remove("hidden");
    $("nameInput").value = mode === "rename" ? currentCollection().name : "";
    $("nameInput").focus();
  }
  function hideNameBar() {
    nameMode = null;
    $("nameBar").classList.add("hidden");
  }
  function commitName() {
    const name = ($("nameInput").value || "").trim();
    if (!name) return hideNameBar();
    if (nameMode === "new") {
      const c = { id: "c" + Date.now().toString(36), name, items: [] };
      store.state.collections.push(c);
      collectionId = c.id;
    } else if (nameMode === "rename") currentCollection().name = name;
    store.save();
    hideNameBar();
    fillCollections();
    buildItems();
  }

  // ------------------------------------------------------------ settings view
  function openSettings() {
    $("mainView").classList.add("hidden");
    $("settingsView").classList.remove("hidden");
    fillStyleSelects();
    const tr = $("setTrack");
    tr.innerHTML = "";
    const opts = [[-1, "Automatic (recommended)"]].concat(Array.from({ length: 12 }, (_, i) => [i, "V" + (i + 1)]));
    for (const [v, t] of opts) {
      const o = document.createElement("option");
      o.value = String(v);
      o.textContent = t;
      if (v === S().track) o.setAttribute("selected", "selected");
      tr.appendChild(o);
    }
    tr.value = String(S().track);
    updateSettingLabels();
    $("setStorage").textContent = store.rootPath() || "(not chosen yet)";
    renderPacks();
    renderAbout();
  }
  function closeSettings() {
    $("settingsView").classList.add("hidden");
    $("mainView").classList.remove("hidden");
    fillStyleSelects();
    buildCats();
    buildItems();
  }
  function updateSettingLabels() {
    $("setDurationVal").textContent = Number(S().duration).toFixed(1) + " s";
    $("setSizeVal").textContent = S().size + " %";
    $("setThumbVal").textContent = S().thumb + " px";
  }
  function renderPacks() {
    const wrap = $("packList");
    wrap.innerHTML = "";
    for (const p of store.state.packs) {
      const row = document.createElement("div");
      row.className = "packItem";
      const t = document.createElement("div");
      t.className = "grow";
      t.textContent = `${p.name} — ${Object.keys(p.keys).length} emojis`;
      const rm = document.createElement("div");
      rm.className = "btn danger";
      rm.textContent = "Remove";
      rm.title = "Remove this pack from Emoji Studio (files on disk are kept)";
      rm.addEventListener("click", () => {
        store.state.packs = store.state.packs.filter((x) => x.id !== p.id);
        if (S().style === p.id) S().style = "fluent3d";
        delete styleById[p.id];
        store.save();
        renderPacks();
        fillStyleSelects();
      });
      row.appendChild(t);
      row.appendChild(rm);
      wrap.appendChild(row);
    }
  }
  function renderAbout() {
    const counts = lib.styles.map((s) => `${s.name} (${s.by}, ${s.license}): ${s.count.toLocaleString()} images`).join("<br>");
    $("about").innerHTML =
      `<p><b>Emoji Studio 1.1</b> — ${lib.emojis.length.toLocaleString()} emojis, works fully offline. No account, no telemetry.</p>` +
      `<p>${counts}</p>` +
      `<p>Artwork © its respective creators, used under their open licences. Twemoji graphics by Twitter, Inc. and contributors (CC-BY 4.0). OpenMoji by HfG Schwäbisch Gmünd (CC-BY-SA 4.0). Noto Emoji & Noto Animated Emoji by Google (Apache 2.0 / OFL 1.1 / CC-BY 4.0). Fluent Emoji by Microsoft (MIT). Full licence texts are in the plugin's “licenses” folder.</p>`;
  }

  // ------------------------------------------------------------ wiring
  function wire() {
    document.addEventListener("mouseup", () => setTimeout(() => (pressedIndex = -1), 0));
    let qTimer = null;
    $("search").addEventListener("input", () => {
      clearTimeout(qTimer);
      qTimer = setTimeout(() => {
        query = $("search").value.trim();
        buildItems();
      }, 120);
    });
    $("search").addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && items.length) insertIndex(selected >= 0 ? selected : 0);
      if (ev.key === "Escape") {
        $("search").value = "";
        query = "";
        buildItems();
      }
    });
    $("clearSearch").addEventListener("click", () => {
      $("search").value = "";
      query = "";
      buildItems();
    });
    $("styleSelect").addEventListener("change", () => {
      const v = $("styleSelect").value;
      if (v === "animated") {
        animatedOnly = true;
      } else {
        animatedOnly = false;
        S().style = v;
        store.save();
      }
      $("animToggle").className = "chip" + (animatedOnly ? " on" : "");
      buildCats();
      buildItems();
    });
    $("animToggle").addEventListener("click", () => {
      animatedOnly = !animatedOnly;
      $("animToggle").className = "chip" + (animatedOnly ? " on" : "");
      fillStyleSelects();
      buildItems();
    });
    $("gearBtn").addEventListener("click", openSettings);
    $("backBtn").addEventListener("click", closeSettings);
    $("pvInsert").addEventListener("click", () => insertIndex(activeIndex()));
    $("pvImport").addEventListener("click", () => insertIndex(activeIndex(), true));
    $("pvFav").addEventListener("click", toggleFav);
    $("pvCollect").addEventListener("click", toggleCollect);

    let raf = null;
    $("grid").addEventListener("scroll", () => {
      if (raf) return;
      raf = setTimeout(() => {
        raf = null;
        render(false);
      }, 16);
    });
    window.addEventListener("resize", () => layout(true));
    setInterval(() => {
      const w = $("grid").clientWidth;
      if (w && w !== lastWidth) layout(true);
    }, 400);

    // collections
    $("collectionSelect").addEventListener("change", () => {
      collectionId = $("collectionSelect").value;
      buildItems();
    });
    $("newCollection").addEventListener("click", () => showNameBar("new"));
    $("renameCollection").addEventListener("click", () => showNameBar("rename"));
    $("nameOk").addEventListener("click", commitName);
    $("nameCancel").addEventListener("click", hideNameBar);
    $("nameInput").addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") commitName();
      if (ev.key === "Escape") hideNameBar();
    });
    $("deleteCollection").addEventListener("click", () => {
      const col = currentCollection();
      if (store.state.collections.length <= 1) {
        col.items = [];
        status("Cleared “" + col.name + "”.");
      } else {
        store.state.collections = store.state.collections.filter((c) => c.id !== col.id);
        collectionId = null;
        status("Deleted collection “" + col.name + "”. Image files were kept on disk.");
      }
      store.save();
      fillCollections();
      buildItems();
    });
    $("importImages").addEventListener("click", async () => {
      try {
        const paths = await store.pickImages();
        if (!paths.length) return;
        const added = await store.importCustomFiles(currentCollection(), paths);
        fillCollections();
        buildItems();
        status(`Imported ${added.length} image${added.length === 1 ? "" : "s"} into “${currentCollection().name}”.`);
      } catch (e) {
        status("Import failed: " + errText(e), "err");
      }
    });

    // settings
    $("setStyle").addEventListener("change", () => {
      S().style = $("setStyle").value;
      store.save();
    });
    $("setTrack").addEventListener("change", () => {
      S().track = parseInt($("setTrack").value, 10);
      store.save();
    });
    // − / + steppers (precise, and work reliably in UXP)
    const STEP = {
      duration: { min: 0.5, max: 60, steps: [0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 20, 30, 45, 60] },
      size: { min: 2, max: 100, steps: [2, 4, 5, 6, 8, 10, 12, 15, 18, 20, 25, 30, 35, 40, 50, 60, 70, 80, 90, 100] },
      thumb: { min: 32, max: 112, steps: [32, 40, 48, 56, 64, 72, 80, 96, 112] },
    };
    for (const key of Object.keys(STEP)) {
      const cfg = STEP[key];
      const move = (dir) => {
        const cur = Number(S()[key]);
        let next;
        if (dir > 0) next = cfg.steps.find((v) => v > cur + 1e-9);
        else next = cfg.steps.slice().reverse().find((v) => v < cur - 1e-9);
        if (next === undefined) next = dir > 0 ? cfg.max : cfg.min;
        S()[key] = next;
        updateSettingLabels();
        store.save();
      };
      $("dec_" + key).addEventListener("click", () => move(-1));
      $("inc_" + key).addEventListener("click", () => move(1));
    }
    $("changeStorage").addEventListener("click", async () => {
      try {
        if (await store.chooseRoot()) {
          prefetched.clear();
          $("setStorage").textContent = store.rootPath();
          status("Emoji media folder: " + store.rootPath());
        }
      } catch (e) {
        status("Could not use that folder: " + errText(e), "err");
      }
    });
    $("importPack").addEventListener("click", async () => {
      const name = ($("packName").value || "").trim() || "My Pack";
      try {
        const folder = await store.pickFolderEntry();
        if (!folder) return;
        status("Importing pack…", "info");
        const r = await store.importPack(folder, name, validKeys, (i, n) => status(`Importing pack… ${i}/${n}`, "info"));
        if (!r.matched) {
          status(`No emoji files recognised in that folder (${r.total} images checked). Files must be named by code point, e.g. 1f602.png.`, "err");
          return;
        }
        styleById[r.pack.id] = { id: r.pack.id, name: r.pack.name, ext: "png", pack: r.pack };
        renderPacks();
        fillStyleSelects();
        status(`Imported “${name}”: ${r.matched} of ${r.total} images matched. Pick it from the style menu.`);
      } catch (e) {
        status("Pack import failed: " + errText(e), "err");
      }
    });
    $("clearRecents").addEventListener("click", () => {
      store.state.recents = [];
      store.save();
      status("Recent emojis cleared.");
    });
    $("clearFavs").addEventListener("click", () => {
      store.state.favorites = [];
      store.save();
      status("Favourites cleared.");
    });
    $("retryBtn").addEventListener("click", start);
    // one-time media folder setup
    $("setupChoose").addEventListener("click", async () => {
      try {
        if (await store.chooseRoot()) finishSetup();
      } catch (e) {
        $("setupMsg").textContent = "That folder can't be used (" + errText(e) + "). Please choose another one.";
      }
    });
    $("setupInternal").addEventListener("click", async () => {
      try {
        await store.useInternalRoot();
        finishSetup();
      } catch (e) {
        $("setupMsg").textContent = "Could not use the internal folder: " + errText(e);
      }
    });
  }

  // ------------------------------------------------------------ one-time setup
  function showSetup() {
    $("mainView").classList.add("hidden");
    $("settingsView").classList.add("hidden");
    $("setupView").classList.remove("hidden");
  }
  function finishSetup() {
    $("setupView").classList.add("hidden");
    $("mainView").classList.remove("hidden");
    prefetched.clear();
    // settings may have been restored from the chosen folder
    if (lib) {
      for (const st of allStyles()) styleById[st.id] = st;
      if (!styleById[S().style]) S().style = "fluent3d";
      fillStyleSelects();
      buildCats();
      buildTones();
      buildItems();
    }
    status("Ready! Emoji files will be kept in " + store.rootPath());
  }

  // ------------------------------------------------------------ startup
  async function loadLibrary() {
    const fs = require("fs");
    const text = await Promise.race([
      fs.readFile("plugin:/data/library.json", { encoding: "utf-8" }),
      new Promise((_, rej) => setTimeout(() => rej(new Error("Timed out reading the emoji library.")), 15000)),
    ]);
    const j = JSON.parse(text);
    ES.search.prepare(j);
    return j;
  }

  let wired = false;
  async function start() {
    $("loading").classList.remove("hidden");
    $("retryBtn").classList.add("hidden");
    $("loadingText").textContent = "Loading emoji library…";
    try {
      await store.load();
      await store.initRoot();
      lib = await loadLibrary();
      styleById = {};
      for (const st of allStyles()) styleById[st.id] = st;
      if (!styleById[S().style]) S().style = "fluent3d";
      byKey = {};
      validKeys = new Set();
      for (const e of lib.emojis) {
        byKey[e.k] = e;
        validKeys.add(e.k);
        for (const v of e.sk || []) {
          byKey[v.k] = e;
          validKeys.add(v.k);
        }
      }
      await Promise.all(lib.styles.map((st) => ES.pak.index(st.id)));
      if (!wired) {
        wire();
        wired = true;
      }
      fillStyleSelects();
      buildCats();
      buildTones();
      $("loading").classList.add("hidden");
      buildItems();
      if (!store.hasRoot()) showSetup();
      status(pr.hasHost() ? "" : "Preview mode — Premiere Pro API not detected.", pr.hasHost() ? "" : "warn");
    } catch (e) {
      console.error(e);
      $("loadingText").textContent = "Emoji Studio could not load its emoji library: " + errText(e) + ". Click Retry. If this keeps happening, reinstall the plugin.";
      $("retryBtn").classList.remove("hidden");
    }
  }

  start();
})();
