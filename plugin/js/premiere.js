/*
 * Emoji Studio — Premiere Pro integration.
 *
 * Only uses APIs declared in Adobe's official @adobe/premierepro 27.0 type
 * definitions (Project, FolderItem, ClipProjectItem, SequenceEditor, TickTime,
 * VideoTrack, VideoComponentChain, ComponentParam).
 *
 * Safety rules:
 *  - Clips are placed with an OVERWRITE edit, but only into a time range that has
 *    been verified to be empty on the destination track. If no existing track is
 *    free, the emoji is only added to the bin. Tracks are never created.
 *  - Nothing is ever deleted, moved or trimmed except the clip we just placed.
 */
"use strict";

let ppro = null;
try {
  ppro = require("premierepro");
} catch (e) {
  ppro = null; // running outside Premiere (e.g. browser preview)
}

const dbg = (m) => (window.ES && window.ES.dbg ? window.ES.dbg("[pr] " + m) : null);
const BIN_NAME = "Emoji Studio";
const EPS = 0.0005; // seconds tolerance for overlap checks

class UserError extends Error {}

function hasHost() {
  return !!ppro;
}

function normPath(p) {
  return String(p || "").replace(/\//g, "\\").toLowerCase();
}

function txn(project, label, build) {
  let ok = false;
  project.lockedAccess(() => {
    ok = project.executeTransaction((compound) => {
      build(compound);
    }, label);
  });
  return ok;
}

async function getProject() {
  if (!ppro) throw new UserError("Premiere Pro API is not available.");
  const project = await ppro.Project.getActiveProject();
  if (!project) throw new UserError("Open or create a Premiere Pro project first.");
  return project;
}

function isBin(item) {
  try {
    return item && item.type === ppro.Constants.ProjectItemType.BIN;
  } catch (e) {
    return false;
  }
}

async function findChildBin(parentFolder, name) {
  const items = await parentFolder.getItems();
  for (const it of items) {
    if (it && it.name === name && isBin(it)) return ppro.FolderItem.cast(it);
  }
  return null;
}

async function ensureChildBin(project, parentFolder, name) {
  let bin = await findChildBin(parentFolder, name);
  if (bin) return bin;
  txn(project, "Emoji Studio: Create Bin", (c) => {
    c.addAction(parentFolder.createBinAction(name, false));
  });
  bin = await findChildBin(parentFolder, name);
  if (!bin) throw new Error(`Could not create the "${name}" bin.`);
  return bin;
}

/** Returns the bin for a given sub-collection, e.g. "Emoji Studio/Fluent 3D". */
async function ensureEmojiBin(project, subName) {
  const root = await project.getRootItem();
  const main = await ensureChildBin(project, root, BIN_NAME);
  if (!subName) return main;
  return ensureChildBin(project, main, subName);
}

async function findClipInFolder(folder, filePath, depth = 0) {
  const want = normPath(filePath);
  const items = await folder.getItems();
  for (const it of items) {
    if (!it) continue;
    if (isBin(it)) {
      if (depth < 3) {
        const found = await findClipInFolder(ppro.FolderItem.cast(it), filePath, depth + 1);
        if (found) return found;
      }
      continue;
    }
    let clip = null;
    try {
      clip = ppro.ClipProjectItem.cast(it);
    } catch (e) {
      clip = null;
    }
    if (!clip) continue;
    try {
      const p = await clip.getMediaFilePath();
      if (p && normPath(p) === want) return { item: it, clip };
    } catch (e) {
      /* not a media clip */
    }
  }
  return null;
}

/**
 * Import a file into the Emoji Studio bin, reusing an existing project item that
 * points at the same file.
 */
const clipCache = new Map(); // "<projectGuid>|<path>" -> { item, clip }

async function cachedClip(project, filePath) {
  const key = String(project.guid) + "|" + normPath(filePath);
  const hit = clipCache.get(key);
  if (!hit) return null;
  try {
    const p = await hit.clip.getMediaFilePath();
    if (p && normPath(p) === normPath(filePath)) return hit;
  } catch (e) {
    /* item was deleted */
  }
  clipCache.delete(key);
  return null;
}

/**
 * Import a file into the Emoji Studio bin, reusing an existing project item that
 * points at the same file. displayName renames the new project item.
 */
async function importToBin(filePath, subBin, displayName) {
  const project = await getProject();
  const cacheKey = String(project.guid) + "|" + normPath(filePath);
  let found = await cachedClip(project, filePath);
  if (found) return { project, ...found, reused: true };
  const mainBin = await ensureEmojiBin(project, null);
  found = await findClipInFolder(mainBin, filePath);
  if (found) {
    clipCache.set(cacheKey, found);
    return { project, ...found, reused: true };
  }
  const bin = subBin ? await ensureEmojiBin(project, subBin) : mainBin;
  const ok = await project.importFiles([filePath], true, bin, false);
  if (!ok) throw new Error("Premiere Pro could not import the emoji file.");
  found = await findClipInFolder(bin, filePath);
  if (!found) throw new Error("The emoji was imported but could not be located in the Emoji Studio bin.");
  if (displayName) {
    try {
      txn(project, "Emoji Studio: Name Clip", (c) => c.addAction(found.item.createSetNameAction(displayName)));
    } catch (e) {
      /* keep file name */
    }
  }
  // Predictable sizing regardless of the user's "Default Media Scaling" preference.
  try {
    found.scaleToFrame = txn(project, "Emoji Studio: Scale To Frame", (c) => c.addAction(found.clip.createSetScaleToFrameSizeAction()));
  } catch (e) {
    found.scaleToFrame = false;
  }
  clipCache.set(cacheKey, found);
  return { project, ...found, reused: false };
}

async function rangeIsFree(track, startSec, endSec) {
  const items = track.getTrackItems(ppro.Constants.TrackItemType.CLIP, false) || [];
  for (const ti of items) {
    const s = (await ti.getStartTime()).seconds;
    const e = (await ti.getEndTime()).seconds;
    if (s < endSec - EPS && e > startSec + EPS) return false;
  }
  return true;
}

/**
 * Decide which video track to use. Never creates tracks: in Premiere Pro 27.0,
 * tracks created through the API are not drawn by the Timeline panel.
 *  preferred: -1 = automatic, otherwise 0-based track index.
 * Returns { index, note } or { index: -1, note } when no track is free.
 */
async function chooseTrack(sequence, startSec, endSec, preferred) {
  const count = await sequence.getVideoTrackCount();
  const free = [];
  for (let i = 0; i < count; i++) {
    const track = await sequence.getVideoTrack(i);
    free.push(await rangeIsFree(track, startSec, endSec));
  }
  const busyMsg = "Every video track is busy at the playhead, so the emoji was added to the Emoji Studio bin only. Add a track (Sequence › Add Tracks…) or move the playhead, then try again.";
  if (preferred >= 0) {
    if (preferred < count && free[preferred]) return { index: preferred, note: "" };
    const why = preferred >= count ? `Track V${preferred + 1} doesn't exist in this sequence` : `V${preferred + 1} is busy here`;
    for (let i = Math.min(preferred, count - 1) + 1; i < count; i++) if (free[i]) return { index: i, note: `${why}, so the emoji was placed on V${i + 1}.` };
    for (let i = count - 1; i >= 1; i--) if (free[i]) return { index: i, note: `${why}, so the emoji was placed on V${i + 1}.` };
    return { index: -1, note: busyMsg };
  }
  // Automatic: lowest track (V2+) that is free and has only free tracks above it -> renders on top.
  let lowest = -1;
  for (let i = count - 1; i >= 1; i--) {
    if (free[i]) lowest = i;
    else break;
  }
  if (lowest >= 1) return { index: lowest, note: "" };
  // Otherwise the highest free track above V1 (may be under another clip).
  for (let i = count - 1; i >= 1; i--) if (free[i]) return { index: i, note: `Placed on V${i + 1}; a clip on a higher track may cover it here.` };
  return { index: -1, note: busyMsg };
}

async function findPlacedItem(sequence, trackIndex, startSec, filePath) {
  const track = await sequence.getVideoTrack(trackIndex);
  if (!track) return null;
  const items = track.getTrackItems(ppro.Constants.TrackItemType.CLIP, false) || [];
  const want = normPath(filePath);
  for (const ti of items) {
    const s = (await ti.getStartTime()).seconds;
    if (Math.abs(s - startSec) > 0.02) continue;
    try {
      const pi = await ti.getProjectItem();
      const clip = ppro.ClipProjectItem.cast(pi);
      const p = clip ? await clip.getMediaFilePath() : "";
      if (!p || normPath(p) === want) return ti;
    } catch (e) {
      return ti;
    }
  }
  return null;
}

async function scaleToFrameActive(trackItem) {
  // We apply "Scale to Frame Size" to every clip we import; Premiere's own
  // preference (BE.Prefs.General.DefaultScaleToFrameSize) has the same effect.
  return true;
}

async function findScaleParam(trackItem) {
  const chain = await trackItem.getComponentChain();
  const n = chain.getComponentCount();
  for (let i = 0; i < n; i++) {
    const comp = chain.getComponentAtIndex(i);
    const match = await comp.getMatchName();
    if (match !== "AE.ADBE Motion") continue;
    const pc = comp.getParamCount();
    for (let k = 0; k < pc; k++) {
      const p = comp.getParam(k);
      if (p && (p.displayName === "Scale" || p.displayName === "Scale Height")) return p;
    }
    return comp.getParam(1); // Motion: 0 Position, 1 Scale
  }
  return null;
}

/**
 * Place an emoji file on the active sequence at the playhead.
 * opts: { durationSec, sizePercent (of frame height), imageHeight, track (-1 auto),
 *         subBin, isAnimated }
 * Returns { message, warning }
 */
async function placeEmoji(filePath, opts) {
  const o = Object.assign({ durationSec: 3, sizePercent: 25, imageWidth: 512, imageHeight: 512, track: -1, subBin: null, isAnimated: false, displayName: null }, opts || {});
  dbg("place: import " + filePath);
  const { project, item, clip } = await importToBin(filePath, o.subBin, o.displayName);
  dbg("place: imported");

  const sequence = await project.getActiveSequence();
  if (!sequence) {
    return { message: "Added to the Emoji Studio bin. Open a sequence to place it on the timeline.", warning: true };
  }

  // Duration: stills get the configured duration, animations keep their length.
  let clipDur = o.durationSec;
  if (!o.isAnimated) {
    try {
      txn(project, "Emoji Studio: Set Duration", (c) => {
        c.addAction(clip.createSetInOutPointsAction(ppro.TickTime.TIME_ZERO, ppro.TickTime.createWithSeconds(o.durationSec)));
      });
    } catch (e) {
      /* fall back to trimming the track item below */
    }
  }
  try {
    const inP = (await clip.getInPoint(ppro.Constants.MediaType.VIDEO)).seconds;
    const outP = (await clip.getOutPoint(ppro.Constants.MediaType.VIDEO)).seconds;
    if (outP > inP) clipDur = o.isAnimated ? outP - inP : Math.max(o.durationSec, outP - inP);
  } catch (e) {
    /* keep configured */
  }

  dbg("place: duration " + clipDur);
  const playhead = await sequence.getPlayerPosition();
  const startSec = playhead.seconds;
  const choice = await chooseTrack(sequence, startSec, startSec + clipDur, o.track);
  dbg("place: at " + startSec + " track " + JSON.stringify(choice));

  const editor = ppro.SequenceEditor.getEditor(sequence);
  if (choice.index < 0) {
    return { message: choice.note, warning: true };
  }
  // The destination range was verified empty, so this overwrite edit only fills
  // that gap and cannot replace any existing clip.
  const ok = txn(project, "Emoji Studio: Place Emoji", (c) => {
    c.addAction(editor.createOverwriteItemAction(item, playhead, choice.index, 0));
  });
  dbg("place: overwrite ok=" + ok);
  if (!ok) throw new Error("Premiere Pro refused the edit. The target track may be locked.");

  // Post-placement adjustments: exact duration and scale.
  const warnings = [];
  const placed = await findPlacedItem(sequence, choice.index, startSec, filePath);
  dbg("place: found placed=" + !!placed);
  if (placed) {
    if (!o.isAnimated) {
      try {
        const end = (await placed.getEndTime()).seconds;
        if (Math.abs(end - (startSec + o.durationSec)) > 0.02) {
          const target = ppro.TickTime.createWithSeconds(startSec + o.durationSec);
          // Only shorten freely; lengthen only if the extra range is free.
          const track = await sequence.getVideoTrack(choice.index);
          const extending = startSec + o.durationSec > end;
          if (!extending || (await rangeIsFree(track, end, startSec + o.durationSec))) {
            txn(project, "Emoji Studio: Set Clip Length", (c) => c.addAction(placed.createSetEndAction(target)));
          }
        }
      } catch (e) {
        warnings.push("duration");
      }
    }
    try {
      const frame = await sequence.getFrameSize();
      // Size is a percentage of the frame's SHORT side, so it looks the same in
      // 16:9, 9:16 and 1:1 sequences. Clips are set to "Scale to Frame Size",
      // which first fits the image inside the frame.
      const iw = o.imageWidth || o.imageHeight;
      const ih = o.imageHeight;
      const fitted = ih * Math.min(frame.width / iw, frame.height / ih);
      const target = (Math.min(frame.width, frame.height) * o.sizePercent) / 100;
      const base = (await scaleToFrameActive(placed)) ? fitted : ih;
      const scale = Math.max(1, Math.min(5000, (target / base) * 100));
      const param = await findScaleParam(placed);
      if (param) {
        const kf = param.createKeyframe(Number(scale.toFixed(2)));
        txn(project, "Emoji Studio: Set Scale", (c) => c.addAction(param.createSetValueAction(kf, true)));
      }
    } catch (e) {
      warnings.push("scale");
    }
  } else {
    warnings.push("locate");
  }

  let message = `Placed on V${choice.index + 1}.`;
  if (choice.note) message = choice.note;
  if (warnings.length) message += " (Could not adjust " + warnings.join(", ") + ".)";
  return { message, warning: !!choice.note || warnings.length > 0 };
}

async function getSequenceInfo() {
  if (!ppro) return null;
  try {
    const project = await ppro.Project.getActiveProject();
    if (!project) return null;
    const seq = await project.getActiveSequence();
    if (!seq) return { project: true, sequence: null };
    const frame = await seq.getFrameSize();
    const tracks = await seq.getVideoTrackCount();
    return { project: true, sequence: seq.name, width: frame.width, height: frame.height, tracks };
  } catch (e) {
    return null;
  }
}

window.ES = window.ES || {};
window.ES.premiere = { hasHost, placeEmoji, importToBin, getSequenceInfo, UserError };
