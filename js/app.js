import { state, els, collectEls, totalDuration, clipAt, fmtTime, uid } from "./state.js";
import { renderTimeline, updatePlayhead, selectClip, splitAtPlayhead, deleteSelected, initTimeline } from "./timeline.js";
import { renderSubs, updateBurnPreview, exportSrt, exportAss, initSubtitles } from "./subtitles.js";
import { exportVideo } from "./exporter.js";
import { initShare } from "./share.js";

collectEls();
initTimeline();
initSubtitles();
initShare();

async function importFiles(fileList) {
  for (const file of fileList) {
    if (!file.type.startsWith("video/")) continue;
    const url = URL.createObjectURL(file);
    const meta = await probeVideo(url);
    state.clips.push({
      id: uid(),
      file,
      url,
      name: file.name,
      duration: meta.duration,
      trimIn: 0,
      trimOut: meta.duration,
    });
  }
  if (state.clips.length) {
    els.emptyHint.style.display = "none";
    if (!state.selectedClipId) selectClip(state.clips[0].id);
  }
  renderTimeline();
  syncPreview(true);
}

function probeVideo(url) {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => resolve({ duration: isFinite(v.duration) ? v.duration : 0 });
    v.onerror = () => resolve({ duration: 0 });
    v.src = url;
  });
}

let activeClipId = null;

function syncPreview(force) {
  const total = totalDuration();
  if (state.currentTime >= total && total > 0) {
    state.currentTime = Math.max(0, total - 0.001);
    pause();
  }
  const found = clipAt(state.currentTime);
  if (!found || (!force && found.clip.id === activeClipId && !els.preview.paused)) {
    if (!found) {
      els.burnPreview.textContent = "";
      updateTimecode();
      return;
    }
  }
  if (found) {
    if (found.clip.id !== activeClipId) {
      activeClipId = found.clip.id;
      els.preview.src = found.clip.url;
    }
    const target = found.clip.trimIn + found.local;
    if (Math.abs(els.preview.currentTime - target) > 0.15) {
      els.preview.currentTime = target;
    }
  } else {
    activeClipId = null;
  }
  updateTimecode();
  updateBurnPreview();
}

function updateTimecode() {
  els.timecode.textContent = `${fmtTime(state.currentTime)} / ${fmtTime(totalDuration())}`;
  const total = totalDuration();
  els.seek.value = total > 0 ? Math.round((state.currentTime / total) * 1000) : 0;
  updatePlayhead();
}

function play() {
  if (!state.clips.length) return;
  if (state.currentTime >= totalDuration() - 0.01) state.currentTime = 0;
  state.playing = true;
  els.btnPlay.textContent = "⏸️";
  els.preview.play().catch(() => pause());
}

function pause() {
  state.playing = false;
  els.btnPlay.textContent = "▶️";
  els.preview.pause();
}

els.btnPlay.addEventListener("click", () => (state.playing ? pause() : play()));
els.preview.addEventListener("ended", () => {
  const next = clipAt(state.currentTime + 0.05);
  if (next) {
    state.currentTime += 0.05;
    syncPreview(true);
    els.preview.play().catch(() => pause());
  } else {
    pause();
  }
});
els.preview.addEventListener("timeupdate", () => {
  if (!state.playing) return;
  const found = clipAt(state.currentTime);
  if (found) {
    const global = state.currentTime - found.local + (els.preview.currentTime - found.clip.trimIn);
    state.currentTime = global;
  }
  updateTimecode();
  updateBurnPreview();
});

els.seek.addEventListener("input", () => {
  const total = totalDuration();
  if (total <= 0) return;
  state.currentTime = (els.seek.value / 1000) * total;
  syncPreview(true);
});

window.onSeek = () => syncPreview(true);
window.addEventListener("seek", () => { renderSubs(); syncPreview(true); });

setInterval(() => {
  if (state.playing) syncPreview(false);
}, 100);

els.fileInput.addEventListener("change", (e) => {
  importFiles(e.target.files);
  e.target.value = "";
});

els.btnSplit.addEventListener("click", () => { splitAtPlayhead(); syncPreview(true); });
els.btnDelete.addEventListener("click", () => { deleteSelected(); syncPreview(true); });

window.addEventListener("keydown", (e) => {
  if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
  if (e.code === "Space") { e.preventDefault(); state.playing ? pause() : play(); }
  else if (e.key === "s" || e.key === "S") { splitAtPlayhead(); syncPreview(true); }
  else if (e.key === "Delete" || e.key === "Backspace") { deleteSelected(); syncPreview(true); }
  else if (e.key === "Escape") { els.exportModal.hidden = true; els.dropOverlay.hidden = true; }
});

// Menu export
els.btnExport.addEventListener("click", (e) => {
  e.stopPropagation();
  els.exportMenu.classList.toggle("open");
});
document.addEventListener("click", () => els.exportMenu.classList.remove("open"));
els.exportMenu.querySelectorAll("button").forEach((b) => {
  b.addEventListener("click", () => {
    const kind = b.dataset.export;
    if (kind === "mp4") exportVideo("mp4");
    else if (kind === "webm") exportVideo("webm");
    else if (kind === "srt") exportSrt();
    else if (kind === "ass") exportAss();
  });
});
els.exportModalClose.addEventListener("click", () => { els.exportModal.hidden = true; });

// Onglets
document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t === tab));
    document.querySelectorAll(".tab-page").forEach((p) => p.classList.remove("active"));
    document.getElementById("tab-" + tab.dataset.tab).classList.add("active");
  });
});

// Bouton télécharger (onglet publier)
els.btnDownload.addEventListener("click", () => exportVideo("mp4"));

// Drag & drop global
let dragCounter = 0;
window.addEventListener("dragenter", (e) => {
  e.preventDefault();
  dragCounter++;
  els.dropOverlay.hidden = false;
});
window.addEventListener("dragleave", (e) => {
  e.preventDefault();
  dragCounter--;
  if (dragCounter <= 0) { els.dropOverlay.hidden = true; dragCounter = 0; }
});
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => {
  e.preventDefault();
  dragCounter = 0;
  els.dropOverlay.hidden = true;
  if (e.dataTransfer.files.length) importFiles(e.dataTransfer.files);
});
window.addEventListener("dragend", () => {
  dragCounter = 0;
  els.dropOverlay.hidden = true;
});

renderTimeline();
renderSubs();
updateTimecode();
