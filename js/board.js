// Affichage des catégories, sous-catégories et cartes.
import { h, svgIcon, safeUrl, gmailInfo } from './util.js';
import { store, columnLayout, viewOrder } from './store.js';
import { iconEl, faviconFor } from './icons.js';
import { glyph } from './icon-library.js';
import { isMediaRef } from './media.js';
import { openChromeProfile, profileUrl, linkProfile, PROFILE_DIR_RE } from './chrome-profiles.js';
import { openLocalApp, appUrl, APP_PATH_RE } from './local-apps.js';
import * as actions from './actions.js';
import * as selection from './selection.js';

// Opacité propre à un élément (réglée dans ses outils) : remplace, pour lui seul, le
// réglage général de son niveau. v : 0 à 1, ou absent pour suivre le réglage général.
export function opacityVars(kind, v) {
  if (!Number.isFinite(v)) return {};
  const pct = `${Math.round(v * 100)}%`;
  if (kind === 'category') return { '--panel-alpha': String(v * 0.95), '--cat-a': pct };
  if (kind === 'group') return { '--grp-o': String(v), '--grp-a': pct };
  return { '--card-o': String(v), '--card-a': pct };
}

function editButton(icon, label, onclick, extra = '') {
  return h('button', {
    type: 'button', class: `edit-btn ${extra}`, title: label, 'aria-label': label,
    onclick: e => { e.preventDefault(); e.stopPropagation(); onclick(); },
  }, svgIcon(icon, 15));
}

// ctx : { cat, groupId, list, keys?, drag? } (list = cartes du conteneur ;
// keys = ordre commun cartes + sous-catégories sur l'écran de la catégorie, i y est l'index)
function cardControls(ctx, card, i) {
  const { cat, groupId, list, keys } = ctx;
  const shift = dir => (keys ? actions.moveInView(cat.id, 'c:' + card.id, dir) : actions.moveCard(cat.id, groupId, card.id, dir));
  const n = keys ? keys.length : list.length;
  return h('div', { class: 'edit-controls card-controls' },
    i > 0 && editButton('left', 'Déplacer avant', () => shift(-1)),
    i < n - 1 && editButton('right', 'Déplacer après', () => shift(1)),
    editButton('trash', 'Supprimer la carte', () => actions.deleteCard(cat.id, groupId, card.id), 'danger'),
  );
}

// Contenu du cercle : photo / image envoyée (plein cercle), icône de la bibliothèque,
// favicône ou image web (centrée), sinon l'initiale du nom.
function avatarEl(src, label) {
  const full = isMediaRef(src);
  return h('span', { class: 'avatar' }, iconEl(src, label, full ? 'avatar-img' : 'avatar-icon'));
}

// Toutes les cartes partagent la même structure ; le style « tuile » (par défaut,
// comme les profils Chrome) ou « ligne » est choisi dans Paramètres → Design.
function linkCard(ctx, card, i) {
  const url = safeUrl(card.url);
  const color = /^#[0-9a-f]{6}$/i.test(card.color || '') ? card.color : '';
  const email = url ? gmailInfo(url)?.email || '' : '';
  const name = card.title || email || url || 'Sans titre';
  // Lien à ouvrir dans un profil Chrome précis (chromeprofile://profil/adresse).
  const inProfile = linkProfile(card, url);
  return h('a', {
    class: `card tile link-card${url ? '' : ' link-blocked'}${color ? ' colored' : ''}`,
    dataset: { key: 'c:' + card.id, cat: ctx.cat.id, group: ctx.groupId || '' }, draggable: ctx.drag ? 'false' : null,
    href: inProfile ? profileUrl(inProfile, url) : (url || null),
    style: { ...(color ? { '--card-bg': color } : {}), ...opacityVars('card', card.opacity) },
    target: url && !inProfile ? '_blank' : null, rel: 'noopener noreferrer',
    onclick: inProfile ? e => { e.preventDefault(); openChromeProfile({ title: name, profileDir: inProfile }, url); } : null,
    title: !url ? 'Adresse refusée (seuls les liens http, https et mailto sont autorisés)'
      : email ? `Ouvrir la boîte ${email}` : url,
    'aria-disabled': url ? null : 'true',
  },
    avatarEl(card.icon || faviconFor(url), name),
    // Seulement le nom : l'adresse e-mail apparaît au survol (title).
    h('span', { class: 'card-text' }, h('span', { class: 'card-name' }, name)),
    card.badge && h('span', { class: 'badge' }, card.badge),
    cardControls(ctx, card, i),
  );
}

function chromeCard(ctx, card, i) {
  const valid = PROFILE_DIR_RE.test((card.profileDir || '').trim());
  return h('a', {
    class: 'card tile chrome-card colored', href: valid ? profileUrl(card.profileDir) : '#',
    dataset: { key: 'c:' + card.id, cat: ctx.cat.id, group: ctx.groupId || '' }, draggable: ctx.drag ? 'false' : null,
    style: { '--card-bg': card.color, ...opacityVars('card', card.opacity) },
    title: valid ? `Ouvrir Chrome — profil « ${card.profileDir} »` : 'Dossier du profil à renseigner',
    onclick: e => { e.preventDefault(); openChromeProfile(card); },
  },
    avatarEl(card.photo, card.title),
    h('span', { class: 'card-text' }, h('span', { class: 'card-name' }, card.title || 'Profil')),
    card.badge && h('span', { class: 'badge' }, card.badge),
    cardControls(ctx, card, i),
  );
}

// Application de l'ordinateur (raccourci .lnk, .exe…) lancée par le protocole weborgapp:.
function appCard(ctx, card, i) {
  const valid = APP_PATH_RE.test(card.appPath || '');
  const color = /^#[0-9a-f]{6}$/i.test(card.color || '') ? card.color : '';
  const name = card.title || 'Application';
  return h('a', {
    class: `card tile app-card${valid ? '' : ' link-blocked'}${color ? ' colored' : ''}`,
    href: valid ? appUrl(card.appPath) : '#',
    dataset: { key: 'c:' + card.id, cat: ctx.cat.id, group: ctx.groupId || '' }, draggable: ctx.drag ? 'false' : null,
    style: { ...(color ? { '--card-bg': color } : {}), ...opacityVars('card', card.opacity) },
    title: valid ? `Ouvrir ${card.appPath}` : 'Chemin de l’application à renseigner',
    onclick: e => { e.preventDefault(); openLocalApp(card); },
  },
    avatarEl(card.icon, name),
    h('span', { class: 'card-text' }, h('span', { class: 'card-name' }, name)),
    card.badge && h('span', { class: 'badge' }, card.badge),
    cardControls(ctx, card, i),
  );
}

const cardEl = (ctx, card, i) => (card.type === 'chrome' ? chromeCard(ctx, card, i)
  : card.type === 'app' ? appCard(ctx, card, i) : linkCard(ctx, card, i));
const addCardButton = ctx => h('button', { type: 'button', class: 'card add-card edit-only', onclick: () => actions.addCard(ctx.cat.id, ctx.groupId) },
  svgIcon('plus', 16), 'Ajouter une carte');

function cardsGrid(ctx) {
  return h('div', { class: 'cards' }, ctx.list.map((card, i) => cardEl(ctx, card, i)), addCardButton(ctx));
}

// ---- Ouverture d'une catégorie / sous-catégorie sur un écran à part ----
// L'écran ouvert est dans l'adresse (#c/<catégorie> ou #c/<catégorie>/<sous-catégorie>) :
// le bouton « Retour » comme le retour du navigateur ramènent au niveau précédent.
const boardRoot = () => document.getElementById('board');
const enc = encodeURIComponent;
const pageUrl = () => location.pathname + location.search;

function currentView(cfg) {
  const m = /^#c\/([^/]+)(?:\/([^/]+))?$/.exec(location.hash);
  if (!m) return null;
  const cat = cfg.categories.find(c => c.id === decodeURIComponent(m[1]));
  if (!cat || cat.bare) return null;
  const group = m[2] ? cat.groups.find(g => g.id === decodeURIComponent(m[2])) || null : null;
  return { cat, group };
}

function clearSearch() {
  const input = document.getElementById('search');
  if (input) input.value = '';
  query = '';
}

export function openView(catId, groupId = '') {
  clearSearch();
  history.pushState({ wo: true }, '', `#c/${enc(catId)}${groupId ? `/${enc(groupId)}` : ''}`);
  renderBoard(boardRoot());
  scrollTo(0, 0);
}

// Affiche un écran donné ({ catId, groupId } ou null pour la page d'accueil).
export function showView(v) {
  clearSearch();
  history.pushState(v ? { wo: true } : null, '', v ? `#c/${enc(v.catId)}${v.groupId ? `/${enc(v.groupId)}` : ''}` : pageUrl());
  renderBoard(boardRoot());
  scrollTo(0, 0);
}

function goBack(view) {
  // Écran ouvert depuis la page : on revient simplement en arrière dans l'historique.
  if (history.state?.wo) { history.back(); return; }
  history.replaceState(null, '', view.group ? `#c/${enc(view.cat.id)}` : pageUrl());
  renderBoard(boardRoot());
}

addEventListener('popstate', () => { renderBoard(boardRoot()); scrollTo(0, 0); });

// Touche Échap sur l'écran d'une catégorie : comme le bouton Retour
// (sauf dans un champ de saisie, une fenêtre ouverte ou les Paramètres).
addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.defaultPrevented || !document.body.classList.contains('viewing')) return;
  if (document.body.classList.contains('editing') || document.querySelector('.modal, dialog[open]')) return;
  if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
  const back = document.querySelector('.view-back');
  if (back) { e.preventDefault(); back.click(); }
});

// Titre cliquable d'une catégorie (ou sous-catégorie) sur la page : ouvre son écran.
function openButton(tag, label, count, onOpen) {
  return h('button', {
    type: 'button', class: 'collapse-toggle open-toggle', title: `Ouvrir « ${label} »`,
    onclick: e => { e.preventDefault(); e.stopPropagation(); onOpen(); },
  },
    h(tag, {}, label),
    count > 0 && h('span', { class: 'collapsed-count' }, String(count)),
  );
}

function groupEl(cat, group, gi) {
  return h('div', {
    class: `group${group.color ? ' tinted' : ''}`,
    // tone : rang de la sous-catégorie (0 à 3), pour alterner les teintes de la charte « Nature ».
    dataset: { tone: String(gi % 4), cat: cat.id, group: group.id },
    style: { ...(group.color ? { '--group-color': group.color } : {}), ...opacityVars('group', group.opacity) },
  },
    h('div', { class: 'group-head' },
      group.icon ? iconEl(group.icon, group.name, 'category-icon')
        : h('span', { class: 'group-icon', 'aria-hidden': 'true' }, glyph('folder', 15)),
      openButton('h3', group.name, group.cards.length, () => openView(cat.id, group.id)),
      h('div', { class: 'edit-controls' },
        gi > 0 && editButton('up', 'Monter la sous-catégorie', () => actions.moveGroup(cat.id, group.id, -1)),
        gi < cat.groups.length - 1 && editButton('down', 'Descendre la sous-catégorie', () => actions.moveGroup(cat.id, group.id, 1)),
        editButton('trash', 'Supprimer la sous-catégorie', () => actions.deleteGroup(cat.id, group.id), 'danger'),
      ),
    ),
    cardsGrid({ cat, groupId: group.id, list: group.cards }),
  );
}

// pos : { col, nCols, index, count } — place de la catégorie dans sa colonne,
//       ou { free: true } en disposition libre (déplacement à la souris uniquement).
// Carte seule : pas de cadre ni de titre ; en édition, seulement la poignée et les
// boutons de déplacement (la carte garde ses boutons modifier / supprimer).
function bareEl(cat, pos) {
  const card = cat.cards[0];
  return h('section', {
    class: 'category bare', 'aria-label': card?.title || 'Carte', dataset: { id: cat.id },
  },
    h('header', { class: 'category-head' },
      h('div', { class: 'edit-controls' },
        h('span', { class: 'drag-handle', title: 'Glisser pour déplacer la carte, ou sur une catégorie pour la ranger dedans', 'aria-hidden': 'true' }, svgIcon('grip', 16)),
        !pos.free && pos.col > 0 && editButton('left', 'Colonne de gauche', () => actions.moveCategoryColumn(cat.id, -1)),
        !pos.free && pos.col < pos.nCols - 1 && editButton('right', 'Colonne de droite', () => actions.moveCategoryColumn(cat.id, 1)),
        !pos.free && pos.index > 0 && editButton('up', 'Monter', () => actions.moveCategoryInColumn(cat.id, -1)),
        !pos.free && pos.index < pos.count - 1 && editButton('down', 'Descendre', () => actions.moveCategoryInColumn(cat.id, 1)),
      ),
    ),
    cardsGrid({ cat, groupId: '', list: cat.cards }),
  );
}

function categoryEl(cat, pos) {
  if (cat.bare) return bareEl(cat, pos);
  // Cartes directes : masquées si vides et qu'il y a des sous-catégories (sauf en mode édition).
  const direct = cardsGrid({ cat, groupId: '', list: cat.cards });
  if (!cat.cards.length && cat.groups.length) direct.classList.add('edit-only-grid');
  const cardCount = cat.cards.length + cat.groups.reduce((n, g) => n + g.cards.length, 0);
  return h('section', {
    class: `category closed${cat.color ? ' tinted' : ''}`, 'aria-label': cat.name,
    // tone : rang de la catégorie (0 à 3), pour alterner les teintes de la charte « Nature ».
    dataset: { id: cat.id, tone: String(Math.max(0, store.get().categories.indexOf(cat)) % 4) },
    style: { ...(cat.color ? { '--cat-color': cat.color } : {}), ...opacityVars('category', cat.opacity) },
    // Un clic n'importe où sur le cadre ouvre la catégorie (sauf boutons et cartes,
    // visibles seulement pendant une recherche ou en édition).
    onclick: e => {
      if (e.target.closest('.edit-controls, .card, .group, .add-group')) return;
      openView(cat.id);
    },
  },
    h('header', { class: 'category-head' },
      iconEl(cat.icon, cat.name, 'category-icon'),
      openButton('h2', cat.name, cardCount, () => openView(cat.id)),
      h('div', { class: 'edit-controls' },
        h('span', { class: 'drag-handle', title: pos.free ? 'Glisser pour placer la catégorie où vous voulez, ou sur une autre catégorie pour la ranger dedans' : 'Glisser pour déplacer la catégorie (dessus, dessous, autre colonne), ou au milieu d’une autre pour la ranger dedans', 'aria-hidden': 'true' }, svgIcon('grip', 16)),
        !pos.free && pos.col > 0 && editButton('left', 'Colonne de gauche', () => actions.moveCategoryColumn(cat.id, -1)),
        !pos.free && pos.col < pos.nCols - 1 && editButton('right', 'Colonne de droite', () => actions.moveCategoryColumn(cat.id, 1)),
        !pos.free && pos.index > 0 && editButton('up', 'Monter la catégorie', () => actions.moveCategoryInColumn(cat.id, -1)),
        !pos.free && pos.index < pos.count - 1 && editButton('down', 'Descendre la catégorie', () => actions.moveCategoryInColumn(cat.id, 1)),
        editButton('trash', 'Supprimer la catégorie', () => actions.deleteCategory(cat.id), 'danger'),
      ),
    ),
    direct,
    cat.groups.map((g, gi) => groupEl(cat, g, gi)),
    h('button', { type: 'button', class: 'add-group edit-only', onclick: () => actions.addGroup(cat.id) },
      svgIcon('plus', 14), 'Ajouter une sous-catégorie'),
  );
}

// ---- Écran d'une catégorie ou d'une sous-catégorie ----
// Bouton « Retour », titre au centre, puis les cartes ; pour une catégorie, ses
// sous-catégories en tuiles qui ouvrent leur propre écran.
// i : place de la tuile parmi les cartes et sous-catégories (keys) de l'écran.
function groupTile(cat, group, i, keys) {
  const n = group.cards.length;
  const key = 'g:' + group.id;
  return h('a', {
    class: `card tile group-tile${group.color ? ' colored' : ''}`, href: `#c/${enc(cat.id)}/${enc(group.id)}`,
    dataset: { key, cat: cat.id }, draggable: 'false',
    style: { ...(group.color ? { '--card-bg': group.color } : {}), ...opacityVars('group', group.opacity) }, title: `Ouvrir « ${group.name} »`,
    onclick: e => { e.preventDefault(); openView(cat.id, group.id); },
  },
    // Icône gardée d'une catégorie rangée ici ; sinon un dossier.
    group.icon ? avatarEl(group.icon, group.name) : h('span', { class: 'avatar' }, glyph('folder', 24)),
    h('span', { class: 'card-text' }, h('span', { class: 'card-name' }, group.name)),
    // Nombre de cartes : gros chiffre en volume, comme un numéro de maison fixé au mur.
    h('span', { class: 'group-count', 'aria-label': `${n} carte${n > 1 ? 's' : ''}` }, String(n)),
    h('div', { class: 'edit-controls card-controls' },
      i > 0 && editButton('left', 'Déplacer avant', () => actions.moveInView(cat.id, key, -1)),
      i < keys.length - 1 && editButton('right', 'Déplacer après', () => actions.moveInView(cat.id, key, 1)),
      editButton('trash', 'Supprimer la sous-catégorie', () => actions.deleteGroup(cat.id, group.id), 'danger'),
    ),
  );
}

function viewEl(view) {
  const { cat, group } = view;
  const color = group ? group.color : cat.color;
  const head = h('header', { class: 'view-head' },
    h('button', { type: 'button', class: 'view-back', title: 'Retour (touche Échap)', onclick: () => goBack(view) }, svgIcon('left', 22), 'Retour'),
    h('h2', { class: 'view-title' },
      group && !group.icon ? h('span', { class: 'view-icon', 'aria-hidden': 'true' }, glyph('folder', 20))
        : iconEl((group || cat).icon, (group || cat).name, 'category-icon'),
      h('span', {}, group ? group.name : cat.name),
    ),
    h('div', { class: 'edit-controls view-controls' },
      group
        ? editButton('trash', 'Supprimer la sous-catégorie', () => actions.deleteGroup(cat.id, group.id), 'danger')
        : editButton('trash', 'Supprimer la catégorie', () => actions.deleteCategory(cat.id), 'danger'),
    ),
  );
  let body;
  if (group) {
    const ctx = { cat, groupId: group.id, list: group.cards, drag: true };
    body = enableTileDrag(cardsGrid(ctx), keys => actions.setCardOrder(cat.id, group.id, keys.map(k => k.slice(2))));
  } else {
    // Cartes et sous-catégories dans une seule grille, dans l'ordre choisi.
    const keys = viewOrder(cat);
    const ctx = { cat, groupId: '', list: cat.cards, keys, drag: true };
    const cards = new Map(cat.cards.map(c => ['c:' + c.id, c]));
    const groups = new Map(cat.groups.map(g => ['g:' + g.id, g]));
    body = [
      enableTileDrag(h('div', { class: 'cards' },
        keys.map((k, i) => (cards.has(k) ? cardEl(ctx, cards.get(k), i) : groupTile(cat, groups.get(k), i, keys))),
        addCardButton(ctx),
      ), next => actions.setViewOrder(cat.id, next)),
      h('button', { type: 'button', class: 'add-group edit-only', onclick: () => actions.addGroup(cat.id) },
        svgIcon('plus', 14), 'Ajouter une sous-catégorie'),
    ];
  }
  const empty = group ? !group.cards.length : !cat.cards.length && !cat.groups.length;
  // Nombre de tuiles de la rangée (hors édition / en édition, avec la tuile
  // « Ajouter une carte ») : le bloc prend exactement la largeur des tuiles,
  // ainsi « Retour » se place juste au-dessus, sur leur bord gauche.
  const tiles = group ? group.cards.length : cat.cards.length + cat.groups.length;
  const nv = tiles, ne = tiles + 1;
  return h('section', {
    class: 'cat-view', 'aria-label': group ? group.name : cat.name,
    style: { ...(color ? { '--cat-color': color } : {}), '--nv': String(nv), '--ne': String(ne) },
  },
    // Retour + titre + tuiles forment un seul bloc, centré sur l'écran.
    h('div', { class: 'view-body' },
      head,
      body,
      empty && h('p', { class: 'view-empty' }, 'Aucune carte pour l’instant. Ouvrez les Paramètres pour en ajouter.'),
    ),
  );
}

// ---- Glisser-déposer des tuiles d'un écran (mode édition) ----
// Cartes et sous-catégories : on saisit une tuile n'importe où (sauf ses boutons),
// elle suit la souris et les autres glissent pour lui faire de la place ; au lâcher,
// onDrop reçoit le nouvel ordre (clés 'c:<id>' / 'g:<id>'). Les tuiles restent
// toujours rangées dans la grille, donc toujours alignées.
// Changer de niveau : une carte lâchée au milieu d'une sous-catégorie y entre ; une
// tuile lâchée sur le bouton « Retour » remonte d'un niveau.
const inside = (ev, r, mx = 0, my = 0) => ev.clientX >= r.left + r.width * mx && ev.clientX <= r.right - r.width * mx
  && ev.clientY >= r.top + r.height * my && ev.clientY <= r.bottom - r.height * my;
const EDGE_DELAY = 350; // ms au bord d'une sous-catégorie avant qu'elle ne s'écarte

function enableTileDrag(grid, onDrop) {
  const tiles = () => [...grid.querySelectorAll(':scope > .card[data-key]')];
  grid.addEventListener('pointerdown', e => {
    if (!document.body.classList.contains('editing') || e.button !== 0) return;
    const tile = e.target.closest('.card[data-key]');
    if (!tile || tile.parentElement !== grid || e.target.closest('.edit-controls')) return;
    const initial = tiles().map(t => t.dataset.key).join();
    const start = tile.getBoundingClientRect();
    const st = { x: e.clientX, y: e.clientY, offX: e.clientX - start.left, offY: e.clientY - start.top, moving: false };

    // Les autres tuiles glissent en douceur vers leur nouvelle place.
    const reorder = fn => {
      const others = tiles().filter(t => t !== tile);
      const before = new Map(others.map(t => [t, t.getBoundingClientRect()]));
      fn();
      for (const t of others) {
        const a = before.get(t), b = t.getBoundingClientRect();
        if (a.left === b.left && a.top === b.top) continue;
        t.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: 'none' }],
          { duration: 180, easing: 'ease-out' });
      }
    };
    // La tuile saisie reste sous la souris, où que soit sa place dans la grille.
    const follow = ev => {
      tile.style.setProperty('--drag-t', 'none');
      const r = tile.getBoundingClientRect();
      tile.style.setProperty('--drag-t', `translate(${ev.clientX - st.offX - r.left}px, ${ev.clientY - st.offY - r.top}px) scale(1.04)`);
    };

    // Cible d'un changement de niveau (bouton « Retour » ou sous-catégorie), mise en évidence.
    let into = null, edge = null, edgeTimer = 0;
    const setInto = el => {
      if (el === into) return;
      into?.classList.remove('drop-into');
      into = el;
      into?.classList.add('drop-into');
    };
    const leaveEdge = () => { clearTimeout(edgeTimer); edge = null; };
    const isGroup = t => t.dataset.key.startsWith('g:');
    const takePlace = over => {
      const list = tiles();
      const after = list.indexOf(over) > list.indexOf(tile);
      reorder(() => over.insertAdjacentElement(after ? 'afterend' : 'beforebegin', tile));
    };

    const onMove = ev => {
      if (!st.moving) {
        if (Math.hypot(ev.clientX - st.x, ev.clientY - st.y) < 6) return;
        st.moving = true;
        tile.setPointerCapture(e.pointerId);
        tile.classList.add('tile-dragging');
        document.body.classList.add('group-dragging');
      }
      ev.preventDefault();
      // Tuile survolée : la tuile saisie prend sa place.
      const over = tiles().find(t => t !== tile && inside(ev, t.getBoundingClientRect()));
      const back = document.querySelector('.view-back');
      if (back && inside(ev, back.getBoundingClientRect())) {
        leaveEdge();
        setInto(back);
      } else if (over && isGroup(over) && !isGroup(tile)) {
        // Carte sur une sous-catégorie : au milieu, elle y entre ; en restant au bord,
        // elle prend sa place.
        if (inside(ev, over.getBoundingClientRect(), 0.2, 0.15)) {
          leaveEdge();
          setInto(over);
        } else {
          setInto(null);
          if (edge !== over) {
            leaveEdge();
            edge = over;
            edgeTimer = setTimeout(() => { edge = null; takePlace(over); follow(st.last); }, EDGE_DELAY);
          }
        }
      } else {
        leaveEdge();
        setInto(null);
        if (over) takePlace(over);
      }
      st.last = ev;
      follow(ev);
    };
    const onUp = ev => {
      leaveEdge();
      const target = ev.type === 'pointerup' ? into : null;
      setInto(null);
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onUp);
      if (!st.moving) return;
      // Le clic qui suit le lâcher ne doit pas ouvrir la sous-catégorie.
      const swallow = e2 => { e2.preventDefault(); e2.stopPropagation(); };
      addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => removeEventListener('click', swallow, { capture: true }), 0);
      setTimeout(() => document.body.classList.remove('group-dragging'), 0);
      tile.classList.remove('tile-dragging');
      tile.style.removeProperty('--drag-t');
      if (target) {
        const sel = selectionAt(tile);
        if (target.dataset.key) actions.moveTo(sel, `${sel.catId}|${target.dataset.key.slice(2)}`);
        else actions.levelUp(sel)?.run();
        return;
      }
      const keys = tiles().map(t => t.dataset.key);
      if (keys.join() !== initial) onDrop(keys);
    };
    addEventListener('pointermove', onMove);
    addEventListener('pointerup', onUp);
    addEventListener('pointercancel', onUp);
  });
  return grid;
}

// ---- Glisser-déposer des catégories (mode édition, par la poignée) ----
// Sur une catégorie : en haut = au-dessus, au milieu = dedans, en bas = en dessous.
// Sur le vide d'une colonne : à la fin de cette colonne.
let dragId = null;
function clearDropMarks() {
  document.querySelectorAll('.drop-before, .drop-after, .drop-end, .category.drop-into')
    .forEach(el => el.classList.remove('drop-before', 'drop-after', 'drop-end', 'drop-into'));
}
// Range l'élément `cat` de la page (catégorie ou carte seule) dans la catégorie `toCat`.
function putInto(cat, toCat) {
  actions.moveTo(cat.bare ? { kind: 'card', catId: cat.id, groupId: '', cardId: cat.cards[0].id }
    : { kind: 'category', catId: cat.id }, `${toCat}|`);
}
function enableCategoryDrag(section, cat) {
  const handle = section.querySelector('.drag-handle');
  // La catégorie n'est déplaçable que si on la saisit par sa poignée.
  handle.addEventListener('pointerdown', () => { section.draggable = true; });
  handle.addEventListener('pointerup', () => { if (!dragId) section.draggable = false; });
  section.addEventListener('dragstart', e => {
    if (!section.draggable) return;
    dragId = cat.id;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', cat.name);
    section.classList.add('dragging');
    document.body.classList.add('cat-dragging');
  });
  section.addEventListener('dragend', () => {
    section.draggable = false;
    section.classList.remove('dragging');
    document.body.classList.remove('cat-dragging');
    dragId = null;
    clearDropMarks();
  });
  section.addEventListener('dragover', e => {
    if (!dragId || dragId === cat.id) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    const r = section.getBoundingClientRect();
    const y = (e.clientY - r.top) / r.height;
    clearDropMarks();
    section.classList.add(!cat.bare && y > 0.3 && y < 0.7 ? 'drop-into' : y > 0.5 ? 'drop-after' : 'drop-before');
  });
  section.addEventListener('drop', e => {
    if (!dragId || dragId === cat.id) return;
    e.preventDefault();
    e.stopPropagation();
    const after = section.classList.contains('drop-after');
    const into = section.classList.contains('drop-into');
    const moved = dragId;
    clearDropMarks();
    if (into) {
      // La page est redessinée : dragend n'arrive plus à la catégorie déplacée.
      dragId = null;
      document.body.classList.remove('cat-dragging');
      putInto(store.get().categories.find(c => c.id === moved), cat.id);
      return;
    }
    actions.placeCategory(moved, Number(section.closest('.board-col').dataset.col), cat.id, after);
  });
}
function enableColumnDrop(col, index) {
  col.addEventListener('dragover', e => {
    if (!dragId) return;
    e.preventDefault();
    clearDropMarks();
    col.classList.add('drop-end');
  });
  col.addEventListener('dragleave', e => { if (!col.contains(e.relatedTarget)) col.classList.remove('drop-end'); });
  col.addEventListener('drop', e => {
    if (!dragId) return;
    e.preventDefault();
    const moved = dragId;
    clearDropMarks();
    actions.placeCategory(moved, index, null, false);
  });
}

// ---- Disposition libre : chaque catégorie a une position { x, y } ----
// x : fraction (0 à 1) de la largeur disponible ; y : distance en px depuis le haut.
const GRID = 10; // aimantation

function placeFree(section, pos) {
  section.style.left = `calc((100% - var(--cat-w)) * ${Math.min(1, Math.max(0, pos.x))})`;
  section.style.top = `${Math.max(0, pos.y)}px`;
}

// Hauteur du plan : jusqu'à la catégorie la plus basse, au moins jusqu'en bas de l'écran,
// et une marge supplémentaire en mode édition pour pouvoir descendre plus bas.
// Échelle du plan pendant l'édition : il est réduit pour tenir à côté du panneau
// Paramètres, sans changer les positions (pas de chevauchement).
function editScale(canvas) {
  if (!document.body.classList.contains('editing')) return 1;
  const panel = document.getElementById('settings');
  const avail = window.innerWidth - (panel?.offsetWidth || 400) - canvas.getBoundingClientRect().left - 16;
  return Math.max(0.4, Math.min(1, avail / canvas.offsetWidth));
}

function fitCanvas(canvas) {
  canvas.style.setProperty('--edit-scale', String(editScale(canvas)));
  let bottom = 0;
  canvas.querySelectorAll(':scope > .category').forEach(s => { if (!s.hidden) bottom = Math.max(bottom, s.offsetTop + s.offsetHeight); });
  const top = canvas.getBoundingClientRect().top + window.scrollY; // position dans la page
  const screenRest = window.innerHeight - top - 60;
  const extra = document.body.classList.contains('editing') ? 320 : 24;
  canvas.style.height = `${Math.max(bottom + extra, screenRest, 200)}px`;
  centerGroup(canvas);
}

// Hors édition, l'ensemble des pavés est recentré sous la barre de recherche
// (les positions enregistrées ne changent pas ; en édition, on voit le plan tel quel).
function centerGroup(area) {
  if (!area) return;
  area.style.translate = '';
  if (document.body.classList.contains('editing')) return;
  let minL = Infinity, maxR = -Infinity;
  area.querySelectorAll('.category').forEach(s => {
    const r = s.getBoundingClientRect();
    if (!r.width) return;
    minL = Math.min(minL, r.left);
    maxR = Math.max(maxR, r.right);
  });
  if (minL === Infinity) return;
  const a = area.getBoundingClientRect();
  const ref = document.querySelector('.top-text')?.getBoundingClientRect();
  const target = ref && ref.width ? ref.left + ref.width / 2 : a.left + a.width / 2;
  // Sans sortir de la zone du tableau.
  const shift = Math.min(a.right - maxR, Math.max(a.left - minL, target - (minL + maxR) / 2));
  if (Math.abs(shift) >= 1) area.style.translate = `${Math.round(shift)}px 0`;
}
const recenter = () => centerGroup(document.querySelector('.board-cols, .board-canvas'));

// ---- Aimantation sur les autres pavés ----
// Pendant le glisser, le pavé s'accroche (à moins de SNAP px) aux bords et au centre
// des autres pavés, ou se place à l'écart habituel (GAP) à côté / en dessous d'eux.
// Sinon, il retombe sur la grille de GRID px. Des lignes guides montrent l'alignement.
const SNAP = 14;
const GAP = 18; // même écart qu'entre les colonnes de la disposition classique

function snapToOthers(section, canvas, rawL, rawT, maxL) {
  const w = section.offsetWidth, hgt = section.offsetHeight;
  const xs = [{ v: 0, g: 0 }, { v: maxL, g: maxL + w }]; // positions candidates + où tracer le guide
  const ys = [{ v: 0, g: 0 }];
  canvas.querySelectorAll(':scope > .category').forEach(o => {
    if (o === section || o.hidden) return;
    const L = o.offsetLeft, T = o.offsetTop, R = L + o.offsetWidth, B = T + o.offsetHeight;
    xs.push({ v: L, g: L }, { v: R - w, g: R }, { v: L + (o.offsetWidth - w) / 2, g: L + o.offsetWidth / 2 },
      { v: R + GAP, g: R + GAP }, { v: L - GAP - w, g: L - GAP }, { v: L - w, g: L }, { v: R, g: R });
    ys.push({ v: T, g: T }, { v: B - hgt, g: B }, { v: B + GAP, g: B + GAP }, { v: T - GAP - hgt, g: T - GAP });
  });
  const best = (raw, list, max) => {
    let pick = null;
    for (const c of list) {
      if (c.v < 0 || c.v > max) continue;
      const d = Math.abs(c.v - raw);
      if (d <= SNAP && (!pick || d < pick.d)) pick = { ...c, d };
    }
    return pick;
  };
  const bx = best(rawL, xs, maxL), by = best(rawT, ys, Infinity);
  return {
    left: bx ? Math.round(bx.v) : Math.min(maxL, Math.round(rawL / GRID) * GRID),
    top: by ? Math.round(by.v) : Math.round(rawT / GRID) * GRID,
    gx: bx ? bx.g : null, gy: by ? by.g : null,
  };
}

function showGuides(canvas, gx, gy) {
  for (const [cls, v] of [['v', gx], ['h', gy]]) {
    let g = canvas.querySelector(`:scope > .snap-guide.${cls}`);
    if (v == null) { g?.remove(); continue; }
    if (!g) { g = h('div', { class: `snap-guide ${cls}`, 'aria-hidden': 'true' }); canvas.append(g); }
    g.style.setProperty(cls === 'v' ? 'left' : 'top', `${Math.round(v)}px`);
  }
}

function enableFreeDrag(section, cat, canvas) {
  const handle = section.querySelector('.drag-handle');
  let st = null;
  // Souris au-dessus d'une autre catégorie : au lâcher, l'élément y est rangé.
  let into = null;
  const setInto = el => {
    if (el === into) return;
    into?.classList.remove('drop-into');
    into = el;
    into?.classList.add('drop-into');
  };
  handle.addEventListener('pointerdown', e => {
    if (!document.body.classList.contains('editing') || e.button !== 0) return;
    e.preventDefault();
    const r = section.getBoundingClientRect();
    const k = editScale(canvas); // coordonnées à l'écran -> coordonnées du plan
    st = { k, dx: (e.clientX - r.left) / k, dy: (e.clientY - r.top) / k };
    handle.setPointerCapture(e.pointerId);
    section.classList.add('moving');
  });
  handle.addEventListener('pointermove', e => {
    if (!st) return;
    const c = canvas.getBoundingClientRect();
    const maxL = Math.max(0, canvas.offsetWidth - section.offsetWidth);
    const rawL = Math.min(maxL, Math.max(0, (e.clientX - c.left) / st.k - st.dx));
    const rawT = Math.max(0, (e.clientY - c.top) / st.k - st.dy);
    // Alt maintenu : déplacement libre, sans aimantation
    const snap = e.altKey ? { left: Math.round(rawL), top: Math.round(rawT), gx: null, gy: null } : snapToOthers(section, canvas, rawL, rawT, maxL);
    const { left, top } = snap;
    section.style.left = `${left}px`;
    section.style.top = `${top}px`;
    setInto([...canvas.querySelectorAll(':scope > .category:not(.bare)')]
      .find(o => o !== section && !o.hidden && inside(e, o.getBoundingClientRect())) || null);
    showGuides(canvas, into ? null : snap.gx, into ? null : snap.gy);
    st.cur = { x: maxL ? left / maxL : 0, y: top };
    fitCanvas(canvas);
  });
  const end = e => {
    if (!st) return;
    const cur = st.cur;
    const target = e.type === 'pointerup' ? into : null;
    setInto(null);
    st = null;
    section.classList.remove('moving');
    showGuides(canvas, null, null);
    if (target) putInto(cat, target.dataset.id);
    else if (cur) actions.setCategoryPosition(cat.id, cur);
  };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
}

// Positions actuelles des catégories à l'écran (pour passer en disposition libre sans saut).
export function measurePositions() {
  const area = document.querySelector('.board-cols, .board-canvas');
  if (!area) return {};
  // Mesure la page telle qu'elle s'affiche panneau fermé (le panneau la rétrécit).
  const editing = document.body.classList.contains('editing');
  if (editing) document.body.classList.remove('editing');
  const a = area.getBoundingClientRect();
  const out = {};
  area.querySelectorAll('.category').forEach(s => {
    const r = s.getBoundingClientRect();
    const maxL = Math.max(1, a.width - r.width);
    out[s.dataset.id] = { x: Math.min(1, Math.max(0, (r.left - a.left) / maxL)), y: Math.round(r.top - a.top) };
  });
  if (editing) document.body.classList.add('editing');
  return out;
}

let resizeHooked = false;
function renderFree(root, cfg) {
  const canvas = h('div', { class: 'board-canvas' });
  // Catégories sans position : en quinconce, à la suite.
  let auto = 0;
  for (const cat of cfg.categories.filter(c => c.display !== 'dock')) {
    const sec = categoryEl(cat, { free: true });
    const pos = cat.pos || { x: (auto % 3) / 2, y: Math.floor(auto / 3) * 340 };
    if (!cat.pos) auto++;
    placeFree(sec, pos);
    enableFreeDrag(sec, cat, canvas);
    canvas.append(sec);
  }
  root.replaceChildren(
    canvas,
    h('p', { class: 'search-empty', hidden: true }, 'Aucune carte ne correspond à la recherche.'),
  );
  requestAnimationFrame(() => fitCanvas(canvas));
  // Les images (favicônes, photos) peuvent changer la hauteur après coup.
  const ro = new ResizeObserver(() => fitCanvas(canvas));
  canvas.querySelectorAll('.category').forEach(s => ro.observe(s));
  hookRefit();
}

// Redimensionnement de la fenêtre, ouverture / fermeture des Paramètres (marge du bas
// en mode édition), recherche : on recale le plan et on recentre les pavés.
function hookRefit() {
  if (resizeHooked) return;
  resizeHooked = true;
  const refit = () => { const c = document.querySelector('.board-canvas'); if (c) fitCanvas(c); else recenter(); };
  addEventListener('resize', refit);
  new MutationObserver(refit).observe(document.body, { attributes: true, attributeFilter: ['class'] });
}

// ---- Barre latérale : catégories affichées « en ronds sur le côté gauche » ----
// Hors édition : un clic ouvre la carte. En édition (Paramètres ouverts) : un clic la
// modifie, la corbeille la supprime, « + » en ajoute une, le crayon modifie la catégorie.
const isEditing = () => document.body.classList.contains('editing');

function dockItem(card, cat, groupId) {
  const isChrome = card.type === 'chrome';
  const isApp = card.type === 'app';
  const url = isChrome || isApp ? '' : safeUrl(card.url);
  const valid = isChrome && PROFILE_DIR_RE.test((card.profileDir || '').trim());
  const color = /^#[0-9a-f]{6}$/i.test(card.color || '') ? card.color : '';
  const src = isChrome ? card.photo : (card.icon || faviconFor(url));
  const email = url ? gmailInfo(url)?.email || '' : '';
  const name = card.title || email || url || 'Sans titre';
  const inProfile = linkProfile(card, url);
  let sub = '';
  try { sub = isChrome ? `Profil Chrome · ${card.profileDir || '?'}` : isApp ? 'Application de l’ordinateur' : (email || (url ? new URL(url).hostname : '')); } catch { /* ignore */ }
  if (inProfile) sub += ` · profil ${inProfile}`;
  const circle = big => h('span', { class: `dock-avatar${big ? ' big' : ''}`, style: color ? { '--card-bg': color } : null },
    iconEl(src, name, isMediaRef(src) ? 'avatar-img' : 'avatar-icon'));
  return h('div', { class: 'dock-slot', dataset: { cat: cat.id, group: groupId || '', card: card.id } },
    h('a', {
      class: 'dock-item', href: isChrome ? (valid ? profileUrl(card.profileDir) : '#') : isApp ? (APP_PATH_RE.test(card.appPath || '') ? appUrl(card.appPath) : '#') : (inProfile ? profileUrl(inProfile, url) : (url || null)),
      target: !isChrome && url && !inProfile ? '_blank' : null, rel: 'noopener noreferrer', 'aria-label': name,
      onclick: e => {
        if (isEditing()) { e.preventDefault(); actions.editCard(cat.id, groupId, card.id); return; }
        if (isChrome) { e.preventDefault(); openChromeProfile(card); }
        else if (isApp) { e.preventDefault(); openLocalApp(card); }
        else if (inProfile) { e.preventDefault(); openChromeProfile({ title: name, profileDir: inProfile }, url); }
      },
    },
      circle(false),
      card.badge && h('span', { class: 'dock-badge' }, card.badge),
      // Fiche affichée au survol, à droite du rond.
      h('span', { class: 'dock-card', role: 'tooltip' },
        circle(true),
        h('span', { class: 'dock-name' }, name),
        sub && h('span', { class: 'dock-sub' }, sub),
        card.badge && h('span', { class: 'badge' }, card.badge),
        h('span', { class: 'dock-hint' }, 'Clic : modifier la carte'),
      ),
    ),
    h('button', {
      type: 'button', class: 'dock-delete', title: `Supprimer « ${name} »`, 'aria-label': `Supprimer « ${name} »`,
      onclick: () => actions.deleteCard(cat.id, groupId, card.id),
    }, svgIcon('trash', 12)),
  );
}

// ---- Glisser-déposer dans la barre des ronds ----
// Un rond : on le pose sur un autre rond (moitié haute = avant, basse = après), même
// dans une autre barre, ou sur le fond d'une barre (= à la fin de la catégorie).
// Une barre : on l'attrape par son fond et on la pose au-dessus / en dessous d'une autre.
// Un simple clic reste un clic : le déplacement ne démarre qu'après quelques pixels.
let dockHooked = false;
function enableDockDrag(dock) {
  if (dockHooked) return;
  dockHooked = true;
  let st = null;
  const clearMarks = () => dock.querySelectorAll('.drop-before, .drop-after, .drop-into')
    .forEach(el => el.classList.remove('drop-before', 'drop-after', 'drop-into'));

  dock.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('button')) return;
    const slot = e.target.closest('.dock-slot');
    const group = e.target.closest('.dock-group');
    const el = slot || group;
    if (!el) return;
    st = { el, kind: slot ? 'card' : 'bar', x: e.clientX, y: e.clientY, id: e.pointerId, moving: false };
  });

  addEventListener('pointermove', e => {
    if (!st || e.pointerId !== st.id) return;
    if (!st.moving) {
      if (Math.hypot(e.clientX - st.x, e.clientY - st.y) < 6) return;
      st.moving = true;
      const r = st.el.getBoundingClientRect();
      st.dx = st.x - r.left; st.dy = st.y - r.top;
      st.ghost = st.el.cloneNode(true);
      st.ghost.classList.add('dock-ghost');
      st.ghost.querySelectorAll('.dock-card').forEach(x => x.remove());
      st.ghost.style.width = `${r.width}px`;
      document.body.append(st.ghost);
      st.el.classList.add('dock-dragging');
      document.body.classList.add('dock-moving');
    }
    st.ghost.style.left = `${e.clientX - st.dx}px`;
    st.ghost.style.top = `${e.clientY - st.dy}px`;
    clearMarks();
    st.target = null;
    const under = document.elementFromPoint(e.clientX, e.clientY);
    if (!under || !dock.contains(under)) return;
    if (st.kind === 'card') {
      const slot = under.closest('.dock-slot');
      if (slot && slot !== st.el) {
        const r = slot.getBoundingClientRect();
        const after = e.clientY > r.top + r.height / 2;
        slot.classList.add(after ? 'drop-after' : 'drop-before');
        st.target = { slot, after };
      } else if (!slot) {
        const group = under.closest('.dock-group');
        if (group) { group.classList.add('drop-into'); st.target = { group }; }
      }
    } else {
      const group = under.closest('.dock-group');
      if (group && group !== st.el) {
        const r = group.getBoundingClientRect();
        const after = e.clientY > r.top + r.height / 2;
        group.classList.add(after ? 'drop-after' : 'drop-before');
        st.target = { group, after };
      }
    }
  });

  const end = e => {
    if (!st || e.pointerId !== st.id) return;
    const s = st;
    st = null;
    if (!s.moving) return;
    s.ghost.remove();
    s.el.classList.remove('dock-dragging');
    document.body.classList.remove('dock-moving');
    clearMarks();
    // Le clic qui suit le relâchement ne doit pas ouvrir la carte.
    const eat = ev => { ev.preventDefault(); ev.stopPropagation(); };
    addEventListener('click', eat, { capture: true, once: true });
    setTimeout(() => removeEventListener('click', eat, { capture: true }), 0);
    const t = s.target;
    if (!t || e.type === 'pointercancel') return;
    if (s.kind === 'card') {
      const from = { cat: s.el.dataset.cat, group: s.el.dataset.group };
      if (t.slot) {
        actions.placeCard(from, s.el.dataset.card, { cat: t.slot.dataset.cat, group: t.slot.dataset.group }, t.slot.dataset.card, t.after);
      } else {
        actions.placeCard(from, s.el.dataset.card, { cat: t.group.dataset.cat, group: '' }, null, false);
      }
    } else {
      actions.placeDocked(s.el.dataset.cat, t.group.dataset.cat, t.after);
    }
  };
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end);
  // Pas de glisser natif du navigateur (lien / image) qui gênerait le déplacement.
  dock.addEventListener('dragstart', e => e.preventDefault());
}

function renderDock(cfg) {
  const dock = document.getElementById('dock');
  if (!dock) return;
  const cats = cfg.categories.filter(c => c.display === 'dock');
  dock.hidden = cats.length === 0;
  document.body.classList.toggle('has-dock', cats.length > 0);
  // Une barre arrondie par catégorie, séparées par un espace ; ▲ ▼ changent leur ordre.
  enableDockDrag(dock);
  dock.replaceChildren(...cats.map((cat, i) => h('div', { class: 'dock-group', 'aria-label': cat.name, role: 'group', dataset: { cat: cat.id } },
    h('div', { class: 'dock-order' },
      i > 0 && h('button', {
        type: 'button', class: 'dock-mini', title: `Monter « ${cat.name} »`, 'aria-label': `Monter « ${cat.name} »`,
        onclick: () => actions.moveDocked(cat.id, -1),
      }, svgIcon('up', 12)),
      i < cats.length - 1 && h('button', {
        type: 'button', class: 'dock-mini', title: `Descendre « ${cat.name} »`, 'aria-label': `Descendre « ${cat.name} »`,
        onclick: () => actions.moveDocked(cat.id, 1),
      }, svgIcon('down', 12)),
    ),
    h('button', {
      type: 'button', class: 'dock-tool', title: `Modifier la catégorie « ${cat.name} »`, 'aria-label': `Modifier la catégorie « ${cat.name} »`,
      onclick: () => actions.editCategory(cat.id),
    }, svgIcon('edit', 14)),
    ...cat.cards.map(card => dockItem(card, cat, '')),
    ...cat.groups.flatMap(g => g.cards.map(card => dockItem(card, cat, g.id))),
    h('button', {
      type: 'button', class: 'dock-tool', title: `Ajouter une carte à « ${cat.name} »`, 'aria-label': `Ajouter une carte à « ${cat.name} »`,
      onclick: () => actions.addCard(cat.id),
    }, svgIcon('plus', 16)),
  )));
}

export function renderBoard(root) {
  drawBoard(root);
  hookSelection(root);
  const view = currentView(store.get());
  selection.setView(view ? { catId: view.cat.id, groupId: view.group?.id || '' } : null);
}

// ---- Sélection en mode édition ----
// Un clic sur une catégorie, une sous-catégorie ou une carte la choisit (au lieu de
// l'ouvrir) : le panneau des Paramètres propose alors ses outils. Les tuiles ne gardent
// que le déplacement et la suppression. Double-clic : ouvre la catégorie / sous-catégorie.
function selectionAt(t) {
  const tile = t.closest('.card[data-key]');
  if (tile) {
    const id = tile.dataset.key.slice(2);
    return tile.dataset.key.startsWith('g:')
      ? { kind: 'group', catId: tile.dataset.cat, groupId: id }
      : { kind: 'card', catId: tile.dataset.cat, groupId: tile.dataset.group || '', cardId: id };
  }
  const group = t.closest('.group[data-group]');
  if (group) return { kind: 'group', catId: group.dataset.cat, groupId: group.dataset.group };
  const sec = t.closest('.category[data-id]');
  if (!sec) return null;
  const cat = store.get().categories.find(c => c.id === sec.dataset.id);
  if (cat?.bare) return cat.cards[0] ? { kind: 'card', catId: cat.id, groupId: '', cardId: cat.cards[0].id } : null;
  return { kind: 'category', catId: sec.dataset.id };
}

function markSelection(root) {
  root.querySelectorAll('.is-selected').forEach(el => el.classList.remove('is-selected'));
  const s = selection.get();
  if (!s) return;
  const q = CSS.escape;
  const sel = s.kind === 'card' ? `.card[data-key="c:${q(s.cardId)}"]`
    : s.kind === 'group' ? `.group[data-group="${q(s.groupId)}"], .card[data-key="g:${q(s.groupId)}"]`
      : `.category[data-id="${q(s.catId)}"]:not(.bare)`;
  root.querySelectorAll(sel).forEach(el => el.classList.add('is-selected'));
}

let selectionHooked = false;
function hookSelection(root) {
  if (selectionHooked) return;
  selectionHooked = true;
  selection.onChange(() => markSelection(root));
  const skip = t => t.closest('.edit-controls, .add-card, .add-group, .view-back');
  root.addEventListener('click', e => {
    if (!isEditing() || skip(e.target)) return;
    const s = selectionAt(e.target);
    if (!s) { selection.clear(); return; }
    e.preventDefault();
    e.stopPropagation();
    if (!selection.same(s, selection.get())) selection.set(s);
  }, true);
  root.addEventListener('dblclick', e => {
    if (!isEditing() || skip(e.target)) return;
    const s = selectionAt(e.target);
    if (s?.kind === 'category') openView(s.catId);
    else if (s?.kind === 'group') openView(s.catId, s.groupId);
  });
}

function drawBoard(root) {
  const cfg = store.get();
  renderDock(cfg);
  const view = currentView(cfg);
  document.body.classList.toggle('viewing', !!view);
  if (view) {
    root.classList.remove('board-free');
    root.replaceChildren(viewEl(view), h('p', { class: 'search-empty', hidden: true }));
    return;
  }
  // Adresse d'un écran qui n'existe plus (catégorie supprimée…) : retour à la page.
  if (location.hash.startsWith('#c/')) history.replaceState(null, '', pageUrl());
  root.classList.toggle('board-free', cfg.theme.layout === 'free');
  if (cfg.theme.layout === 'free') {
    renderFree(root, cfg);
    applySearch(root);
    return;
  }
  const { nCols, byColumn } = columnLayout(cfg);
  const columns = byColumn.map((cats, col) => {
    const el = h('div', { class: 'board-col', dataset: { col: String(col) } },
      cats.map((cat, index) => {
        const sec = categoryEl(cat, { col, nCols, index, count: cats.length });
        enableCategoryDrag(sec, cat);
        return sec;
      }),
      h('div', { class: 'col-drop', 'aria-hidden': 'true' }),
    );
    enableColumnDrop(el, col);
    return el;
  });
  const cols = h('div', { class: 'board-cols' }, columns);
  root.replaceChildren(
    cols,
    h('p', { class: 'search-empty', hidden: true }, 'Aucune carte ne correspond à la recherche.'),
  );
  applySearch(root);
  requestAnimationFrame(recenter);
  const ro = new ResizeObserver(recenter);
  cols.querySelectorAll('.category').forEach(sec => ro.observe(sec));
  hookRefit();
}

// ---- Recherche ----
// Filtre les cartes affichées (nom, adresse, e-mail, dossier de profil, badge, catégorie).
// Sans accents ni majuscules ; chaque mot tapé doit être trouvé.

let query = '';
const fold = s => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function cardText(card, cat, group) {
  return fold([card.title, card.url, gmailInfo(card.url || '')?.email, card.profileDir, card.appPath, card.badge,
    cat.name, group?.name].filter(Boolean).join(' '));
}

function applySearch(root) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  document.body.classList.toggle('searching', words.length > 0);
  const cfg = store.get();
  let shown = 0;
  root.querySelectorAll('.category').forEach(section => {
    const cat = cfg.categories.find(c => c.id === section.dataset.id);
    if (!cat) return;
    let catShown = 0;
    const holders = [{ el: section.querySelector(':scope > .cards'), list: cat.cards, group: null },
      ...[...section.querySelectorAll(':scope > .group')].map((el, gi) => ({ el, list: cat.groups[gi].cards, group: cat.groups[gi] }))];
    for (const { el, list, group } of holders) {
      const cardEls = el.querySelectorAll(':scope .card:not(.add-card)');
      let n = 0;
      list.forEach((card, i) => {
        const ok = !words.length || words.every(w => cardText(card, cat, group).includes(w));
        if (cardEls[i]) cardEls[i].hidden = !ok;
        if (ok) n++;
      });
      if (group) el.hidden = words.length > 0 && n === 0;
      catShown += n;
    }
    section.hidden = words.length > 0 && catShown === 0;
    shown += catShown;
  });
  root.querySelector('.search-empty').hidden = !(words.length && shown === 0);
}

// ---- Recherche sur le Web ----
// « g mots » force Google ; une adresse seule (ex. youtube.com) s'ouvre directement.
const GOOGLE_PREFIX = /^g\s+/i;
const looksLikeUrl = s => /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/i.test(s) && !/\s/.test(s);

function webTarget(q) {
  const text = q.trim().replace(GOOGLE_PREFIX, '').trim();
  if (!text) return null;
  if (!GOOGLE_PREFIX.test(q.trim()) && looksLikeUrl(text)) {
    return { url: /^https?:\/\//i.test(text) ? text : `https://${text}`, label: `Ouvrir ${text}` };
  }
  return { url: `https://www.google.com/search?q=${encodeURIComponent(text)}`, label: `Rechercher « ${text} » sur Google` };
}

// Nouvel onglet, au premier plan (ouvert depuis le clic ou la touche Entrée).
function openWeb(q) {
  const t = webTarget(q);
  if (!t) return;
  const a = document.createElement('a');
  a.href = t.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
  a.click();
}

export function initSearch(input, root) {
  const webBtn = document.getElementById('web-search');
  const syncWebBtn = () => {
    if (!webBtn) return;
    const t = webTarget(query);
    webBtn.hidden = !t;
    if (t) webBtn.textContent = `${t.label}  ↵`;
  };
  const reset = () => { input.value = ''; query = ''; applySearch(root); syncWebBtn(); };
  webBtn?.addEventListener('mousedown', e => e.preventDefault()); // garde le focus dans la barre
  webBtn?.addEventListener('click', () => { openWeb(query); reset(); });

  input.addEventListener('input', () => { query = input.value; applySearch(root); syncWebBtn(); });
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape') { reset(); input.blur(); }
    if (e.key === 'Enter' && query.trim()) {
      e.preventDefault();
      // Entrée : ouvre la première carte trouvée ; sinon (ou avec Maj, ou « g … ») recherche sur le Web.
      const first = [...root.querySelectorAll('.card:not(.add-card)')].find(c => c.offsetParent);
      const forceWeb = e.shiftKey || GOOGLE_PREFIX.test(query.trim());
      if (first && !forceWeb) first.click();
      else { openWeb(query); reset(); }
    }
  });
  // Touche « / » : place le curseur dans la recherche (hors champs de saisie).
  addEventListener('keydown', e => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t.closest && t.closest('input, textarea, select, [contenteditable], dialog')) return;
    e.preventDefault();
    input.focus();
  });
}
