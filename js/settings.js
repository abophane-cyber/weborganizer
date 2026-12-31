// Panneau Paramètres : synchronisation, général, design & fond.
import { h, svgIcon, toast, formatBytes } from './util.js';
import { store, isPristine, findCategory, findGroup, findCard } from './store.js';
import * as cloud from './folder.js';
import * as sync from './sync.js';
import { addMediaFile, isMediaRef, mediaInfo } from './media.js';
import { kindFor } from './background.js';
import { exportZip, importZip } from './transfer.js';
import { imageField } from './modal.js';
import { measurePositions, openView, showView } from './board.js';
import * as selection from './selection.js';
import * as actions from './actions.js';
import { colorInput } from './actions.js';
import { findCity } from './weather.js';

let panel;
let inputs = {};

export function isOpen() { return document.body.classList.contains('editing'); }

export function toggle(force) {
  const open = force ?? !isOpen();
  document.body.classList.toggle('editing', open);
  panel.hidden = !open;
  document.getElementById('settings-btn').setAttribute('aria-expanded', String(open));
  if (open) { fillInputs(); panel.querySelector('.settings-close').focus(); }
}

function section(title, ...content) {
  return h('section', { class: 'settings-section' }, h('h3', {}, title), ...content);
}

function bind(input, read, write, event = 'input') {
  input.addEventListener(event, () => store.update(c => write(c, input)));
  return { input, read };
}

function fillInputs() {
  const c = store.get();
  for (const { input, read } of Object.values(inputs)) {
    if (document.activeElement === input) continue;
    const v = read(c);
    if (input.type === 'range') input.value = v; else input.value = v ?? '';
  }
  updateBgInfo();
}

// ---- Synchronisation ----

function syncSection() {
  const chip = h('span', { class: 'sync-chip' });
  const account = h('p', { class: 'muted small' });
  const diag = h('p', { class: 'muted small diag' });
  const fmt = d => { const t = d ? new Date(d) : null; return t && !isNaN(t) ? t.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '?'; };
  const renderDiag = () => {
    const c = store.get();
    const i = sync.getInfo();
    const local = isPristine(c) ? 'page de départ (jamais modifiée)'
      : `« ${c.title || 'sans titre'} », ${c.categories.length} catégorie(s), modifiée le ${fmt(c.updatedAt)}`;
    const remote = !cloud.isConnected() ? 'non relié'
      : i.remoteExists === null ? 'pas encore vérifié'
        : i.remoteExists ? `config.json du ${fmt(i.remoteModified)}` : 'vide (aucune page enregistrée)';
    diag.replaceChildren(
      h('span', {}, `Cette page : ${local}`), h('br'),
      h('span', {}, `Dossier : ${remote}`),
      ...(i.lastSyncAt ? [h('br'), h('span', {}, `Dernière synchro : ${fmt(i.lastSyncAt)}`)] : []),
    );
  };
  const progress = h('p', { class: 'muted small progress-line', hidden: true });
  const actionBtn = h('button', { type: 'button', class: 'btn primary' });
  const syncBtn = h('button', { type: 'button', class: 'btn', onclick: () => sync.syncNow() }, 'Synchroniser maintenant');
  const changeBtn = h('button', {
    type: 'button', class: 'btn', onclick: () => pickFolder(),
  }, 'Changer de dossier');
  const disconnectBtn = h('button', {
    type: 'button', class: 'btn link-btn',
    onclick: () => {
      if (confirm('Ne plus synchroniser avec ce dossier sur ce navigateur ? Les fichiers du dossier ne sont pas supprimés.')) cloud.disconnect();
    },
  }, 'Oublier ce dossier');
  // Choisir le dossier (clic obligatoire : le navigateur affiche son sélecteur).
  async function pickFolder() {
    try {
      await cloud.connect();
      toast(`Dossier « ${cloud.folderName()} » relié. Synchronisation en cours…`, { kind: 'ok' });
    } catch (e) {
      if (e?.name !== 'AbortError') toast(`Impossible d'utiliser ce dossier : ${e.message}`, { kind: 'error' });
    }
  }

  const render = ({ status, detail }) => {
    chip.className = `sync-chip sync-${status}`;
    chip.textContent = sync.statusLabel[status] + (detail ? ` — ${detail}` : '');
    document.getElementById('settings-btn').dataset.sync = status;
    const connected = cloud.isConnected();
    const needsAuth = cloud.hasFolder() && !connected;
    actionBtn.hidden = connected || !cloud.isConfigured();
    actionBtn.textContent = needsAuth ? 'Autoriser l’accès au dossier' : 'Choisir le dossier de synchronisation…';
    syncBtn.hidden = !connected;
    changeBtn.hidden = !cloud.hasFolder();
    disconnectBtn.hidden = !cloud.hasFolder();
    account.textContent = !cloud.isConfigured()
      ? 'Ce navigateur ne permet pas d’enregistrer dans un dossier : utilisez Chrome ou Edge sur ordinateur. Vos données restent sur cet ordinateur.'
      : connected
        ? `Dossier relié : « ${cloud.folderName()} ». pCloud Drive le synchronise avec vos autres ordinateurs.`
        : needsAuth
          ? `Dossier « ${cloud.folderName()} » choisi : Chrome demande de réautoriser l’accès (un clic).`
          : 'Vos données sont enregistrées dans ce navigateur. Choisissez votre dossier WebOrganizer dans pCloud Drive (ex. P:\\WebOrganizer) pour les sauvegarder et les retrouver sur vos autres ordinateurs.';
  };
  actionBtn.addEventListener('click', async () => {
    if (cloud.hasFolder() && !cloud.isConnected()) {
      try {
        await cloud.reauthorize({ pickOnFail: true });
        if (cloud.isConnected()) toast(`Accès au dossier « ${cloud.folderName()} » rétabli. Synchronisation en cours…`, { kind: 'ok' });
      } catch (e) {
        if (e?.name !== 'AbortError') toast(e.message, { kind: 'error' });
      }
    } else pickFolder();
  });
  sync.onStatus(s => { render(s); renderDiag(); });
  store.subscribe(renderDiag);
  cloud.onAuthChange(() => render(sync.getStatus()));
  sync.onProgress(p => {
    progress.hidden = !!p.done;
    progress.textContent = `${p.download ? 'Lecture' : 'Enregistrement dans le dossier'} : ${p.name} — ${Math.round(p.ratio * 100)} %`;
  });

  const importInput = h('input', {
    type: 'file', accept: '.zip,application/zip', hidden: true,
    onchange: async () => {
      const f = importInput.files[0];
      importInput.value = '';
      if (!f) return;
      if (!confirm('Importer cette archive ? Elle remplace la configuration actuelle (catégories, cartes, réglages).')) return;
      try {
        const r = await importZip(f);
        toast(`Import terminé : configuration et ${r.count} média(s).`, { kind: 'ok' });
        fillInputs();
      } catch (e) { toast(`Import impossible : ${e.message}`, { kind: 'error' }); }
    },
  });
  const exportBtn = h('button', {
    type: 'button', class: 'btn',
    onclick: async () => {
      exportBtn.disabled = true;
      try {
        const r = await exportZip();
        toast(`Export prêt : configuration et ${r.count} média(s).${r.missing.length ? ` Non disponibles : ${r.missing.join(', ')}.` : ''}`, { kind: 'ok' });
      } catch (e) { toast(`Export impossible : ${e.message}`, { kind: 'error' }); }
      exportBtn.disabled = false;
    },
  }, 'Exporter (.zip)');

  // Version de la page mise de côté (remplacée par celle de pCloud) : la proposer.
  const asideBox = h('div', { class: 'aside-box', hidden: true });
  const refreshAside = async () => {
    const a = await sync.getAside();
    if (!a) { asideBox.hidden = true; return; }
    const n = (a.categories || []).length;
    const when = a.asideAt ? new Date(a.asideAt).toLocaleString('fr-FR') : '';
    asideBox.replaceChildren(
      h('p', { class: 'small' }, h('strong', {}, 'Une autre version de votre page a été mise de côté'),
        ` — « ${a.title || 'sans titre'} », ${n} catégorie(s)${when ? `, le ${when}` : ''}. `,
        'Elle a été remplacée par la version de pCloud.'),
      h('div', { class: 'row wrap' },
        h('button', {
          type: 'button', class: 'btn primary',
          onclick: async () => {
            if (!confirm('Restaurer cette version ? Elle remplacera la page actuelle, ici et dans pCloud.')) return;
            await sync.restoreAside();
            toast('Votre page a été restaurée. Elle est envoyée dans pCloud.', { kind: 'ok' });
            fillInputs();
            refreshAside();
          },
        }, 'Restaurer cette version'),
        h('button', {
          type: 'button', class: 'btn link-btn',
          onclick: async () => {
            if (!confirm('Oublier définitivement cette version mise de côté ?')) return;
            await sync.dismissAside();
            refreshAside();
          },
        }, 'Ignorer'),
      ),
    );
    asideBox.hidden = false;
  };
  refreshAside();
  store.subscribe(e => { if (e.remote) refreshAside(); });

  return section('Synchronisation',
    h('div', { class: 'row' }, chip),
    asideBox,
    account,
    diag,
    progress,
    h('div', { class: 'row wrap' }, actionBtn, syncBtn),
    h('div', { class: 'row wrap' }, exportBtn,
      h('button', { type: 'button', class: 'btn', onclick: () => importInput.click() }, 'Importer'), importInput),
    h('div', { class: 'row wrap' }, changeBtn, disconnectBtn),
  );
}

// ---- Élément choisi (catégorie, sous-catégorie ou carte) ----
// Ses outils : modifier, ajouter dedans, ouvrir, supprimer. Sans choix : un rappel.

function contextBox() {
  const box = h('div', { class: 'context-box' });
  const btn = (label, onclick, cls = '', icon = '') => h('button', { type: 'button', class: `btn ${cls}`, onclick },
    icon && svgIcon(icon, 15), label);
  let shown = null;
  // Flèches de navigation : ↑ remonte au parent (sous-catégorie, puis catégorie),
  // ↓ redescend vers l'élément d'où l'on vient. downStack garde ce chemin.
  const downStack = [];
  const parentOf = x => {
    if (!x) return null;
    if (x.kind === 'card' && x.groupId) return { kind: 'group', catId: x.catId, groupId: x.groupId };
    if (x.kind === 'card') return findCategory(x.catId)?.bare ? null : { kind: 'category', catId: x.catId };
    if (x.kind === 'group') return { kind: 'category', catId: x.catId };
    return null;
  };
  const render = () => {
    const s = selection.effective();
    // Réglage en cours (curseur, palette, code couleur) : on ne reconstruit pas la boîte
    // (la page se redessine à chaque cran, ce qui ferait lâcher le curseur).
    const active = document.activeElement;
    if (shown && selection.same(s, shown) && active?.tagName === 'INPUT' && box.contains(active)) return;
    shown = s;
    const cat = s && findCategory(s.catId);
    const group = s?.groupId ? findGroup(s.catId, s.groupId) : null;
    const card = s?.kind === 'card' ? findCard(s.catId, s.groupId, s.cardId) : null;
    const missing = s && (!cat || (s.groupId && !group) || (s.kind === 'card' && !card));
    if (missing) { queueMicrotask(() => selection.clear()); return; }
    // Un autre choix que par les flèches : le chemin de retour est oublié.
    while (downStack.length && !selection.same(parentOf(downStack.at(-1)), s)) downStack.pop();
    box.className = `context-box${s ? ` context-${s.kind}` : ''}`;
    if (!s) {
      box.replaceChildren(h('p', { class: 'muted small' },
        'Cliquez sur une catégorie, une sous-catégorie ou une carte : ses outils s’affichent ici. '
        + 'Double-clic sur une catégorie pour l’ouvrir.'));
      return;
    }
    const explicit = !!selection.get();
    const close = explicit && h('button', {
      type: 'button', class: 'icon-btn context-close', 'aria-label': 'Ne plus sélectionner', title: 'Ne plus sélectionner',
      onclick: () => selection.clear(),
    }, svgIcon('close', 16));
    const nameOf = x => (x.kind === 'card' ? findCard(x.catId, x.groupId, x.cardId)?.title
      : x.kind === 'group' ? findGroup(x.catId, x.groupId)?.name : findCategory(x.catId)?.name) || 'Sans titre';
    const parent = parentOf(s);
    const child = downStack.at(-1);
    const up = parent && h('button', {
      type: 'button', class: 'icon-btn context-nav-btn', 'aria-label': `Remonter vers « ${nameOf(parent)} »`,
      title: `Remonter vers « ${nameOf(parent)} »`,
      onclick: () => { downStack.push(s); selection.set(parent); },
    }, svgIcon('up', 16));
    const down = child && h('button', {
      type: 'button', class: 'icon-btn context-nav-btn', 'aria-label': `Redescendre vers « ${nameOf(child)} »`,
      title: `Redescendre vers « ${nameOf(child)} »`,
      onclick: () => { downStack.pop(); selection.set(child); },
    }, svgIcon('down', 16));
    const head = (kind, name, where) => h('header', { class: 'context-head' },
      h('div', {},
        h('span', { class: 'context-kind' }, kind),
        h('strong', { class: 'context-name' }, name || 'Sans titre'),
        where && h('span', { class: 'muted small context-where' }, where)),
      h('div', { class: 'context-nav' }, up, down, close));
    const toParent = () => selection.set({ kind: 'category', catId: cat.id });
    // Apparence propre à cet élément : couleur et opacité. Sans opacité propre, il suit
    // le réglage de son niveau (Paramètres › Catégories / Sous-catégories / Cartes).
    const appearance = (item, general, what, { colorRequired = false, defaultColor = '#2F5A61', nameKey = 'name' } = {}) => {
      const save = fn => store.update(() => fn(item));
      // Nom : enregistré à la frappe ; vide, l'ancien nom est gardé (et remis en quittant le champ).
      const name = h('input', { type: 'text', value: item[nameKey] || '', maxlength: '60', 'aria-label': 'Nom' });
      name.addEventListener('input', () => {
        const v = name.value.trim();
        if (!v) return;
        save(it => { it[nameKey] = v; });
        const title = box.querySelector('.context-name');
        if (title) title.textContent = v;
      });
      name.addEventListener('blur', () => { if (!name.value.trim()) name.value = item[nameKey] || ''; });
      name.addEventListener('keydown', e => { if (e.key === 'Enter') name.blur(); });
      const nameRow = h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Nom'), name);
      // Couleur
      const picker = colorInput(item.color || defaultColor, hex => save(it => { it.color = hex; }));
      let colorRow;
      if (colorRequired) {
        colorRow = h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Couleur'), picker.el);
      } else {
        const use = h('input', { type: 'checkbox', checked: !!item.color });
        const sync = () => { picker.el.hidden = !use.checked; };
        use.addEventListener('change', () => {
          sync();
          save(it => { if (use.checked) it.color = picker.value; else delete it.color; });
        });
        sync();
        colorRow = h('div', { class: 'field' },
          h('label', { class: 'check-row' }, use, h('span', { class: 'field-label' }, 'Couleur personnalisée')),
          picker.el);
      }
      // Opacité
      const custom = Number.isFinite(item.opacity);
      const input = h('input', { type: 'range', min: '0', max: '1', step: '0.01', value: String(custom ? item.opacity : general) });
      const out = h('output', {}, `${Math.round(input.value * 100)} %`);
      const state = h('span', { class: `own-state${custom ? ' is-custom' : ''}` }, custom ? 'personnalisée' : 'réglage général');
      input.addEventListener('input', () => {
        out.textContent = `${Math.round(input.value * 100)} %`;
        state.textContent = 'personnalisée'; state.classList.add('is-custom');
        save(it => { it.opacity = Number(input.value); });
      });
      return h('div', { class: 'own-opacity' },
        h('span', { class: 'own-title' }, `Personnaliser ${what}`),
        nameRow,
        colorRow,
        h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Opacité ', out, ' ', state), input),
        custom && btn('Revenir à l’opacité générale', () => save(it => { delete it.opacity; }), 'link-btn small'));
    };
    const theme = store.get().theme;
    const inView = !explicit;
    // Changer de niveau : ranger dans une catégorie, ou remonter d'un cran.
    const moveButtons = x => {
      const higher = actions.levelUp(x);
      return [
        actions.destinations(x).length > 0 && btn('Ranger dans…', () => actions.moveDialog(x), '', 'folder'),
        higher && btn(higher.label, higher.run, '', 'up'),
      ];
    };
    let parts;
    if (s.kind === 'category') {
      const n = cat.cards.length + cat.groups.reduce((k, g) => k + g.cards.length, 0);
      parts = [
        head('Catégorie', cat.name, `${cat.groups.length} sous-catégorie(s), ${n} carte(s)`),
        appearance(cat, theme.panelOpacity / 0.95, 'cette catégorie'),
        h('div', { class: 'context-actions' },
          btn('Modifier (nom, icône)', () => actions.editCategory(cat.id), 'primary', 'edit'),
          btn('Ajouter une carte', () => actions.addCard(cat.id), '', 'plus'),
          btn('Ajouter une sous-catégorie', () => actions.addGroup(cat.id), '', 'plus'),
          !inView && btn('Ouvrir la catégorie', () => openView(cat.id), '', 'right'),
          ...moveButtons(s),
          btn('Supprimer la catégorie', () => actions.deleteCategory(cat.id), 'danger', 'trash')),
      ];
    } else if (s.kind === 'group') {
      parts = [
        head('Sous-catégorie', group.name, `Dans « ${cat.name} » · ${group.cards.length} carte(s)`),
        appearance(group, theme.groupOpacity, 'cette sous-catégorie'),
        h('div', { class: 'context-actions' },
          btn('Renommer', () => actions.editGroup(cat.id, group.id), 'primary', 'edit'),
          btn('Ajouter une carte', () => actions.addCard(cat.id, group.id), '', 'plus'),
          !inView && btn('Ouvrir la sous-catégorie', () => openView(cat.id, group.id), '', 'right'),
          ...moveButtons(s),
          btn(`Catégorie « ${cat.name} »`, toParent, 'link-btn', 'up'),
          btn('Supprimer la sous-catégorie', () => actions.deleteGroup(cat.id, group.id), 'danger', 'trash')),
      ];
    } else {
      const where = cat.bare ? 'Carte seule (hors catégorie)' : `Dans « ${cat.name}${group ? ` › ${group.name}` : ''} »`;
      parts = [
        head(card.type === 'chrome' ? 'Carte — profil Chrome' : card.type === 'app' ? 'Carte — application' : 'Carte', card.title, where),
        appearance(card, theme.cardOpacity, 'cette carte',
          card.type === 'chrome' ? { colorRequired: true, nameKey: 'title' } : { defaultColor: '#3A4A6B', nameKey: 'title' }),
        h('div', { class: 'context-actions' },
          btn('Modifier la carte', () => actions.editCard(cat.id, s.groupId, card.id), 'primary', 'edit'),
          ...moveButtons(s),
          group && btn(`Sous-catégorie « ${group.name} »`, () => selection.set({ kind: 'group', catId: cat.id, groupId: group.id }), 'link-btn', 'up'),
          !cat.bare && btn(`Catégorie « ${cat.name} »`, toParent, 'link-btn', 'up'),
          btn('Supprimer la carte', () => actions.deleteCard(cat.id, s.groupId, card.id), 'danger', 'trash')),
      ];
    }
    box.replaceChildren(...parts);
  };
  selection.onChange(render);
  render();
  return box;
}

// ---- Général ----

function generalSection() {
  const title = h('input', { type: 'text', maxlength: '80' });
  const desc = h('input', { type: 'text', maxlength: '160' });
  const footer = h('input', { type: 'text', maxlength: '80' });
  inputs.title = bind(title, c => c.title, (c, i) => { c.title = i.value; });
  inputs.desc = bind(desc, c => c.description, (c, i) => { c.description = i.value; });
  inputs.footer = bind(footer, c => c.footer, (c, i) => { c.footer = i.value; });
  const logo = imageField('Logo (au-dessus du titre)', store.get().logo, {
    help: 'Image ronde affichée au-dessus du titre. Une URL ou un fichier ; vide : pas de logo.',
    onChange: v => store.update(c => { c.logo = v; }),
  });
  const recenter = h('button', {
    type: 'button', class: 'btn small',
    onclick: () => store.update(c => { c.layout = { logo: { x: 0, y: 0 }, title: { x: 0, y: 0 } }; }),
  }, 'Recentrer le logo et le titre');
  return section('Général',
    logo.el,
    h('p', { class: 'muted small' }, 'Le logo et le titre se déplacent à la souris tant que ce panneau est ouvert.'),
    h('div', { class: 'row' }, recenter),
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Titre'), title),
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Description'), desc),
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Pied de page'), footer),
    weatherFields(),
  );
}

// Météo : afficher ou non, et pour quelle ville.
function weatherFields() {
  const show = h('input', { type: 'checkbox' });
  show.checked = store.get().weather.enabled;
  show.addEventListener('change', () => store.update(c => { c.weather.enabled = show.checked; }));
  store.subscribe(() => { show.checked = store.get().weather.enabled; });
  const city = h('input', { type: 'text', maxlength: '80', placeholder: 'Ex. Lille' });
  const status = h('span', { class: 'field-help' });
  inputs.weatherCity = { input: city, read: c => c.weather.city };
  const search = async () => {
    const name = city.value.trim();
    if (!name || name === store.get().weather.city) return;
    status.textContent = 'Recherche…';
    try {
      const found = await findCity(name);
      if (!found) { status.textContent = `Ville « ${name} » introuvable.`; return; }
      store.update(c => { c.weather = { ...c.weather, ...found }; });
      city.value = found.city;
      status.textContent = `Météo de ${found.city}.`;
    } catch (e) { status.textContent = `Recherche impossible : ${e.message}`; }
  };
  city.addEventListener('change', search);
  city.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); search(); } });
  return h('div', { class: 'field' },
    h('label', { class: 'check-row' }, show, h('span', {}, 'Afficher la météo en haut de la page')),
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Ville pour la météo'), city, status),
  );
}

// ---- Design & fond ----

let bgInfo;
function updateBgInfo() {
  if (!bgInfo) return;
  const bg = store.get().background;
  if (!bg.src) { bgInfo.textContent = 'Aucun fond.'; return; }
  if (isMediaRef(bg.src)) {
    const m = mediaInfo(bg.src);
    bgInfo.textContent = `Fond actuel : ${m?.name || 'fichier'} (${m?.mime?.startsWith('video/') ? 'vidéo' : 'image'}, ${formatBytes(m?.size)})${m && !m.remoteId ? ' — pas encore sur pCloud' : ''}`;
  }
}

async function setBackgroundFile(file) {
  if (!file) return;
  if (!/^(image|video)\//.test(file.type)) { toast('Choisissez une image ou une vidéo.', { kind: 'warn' }); return; }
  const ref = await addMediaFile(file);
  store.update(c => { c.background.src = ref; c.background.kind = kindFor('', file.type); c.background.mode = 'fichier'; });
  updateBgInfo();
}

// Groupe de boutons à choix unique (aria-pressed), tenu à jour depuis la config.
function choiceGroup(label, options, read, write) {
  const buttons = options.map(([value, text]) => h('button', {
    type: 'button', class: 'choice-btn', 'aria-pressed': 'false',
    onclick: () => store.update(c => write(c, value)),
  }, text));
  const sync = () => {
    const cur = read(store.get());
    options.forEach(([value], i) => buttons[i].setAttribute('aria-pressed', String(value === cur)));
  };
  store.subscribe(sync);
  sync();
  return h('div', { class: 'choice-group', role: 'group', 'aria-label': label }, buttons);
}

function designSection() {
  bgInfo = h('p', { class: 'muted small' });
  const fileInput = h('input', { type: 'file', accept: 'image/*,video/*', hidden: true,
    onchange: () => { setBackgroundFile(fileInput.files[0]); fileInput.value = ''; } });
  const drop = h('div', {
    class: 'dropzone', tabindex: '0', role: 'button',
    'aria-label': 'Déposer une image ou une vidéo de fond, ou cliquer pour choisir un fichier',
    onclick: () => fileInput.click(),
    onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); } },
  },
    h('strong', {}, 'Glissez une image ou une vidéo ici'),
    h('span', { class: 'muted small' }, 'ou cliquez pour choisir un fichier'),
  );
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', e => {
    e.preventDefault();
    drop.classList.remove('over');
    setBackgroundFile(e.dataTransfer.files[0]);
  });

  const removeBg = h('button', {
    type: 'button', class: 'btn link-btn',
    onclick: () => { store.update(c => { c.background.src = ''; }); updateBgInfo(); },
  }, 'Retirer le fond');

  const overlay = h('input', { type: 'range', min: '0', max: '0.9', step: '0.05' });
  const overlayOut = h('output', {});
  inputs.overlay = bind(overlay, c => c.background.overlay, (c, i) => { c.background.overlay = Number(i.value); overlayOut.textContent = `${Math.round(i.value * 100)} %`; });
  const accent = h('input', { type: 'color' });
  inputs.accent = bind(accent, c => c.theme.accent, (c, i) => { c.theme.accent = i.value; });
  // Charte de couleurs : change l'ambiance de toute la page (et la couleur d'accent).
  const palette = h('select', {},
    h('option', { value: 'classic' }, 'Classique (bleu nuit)'),
    h('option', { value: 'nature' }, 'Nature (verts, bruns, sable)'));
  inputs.palette = bind(palette, c => c.theme.palette, (c, i) => {
    c.theme.palette = i.value;
    c.theme.accent = i.value === 'nature' ? '#e2b98f' : '#6ea8fe';
  }, 'change');
  const cardStyle = h('select', {},
    h('option', { value: 'tile' }, 'Tuiles (comme les profils)'),
    h('option', { value: 'row' }, 'Lignes'));
  inputs.cardStyle = bind(cardStyle, c => c.theme.cardStyle, (c, i) => { c.theme.cardStyle = i.value; }, 'change');
  const layout = h('select', {},
    h('option', { value: 'columns' }, 'Colonnes'),
    h('option', { value: 'free' }, 'Libre (n’importe où)'));
  inputs.layout = bind(layout, c => c.theme.layout, (c, i) => {
    if (i.value === 'free' && c.theme.layout !== 'free') {
      // Chaque catégorie garde sa place actuelle à l'écran.
      const pos = measurePositions();
      for (const cat of c.categories) if (pos[cat.id]) cat.pos = pos[cat.id];
    }
    c.theme.layout = i.value;
  }, 'change');
  const columns = h('select', {}, [1, 2, 3, 4, 5].map(n => h('option', { value: String(n) }, String(n))));
  inputs.columns = bind(columns, c => String(c.theme.columns), (c, i) => { c.theme.columns = Number(i.value); }, 'change');
  store.subscribe(() => { overlayOut.textContent = `${Math.round((store.get().background.overlay ?? 0) * 100)} %`; });

  // Type de fond : changer de mode garde le fichier choisi, pour pouvoir y revenir.
  const modes = choiceGroup('Type de fond',
    [['fichier', 'Image ou vidéo'], ['vivant', 'Fond vivant'], ['aucun', 'Aucun']],
    c => c.background.mode, (c, v) => { c.background.mode = v; });
  const filePanel = h('div', { class: 'field-group' }, drop, fileInput, bgInfo, h('div', { class: 'row' }, removeBg));
  const vivantInfo = h('p', { class: 'muted small' });
  const vivantPanel = h('div', { class: 'field-group' },
    vivantInfo,
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Heure'),
      choiceGroup('Heure du fond vivant', [['reel', 'Réelle'], ['acc', 'Accélérée']],
        c => c.background.vivant.heure, (c, v) => { c.background.vivant.heure = v; })),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Météo'),
      choiceGroup('Météo du fond vivant',
        [['auto', 'Auto'], ['alea', 'Variable'], ['soleil', 'Ensoleillé'], ['neige', 'Neige'], ['pluie', 'Pluie'], ['couvert', 'Couvert'], ['clair', 'Clair'], ['brouillard', 'Brouillard']],
        c => c.background.vivant.meteo, (c, v) => { c.background.vivant.meteo = v; })),
  );
  const nonePanel = h('p', { class: 'muted small' });
  const showMode = () => {
    const c = store.get();
    const mode = c.background.mode;
    filePanel.hidden = mode !== 'fichier';
    vivantPanel.hidden = mode !== 'vivant';
    nonePanel.hidden = mode !== 'aucun';
    const kept = c.background.src ? ` Votre image ou vidéo est gardée : « Image ou vidéo » pour la retrouver.` : '';
    vivantInfo.textContent = `Chalet : la lumière suit l’heure du soleil et la météo de ${c.weather.city} (ville réglée dans Général).${kept}`;
    nonePanel.textContent = `Fond uni.${kept}`;
  };
  store.subscribe(showMode);
  showMode();

  return section('Design & fond',
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Type de fond'), modes),
    filePanel, vivantPanel, nonePanel,
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Assombrissement du fond (voile) ', overlayOut), overlay),
    h('label', { class: 'field inline' }, h('span', { class: 'field-label' }, 'Charte de couleurs'), palette),
    h('label', { class: 'field inline' }, h('span', { class: 'field-label' }, 'Couleur d’accent'), accent),
    h('label', { class: 'field inline' }, h('span', { class: 'field-label' }, 'Style des cartes'), cardStyle),
    h('label', { class: 'field inline' }, h('span', { class: 'field-label' }, 'Disposition des catégories'), layout),
    h('label', { class: 'field inline' }, h('span', { class: 'field-label' }, 'Nombre de colonnes'), columns),
    h('p', { class: 'muted small' }, 'Libre : attrapez une catégorie par sa poignée ⠿ et posez-la où vous voulez, même en bas de la page.'),
  );
}

// ---- Réglages par niveau : catégories, sous-catégories, cartes ----
// Une section par niveau, l'une sous l'autre, chacune avec son curseur d'opacité.

function opacityField(key, label, read, write, max = 1) {
  const input = h('input', { type: 'range', min: '0', max: String(max), step: '0.05' });
  const out = h('output', {});
  const show = v => { out.textContent = `${Math.round(Number(v) / max * 100)} %`; };
  inputs[key] = bind(input, read, (c, i) => { write(c, Number(i.value)); show(i.value); });
  store.subscribe(() => show(read(store.get())));
  show(read(store.get()));
  return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label, ' ', out), input);
}

function levelSections() {
  const level = (cls, title, help, field) => h('section', { class: `settings-section level-section ${cls}` },
    h('h3', {}, title), h('p', { class: 'muted small' }, help), field);
  const cats = level('level-cat', 'Catégories', 'Les blocs de la page d’accueil, ouverts ou fermés.',
    opacityField('opacity', 'Opacité des catégories', c => c.theme.panelOpacity, (c, v) => { c.theme.panelOpacity = v; }, 0.95));
  const groups = level('level-group', 'Sous-catégories', 'Les tuiles en verre dépoli et les encadrés dans les catégories.',
    opacityField('groupOpacity', 'Opacité des sous-catégories', c => c.theme.groupOpacity, (c, v) => { c.theme.groupOpacity = v; }));
  const cards = level('level-card', 'Cartes', 'Les liens et profils, à tous les niveaux.',
    opacityField('cardOpacity', 'Opacité des cartes', c => c.theme.cardOpacity, (c, v) => { c.theme.cardOpacity = v; }));
  return [cats, groups, cards];
}

export function initSettings() {
  panel = document.getElementById('settings');
  // Flèche « retour » : revient à l'écran d'édition précédent (écran et élément choisi).
  const back = h('button', {
    type: 'button', class: 'icon-btn settings-back', 'aria-label': 'Revenir à l’écran précédent',
    title: 'Revenir à l’écran précédent', onclick: () => selection.goBack(showView),
  }, svgIcon('left'));
  const syncBack = () => { back.disabled = !selection.canGoBack(); };
  selection.onChange(syncBack);
  syncBack();
  panel.append(
    h('header', { class: 'settings-head' },
      h('div', { class: 'settings-title' }, back, h('h2', {}, 'Paramètres')),
      h('button', { type: 'button', class: 'icon-btn settings-close', 'aria-label': 'Fermer les paramètres', onclick: () => toggle(false) }, svgIcon('close')),
    ),
    h('p', { class: 'muted small edit-hint' }, 'Mode édition actif : sur la page, les flèches déplacent et la corbeille supprime.'),
    contextBox(),
    h('div', { class: 'add-row' },
      h('button', { type: 'button', class: 'btn primary', onclick: () => actions.addCategory() }, svgIcon('plus', 15), 'Ajouter une catégorie'),
      h('button', { type: 'button', class: 'btn', onclick: () => actions.addStandaloneCard() }, svgIcon('plus', 15), 'Ajouter une carte seule'),
    ),
    syncSection(),
    generalSection(),
    designSection(),
    ...levelSections(),
  );
  // Réglages généraux (synchro, général, design, opacités par niveau, ajouts) : seulement
  // sur la page d'accueil. Dans une catégorie ou une sous-catégorie, le panneau ne
  // montre que les outils de l'élément, avec un rappel.
  const homeHint = h('p', { class: 'muted small home-hint' },
    'Réglages généraux (synchronisation, design, fond, opacités…) : revenez à la page d’accueil.');
  panel.querySelector('.context-box').after(homeHint);
  const syncLevel = () => panel.classList.toggle('in-view', !!selection.getView());
  selection.onChange(syncLevel);
  syncLevel();
  document.getElementById('settings-btn').addEventListener('click', () => toggle());
  addEventListener('keydown', e => { if (e.key === 'Escape' && isOpen() && !document.querySelector('dialog[open]')) toggle(false); });
  store.subscribe(e => { if (e.remote || e.type === 'refresh') fillInputs(); });
}
