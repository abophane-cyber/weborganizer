// Actions d'édition : catégories, sous-catégories et cartes.
import { h, uid, toast, safeUrl, gmailInfo, EMAIL_RE } from './util.js';
import { store, findCategory, findGroup, findHolder, findCard, columnLayout, viewOrder, PROFILE_COLORS, DEFAULT_PROFILE_COLOR } from './store.js';
import { openModal, field, imageField } from './modal.js';
import { PROFILE_DIR_RE, NO_PROFILE } from './chrome-profiles.js';
import { APP_PATH_RE, cleanAppPath, appName, allowOnThisComputer } from './local-apps.js';

function move(list, index, dir) {
  const j = index + dir;
  if (index < 0 || j < 0 || j >= list.length) return;
  [list[index], list[j]] = [list[j], list[index]];
}

const allCardsCount = cat => cat.cards.length + cat.groups.reduce((n, g) => n + g.cards.length, 0);

// ---- Catégories ----

// Rappel dans les fenêtres : couleur et opacité se règlent dans les outils de l'élément.
const appearanceHint = () => h('p', { class: 'field-help' },
  'Couleur et opacité : dans le panneau Paramètres (mode édition), cliquez sur l’élément pour le personnaliser.');

function categoryForm(cat, onSave) {
  const name = h('input', { type: 'text', value: cat.name || '', required: true, maxlength: '60' });
  const icon = imageField('Icône', cat.icon, { emoji: true, icons: true, help: 'Une icône de la bibliothèque, une URL d’image, un fichier ou un emoji. Vide : initiale du nom.' });
  const dock = h('input', { type: 'checkbox', checked: cat.display === 'dock' });
  const dockRow = h('div', { class: 'field' },
    h('label', { class: 'check-row' }, dock, h('span', { class: 'field-label' }, 'Afficher en ronds sur le côté gauche')),
    h('span', { class: 'field-help' },
      'Les cartes deviennent des ronds dans une barre fixée au bord gauche ; le survol affiche leur fiche. '
      + 'Pour les modifier : Paramètres ouverts, cliquez sur un rond (corbeille pour supprimer, + pour ajouter).'));
  openModal({
    title: cat.id ? 'Modifier la catégorie' : 'Nouvelle catégorie',
    body: [field('Nom', name), icon.el, dockRow, appearanceHint()],
    onSubmit: () => {
      if (!name.value.trim()) return 'Le nom est obligatoire.';
      onSave({ name: name.value.trim(), icon: icon.value, display: dock.checked ? 'dock' : undefined });
    },
  });
}

export function addCategory() {
  categoryForm({ name: '', icon: '' }, v => store.update(c => {
    const cat = { id: uid(), ...v, cards: [], groups: [] };
    if (!cat.display) delete cat.display;
    // En disposition libre : visible tout de suite, en haut au centre.
    if (c.theme.layout === 'free') cat.pos = { x: 0.5, y: 0 };
    c.categories.push(cat);
  }));
}
export function editCategory(id) {
  categoryForm(findCategory(id), v => store.update(() => {
    const cat = Object.assign(findCategory(id), v);
    if (!cat.display) delete cat.display;
  }));
}
export function deleteCategory(id) {
  const cat = findCategory(id);
  const n = allCardsCount(cat);
  const g = cat.groups.length;
  const detail = [g && `${g} sous-catégorie(s)`, n && `${n} carte(s)`].filter(Boolean).join(' et ');
  if (!confirm(`Supprimer la catégorie « ${cat.name} »${detail ? ` avec ${detail}` : ''} ?`)) return;
  store.update(c => { c.categories = c.categories.filter(x => x.id !== id); });
}
export function toggleCategory(id) {
  store.update(() => { const cat = findCategory(id); cat.collapsed = !cat.collapsed; });
}
export function toggleGroup(catId, groupId) {
  store.update(() => { const g = findGroup(catId, groupId); g.collapsed = !g.collapsed; });
}
// ---- Barre « en ronds » : ordre des catégories (dans la liste générale) ----
export function moveDocked(id, dir) {
  store.update(c => {
    const docked = c.categories.map((cat, i) => ({ cat, i })).filter(x => x.cat.display === 'dock');
    const k = docked.findIndex(x => x.cat.id === id);
    const other = docked[k + dir];
    if (k < 0 || !other) return;
    const a = docked[k].i, b = other.i;
    [c.categories[a], c.categories[b]] = [c.categories[b], c.categories[a]];
  });
}

// ---- Disposition libre ----
export function setCategoryPosition(id, pos) {
  store.update(() => { const cat = findCategory(id); if (cat) cat.pos = { x: pos.x, y: pos.y }; });
}

// ---- Disposition en colonnes ----

// Fige la colonne actuelle de chaque catégorie, puis réécrit la liste colonne par colonne
// (l'ordre dans une colonne = l'ordre de la liste).
function withColumns(c, mutate) {
  const { byColumn } = columnLayout(c);
  byColumn.forEach((cats, col) => cats.forEach(cat => { cat.column = col; }));
  mutate(byColumn);
  const docked = c.categories.filter(cat => cat.display === 'dock');
  c.categories = [...byColumn.flatMap((cats, col) => cats.map(cat => Object.assign(cat, { column: col }))), ...docked];
}

// Place `id` dans la colonne `col`, au-dessus (ou en dessous si `after`) de `targetId`,
// ou à la fin de la colonne si `targetId` est vide.
export function placeCategory(id, col, targetId, after) {
  if (id === targetId) return;
  store.update(c => withColumns(c, cols => {
    let moved = null;
    for (const list of cols) {
      const i = list.findIndex(x => x.id === id);
      if (i >= 0) [moved] = list.splice(i, 1);
    }
    if (!moved) return;
    const dest = cols[Math.min(Math.max(col, 0), cols.length - 1)];
    const t = targetId ? dest.findIndex(x => x.id === targetId) : -1;
    dest.splice(t < 0 ? dest.length : t + (after ? 1 : 0), 0, moved);
  }));
}
export function moveCategoryColumn(id, dir) {
  store.update(c => withColumns(c, cols => {
    const from = cols.findIndex(list => list.some(x => x.id === id));
    const to = from + dir;
    if (from < 0 || to < 0 || to >= cols.length) return;
    const i = cols[from].findIndex(x => x.id === id);
    const [moved] = cols[from].splice(i, 1);
    cols[to].splice(Math.min(i, cols[to].length), 0, moved);
  }));
}
export function moveCategoryInColumn(id, dir) {
  store.update(c => withColumns(c, cols => {
    for (const list of cols) {
      const i = list.findIndex(x => x.id === id);
      if (i >= 0) { move(list, i, dir); return; }
    }
  }));
}

// Glisser-déposer : place la catégorie `id` avant ou après `targetId`.
export function reorderCategory(id, targetId, after) {
  if (id === targetId) return;
  store.update(c => {
    const from = c.categories.findIndex(x => x.id === id);
    if (from < 0) return;
    const [cat] = c.categories.splice(from, 1);
    const to = c.categories.findIndex(x => x.id === targetId);
    c.categories.splice(to < 0 ? c.categories.length : to + (after ? 1 : 0), 0, cat);
  });
}
export function moveCategory(id, dir) {
  store.update(c => move(c.categories, c.categories.findIndex(x => x.id === id), dir));
}

// ---- Sous-catégories ----

function groupForm(group, onSave) {
  const name = h('input', { type: 'text', value: group.name || '', required: true, maxlength: '60' });
  openModal({
    title: group.id ? 'Modifier la sous-catégorie' : 'Nouvelle sous-catégorie',
    body: [field('Nom', name), appearanceHint()],
    onSubmit: () => {
      if (!name.value.trim()) return 'Le nom est obligatoire.';
      onSave({ name: name.value.trim() });
    },
  });
}

export function addGroup(catId) {
  groupForm({}, v => store.update(() => {
    const g = { id: uid(), name: v.name, cards: [] };
    findCategory(catId).groups.push(g);
  }));
}
export function editGroup(catId, groupId) {
  groupForm(findGroup(catId, groupId), v => store.update(() => {
    const g = findGroup(catId, groupId);
    g.name = v.name;
  }));
}
export function deleteGroup(catId, groupId) {
  const g = findGroup(catId, groupId);
  if (g.cards.length) {
    const choice = prompt(
      `La sous-catégorie « ${g.name} » contient ${g.cards.length} carte(s).\n\n`
      + 'Tapez 1 pour déplacer ses cartes dans la catégorie, 2 pour les supprimer aussi.', '1');
    if (choice !== '1' && choice !== '2') return;
    store.update(() => {
      const cat = findCategory(catId);
      if (choice === '1') cat.cards.push(...g.cards);
      cat.groups = cat.groups.filter(x => x.id !== groupId);
    });
    return;
  }
  if (!confirm(`Supprimer la sous-catégorie « ${g.name} » ?`)) return;
  store.update(() => { const cat = findCategory(catId); cat.groups = cat.groups.filter(x => x.id !== groupId); });
}
export function moveGroup(catId, groupId, dir) {
  store.update(() => { const cat = findCategory(catId); move(cat.groups, cat.groups.findIndex(x => x.id === groupId), dir); });
}
// Écran d'une catégorie : cartes et sous-catégories dans un ordre commun (cat.order).
// Les listes cat.cards et cat.groups suivent le même ordre, pour le reste de la page.
function applyViewOrder(cat, keys) {
  cat.order = keys;
  const rank = new Map(keys.map((k, i) => [k, i]));
  const r = k => rank.get(k) ?? 1e9;
  cat.cards.sort((a, b) => r('c:' + a.id) - r('c:' + b.id));
  cat.groups.sort((a, b) => r('g:' + a.id) - r('g:' + b.id));
}
// Glisser-déposer : keys = nouvel ordre des tuiles ('c:<id>' / 'g:<id>').
export function setViewOrder(catId, keys) {
  store.update(() => { const cat = findCategory(catId); if (cat) applyViewOrder(cat, keys); });
}
// Flèches gauche / droite sur l'écran de la catégorie.
export function moveInView(catId, key, dir) {
  store.update(() => {
    const cat = findCategory(catId);
    if (!cat) return;
    const keys = viewOrder(cat);
    move(keys, keys.indexOf(key), dir);
    applyViewOrder(cat, keys);
  });
}
// Glisser-déposer des cartes d'une sous-catégorie : ids = nouvel ordre.
export function setCardOrder(catId, groupId, ids) {
  store.update(() => {
    const holder = findHolder(catId, groupId);
    if (!holder) return;
    const rank = new Map(ids.map((id, i) => [id, i]));
    holder.cards.sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9));
  });
}

// ---- Cartes ----

// Boîtes Gmail : "adresse@gmail.com" -> lien qui ouvre ce compte précis.
function gmailUrl(email) {
  return `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(email.trim().toLowerCase())}`;
}
const gmailAddressFrom = link => gmailInfo(link)?.email || '';
// Adresse du site saisie dans le champ « Adresse » (e-mail -> Gmail), pour la favicône.
function siteFor(value) {
  const v = (value || '').trim();
  if (!v) return '';
  if (EMAIL_RE.test(v)) return 'https://mail.google.com/';
  return safeUrl(/^[a-z][a-z0-9+.-]*:/i.test(v) ? v : 'https://' + v);
}

// Couleur : palette + code hexadécimal saisi au clavier, synchronisés.
const HEX_RE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;
function normalizeHex(v) {
  const m = v.trim().match(HEX_RE);
  if (!m) return null;
  let hex = m[1];
  if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
  return '#' + hex.toUpperCase();
}
// Couleurs proposées sous chaque champ couleur, en lien avec la charte « Nature »
// (verts de forêt, terres, bois, eau, fleurs) — toutes lisibles avec un texte blanc
// sauf les plus claires (sable, blé), prévues pour des pavés à texte foncé.
const NATURE_COLORS = [
  ['#1E3B2F', 'Forêt'], ['#33664F', 'Pin'], ['#4F7A4A', 'Fougère'], ['#7FB560', 'Mousse'], ['#8FA87A', 'Sauge'],
  ['#6B7A3A', 'Olive'], ['#2F5A61', 'Lac'], ['#4F7F8F', 'Rivière'], ['#6F98A8', 'Ciel'],
  ['#5A4636', 'Écorce'], ['#7D4D30', 'Chocolat'], ['#B5603D', 'Terre cuite'], ['#C4864E', 'Caramel'],
  ['#C9A13B', 'Ocre'], ['#EBC89C', 'Sable'], ['#7A5A7E', 'Bruyère'], ['#A65A5A', 'Baie'],
];
export function colorInput(initial, onChange) {
  const start = normalizeHex(initial) || DEFAULT_PROFILE_COLOR;
  const picker = h('input', { type: 'color', value: start.toLowerCase(), 'aria-label': 'Palette de couleurs' });
  const text = h('input', {
    type: 'text', value: start, maxlength: '7', spellcheck: 'false', class: 'hex-input',
    'aria-label': 'Code couleur hexadécimal', placeholder: '#6B3A4A',
  });
  picker.addEventListener('input', () => { text.value = picker.value.toUpperCase(); text.classList.remove('invalid'); onChange?.(text.value); });
  text.addEventListener('input', () => {
    const hex = normalizeHex(text.value);
    text.classList.toggle('invalid', !hex);
    if (hex) { picker.value = hex.toLowerCase(); onChange?.(hex); }
  });
  text.addEventListener('blur', () => { const hex = normalizeHex(text.value); if (hex) text.value = hex; });
  // Pastilles de couleurs en accord avec la charte « Nature » : un clic choisit la couleur.
  const swatches = NATURE_COLORS.map(([hex, name]) => h('button', {
    type: 'button', class: 'swatch', title: `${name} (${hex})`, 'aria-label': name, style: { '--sw': hex },
    onclick: () => {
      picker.value = hex.toLowerCase(); text.value = hex; text.classList.remove('invalid');
      markSwatch();
      onChange?.(hex);
    },
  }));
  const markSwatch = () => {
    const cur = normalizeHex(text.value);
    swatches.forEach((b, i) => b.classList.toggle('selected', NATURE_COLORS[i][0] === cur));
  };
  picker.addEventListener('input', markSwatch);
  text.addEventListener('input', markSwatch);
  markSwatch();
  return {
    el: h('div', { class: 'color-field' },
      h('div', { class: 'color-inputs' }, picker, text),
      h('div', { class: 'swatches', role: 'group', 'aria-label': 'Couleurs suggérées' }, ...swatches)),
    get value() { return normalizeHex(text.value) || picker.value.toUpperCase(); },
    get valid() { return !!normalizeHex(text.value); },
    set value(v) { const hex = normalizeHex(v); if (hex) { picker.value = hex.toLowerCase(); text.value = hex; text.classList.remove('invalid'); } },
  };
}

// Liste de tous les emplacements possibles : "catId|", "catId|groupId",
// ou « Carte seule » (NEW_BARE, ou la carte seule actuelle).
const NEW_BARE = '__carte_seule__';
function locationSelect(current) {
  const sel = h('select', {});
  const currentCat = store.get().categories.find(c => current === `${c.id}|`);
  sel.append(currentCat?.bare
    ? h('option', { value: current, selected: true }, 'Carte seule (hors catégorie)')
    : h('option', { value: `${NEW_BARE}|`, selected: current === `${NEW_BARE}|` }, 'Carte seule (hors catégorie)'));
  for (const cat of store.get().categories) {
    if (cat.bare) continue;
    sel.append(h('option', { value: `${cat.id}|`, selected: current === `${cat.id}|` }, cat.name));
    for (const g of cat.groups) {
      sel.append(h('option', { value: `${cat.id}|${g.id}`, selected: current === `${cat.id}|${g.id}` }, `   ${cat.name} › ${g.name}`));
    }
  }
  return sel;
}

function cardForm(card, location, onSave) {
  const type = h('select', {},
    h('option', { value: 'link', selected: card.type !== 'chrome' && card.type !== 'app' }, 'Lien web'),
    h('option', { value: 'chrome', selected: card.type === 'chrome' }, 'Profil Chrome'),
    h('option', { value: 'app', selected: card.type === 'app' }, 'Application de l’ordinateur'),
  );
  const where = locationSelect(location);
  const title = h('input', { type: 'text', value: card.title || '', maxlength: '60' });
  const url = h('input', { type: 'text', inputmode: 'url', value: card.url || '', placeholder: 'https://… ou adresse e-mail' });
  const profileDir = h('input', {
    type: 'text', value: card.profileDir || '', placeholder: 'Default, Profile 1…', maxlength: '64',
  });
  const badge = h('input', { type: 'text', value: card.badge || '', maxlength: '20', placeholder: 'ex. Tester' });
  const icon = imageField('Icône (dans le cercle)', card.icon, {
    icons: true, favicon: () => siteFor(url.value),
    help: 'Vide : favicône du site, automatiquement.',
  });
  const photo = imageField('Photo ou icône (dans le cercle)', card.photo, { icons: true, help: 'Vide : initiale du nom.' });
  const appPath = h('input', {
    type: 'text', value: card.appPath || '', maxlength: '260', spellcheck: 'false',
    placeholder: 'C:\\Dossier\\Appli.lnk',
  });
  const appIcon = imageField('Icône (dans le cercle)', card.type === 'app' ? card.icon : '', { icons: true, help: 'Vide : initiale du nom.' });

  // Ouvrir le lien dans un profil Chrome précis (ex. la boîte Gmail de ce profil).
  const profiles = [];
  for (const cat of store.get().categories) {
    for (const p of [...cat.cards, ...cat.groups.flatMap(g => g.cards)]) {
      if (p.type === 'chrome' && PROFILE_DIR_RE.test(p.profileDir || '') && !profiles.some(x => x.dir === p.profileDir)) {
        profiles.push({ dir: p.profileDir, name: p.title });
      }
    }
  }
  const openIn = h('select', {},
    h('option', { value: '' }, 'Automatique (Gmail : profil du même nom)'),
    h('option', { value: NO_PROFILE, selected: card.openIn === NO_PROFILE }, 'Non : dans l’onglet actuel'),
    profiles.map(p => h('option', { value: p.dir, selected: card.openIn === p.dir }, `${p.name} (${p.dir})`)),
    card.openIn && card.openIn !== NO_PROFILE && !profiles.some(p => p.dir === card.openIn) && h('option', { value: card.openIn, selected: true }, card.openIn),
  );

  const linkFields = h('div', { class: 'field-group' },
    field('Adresse (URL)', url, 'Pour une boîte Gmail, tapez simplement l’adresse e-mail (ex. prenom.nom@gmail.com).'),
    field('Ouvrir dans le profil Chrome', openIn,
      'Pour Gmail : le profil où ce compte est connecté. En automatique, c’est la carte « Profil Chrome » '
      + 'qui porte le même nom que l’adresse (ex. randophane@gmail.com → Randophane), sinon l’onglet actuel. '
      + 'Nécessite le protocole chromeprofile:// installé (version avec adresse).'),
    icon.el);
  // Si c'est un lien Gmail déjà construit, on réaffiche l'adresse e-mail pour la modification.
  const existingEmail = gmailAddressFrom(card.url);
  if (existingEmail) url.value = existingEmail;
  const chromeFields = h('div', { class: 'field-group' },
    field('Dossier du profil', profileDir,
      'Dans Chrome, ouvrez chrome://version : à la ligne « Chemin d’accès au profil », reprenez le dernier dossier (Default, Profile 1…).'),
    photo.el,
  );
  const appFields = h('div', { class: 'field-group' },
    field('Chemin de l’application', appPath,
      'Dans l’Explorateur, faites Maj + clic droit sur le raccourci (.lnk) ou le programme (.exe) → '
      + '« Copier en tant que chemin d’accès », puis collez ici. '
      + 'Nécessite le protocole weborgapp: installé sur cet ordinateur (voir l’installateur des profils Chrome).'),
    h('div', { class: 'field app-allow' },
      h('button', {
        type: 'button', class: 'btn small', style: { justifySelf: 'start', alignSelf: 'flex-start' },
        onclick: () => allowOnThisComputer(cleanAppPath(appPath.value)),
      }, 'Autoriser sur cet ordinateur'),
      h('span', { class: 'field-help' },
        'Copie le chemin et ouvre la liste des applications autorisées dans le Bloc-notes : '
        + 'collez-le (Ctrl+V) sur une nouvelle ligne puis enregistrez (Ctrl+S). À faire une fois par application et par ordinateur.')),
    appIcon.el,
  );
  const sync = () => {
    linkFields.hidden = type.value !== 'link';
    chromeFields.hidden = type.value !== 'chrome';
    appFields.hidden = type.value !== 'app';
  };
  type.addEventListener('change', sync);
  sync();

  openModal({
    title: card.id ? 'Modifier la carte' : 'Nouvelle carte',
    body: [field('Type', type), field('Nom', title), linkFields, chromeFields, appFields,
      field('Badge (facultatif)', badge), field('Emplacement', where), appearanceHint()],
    onSubmit: () => {
      const t = title.value.trim();
      const [catId, groupId] = where.value.split('|');
      if (type.value === 'chrome') {
        const dir = profileDir.value.trim();
        if (!t) return 'Le nom est obligatoire.';
        if (!PROFILE_DIR_RE.test(dir)) return 'Dossier du profil : lettres, chiffres et espaces uniquement (ex. Profile 1).';
        // Couleur : celle déjà choisie (outils de la carte), sinon celle du profil connu.
        const color = card.color || PROFILE_COLORS[t] || DEFAULT_PROFILE_COLOR;
        onSave({ type: 'chrome', title: t, profileDir: dir, color, photo: photo.value, badge: badge.value.trim() }, catId, groupId);
      } else if (type.value === 'app') {
        const p = cleanAppPath(appPath.value);
        if (!p) return 'Le chemin de l’application est obligatoire.';
        if (!APP_PATH_RE.test(p)) return 'Chemin refusé : indiquez un fichier .lnk, .exe, .url ou .appref-ms de cet ordinateur (ex. C:\\Dossier\\Appli.lnk).';
        onSave({
          type: 'app', title: t || appName(p), appPath: p, icon: appIcon.value, badge: badge.value.trim(),
          ...(card.color ? { color: card.color } : {}),
        }, catId, groupId);
      } else {
        let u = url.value.trim();
        if (!u) return 'L’adresse est obligatoire.';
        const extra = {
          icon: icon.value, badge: badge.value.trim(),
          ...(card.color ? { color: card.color } : {}),
          ...(openIn.value ? { openIn: openIn.value } : {}),
        };
        if (EMAIL_RE.test(u)) {
          // Adresse e-mail : lien vers cette boîte Gmail précise.
          onSave({ type: 'link', title: t || u, url: gmailUrl(u), ...extra }, catId, groupId);
          return;
        }
        if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = 'https://' + u;
        const safe = safeUrl(u);
        if (!safe) return 'Adresse refusée : seuls les liens http://, https:// et mailto: sont acceptés.';
        onSave({ type: 'link', title: t || new URL(safe).hostname || safe, url: safe, ...extra }, catId, groupId);
      }
    },
  });
}

// Place une carte dans son emplacement ; NEW_BARE crée une carte seule.
function putCard(c, card, toCat, toGroup) {
  if (toCat === NEW_BARE) {
    const bare = { id: uid(), name: '', icon: '', bare: true, cards: [card], groups: [] };
    // En disposition libre : visible tout de suite, en haut au centre.
    if (c.theme.layout === 'free') bare.pos = { x: 0.5, y: 0 };
    c.categories.push(bare);
  } else {
    findHolder(toCat, toGroup).cards.push(card);
  }
}
// Une carte seule vidée de sa carte disparaît.
function dropEmptyBare(c) {
  c.categories = c.categories.filter(cat => !(cat.bare && cat.cards.length === 0));
}

export function addCard(catId, groupId = '') {
  const holder = findHolder(catId, groupId);
  const profiles = holder.cards.length && holder.cards.every(c => c.type === 'chrome');
  cardForm({ type: profiles ? 'chrome' : 'link' }, `${catId}|${groupId}`,
    (v, toCat, toGroup) => store.update(c => putCard(c, { id: uid(), ...v }, toCat, toGroup)));
}

export function addStandaloneCard() {
  cardForm({ type: 'link' }, `${NEW_BARE}|`,
    (v, toCat, toGroup) => store.update(c => putCard(c, { id: uid(), ...v }, toCat, toGroup)));
}

export function editCard(catId, groupId, cardId) {
  cardForm(findCard(catId, groupId, cardId), `${catId}|${groupId}`, (v, toCat, toGroup) => store.update(() => {
    const from = findHolder(catId, groupId);
    const card = from.cards.find(c => c.id === cardId);
    for (const k of Object.keys(card)) if (k !== 'id' && k !== 'opacity') delete card[k];
    Object.assign(card, v);
    if (toCat !== catId || toGroup !== groupId) {
      from.cards = from.cards.filter(c => c.id !== cardId);
      putCard(store.get(), card, toCat, toGroup);
      dropEmptyBare(store.get());
    }
  }));
}

export function deleteCard(catId, groupId, cardId) {
  const card = findCard(catId, groupId, cardId);
  if (!confirm(`Supprimer la carte « ${card.title} » ?`)) return;
  store.update(c => {
    const holder = findHolder(catId, groupId);
    holder.cards = holder.cards.filter(x => x.id !== cardId);
    dropEmptyBare(c);
  });
}

// ---- Ranger ailleurs / remonter d'un niveau ----
// Niveaux : page d'accueil > catégorie > sous-catégorie > carte.
// Une catégorie rangée dans une autre devient une sous-catégorie ; une sous-catégorie
// sortie sur la page d'accueil devient une catégorie.

const HOME = '__accueil__';

// Catégorie -> sous-catégorie(s) de `toCat`. Il n'y a que deux niveaux : les
// sous-catégories qu'elle contenait se retrouvent à côté d'elle (« Catégorie › Nom »).
// Icône et place sur la page sont gardées, pour les retrouver si on la ressort.
function categoryIntoCategory(c, catId, toCat) {
  const cat = findCategory(catId), dest = findCategory(toCat);
  if (!cat || !dest || cat === dest || cat.bare || dest.bare) return;
  const moved = [];
  if (cat.cards.length || !cat.groups.length) {
    moved.push({
      id: cat.id, name: cat.name, icon: cat.icon, cards: cat.cards,
      ...(cat.color ? { color: cat.color } : {}),
      ...(Number.isFinite(cat.opacity) ? { opacity: cat.opacity } : {}),
      ...(cat.pos ? { pos: cat.pos } : {}),
      ...(Number.isInteger(cat.column) ? { column: cat.column } : {}),
    });
  }
  moved.push(...cat.groups.map(g => ({ ...g, name: `${cat.name} › ${g.name}` })));
  dest.groups.push(...moved);
  c.categories = c.categories.filter(x => x !== cat);
}

// Sous-catégorie -> catégorie de la page d'accueil, avec ses cartes.
function groupToHome(c, catId, groupId) {
  const from = findCategory(catId), g = findGroup(catId, groupId);
  if (!g) return;
  from.groups = from.groups.filter(x => x !== g);
  const cat = { ...g, icon: g.icon || 'icon:folder', groups: [] };
  // En disposition libre : à son ancienne place, sinon en haut au centre.
  if (c.theme.layout === 'free') cat.pos ||= { x: 0.5, y: 0 };
  c.categories.push(cat);
}

// sel : élément choisi { kind, catId, groupId, cardId } ; dest : HOME, "catId|" ou "catId|groupId".
export function moveTo(sel, dest) {
  const { kind, catId, groupId = '', cardId } = sel;
  const [toCat, toGroup = ''] = dest.split('|');
  const item = kind === 'card' ? findCard(catId, groupId, cardId) : kind === 'group' ? findGroup(catId, groupId) : findCategory(catId);
  if (!item) return;
  const name = item.title || item.name;
  const place = toCat === HOME ? 'sur la page d’accueil'
    : `dans « ${findCategory(toCat).name}${toGroup ? ` › ${findGroup(toCat, toGroup).name}` : ''} »`;
  store.update(c => {
    if (kind === 'card') {
      const from = findHolder(catId, groupId);
      from.cards = from.cards.filter(x => x.id !== cardId);
      putCard(c, item, toCat === HOME ? NEW_BARE : toCat, toGroup);
      dropEmptyBare(c);
    } else if (kind === 'group') {
      if (toCat === HOME) { groupToHome(c, catId, groupId); return; }
      const from = findCategory(catId);
      from.groups = from.groups.filter(x => x !== item);
      findCategory(toCat).groups.push(item);
    } else categoryIntoCategory(c, catId, toCat);
  });
  toast(`« ${name} » est maintenant ${place}.`);
}

// Un niveau plus haut : { label, run }, ou null si l'élément est déjà sur la page d'accueil.
export function levelUp(sel) {
  const cat = findCategory(sel.catId);
  if (!cat || sel.kind === 'category' || cat.bare) return null;
  if (sel.kind === 'card' && sel.groupId) return { label: `Remonter dans « ${cat.name} »`, run: () => moveTo(sel, `${cat.id}|`) };
  return { label: 'Remonter sur la page d’accueil', run: () => moveTo(sel, HOME) };
}

// Endroits où l'élément peut être rangé (sauf celui où il est déjà).
export function destinations(sel) {
  const here = `${sel.catId}|${sel.kind === 'card' ? sel.groupId || '' : ''}`;
  const out = [];
  if (sel.kind === 'group' || (sel.kind === 'card' && !findCategory(sel.catId)?.bare)) out.push({ value: HOME, label: 'Page d’accueil' });
  for (const cat of store.get().categories) {
    if (cat.bare) continue;
    out.push({ value: `${cat.id}|`, label: cat.name });
    if (sel.kind === 'card') out.push(...cat.groups.map(g => ({ value: `${cat.id}|${g.id}`, label: `   ${cat.name} › ${g.name}` })));
  }
  return out.filter(d => d.value !== here);
}

export function moveDialog(sel) {
  const item = sel.kind === 'card' ? findCard(sel.catId, sel.groupId, sel.cardId)
    : sel.kind === 'group' ? findGroup(sel.catId, sel.groupId) : findCategory(sel.catId);
  const where = h('select', {}, destinations(sel).map(d => h('option', { value: d.value }, d.label)));
  const help = sel.kind !== 'category' ? ''
    : 'La catégorie devient une sous-catégorie, avec toutes ses cartes. '
      + (item.groups.length ? 'Ses propres sous-catégories seront placées à côté d’elle (deux niveaux au maximum). ' : '')
      + 'Pour la ressortir : « Remonter sur la page d’accueil ».';
  openModal({
    title: `Ranger « ${item.title || item.name} »`,
    body: [field('Dans', where, help)],
    submitLabel: 'Ranger',
    onSubmit: () => moveTo(sel, where.value),
  });
}

// Glisser-déposer (barre des ronds) : place la carte avant / après une autre carte,
// éventuellement dans une autre catégorie ; sans carte cible, à la fin de `to`.
// from / to : { cat, group }
export function placeCard(from, cardId, to, targetId, after) {
  store.update(c => {
    const src = findHolder(from.cat, from.group);
    const dst = findHolder(to.cat, to.group);
    const i = src?.cards.findIndex(x => x.id === cardId) ?? -1;
    if (i < 0 || !dst) return;
    const [card] = src.cards.splice(i, 1);
    let j = targetId ? dst.cards.findIndex(x => x.id === targetId) : -1;
    j = j < 0 ? dst.cards.length : j + (after ? 1 : 0);
    dst.cards.splice(j, 0, card);
    dropEmptyBare(c);
  });
}

// Glisser-déposer d'une barre entière : avant / après une autre barre.
export function placeDocked(id, targetId, after) {
  store.update(c => {
    const i = c.categories.findIndex(x => x.id === id);
    if (i < 0 || id === targetId) return;
    const [cat] = c.categories.splice(i, 1);
    const j = c.categories.findIndex(x => x.id === targetId);
    c.categories.splice(j < 0 ? c.categories.length : j + (after ? 1 : 0), 0, cat);
  });
}

export function moveCard(catId, groupId, cardId, dir) {
  store.update(() => { const holder = findHolder(catId, groupId); move(holder.cards, holder.cards.findIndex(x => x.id === cardId), dir); });
}
