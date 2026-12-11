// Fond d'écran : image ou vidéo (lecture auto, en boucle, sans le son), plus un voile.
import { store } from './store.js';
import { resolve, mediaInfo, isMediaRef } from './media.js';
import { h } from './util.js';

const VIDEO_EXT = /\.(mp4|webm|ogv|ogg|mov|m4v)(\?|#|$)/i;
let renderedKey = null;

export function kindFor(src, mime) {
  if (mime) return mime.startsWith('video/') ? 'video' : 'image';
  return VIDEO_EXT.test(src || '') ? 'video' : 'image';
}

// Fond vivant : page animée du site (fonds/fond-vivant/), affichée sans son panneau de
// réglages ; l'heure et la météo viennent de Paramètres, la ville de la météo de l'en-tête.
const VIVANT_PAGE = 'fonds/fond-vivant/index.html';

function vivantSettings(bg) {
  return { mode: bg.vivant.heure, meteo: bg.vivant.meteo };
}

function renderVivant(holder, cfg) {
  const w = cfg.weather;
  const key = `vivant|${w.lat}|${w.lon}|${w.city}`;
  const frame = holder.querySelector('iframe.bg-frame');
  if (key === renderedKey && frame) {
    // Même lieu : on transmet les réglages sans recharger la page (pas de fondu).
    frame.contentWindow?.postMessage({ fondVivant: vivantSettings(cfg.background) }, location.origin);
    return;
  }
  renderedKey = key;
  const s = vivantSettings(cfg.background);
  const q = new URLSearchParams({ ui: '0', lat: String(w.lat), lon: String(w.lon), ville: w.city, mode: s.mode, meteo: s.meteo });
  const f = h('iframe', { class: 'bg-frame', title: 'Fond vivant', tabindex: '-1', 'aria-hidden': 'true' });
  // Réglages changés pendant le chargement : renvoyés une fois la page prête.
  f.addEventListener('load', () => f.contentWindow?.postMessage({ fondVivant: vivantSettings(store.get().background) }, location.origin));
  f.src = `${VIVANT_PAGE}?${q}`;
  holder.replaceChildren(f);
}

export function renderBackground() {
  const cfg = store.get();
  const bg = cfg.background;
  document.getElementById('bg-overlay').style.opacity = String(bg.overlay ?? 0.35);
  const holder = document.getElementById('bg-media');

  if (bg.mode === 'vivant') { renderVivant(holder, cfg); return; }
  const key = bg.mode === 'aucun' ? 'aucun' : `${bg.kind}|${bg.src}`;
  if (key === renderedKey) return;
  if (bg.mode === 'aucun' || !bg.src) { renderedKey = key; holder.replaceChildren(); return; }

  resolve(bg.src).then(url => {
    const now = store.get().background;
    if (now.src !== bg.src || now.mode !== 'fichier') return; // changé entre-temps
    if (!url) { holder.replaceChildren(); return; }     // pas encore disponible : réessai au prochain rendu
    renderedKey = key;
    const kind = isMediaRef(bg.src) ? kindFor('', mediaInfo(bg.src)?.mime) : bg.kind || kindFor(bg.src);
    if (kind === 'video') {
      const v = h('video', { class: 'bg-video', autoplay: true, loop: true, muted: true, playsinline: true, preload: 'auto' });
      v.muted = true;            // obligatoire pour la lecture automatique
      v.defaultMuted = true;
      v.setAttribute('muted', '');
      v.src = url;
      holder.replaceChildren(v);
      v.play().catch(() => {});
    } else {
      const div = h('div', { class: 'bg-image' });
      div.style.backgroundImage = `url("${url.replace(/[\\"\n\r]/g, c => encodeURIComponent(c))}")`;
      holder.replaceChildren(div);
    }
  });
}
