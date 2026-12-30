/*
 * Emoji Studio — reads images from the packed library files.
 *   assets/<style>.pak, thumbs/<style>.pak, data/index-<style>.json
 * Each index entry is [assetOffset, assetLength, thumbOffset, thumbLength].
 */
"use strict";
(function () {
  const fs = require("fs");
  const indexes = {};
  const pending = {};
  const fds = {};
  const thumbCache = new Map();
  const THUMB_CACHE_MAX = 3000;

  function index(style) {
    if (indexes[style]) return Promise.resolve(indexes[style]);
    if (!pending[style]) {
      pending[style] = fs
        .readFile(`plugin:/data/index-${style}.json`, { encoding: "utf-8" })
        .then((t) => (indexes[style] = JSON.parse(t)))
        .catch((e) => {
          delete pending[style];
          throw e;
        });
    }
    return pending[style];
  }
  function indexSync(style) {
    return indexes[style] || null;
  }

  // Premiere's UXP does not implement fs.open/fs.read, so assets are stored in
  // ~24 MB chunk files that are read whole. The last few chunks stay cached.
  const chunkCache = new Map();
  function chunk(style, n) {
    const file = `plugin:/assets/${style}-${String(n).padStart(3, "0")}.pak`;
    if (chunkCache.has(file)) {
      const p = chunkCache.get(file);
      chunkCache.delete(file);
      chunkCache.set(file, p);
      return p;
    }
    const p = fs.readFile(file).catch((e) => {
      chunkCache.delete(file);
      throw new Error("An emoji library file could not be read. Please reinstall Emoji Studio. (" + (e && e.message ? e.message : e) + ")");
    });
    chunkCache.set(file, p);
    while (chunkCache.size > 3) chunkCache.delete(chunkCache.keys().next().value);
    return p;
  }

  // Thumbnail packs are small (< 20 MB): read each once into memory.
  const thumbPacks = {};
  function thumbPack(style) {
    if (!thumbPacks[style]) {
      thumbPacks[style] = fs.readFile(`plugin:/thumbs/${style}.pak`).catch((e) => {
        delete thumbPacks[style];
        throw e;
      });
    }
    return thumbPacks[style];
  }

  function toBase64(buf) {
    const bytes = new Uint8Array(buf);
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }

  function cachedThumb(style, key) {
    return thumbCache.get(style + "/" + key) || null;
  }

  async function thumbUrl(style, key) {
    const ck = style + "/" + key;
    const hit = thumbCache.get(ck);
    if (hit) return hit;
    const ix = await index(style);
    const ent = ix[key];
    if (!ent) throw new Error("not in library");
    const pack = await thumbPack(style);
    const url = "data:image/png;base64," + toBase64(pack.slice(ent[3], ent[3] + ent[4]));
    if (thumbCache.size >= THUMB_CACHE_MAX) thumbCache.delete(thumbCache.keys().next().value);
    thumbCache.set(ck, url);
    return url;
  }

  async function assetBytes(style, key) {
    const ix = await index(style);
    const ent = ix[key];
    if (!ent) throw new Error("This emoji is not available in the selected style.");
    const buf = await chunk(style, ent[0]);
    if (!buf || buf.byteLength < ent[1] + ent[2]) throw new Error("An emoji library file is incomplete. Please reinstall Emoji Studio.");
    return buf.slice(ent[1], ent[1] + ent[2]);
  }

  async function assetUrl(style, key, mime) {
    return `data:${mime};base64,` + toBase64(await assetBytes(style, key));
  }

  window.ES = window.ES || {};
  window.ES.pak = { index, indexSync, thumbUrl, cachedThumb, assetBytes, assetUrl };
})();
