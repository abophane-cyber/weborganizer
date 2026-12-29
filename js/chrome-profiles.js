// Ouverture d'un profil Chrome via le protocole personnalisé chromeprofile://
import { h, toast, gmailInfo } from './util.js';
import { store } from './store.js';
import { INSTALLER_URL } from './app-config.js';

export const PROFILE_DIR_RE = /^[A-Za-z0-9 ]{1,64}$/;

// chromeprofile://<profil>[/<adresse https encodée>] — l'adresse s'ouvre dans ce profil.
export function profileUrl(dir, url = '') {
  return 'chromeprofile://' + encodeURIComponent(dir.trim()) + (url ? '/' + encodeURIComponent(url) : '');
}

// Choix « Non : dans l'onglet actuel » d'une carte (volontairement refusé par PROFILE_DIR_RE).
export const NO_PROFILE = '-';

// Le protocole n'existe que sous Windows : ailleurs (téléphone…), pas de profil automatique.
const IS_WINDOWS = /Windows NT/.test(navigator.userAgent);
const nameKey = s => (s || '').toLowerCase().replace(/[^a-z]/g, '');

// Profil Chrome où ouvrir un lien ('' : onglet actuel). Sans choix fait dans la carte, une
// boîte Gmail précise s'ouvre dans le profil du même nom (randophane@… -> « Randophane »,
// hypnophane0@… -> « Hypnophane ») : Gmail ignore authuser si le compte n'est pas connecté
// dans le profil actuel, et afficherait la boîte d'un autre compte.
export function linkProfile(card, url) {
  if (!/^https:/.test(url || '')) return '';
  if (card.openIn) return PROFILE_DIR_RE.test(card.openIn) ? card.openIn : '';
  const key = nameKey(gmailInfo(url)?.email.split('@')[0]);
  if (!IS_WINDOWS || !key) return '';
  for (const cat of store.get().categories) {
    for (const p of [...cat.cards, ...cat.groups.flatMap(g => g.cards)]) {
      const dir = (p.profileDir || '').trim();
      if (p.type === 'chrome' && nameKey(p.title) === key && PROFILE_DIR_RE.test(dir)) return dir;
    }
  }
  return '';
}

// card : { title, profileDir } ; url : adresse à ouvrir dans ce profil (facultatif).
export function openChromeProfile(card, url = '') {
  const dir = (card.profileDir || '').trim();
  if (!PROFILE_DIR_RE.test(dir)) {
    toast(`La carte « ${card.title} » n'a pas de dossier de profil valide (ex. Default, Profile 1). Ouvrez les Paramètres puis modifiez la carte.`, { kind: 'warn', timeout: 7000 });
    return;
  }

  // Un navigateur ne peut pas savoir si un protocole est installé. Si la page garde
  // le focus 2,5 s après le lancement, on en déduit que rien ne s'est ouvert.
  let left = false;
  const onLeave = () => { left = true; };
  window.addEventListener('blur', onLeave, { once: true });
  document.addEventListener('visibilitychange', onLeave, { once: true });

  window.location.href = profileUrl(dir, url);

  setTimeout(() => {
    window.removeEventListener('blur', onLeave);
    document.removeEventListener('visibilitychange', onLeave);
    if (!left && document.hasFocus()) {
      toast(h('span', {},
        'Chrome ne s’est pas ouvert ? Le protocole ', h('code', {}, 'chromeprofile://'),
        ' n’est probablement pas installé sur cet ordinateur. ',
        h('a', { href: INSTALLER_URL, target: '_blank', rel: 'noopener' }, 'Installer le protocole'),
      ), { kind: 'warn', timeout: 12000 });
    }
  }, 2500);
}
