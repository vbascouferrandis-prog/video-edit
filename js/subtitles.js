import { state, els, fmtTime, fmtSrt, fmtAss, escapeAss, uid, downloadBlob } from "./state.js";

let recognition = null;
let autoRunning = false;

export function activeSubtitleAt(time) {
  return state.subtitles.find((s) => time >= s.start && time < s.end) || null;
}

export function renderSubs() {
  els.subsList.innerHTML = "";
  if (state.subtitles.length === 0) {
    const empty = document.createElement("div");
    empty.className = "sub-empty";
    empty.textContent = "Aucun sous-titre. Ajoutez une réplique à la tête de lecture.";
    els.subsList.appendChild(empty);
    return;
  }
  const sorted = [...state.subtitles].sort((a, b) => a.start - b.start);
  sorted.forEach((sub) => {
    const item = document.createElement("div");
    item.className = "sub-item" + (activeSubtitleAt(state.currentTime)?.id === sub.id ? " active" : "");
    item.dataset.id = sub.id;

    const row1 = document.createElement("div");
    row1.className = "sub-row";
    row1.innerHTML =
      `<span class="sub-time">${fmtTime(sub.start)}</span>
       <input type="number" step="0.1" min="0" value="${sub.start}" data-f="start" title="Début (s)">
       <span class="sub-time">→</span>
       <input type="number" step="0.1" min="0" value="${sub.end}" data-f="end" title="Fin (s)">
       <span class="sub-time">${fmtTime(sub.end)}</span>
       <button class="sub-del" title="Supprimer">✕</button>`;

    const row2 = document.createElement("div");
    row2.className = "sub-row";
    const text = document.createElement("input");
    text.type = "text";
    text.value = sub.text;
    text.placeholder = "Texte du sous-titre…";
    text.dataset.f = "text";
    row2.appendChild(text);

    item.appendChild(row1);
    item.appendChild(row2);
    els.subsList.appendChild(item);

    row1.querySelectorAll("input[data-f]").forEach((inp) => {
      inp.addEventListener("change", () => {
        const v = parseFloat(inp.value);
        if (!isFinite(v)) return;
        if (inp.dataset.f === "start") sub.start = Math.max(0, Math.min(v, sub.end - 0.1));
        else sub.end = Math.max(sub.start + 0.1, v);
        renderSubs();
      });
    });
    text.addEventListener("input", () => { sub.text = text.value; });
    row1.querySelector(".sub-del").addEventListener("click", () => {
      state.subtitles = state.subtitles.filter((s) => s.id !== sub.id);
      renderSubs();
    });
    item.addEventListener("click", (e) => {
      if (e.target.tagName === "INPUT" || e.target.tagName === "BUTTON") return;
      state.currentTime = sub.start;
      window.onSeek && window.onSeek();
      window.dispatchEvent(new CustomEvent("seek"));
    });
  });
}

export function addSubAtPlayhead() {
  const start = state.currentTime;
  const sub = { id: uid(), start, end: start + 2, text: "" };
  state.subtitles.push(sub);
  state.subtitles.sort((a, b) => a.start - b.start);
  renderSubs();
  const last = els.subsList.querySelector(`.sub-item[data-id="${sub.id}"] input[data-f="text"]`);
  if (last) last.focus();
}

export function exportSrt() {
  const lines = [...state.subtitles]
    .sort((a, b) => a.start - b.start)
    .map((s, i) => `${i + 1}\n${fmtSrt(s.start)} --> ${fmtSrt(s.end)}\n${s.text}\n`);
  downloadBlob(new Blob([lines.join("\n")], { type: "text/plain" }), "sous-titres.srt");
}

export function buildAss() {
  const header = `[Script Info]
Title: Sous-titres générés
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,48,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,1,0,0,0,100,100,0,0,1,2,2,2,10,10,60,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  const events = [...state.subtitles]
    .sort((a, b) => a.start - b.start)
    .map((s) => `Dialogue: 0,${fmtAss(s.start)},${fmtAss(s.end)},Default,,0,0,0,,${escapeAss(s.text)}`)
    .join("\n");
  return header + events + "\n";
}

export function exportAss() {
  downloadBlob(new Blob([buildAss()], { type: "text/plain" }), "sous-titres.ass");
}

export function updateBurnPreview() {
  const sub = activeSubtitleAt(state.currentTime);
  els.burnPreview.textContent = sub ? sub.text : "";
}

export function toggleAutoSub() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    alert("La reconnaissance vocale n'est pas disponible dans ce navigateur (Chrome recommandé).");
    return;
  }
  if (autoRunning) {
    autoRunning = false;
    if (recognition) recognition.stop();
    els.btnAutoSub.textContent = "🎙️ Auto (expérimental)";
    return;
  }
  autoRunning = true;
  els.btnAutoSub.textContent = "⏹️ Arrêter l'auto";
  recognition = new SR();
  recognition.lang = "fr-FR";
  recognition.continuous = true;
  recognition.interimResults = true;
  let current = null;
  recognition.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i];
      const text = res[0].transcript.trim();
      if (!text) continue;
      const t = state.currentTime;
      if (res.isFinal) {
        if (current && current.end <= t) {
          current.text = (current.text + " " + text).trim();
          current.end = t + 1.5;
        } else {
          current = { id: uid(), start: Math.max(0, t - 0.2), end: t + 1.5, text };
          state.subtitles.push(current);
        }
        state.subtitles.sort((a, b) => a.start - b.start);
        renderSubs();
      } else if (current) {
        current.text = text;
        current.end = t + 1.5;
        updateBurnPreview();
      }
    }
  };
  recognition.onend = () => {
    if (autoRunning) recognition.start();
  };
  recognition.start();
}

export function initSubtitles() {
  els.btnAddSub.addEventListener("click", addSubAtPlayhead);
  els.btnAutoSub.addEventListener("click", toggleAutoSub);
}
