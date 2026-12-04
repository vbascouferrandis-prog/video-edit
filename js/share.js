import { state, els, downloadBlob } from "./state.js";
import { renderVideo } from "./exporter.js";
import { exportSrt } from "./subtitles.js";

const CHUNK = 5 * 1024 * 1024;

async function vimeoUpload() {
  const token = els.vimeoToken.value.trim();
  const title = els.vimeoTitle.value.trim() || "Montage vidéo";
  if (!token) { els.vimeoResult.textContent = "Veuillez saisir un token Vimeo."; return; }

  els.vimeoProgress.hidden = false;
  els.vimeoBar.style.width = "0%";
  els.vimeoResult.textContent = "Préparation de l'envoi…";

  els.btnVimeo.disabled = true;
  try {
    const blob = await renderVideo({
      format: "mp4",
      burnSubs: true,
      onProgress: (p) => { els.vimeoBar.style.width = Math.round(p * 70) + "%"; },
      onStatus: (s) => { els.vimeoResult.textContent = s; },
    });

    const res = await fetch("https://api.vimeo.com/me/videos", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/vnd.vimeo.*+json;version=3.4" },
      body: JSON.stringify({
        name: title,
        privacy: { view: "anybody", embed: "public" },
        upload: { approach: "tus" },
      }),
    });
    if (!res.ok) throw new Error("Vimeo a refusé la création (HTTP " + res.status + "). Vérifiez le token.");
    const meta = await res.json();
    const uploadLink = meta.upload && meta.upload.upload_link;
    if (!uploadLink) throw new Error("Aucune URL d'upload tus retournée.");

    els.vimeoResult.textContent = "Envoi du fichier vers Vimeo…";
    const size = blob.size;
    let offset = 0;
    while (offset < size) {
      const end = Math.min(offset + CHUNK, size);
      const chunk = blob.slice(offset, end, "video/mp4");
      const r = await fetch(uploadLink, {
        method: "PATCH",
        headers: {
          "Tus-Resumable": "1.0.0",
          "Upload-Offset": String(offset),
          "Upload-Length": String(size),
          "Content-Type": "application/offset+octet-stream",
        },
        body: chunk,
      });
      if (r.status !== 204) throw new Error("Échec de l'envoi tus (HTTP " + r.status + ").");
      const newOffset = parseInt(r.headers.get("Upload-Offset") || String(end), 10);
      offset = newOffset;
      els.vimeoBar.style.width = Math.round(70 + (offset / size) * 30) + "%";
    }

    els.vimeoBar.style.width = "100%";
    const page = meta.link || (meta.uri ? "https://vimeo.com" + meta.uri.split("/").pop() : "");
    els.vimeoResult.innerHTML = "✅ Publié sur Vimeo : " + (page ? `<a href="${page}" target="_blank" rel="noopener" style="color:inherit">${page}</a>` : "(voir votre compte Vimeo)");
  } catch (err) {
    els.vimeoResult.textContent = "Erreur : " + err.message;
  } finally {
    els.btnVimeo.disabled = false;
  }
}

async function instagramPack() {
  els.instaResult.textContent = "Préparation du pack Instagram…";
  els.btnInsta.disabled = true;
  try {
    const blob = await renderVideo({ format: "mp4", burnSubs: true });
    downloadBlob(blob, "instagram.mp4");
    exportSrt();
    const caption = "Vidéo montée avec Studio Montage.\n\nSous-titres : voir le fichier .srt joint, ou activez les sous-titres automatiques d'Instagram.";
    downloadBlob(new Blob([caption], { type: "text/plain" }), "legende.txt");
    els.instaResult.textContent =
      "✅ Pack téléchargé (instagram.mp4 + sous-titres.srt + legende.txt). " +
      "Ensuite : ouvrez l'app Instagram → nouvelle publication → choisissez instagram.mp4 → collez legende.txt.";
  } catch (err) {
    els.instaResult.textContent = "Erreur : " + err.message;
  } finally {
    els.btnInsta.disabled = false;
  }
}

export function initShare() {
  els.btnVimeo.addEventListener("click", vimeoUpload);
  els.btnInsta.addEventListener("click", instagramPack);
}
