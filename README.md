# Studio Montage — Agent de montage vidéo (web)

Application web de montage vidéo style CapCut, 100 % côté navigateur (aucun serveur
requis pour le traitement : le rendu est fait par ffmpeg.wasm dans votre navigateur).

## Lancer l'application

```bash
cd video-editor
python3 -m http.server 8000
# puis ouvrir http://localhost:8000
```

(ou `npx serve .` — n'importe quel serveur statique local fonctionne).

## Fonctionnalités

- **Timeline** : importer des vidéos (bouton ou glisser-déposer), réordonner par
  glisser-déposer, couper (✂️ ou touche `S`), rogner (poignées aux extrémités),
  supprimer (🗑️ ou `Suppr`), tête de lecture cliquable.
- **Aperçu** synchronisé avec la timeline, lecture/pause (Espace), sous-titres
  affichés en surimpression pendant la lecture.
- **Sous-titres** : ajout à la tête de lecture, édition du texte et des temps,
  export SRT / ASS, génération automatique expérimentale via la reconnaissance
  vocale du navigateur (Chrome, `🎙️ Auto`).
- **Export** : MP4 (H.264 + sous-titres incrustés) ou WebM, avec presets
  16:9 / 9:16 / 1:1.
- **Publication** :
  - **Vimeo** : upload direct via l'API (protocole tus) avec votre token
    personnel (vimeo.com → paramètres développeur).
  - **Instagram** : Instagram n'autorise pas l'envoi direct de fichiers depuis un
    site tiers sans compte Business + URL publique ; l'app prépare donc un pack
    prêt à publier (MP4 optimisé + SRT + légende).

## Structure

```
index.html          interface
css/style.css       styles
js/state.js         état partagé + utilitaires
js/timeline.js      timeline (drag, trim, split)
js/subtitles.js     éditeur de sous-titres + SRT/ASS
js/exporter.js      rendu ffmpeg.wasm (concat, rognage, sous-titres incrustés)
js/share.js         Vimeo (tus) + pack Instagram
js/app.js           orchestration
```

## Notes

- Le premier export télécharge ffmpeg.wasm (~30 Mo) depuis un CDN ; une connexion
  Internet est donc nécessaire au chargement du moteur, pas pour le montage lui-même.
- Le token Vimeo est saisi dans le navigateur et n'est jamais stocké ni envoyé ailleurs
  qu'à api.vimeo.com.
