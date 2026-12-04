import { state, els, totalDuration, clipGlobalStart, fmtTime } from "./state.js";

let drag = null; // {type:'move'|'trimL'|'trimR', clipId, startX, origIndex, origTrimIn, origTrimOut, moved}

export function renderTimeline() {
  const total = totalDuration();
  const width = els.track.clientWidth || 800;
  state.pxPerSec = Math.max(12, Math.min(160, width / Math.max(total, 10)));

  els.ruler.innerHTML = "";
  const step = total > 120 ? 30 : total > 30 ? 10 : 5;
  for (let t = 0; t <= total + 0.001; t += step) {
    const tick = document.createElement("div");
    tick.className = "ruler-tick";
    tick.style.left = t * state.pxPerSec + "px";
    tick.textContent = fmtTime(t);
    els.ruler.appendChild(tick);
  }

  els.track.innerHTML = "";
  state.clips.forEach((clip, i) => {
    const el = document.createElement("div");
    el.className = "clip" + (clip.id === state.selectedClipId ? " selected" : "");
    el.dataset.id = clip.id;
    const x = clipGlobalStart(i) * state.pxPerSec;
    const w = Math.max((clip.trimOut - clip.trimIn) * state.pxPerSec, 6);
    el.style.left = x + "px";
    el.style.width = w + "px";
    el.innerHTML =
      `<div class="handle left" data-h="L"></div>
       <div class="clip-label">${escapeHtml(clip.name)} · ${fmtTime(clip.trimOut - clip.trimIn)}</div>
       <div class="handle right" data-h="R"></div>`;
    els.track.appendChild(el);
  });
  updatePlayhead();
}

export function updatePlayhead() {
  els.playhead.style.left = state.currentTime * state.pxPerSec + "px";
}

export function selectClip(id) {
  state.selectedClipId = id;
  document.querySelectorAll(".clip").forEach((el) => {
    el.classList.toggle("selected", el.dataset.id === id);
  });
}

export function splitAtPlayhead() {
  const pos = state.currentTime;
  const found = (() => {
    let t = 0;
    for (let i = 0; i < state.clips.length; i++) {
      const c = state.clips[i];
      const len = c.trimOut - c.trimIn;
      if (pos > t + 0.05 && pos < t + len - 0.05) return { clip: c, index: i, offset: pos - t };
      t += len;
    }
    return null;
  })();
  if (!found) return false;
  const { clip, index, offset } = found;
  const splitPoint = clip.trimIn + offset;
  const second = {
    ...clip,
    id: clip.id + "_b" + Date.now().toString(36),
    trimIn: splitPoint,
    trimOut: clip.trimOut,
  };
  clip.trimOut = splitPoint;
  state.clips.splice(index + 1, 0, second);
  selectClip(second.id);
  renderTimeline();
  return true;
}

export function deleteSelected() {
  if (!state.selectedClipId) return;
  const i = state.clips.findIndex((c) => c.id === state.selectedClipId);
  if (i >= 0) {
    state.clips.splice(i, 1);
    state.selectedClipId = null;
    if (state.currentTime > totalDuration()) state.currentTime = Math.max(0, totalDuration());
    renderTimeline();
  }
}

export function initTimeline() {
  els.track.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  els.timeline.addEventListener("pointerdown", (e) => {
    if (e.target === els.timeline || e.target === els.track || e.target === els.ruler) {
      seekFromEvent(e);
    }
  });
  window.addEventListener("resize", renderTimeline);
}

function seekFromEvent(e) {
  const rect = els.track.getBoundingClientRect();
  const x = e.clientX - rect.left;
  state.currentTime = Math.max(0, Math.min(totalDuration(), x / state.pxPerSec));
  updatePlayhead();
  if (window.onSeek) window.onSeek();
}

function onPointerDown(e) {
  const clipEl = e.target.closest(".clip");
  if (!clipEl) return;
  e.preventDefault();
  const clip = state.clips.find((c) => c.id === clipEl.dataset.id);
  if (!clip) return;
  selectClip(clip.id);
  const handle = e.target.closest(".handle");
  const rect = els.track.getBoundingClientRect();
  if (handle) {
    drag = {
      type: handle.dataset.h === "L" ? "trimL" : "trimR",
      clipId: clip.id,
      startX: e.clientX,
      rectLeft: rect.left,
      origTrimIn: clip.trimIn,
      origTrimOut: clip.trimOut,
    };
  } else {
    const index = state.clips.findIndex((c) => c.id === clip.id);
    drag = {
      type: "move", clipId: clip.id, startX: e.clientX, rectLeft: rect.left,
      origIndex: index, moved: false,
    };
  }
  window.dispatchEvent(new CustomEvent("timeline-drag-start"));
}

function onPointerMove(e) {
  if (!drag) return;
  const clip = state.clips.find((c) => c.id === drag.clipId);
  if (!clip) return;
  const dxSec = (e.clientX - drag.startX) / state.pxPerSec;
  if (drag.type === "move") {
    if (Math.abs(e.clientX - drag.startX) > 4) drag.moved = true;
    if (drag.moved) {
      const from = state.clips.findIndex((c) => c.id === clip.id);
      let to = from;
      const curX = (e.clientX - drag.rectLeft) / state.pxPerSec;
      let acc = 0;
      for (let i = 0; i < state.clips.length; i++) {
        const len = state.clips[i].trimOut - state.clips[i].trimIn;
        if (curX < acc + len / 2) { to = i; break; }
        acc += len;
        to = i;
      }
      if (to !== from) {
        state.clips.splice(to, 0, state.clips.splice(from, 1)[0]);
        renderTimeline();
      }
    }
  } else if (drag.type === "trimL") {
    clip.trimIn = clamp(clip.trimIn + dxSec, 0, clip.trimOut - 0.1);
    drag.startX = e.clientX;
    renderTimeline();
  } else if (drag.type === "trimR") {
    clip.trimOut = clamp(clip.trimOut + dxSec, clip.trimIn + 0.1, clip.duration);
    drag.startX = e.clientX;
    renderTimeline();
  }
}

function onPointerUp() {
  if (drag && drag.type === "move" && !drag.moved) {
    const clip = state.clips.find((c) => c.id === drag.clipId);
    if (clip) {
      const idx = state.clips.findIndex((c) => c.id === clip.id);
      state.currentTime = clipGlobalStart(idx);
      updatePlayhead();
      if (window.onSeek) window.onSeek();
    }
  }
  drag = null;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
}
