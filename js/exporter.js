import { state, els, totalDuration, downloadBlob } from "./state.js";
import { buildAss } from "./subtitles.js";

let ffmpeg = null;
let loading = null;

export function parsePreset() {
  const [w, h] = (els.preset.value || "1920x1080").split("x").map(Number);
  return { w, h };
}

export async function getFFmpeg(onStatus) {
  if (ffmpeg) return ffmpeg;
  if (loading) return loading;
  loading = (async () => {
    onStatus && onStatus("Chargement du moteur vidéo (ffmpeg.wasm)…");
    const [{ FFmpeg }, { toBlobURL }] = await Promise.all([
      import("https://esm.run/@ffmpeg/ffmpeg@0.12.15"),
      import("https://esm.run/@ffmpeg/util@0.12.2"),
    ]);
    const baseURL = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/umd";
    ffmpeg = new FFmpeg();
    await ffmpeg.load({
      coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, "text/javascript"),
      wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, "application/wasm"),
    });
    return ffmpeg;
  })();
  return loading;
}

function buildFilter(hasAudio, subs, preset) {
  const n = state.clips.length;
  const parts = [];
  const vLabels = [];
  const aLabels = [];
  for (let i = 0; i < n; i++) {
    const c = state.clips[i];
    parts.push(
      `[${i}:v]trim=start=${c.trimIn}:end=${c.trimOut},setpts=PTS-STARTPTS,` +
      `scale=${preset.w}:${preset.h}:force_original_aspect_ratio=decrease,` +
      `pad=${preset.w}:${preset.h}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=30,format=yuv420p[v${i}]`
    );
    vLabels.push(`[v${i}]`);
    if (hasAudio) {
      parts.push(
        `[${i}:a]atrim=start=${c.trimIn}:end=${c.trimOut},asetpts=PTS-STARTPTS,aresample=44100[a${i}]`
      );
      aLabels.push(`[a${i}]`);
    }
  }
  const concatIn = [];
  for (let i = 0; i < n; i++) { concatIn.push(`[v${i}]`); if (hasAudio) concatIn.push(`[a${i}]`); }
  if (hasAudio) {
    parts.push(`${concatIn.join("")}concat=n=${n}:v=1:a=1[vcat][acat]`);
  } else {
    parts.push(`${concatIn.join("")}concat=n=${n}:v=1:a=0[vcat]`);
  }
  if (subs) {
    parts.push(`[vcat]subtitles=subs.ass[vout]`);
    return { filter: parts.join(";"), mapV: "[vout]", mapA: hasAudio ? "[acat]" : null };
  }
  return { filter: parts.join(";"), mapV: "[vcat]", mapA: hasAudio ? "[acat]" : null };
}

export async function renderVideo({ format = "mp4", burnSubs = true, onProgress, onStatus } = {}) {
  const clips = state.clips;
  if (!clips.length) throw new Error("Aucun clip à exporter.");
  const total = totalDuration();
  if (total <= 0) throw new Error("La timeline est vide.");

  const engine = await getFFmpeg(onStatus);
  const preset = parsePreset();

  for (let i = 0; i < clips.length; i++) {
    const ext = (clips[i].name.split(".").pop() || "mp4").toLowerCase();
    await engine.writeFile(`in${i}.${ext}`, await (await fetch(clips[i].url)).arrayBuffer());
  }
  const subs = burnSubs && state.subtitles.length > 0 ? buildAss() : null;
  if (subs) await engine.writeFile("subs.ass", subs);

  const withAudio = await probeHasAudio(engine, clips.length);
  const { filter, mapV, mapA } = buildFilter(withAudio, !!subs, preset);

  const args = [];
  for (let i = 0; i < clips.length; i++) {
    const ext = (clips[i].name.split(".").pop() || "mp4").toLowerCase();
    args.push("-i", `in${i}.${ext}`);
  }
  args.push("-filter_complex", filter, "-map", mapV);
  if (mapA) args.push("-map", mapA);

  const outName = format === "webm" ? "output.webm" : "output.mp4";
  if (format === "webm") {
    args.push("-c:v", "libvpx-vp9", "-deadline", "realtime", "-cpu-used", "8", "-b:v", "2M",
      "-c:a", "libopus", "-b:a", "128k", outName);
  } else {
    args.push("-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
      "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", "-shortest", outName);
  }

  engine.on("progress", ({ progress }) => {
    onProgress && onProgress(Math.max(0, Math.min(1, progress)));
  });
  onStatus && onStatus("Rendu de la vidéo…");
  const code = await engine.exec(args);
  if (code !== 0) {
    if (withAudio) {
      onStatus && onStatus("Piste audio indisponible, nouvel essai sans audio…");
      const retry = buildFilter(false, !!subs, preset);
      const args2 = [];
      for (let i = 0; i < clips.length; i++) {
        const ext = (clips[i].name.split(".").pop() || "mp4").toLowerCase();
        args2.push("-i", `in${i}.${ext}`);
      }
      args2.push("-filter_complex", retry.filter, "-map", retry.mapV);
      if (format === "webm") args2.push("-c:v", "libvpx-vp9", "-deadline", "realtime", "-cpu-used", "8", "-b:v", "2M", "-an", outName);
      else args2.push("-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-an", "-movflags", "+faststart", outName);
      const code2 = await engine.exec(args2);
      if (code2 !== 0) throw new Error("Échec du rendu ffmpeg (code " + code2 + ").");
    } else {
      throw new Error("Échec du rendu ffmpeg (code " + code + ").");
    }
  }

  const data = await engine.readFile(outName);
  const mime = format === "webm" ? "video/webm" : "video/mp4";
  const blob = new Blob([data.buffer], { type: mime });
  try {
    for (let i = 0; i < clips.length; i++) {
      const ext = (clips[i].name.split(".").pop() || "mp4").toLowerCase();
      await engine.deleteFile(`in${i}.${ext}`);
    }
    if (subs) await engine.deleteFile("subs.ass");
    await engine.deleteFile(outName);
  } catch (_) { /* nettoyage best-effort */ }
  return blob;
}

async function probeHasAudio(engine, n) {
  // Sonde rapide : tente un atrim seul ; si la piste audio manque, échoue.
  for (let i = 0; i < n; i++) {
    const ext = (state.clips[i].name.split(".").pop() || "mp4").toLowerCase();
    try {
      const code = await engine.exec(["-i", `in${i}.${ext}`, "-map", "0:a", "-f", "null", "-"]);
      if (code !== 0) return false;
    } catch (_) {
      return false;
    }
  }
  return true;
}

export async function exportVideo(format) {
  const modal = els.exportModal;
  els.exportModalTitle.textContent = format === "webm" ? "Export WebM en cours…" : "Export MP4 en cours…";
  els.exportStatus.textContent = "Préparation…";
  els.exportBar.style.width = "0%";
  els.exportModalClose.hidden = true;
  modal.hidden = false;
  try {
    const blob = await renderVideo({
      format,
      burnSubs: true,
      onProgress: (p) => { els.exportBar.style.width = Math.round(p * 100) + "%"; },
      onStatus: (s) => { els.exportStatus.textContent = s; },
    });
    downloadBlob(blob, format === "webm" ? "montage.webm" : "montage.mp4");
    els.exportStatus.textContent = "Terminé : fichier téléchargé.";
  } catch (err) {
    els.exportStatus.textContent = "Erreur : " + err.message;
  } finally {
    els.exportModalClose.hidden = false;
  }
}
