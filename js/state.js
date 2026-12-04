export const state = {
  clips: [],        // {id, file, url, name, duration, trimIn, trimOut}
  subtitles: [],    // {id, start, end, text}
  currentTime: 0,
  playing: false,
  selectedClipId: null,
  pxPerSec: 60,
  seq: 1,
};

export const els = {};

export function $(id) {
  return document.getElementById(id);
}

export function collectEls() {
  [
    "fileInput", "btnSplit", "btnDelete", "btnExport", "exportMenu",
    "videoWrap", "preview", "emptyHint", "burnPreview", "btnPlay", "timecode", "seek",
    "timeline", "ruler", "track", "playhead",
    "subsList", "btnAddSub", "btnAutoSub",
    "preset", "vimeoToken", "vimeoTitle", "btnVimeo", "vimeoProgress", "vimeoBar", "vimeoResult",
    "btnInsta", "instaResult", "btnDownload",
    "exportModal", "exportModalTitle", "exportBar", "exportStatus", "exportModalClose",
    "dropOverlay",
  ].forEach((id) => { els[id] = $(id); });
}

export function totalDuration() {
  return state.clips.reduce((acc, c) => acc + (c.trimOut - c.trimIn), 0);
}

export function clipGlobalStart(index) {
  let t = 0;
  for (let i = 0; i < index; i++) t += state.clips[i].trimOut - state.clips[i].trimIn;
  return t;
}

export function clipAt(time) {
  let t = 0;
  for (let i = 0; i < state.clips.length; i++) {
    const c = state.clips[i];
    const len = c.trimOut - c.trimIn;
    if (time >= t && time < t + len) return { clip: c, index: i, local: time - t };
    t += len;
  }
  return null;
}

export function fmtTime(sec) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${String(m).padStart(2, "0")}:${s.toFixed(1).padStart(4, "0")}`;
}

export function fmtSrt(sec) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.round((sec - Math.floor(sec)) * 1000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

export function fmtAss(sec) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${h}:${String(m).padStart(2, "0")}:${s.toFixed(2).padStart(5, "0")}`;
}

export function escapeAss(text) {
  return text.replace(/\{/g, "(").replace(/\}/g, ")").replace(/\n/g, "\\N");
}

export function downloadBlob(blob, filename) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

export function uid() {
  return "id" + state.seq++ + "_" + Math.random().toString(36).slice(2, 8);
}
