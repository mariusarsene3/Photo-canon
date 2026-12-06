/* Feu vert : autorisations de droit à l'image signées sur le téléphone.
   Tout reste sur l'appareil (IndexedDB). Aucun serveur, aucun compte. */
(() => {
'use strict';

const VERSION = '1.3';
const USES = [
  ['reseaux', 'Réseaux sociaux (Instagram, Facebook…)'],
  ['site', 'Site internet'],
  ['portfolio', 'Portfolio et book du photographe'],
  ['print', 'Impression : affiches, flyers, expositions'],
  ['presse', 'Presse et magazines'],
  ['pub', 'Publicité et usage commercial'],
  ['interne', 'Communication interne (journal, intranet, affichage)']
];
const TYPES = [
  ['photo', 'Photographe', ['reseaux', 'site', 'portfolio']],
  ['club', 'Club, association', ['reseaux', 'site', 'print', 'presse']],
  ['ecole', 'École, crèche', ['interne', 'site', 'print']],
  ['entreprise', 'Entreprise', ['interne', 'site', 'reseaux', 'print']]
];
const COLORS = ['#111827', '#16964F', '#1D4ED8', '#B42318', '#7C3AED', '#C2410C'];
const DUREES = [['1', '1 an'], ['3', '3 ans'], ['5', '5 ans'], ['10', '10 ans']];

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const frDate = s => { if (!s) return ''; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); };
const frStamp = t => new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const dureeLabel = k => (DUREES.find(x => x[0] === k) || DUREES[2])[1];
const frDay = d => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const expiry = (s, p) => { const d = new Date(p.at); d.setFullYear(d.getFullYear() + Number(s.duree || 5)); return d; };

function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.k); toast.k = setTimeout(() => t.classList.remove('show'), 3200); }

/* ---------- stockage : IndexedDB ---------- */
const DB = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('feuvert', 1);
      r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('seances', { keyPath: 'id' }); d.createObjectStore('signs', { keyPath: 'id' }); };
      r.onsuccess = () => { this.db = r.result; res(); };
      r.onerror = () => rej(r.error);
    });
  },
  all(store) { return new Promise((res, rej) => { const q = this.db.transaction(store).objectStore(store).getAll(); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); },
  put(store, v) { return new Promise((res, rej) => { const t = this.db.transaction(store, 'readwrite'); t.objectStore(store).put(v); t.oncomplete = res; t.onerror = () => rej(t.error); }); },
  del(store, id) { return new Promise((res, rej) => { const t = this.db.transaction(store, 'readwrite'); t.objectStore(store).delete(id); t.oncomplete = res; t.onerror = () => rej(t.error); }); }
};
const state = { seances: [], signs: [] };
const prefs = { get(k) { try { return localStorage.getItem('fv.' + k) || ''; } catch (e) { return ''; } }, set(k, v) { try { localStorage.setItem('fv.' + k, v); } catch (e) {} } };
const seanceOf = id => state.seances.find(s => s.id === id);
const signsOf = id => state.signs.filter(x => x.seance === id).sort((a, b) => b.at - a.at);
const norm = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
/* liste : une personne est « signée » si une signature la cite (par son id, sinon par son nom) */
function rosterStatus(s) {
  const signs = signsOf(s.id), kid = s.public === 'enfants';
  return (s.roster || []).map(r => {
    const p = signs.find(x => x.rosterId === r.id) || signs.find(x => norm(kid ? x.enfant : x.nom) === norm(r.nom));
    return { ...r, sign: p || null };
  });
}
const parseNames = txt => txt.split(/\r?\n/).map(l => l.replace(/[;,\t]+/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
async function putSeance(s) { await DB.put('seances', s); const i = state.seances.findIndex(x => x.id === s.id); if (i < 0) state.seances.push(s); else state.seances[i] = s; }
async function putSign(p) { await DB.put('signs', p); state.signs.push(p); }

/* ---------- texte de l'autorisation (écran et PDF) ---------- */
function docParts(s, p) {
  const nom = p.nom || '…', enf = p.enfant || '…';
  const qui = p.mineur ? `Je soussigné(e) ${nom}, agissant en qualité de représentant légal de ${enf}, mineur(e),` : `Je soussigné(e) ${nom},`;
  const objet = p.mineur ? "à photographier l'enfant" : 'à me photographier';
  const apparait = p.mineur ? "sur lesquelles l'enfant apparaît" : "sur lesquelles j'apparais";
  const quand = ({
    club: `lors des activités de « ${s.nom || '…'} » (entraînements, matchs, sorties et événements), à partir du ${frDate(s.date) || '…'}`,
    ecole: `dans le cadre des activités de « ${s.nom || '…'} » (classe, sorties, spectacles, fêtes), à partir du ${frDate(s.date) || '…'}`,
    entreprise: `dans le cadre de « ${s.nom || '…'} », le ${frDate(s.date) || '…'}`
  })[s.type] || `lors de « ${s.nom || '…'} », le ${frDate(s.date) || '…'}`;
  const intro = `${qui} autorise ${s.structure || '…'} ${objet} ${quand}${s.lieu ? ' à ' + s.lieu : ''}, et à reproduire et diffuser les photographies ${apparait}, pour les utilisations suivantes :`;
  const uses = USES.filter(u => s.uses.includes(u[0])).map(u => [u[1], p.uses.includes(u[0])]);
  const prix = s.prix === 'paye' ? `moyennant la somme de ${s.montant || '…'} €` : 'à titre gratuit';
  const cond = `Cette autorisation est valable ${dureeLabel(s.duree)} à compter de sa signature, pour une diffusion ${s.zone === 'Monde' ? 'dans le monde entier' : 'en France'}. Elle est accordée ${prix}. Les photographies ne seront ni retouchées de façon à porter atteinte à la dignité ou à la réputation de la personne, ni utilisées dans un contexte qui lui serait préjudiciable.`;
  const droits = `Je peux retirer cette autorisation pour l'avenir à tout moment en écrivant à ${s.email || '…'}. Les informations de ce formulaire (nom, e-mail, signature) servent uniquement à prouver cette autorisation et sont conservées pendant sa durée.`;
  return { intro, uses, cond, droits };
}
function sheetHTML(s, p, signed) {
  const d = docParts(s, p);
  return `<div class="sheet">${s.logo ? `<img class="logo" src="${s.logo}" alt="">` : ''}<h3 style="color:${esc(s.color || '#111')}">Autorisation de droit à l'image</h3><p class="who">${esc(s.structure || '')}${s.email ? ' · ' + esc(s.email) : ''}</p>
  <p>${esc(d.intro)}</p>
  <ul>${d.uses.map(([l, ok]) => `<li><span class="box ${ok ? 'yes' : 'no'}">${ok ? 'Oui' : 'Non'}</span>${esc(l)}</li>`).join('')}</ul>
  <p>${esc(d.cond)}</p><p>${esc(d.droits)}</p>
  ${signed ? `<div class="sign"><div>Signé le ${esc(frStamp(p.at))}<br>${esc(p.nom)}</div><img src="${p.sig}" alt="Signature de ${esc(p.nom)}"></div><p class="fine">Signature électronique simple recueillie sur l'appareil de ${esc(s.structure)}. Réf. ${esc(p.id)}</p>` : ''}</div>`;
}

/* ---------- PDF ---------- */
const newDoc = () => new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', compress: true });
function makePdf(s, p) { const doc = newDoc(); drawAuth(doc, s, p); doc.setProperties({ title: "Autorisation de droit à l'image – " + p.nom, creator: 'Feu vert' }); return doc.output('blob'); }
function makeSeancePdf(s) {
  const doc = newDoc(), list = signsOf(s.id).slice().sort((a, b) => (a.mineur ? a.enfant : a.nom).localeCompare(b.mineur ? b.enfant : b.nom, 'fr'));
  list.forEach((p, i) => { if (i) doc.addPage(); drawAuth(doc, s, p); });
  doc.setProperties({ title: "Autorisations de droit à l'image – " + s.nom, creator: 'Feu vert' }); return doc.output('blob');
}
function drawAuth(doc, s, p) {
  const d = docParts(s, p);
  const W = 210, M = 20, TW = W - 2 * M; let y = 24;
  const para = (t, size = 11, style = 'normal', gap = 4) => { doc.setFont('helvetica', style); doc.setFontSize(size); const L = doc.splitTextToSize(t, TW); doc.text(L, M, y); y += L.length * size * .42 + gap; };
  const hex = (s.color || '#111111').replace('#', ''), rgb = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) || 0);
  if (s.logo) {
    try { const pr = doc.getImageProperties(s.logo), h = 14, w = Math.min(60, h * pr.width / pr.height); doc.addImage(s.logo, 'PNG', M, y - 10, w, w * pr.height / pr.width, undefined, 'FAST'); y += 10; } catch (e) {}
  }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.setTextColor(rgb[0], rgb[1], rgb[2]);
  doc.text("Autorisation de droit à l'image", M, y); y += 3; doc.setDrawColor(rgb[0], rgb[1], rgb[2]); doc.setLineWidth(.6); doc.line(M, y, M + 24, y); doc.setLineWidth(.2); y += 7; doc.setTextColor(0);
  doc.setTextColor(100); para(`${s.structure}${s.email ? ' · ' + s.email : ''}`, 10, 'normal', 6); doc.setTextColor(0);
  para(d.intro);
  d.uses.forEach(([l, ok]) => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(ok ? 14 : 150, ok ? 107 : 150, ok ? 54 : 150);
    doc.text(ok ? 'OUI' : 'NON', M + 2, y); doc.setTextColor(0); doc.setFont('helvetica', 'normal'); doc.text(l, M + 16, y); y += 6;
  });
  y += 3; para(d.cond); para(d.droits, 11, 'normal', 8);
  doc.setDrawColor(220); doc.line(M, y, W - M, y); y += 7;
  doc.setFontSize(10); doc.setTextColor(80); doc.text(`Signé le ${frStamp(p.at)}`, M, y); doc.text(p.nom, M, y + 5);
  if (p.mineur) doc.text(`Représentant légal de ${p.enfant}`, M, y + 10);
  if (p.email) doc.text(p.email, M, y + (p.mineur ? 15 : 10));
  try { doc.addImage(p.sig, 'PNG', W - M - 70, y - 6, 70, 22, undefined, 'FAST'); } catch (e) {}
  y += 28; doc.setFontSize(8.5); doc.setTextColor(120);
  doc.text(doc.splitTextToSize(`Signature électronique simple recueillie sur l'appareil de ${s.structure}. Valable jusqu'au ${frDay(expiry(s, p))}. Référence ${p.id}. Document généré par Feu vert.`, TW), M, y);
}
const pdfName = (s, p) => `Autorisation-${p.nom.replace(/[^\p{L}\p{N}]+/gu, '-')}-${s.date || ''}.pdf`;
function downloadBlob(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
const canShareFiles = () => { try { return !!(navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.pdf', { type: 'application/pdf' })] })); } catch (e) { return false; } };
async function deliver(pid, mode) {
  const p = state.signs.find(x => x.id === pid), s = p && seanceOf(p.seance);
  if (!p || !s) return;
  if (!window.jspdf) { toast("Le générateur de PDF n'est pas encore chargé, réessayez."); return; }
  const blob = makePdf(s, p), name = pdfName(s, p);
  if (mode === 'share' && canShareFiles()) {
    try { await navigator.share({ files: [new File([blob], name, { type: 'application/pdf' })], title: "Autorisation de droit à l'image" }); }
    catch (e) { if (e && e.name !== 'AbortError') downloadBlob(blob, name); }
  } else downloadBlob(blob, name);
}

async function sendFile(blob, name, type) {
  if (canShareFiles()) {
    try { await navigator.share({ files: [new File([blob], name, { type })], title: name }); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  downloadBlob(blob, name);
}
const slug = v => String(v).replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
function seanceCsv(s) {
  const uses = USES.filter(u => s.uses.includes(u[0]));
  const cell = v => { v = String(v ?? ''); return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const head = ['Personne photographiée', 'Signataire', 'Statut', 'Signé le', 'E-mail', 'Valable jusqu\'au', ...uses.map(u => u[1].split(' (')[0])];
  const rows = [], seen = new Set();
  rosterStatus(s).forEach(r => { if (r.sign) seen.add(r.sign.id); rows.push(r.sign ? line(r.sign) : [r.nom, '', 'Pas signé', '', '', '', ...uses.map(() => '')]); });
  signsOf(s.id).filter(p => !seen.has(p.id)).forEach(p => rows.push(line(p)));
  function line(p) { return [p.mineur ? p.enfant : p.nom, p.nom, 'Signé', frStamp(p.at), p.email || '', frDay(expiry(s, p)), ...uses.map(u => p.uses.includes(u[0]) ? 'Oui' : 'Non')]; }
  return '\ufeff' + [head, ...rows].map(r => r.map(cell).join(';')).join('\r\n');
}

/* ---------- exemple ---------- */
function demoSig(seed) {
  const c = document.createElement('canvas'); c.width = 600; c.height = 200; const x = c.getContext('2d');
  let v = seed; const r = () => (v = v * 16807 % 2147483647) / 2147483647;
  x.strokeStyle = '#1B2A6B'; x.lineWidth = 4; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); x.moveTo(40, 120);
  for (let i = 0; i < 12; i++) x.quadraticCurveTo(70 + i * 38, 40 + r() * 90, 90 + i * 38, 100 + r() * 50);
  x.moveTo(80, 160); x.lineTo(470, 150); x.stroke(); return c.toDataURL('image/png');
}
async function addDemo() {
  const s = { id: uid(), created: Date.now(), demo: true, structure: 'US Mortagne Football', email: 'contact@exemple.fr', nom: 'Exemple : U11 saison 2026-2027', date: today(), lieu: 'Mortagne-au-Perche', uses: ['reseaux', 'site', 'print', 'presse'], duree: '1', zone: 'France', prix: 'gratuit', montant: '', type: 'club', public: 'enfants', logo: '', color: '#16964F',
    roster: ['Léo Martin', 'Inès Robert', 'Tom Durand', 'Jade Bernard', 'Noah Petit'].map(nom => ({ id: uid(), nom })) };
  await putSeance(s);
  const t = Date.now();
  await putSign({ id: uid(), seance: s.id, rosterId: s.roster[0].id, nom: 'Sophie Martin', mineur: true, enfant: 'Léo Martin', email: '', uses: s.uses.slice(), sig: demoSig(7), at: t - 5400e3 });
  await putSign({ id: uid(), seance: s.id, rosterId: s.roster[1].id, nom: 'Marc Robert', mineur: true, enfant: 'Inès Robert', email: '', uses: ['reseaux', 'site', 'print'], sig: demoSig(31), at: t - 3600e3 });
  return s;
}

/* ---------- icônes ---------- */
const I = {
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  chev: '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  plus: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  share: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>',
  pen: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>'
};
const MOIS = ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc'];
const initials = n => n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';
const backLink = (href, label) => `<a class="nav" href="${href}">${I.back}<span style="overflow:hidden;text-overflow:ellipsis">${esc(label)}</span></a>`;
const sw = (name, value, checked, label, sub) => `<label class="cell tap"><span class="grow"><span class="t">${esc(label)}</span>${sub ? `<span class="m">${esc(sub)}</span>` : ''}</span><span class="sw"><input type="checkbox" name="${name}" value="${value}" ${checked ? 'checked' : ''}><i></i></span></label>`;
const seg = (name, opts, cur) => `<div class="seg" role="radiogroup">${opts.map(([v, l]) => `<label><input type="radio" name="${name}" value="${v}" ${v === cur ? 'checked' : ''}>${esc(l)}</label>`).join('')}</div>`;

/* ---------- installation ---------- */
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (curRoute() === 'accueil') route(); });
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function installBanner() {
  if (standalone() || prefs.get('hideInstall')) return '';
  const msg = installEvt ? "Installez Feu vert : il marche même sans réseau." : isIOS() ? 'Pour l\'installer : <b>Partager</b>, puis <b>Sur l\'écran d\'accueil</b>.' : '';
  if (!msg) return '';
  return `<div class="banner"><img src="icons/icon-192.png" alt=""><span class="grow">${msg}</span>${installEvt ? '<button class="btn inline" id="install">Installer</button>' : ''}<button class="icon-btn" id="noinst" aria-label="Masquer">✕</button></div>`;
}

/* ---------- vues : chacune rend { top, body, dock } ---------- */
function seanceRow(s) {
  const n = signsOf(s.id).length, [y, m, d] = (s.date || today()).split('-').map(Number), rl = (s.roster || []).length;
  const count = rl ? `${rosterStatus(s).filter(r => r.sign).length}/${rl} signées` : `${n} signature${n > 1 ? 's' : ''}`;
  return `<a class="cell tap" href="#seance-${s.id}"><span class="av date"><b>${d}</b><small>${MOIS[m - 1]}</small></span><span class="grow"><span class="t">${esc(s.nom)}</span><span class="m">${s.lieu ? esc(s.lieu) + ' · ' : ''}${count}</span></span>${I.chev}</a>`;
}
function searchResults(q) {
  const k = norm(q);
  if (!k) return `<p class="section">Récentes</p><div class="group">${state.seances.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.created - a.created).map(seanceRow).join('')}</div>`;
  const ss = state.seances.filter(s => norm(s.nom + ' ' + s.lieu).includes(k));
  const ps = state.signs.filter(p => norm(p.nom + ' ' + p.enfant).includes(k)).slice(0, 30);
  const missing = [];
  state.seances.forEach(s => rosterStatus(s).forEach(r => { if (!r.sign && norm(r.nom).includes(k)) missing.push([s, r]); }));
  const pRow = p => { const s = seanceOf(p.seance); return `<a class="cell tap" href="#doc-${p.id}"><span class="av round">${esc(initials(p.mineur ? p.enfant : p.nom))}</span><span class="grow"><span class="t">${esc(p.mineur ? p.enfant : p.nom)}</span><span class="m">${s ? esc(s.nom) : ''}${p.mineur ? ' · signé par ' + esc(p.nom) : ''}</span></span>${I.chev}</a>`; };
  const mRow = ([s, r]) => `<a class="cell tap" href="#signer-${s.id}~${r.id}"><span class="av round todo">${esc(initials(r.nom))}</span><span class="grow"><span class="t">${esc(r.nom)}</span><span class="m">${esc(s.nom)} · pas encore signé</span></span><span class="go">Faire signer</span></a>`;
  const out = (ss.length ? `<p class="section">Séances</p><div class="group">${ss.map(seanceRow).join('')}</div>` : '')
    + (ps.length ? `<p class="section">Autorisations</p><div class="group">${ps.map(pRow).join('')}</div>` : '')
    + (missing.length ? `<p class="section">Pas encore signé</p><div class="group">${missing.map(mRow).join('')}</div>` : '');
  return out || `<p class="note" style="text-align:center;margin-top:24px">Aucun résultat pour « ${esc(q)} ».</p>`;
}
function vHome() {
  const list = state.seances.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.created - a.created);
  const now = new Date(), month = state.signs.filter(p => { const d = new Date(p.at); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); }).length;
  const rows = list.map(seanceRow).join('');
  const empty = `<div class="empty"><div class="traffic" aria-hidden="true"><i></i><i></i><i class="g"></i></div>
    <div class="ask" style="font-size:24px">Votre première séance</div>
    <div class="steps"><div><b>1</b>Préparez ce que vous demandez : réseaux, site, impression, durée.</div><div><b>2</b>Tendez le téléphone : la personne coche et signe du doigt.</div><div><b>3</b>Le PDF est prêt, à envoyer ou à garder.</div></div>
    <button class="btn soft inline" id="demo" style="margin-top:22px">Voir un exemple</button></div>`;
  return {
    top: { mid: 'Séances', r: `<a class="icon-btn" href="#reglages" aria-label="Réglages">${I.gear}</a>` },
    body: `${installBanner()}<h1 class="large">Séances</h1>
      ${list.length ? `<div class="stats"><div class="stat"><b>${list.length}</b><span>séance${list.length > 1 ? 's' : ''}</span></div><div class="stat"><b>${state.signs.length}</b><span>signatures</span></div><div class="stat"><b>${month}</b><span>ce mois-ci</span></div></div>
      <label class="search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input type="search" id="q" placeholder="Chercher une séance ou une personne" autocomplete="off"></label>
      <div id="results"><p class="section">Récentes</p><div class="group">${rows}</div></div>
      <p class="note">Tout reste sur ce téléphone. Gardez les PDF ou faites une sauvegarde dans les réglages.</p>` : empty}`,
    dock: `<a class="btn" href="#nouvelle">${I.plus}Nouvelle séance</a>`
  };
}
function vForm(e) {
  const t0 = TYPES.find(x => x[0] === (e ? e.type : prefs.get('type')) ) || TYPES[0];
  const on = k => e ? e.uses.includes(k) : t0[2].includes(k);
  const val = (k, d) => esc(e ? (e[k] ?? '') : d);
  const uses = USES.map(([k, l]) => sw('uses', k, on(k), l.split(' (')[0], l.includes('(') ? l.split('(')[1].replace(')', '') : '')).join('');
  const title = e ? 'Modifier la séance' : 'Nouvelle séance';
  return {
    top: { l: backLink(e ? '#seance-' + e.id : '#accueil', 'Annuler'), mid: title },
    body: `<h1 class="large">${title}</h1><p class="sub">${e ? 'Personne n\'a encore signé : tout peut être changé.' : 'Chaque personne pourra refuser une utilisation au moment de signer.'}</p>
    <form id="f" novalidate>
      <p class="section">Pour</p><div class="group">${seg('type', [['photo', 'Photo'], ['club', 'Club'], ['ecole', 'École'], ['entreprise', 'Entreprise']], t0[0])}
        <span class="seg-title">Personnes photographiées (pour les enfants, ce sont les parents qui signent)</span>${seg('public', [['adultes', 'Adultes'], ['enfants', 'Enfants']], e ? e.public || 'adultes' : 'adultes')}</div>
      <p class="section">Vous</p><div class="group">
        <label class="field"><span>Photographe ou structure</span><input type="text" id="structure" value="${val('structure', prefs.get('structure'))}" placeholder="Studio du Perche" autocomplete="organization"></label>
        <label class="field"><span>E-mail pour retirer son accord</span><input type="email" id="email" value="${val('email', prefs.get('email'))}" placeholder="contact@exemple.fr" autocomplete="email"></label></div>
      <p class="section">Séance</p><div class="group">
        <label class="field"><span>Nom</span><input type="text" id="nom" placeholder="Mariage de Camille et Léo" value="${val('nom', '')}"></label>
        <div class="two"><label class="field"><span>Date</span><input type="date" id="date" value="${val('date', today())}"></label><label class="field"><span>Lieu</span><input type="text" id="lieu" placeholder="Mortagne-au-Perche" value="${val('lieu', '')}"></label></div></div>
      <p class="section">Utilisations demandées</p><div class="group" id="usesbox">${uses}</div>
      ${e ? '' : `<p class="section">Liste des personnes <small style="font-weight:400">(facultatif)</small></p><div class="group"><label class="field"><span>Un nom par ligne : collez votre liste d'équipe, de classe ou d'invités</span><textarea id="roster" rows="5" placeholder="Léo Martin&#10;Inès Robert&#10;Tom Durand"></textarea></label></div>
      <p class="note">Vous verrez qui a signé et qui manque. Vous pourrez compléter la liste plus tard.</p>`}
      <p class="section">Conditions</p><div class="group">
        <span class="seg-title">Durée</span>${seg('duree', DUREES, e ? e.duree : '5')}
        <span class="seg-title">Diffusion</span>${seg('zone', [['France', 'France'], ['Monde', 'Monde entier']], e ? e.zone : 'France')}
        <span class="seg-title">Contrepartie</span>${seg('prix', [['gratuit', 'Gratuite'], ['paye', 'Rémunérée']], e ? e.prix : 'gratuit')}
        <label class="field" id="mwrap" ${e && e.prix === 'paye' ? '' : 'hidden'}><span>Montant en euros</span><input type="number" id="montant" min="0" step="1" inputmode="numeric" placeholder="50" value="${val('montant', '')}"></label></div>
    </form>`,
    dock: `<p class="hint" id="miss"></p><button class="btn" id="create" data-edit="${e ? e.id : ''}">${e ? 'Enregistrer' : 'Créer la séance'}</button>`
  };
}
function vSeance(id) {
  const s = seanceOf(id); if (!s) return vHome();
  const row = p => {
    const all = p.uses.length === s.uses.length;
    return `<a class="cell tap" href="#doc-${p.id}"><span class="av round">${esc(initials(p.nom))}</span><span class="grow"><span class="t">${esc(p.nom)}</span><span class="m">${p.mineur ? 'pour ' + esc(p.enfant) + ' · ' : ''}${esc(new Date(p.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }))}</span></span><span class="badge ${all ? 'b-ok' : 'b-part'}">${all ? 'Tout accepté' : p.uses.length + ' sur ' + s.uses.length}</span>${I.chev}</a>`;
  };
  const list = signsOf(id).map(row).join('');
  const chips = [frDate(s.date), s.lieu, dureeLabel(s.duree), s.zone === 'Monde' ? 'Monde entier' : 'France', s.prix === 'paye' ? s.montant + ' €' : 'Gratuite'].filter(Boolean);
  const uses = USES.filter(u => s.uses.includes(u[0])).map(u => u[1].split(' (')[0]);
  const n = signsOf(id).length, rs = rosterStatus(s), todo = rs.filter(r => !r.sign), done = rs.length - todo.length;
  const tab = prefs.get('tab') === 'done' ? 'done' : 'todo';
  const rosterHTML = rs.length ? `<p class="section">Liste · ${done} sur ${rs.length} signée${done > 1 ? 's' : ''}</p>
    <div class="meter" aria-hidden="true"><i style="width:${Math.round(100 * done / rs.length)}%"></i></div>
    <div class="seg" style="margin:10px 0 10px" id="tabs"><label><input type="radio" name="tab" value="todo" ${tab === 'todo' ? 'checked' : ''}>À faire (${todo.length})</label><label><input type="radio" name="tab" value="done" ${tab === 'done' ? 'checked' : ''}>Signées (${done})</label></div>
    <div class="group">${(tab === 'todo' ? todo : rs.filter(r => r.sign)).map(r => r.sign
      ? `<a class="cell tap" href="#doc-${r.sign.id}"><span class="av round">${esc(initials(r.nom))}</span><span class="grow"><span class="t">${esc(r.nom)}</span><span class="m">${esc(frStamp(r.sign.at))}</span></span><span class="badge ${r.sign.uses.length === s.uses.length ? 'b-ok' : 'b-part'}">${r.sign.uses.length === s.uses.length ? 'Tout accepté' : r.sign.uses.length + ' sur ' + s.uses.length}</span>${I.chev}</a>`
      : `<a class="cell tap" href="#signer-${s.id}~${r.id}"><span class="av round todo">${esc(initials(r.nom))}</span><span class="grow"><span class="t">${esc(r.nom)}</span><span class="m">Pas encore signé</span></span><span class="go">Faire signer</span></a>`).join('') || `<div class="cell"><span class="m">${tab === 'todo' ? 'Tout le monde a signé.' : 'Personne de la liste n\'a encore signé.'}</span></div>`}</div>
    <div class="row-btns">${todo.length ? '<button class="btn plain inline" id="copy">Copier les noms manquants</button>' : ''}<a class="btn plain inline" href="#liste-${s.id}">Modifier la liste</a></div>` : `<p class="section">Liste</p><div class="group"><a class="cell tap" href="#liste-${s.id}"><span class="grow"><span class="t">Ajouter une liste de noms</span><span class="m">Équipe, classe, invités : voyez qui manque</span></span>${I.chev}</a></div>`;
  const others = signsOf(id).filter(p => !rs.some(r => r.sign && r.sign.id === p.id));
  return {
    top: { l: backLink('#accueil', 'Séances'), mid: s.nom },
    body: `<h1 class="large">${esc(s.nom)}</h1><div class="chips" style="margin-top:10px">${chips.map(c => `<span class="chip">${esc(c)}</span>`).join('')}</div>
      <p class="section">Demandé : ${esc(uses.join(', '))}</p>
      ${rosterHTML}
      ${rs.length ? (others.length ? `<p class="section">Hors liste</p><div class="group">${others.map(row).join('')}</div>` : '') : `<p class="section">${n} signature${n > 1 ? 's' : ''}</p>
      ${n ? `<div class="group">${list}</div>` : '<div class="group"><div class="cell"><span class="m">Personne n\'a encore signé. Touchez « Faire signer » et tendez le téléphone.</span></div></div>'}`}
      <p class="section">Actions</p><div class="group">
        ${n ? `<button class="cell tap" id="allpdf"><span class="grow"><span class="t">Toutes les autorisations en un PDF</span><span class="m">${n} page${n > 1 ? 's' : ''}, à envoyer ou archiver</span></span>${I.chev}</button>` : ''}
        ${n || rs.length ? `<button class="cell tap" id="csv"><span class="grow"><span class="t">Tableau pour Excel</span><span class="m">Qui a signé, quoi, jusqu'à quand</span></span>${I.chev}</button>` : ''}
        ${n ? '' : `<a class="cell tap" href="#modifier-${s.id}"><span class="grow"><span class="t">Modifier la séance</span><span class="m">Possible tant que personne n'a signé</span></span>${I.chev}</a>`}
        <button class="cell tap" id="dup"><span class="grow"><span class="t">Dupliquer</span><span class="m">Mêmes réglages${rs.length ? ' et même liste' : ''}, pour la prochaine fois</span></span>${I.chev}</button>
      </div>
      <p class="section">&nbsp;</p><div class="group"><button class="cell tap danger" id="del">Supprimer la séance</button></div>`,
    dock: `<a class="btn" href="#signer-${s.id}${todo.length ? '~' + todo[0].id : ''}">${I.pen}${todo.length ? 'Faire signer : ' + esc(todo[0].nom.split(' ')[0]) : 'Faire signer quelqu\'un'}</a>`
  };
}

/* signature en trois étapes, brouillon gardé en mémoire */
let draft = null;
function vSigner(id, rosterId) {
  const s = seanceOf(id); if (!s) return vHome();
  const kid = s.public === 'enfants', rr = rosterId ? (s.roster || []).find(r => r.id === rosterId) : null;
  if (!draft || draft.seance !== id || draft.rosterId !== (rosterId || null)) draft = { seance: id, rosterId: rosterId || null, step: 1, nom: rr && !kid ? rr.nom : '', mineur: kid, enfant: rr && kid ? rr.nom : '', email: '', uses: s.uses.slice(), sig: null, lu: false };
  const prog = `<div class="progress">${[1, 2, 3].map(i => `<i class="${i <= draft.step ? 'on' : ''}"></i>`).join('')}</div>`;
  const top = { l: draft.step === 1 ? '<button class="nav" id="quit">Terminer</button>' : `<button class="nav" id="prev">${I.back}Retour</button>`, mid: 'Étape ' + draft.step + ' sur 3' };
  if (draft.step === 1) return {
    top, body: `${prog}<h1 class="ask">${kid ? 'Parent ou tuteur' : 'Qui signe ?'}</h1><p class="sub">${esc(s.structure)} vous demande votre accord pour les photos de « ${esc(s.nom)} ».</p>
    <div class="group"><label class="field"><span>${kid ? 'Votre nom et prénom (parent)' : 'Nom et prénom'}</span><input type="text" id="pnom" autocomplete="name" placeholder="Camille Martin" value="${esc(draft.nom)}"></label>
    ${kid ? '<input type="checkbox" name="mineur" value="1" checked hidden>' : sw('mineur', '1', draft.mineur, 'Je signe pour un enfant', 'en tant que parent ou tuteur')}
    <label class="field" id="ewrap" ${draft.mineur ? '' : 'hidden'}><span>Nom de l'enfant</span><input type="text" id="penf" placeholder="Léo Martin" value="${esc(draft.enfant)}"></label></div>
    <p class="section">Facultatif</p><div class="group"><label class="field"><span>Votre e-mail</span><input type="email" id="pmail" autocomplete="email" placeholder="camille@exemple.fr" value="${esc(draft.email)}"></label></div>`,
    dock: `<p class="hint" id="miss"></p><button class="btn" id="next">Continuer</button>`
  };
  if (draft.step === 2) {
    const cond = [dureeLabel(s.duree), s.zone === 'Monde' ? 'Monde entier' : 'France', s.prix === 'paye' ? s.montant + ' €' : 'Gratuit'];
    return {
      top, body: `${prog}<h1 class="ask">Ce que vous acceptez</h1><p class="sub">Désactivez ce que vous refusez. ${draft.mineur ? 'Il s\'agit des photos de ' + esc(draft.enfant) + '.' : ''}</p>
      <div class="group">${USES.filter(u => s.uses.includes(u[0])).map(([k, l]) => sw('puses', k, draft.uses.includes(k), l.split(' (')[0], l.includes('(') ? l.split('(')[1].replace(')', '') : '')).join('')}</div>
      <p class="section">Conditions</p><div class="chips" style="margin:0">${cond.map(c => `<span class="chip">${esc(c)}</span>`).join('')}</div>`,
      dock: `<p class="hint" id="miss"></p><button class="btn" id="next">Continuer</button>`
    };
  }
  return {
    top, body: `${prog}<div class="split"><div><h1 class="ask">Lire et signer</h1><p class="sub">Relisez l'autorisation, puis signez avec le doigt.</p>
      <div class="pad" id="padbox"><div class="base"></div><span class="x">×</span><canvas id="pad" aria-label="Zone de signature"></canvas><span class="ph">Signez ici</span><button type="button" class="clear" id="clear">Effacer</button></div>
      <div class="group" style="margin-top:14px">${sw('lu', '1', draft.lu, "J'ai lu et j'accepte", '')}</div></div>
      <div class="stick"><p class="section">Le document</p>${sheetHTML(s, draft, false)}</div></div>`,
    dock: `<p class="hint" id="miss"></p><button class="btn" id="sign">Signer</button>`
  };
}
function vDone(pid, fresh) {
  const p = state.signs.find(x => x.id === pid); if (!p) return vHome(); const s = seanceOf(p.seance);
  const share = canShareFiles(), first = p.nom.split(/\s+/)[0];
  const pdfBtns = `${share ? `<button class="btn" data-pdf="${p.id}" data-mode="share">${I.share}Envoyer le PDF</button>` : ''}<button class="btn ${share ? 'plain' : ''}" data-pdf="${p.id}" data-mode="dl">Télécharger le PDF</button>`;
  if (fresh) return {
    top: { mid: '' },
    body: `<div class="ok view"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="halo" cx="60" cy="60" r="58"/><circle class="disc" cx="60" cy="60" r="44"/><path class="tick" d="M41 61l13 13 26-28"/></svg>
      <h1>Feu vert</h1><p class="sub" style="margin:0 auto 18px;max-width:30ch">Merci ${esc(first)}, votre autorisation est enregistrée.</p></div>
      <div style="display:grid;gap:10px">${pdfBtns}</div>`,
    dock: (() => { const nx = rosterStatus(s).find(r => !r.sign); return `<div class="duo"><a class="btn plain" href="#seance-${s.id}">Terminer</a><a class="btn soft" href="#signer-${s.id}${nx ? '~' + nx.id : ''}" id="nextp">${nx ? 'Suivant : ' + esc(nx.nom.split(' ')[0]) : 'Personne suivante'}</a></div>`; })()
  };
  return {
    top: { l: backLink('#seance-' + s.id, s.nom), mid: p.nom },
    body: `<h1 class="large">${esc(p.nom)}</h1><div class="chips" style="margin-top:10px"><span class="chip">${esc(frStamp(p.at))}</span><span class="chip ${expiry(s, p) < new Date() ? 'late' : ''}">${expiry(s, p) < new Date() ? 'Expirée depuis le ' : 'Valable jusqu\'au '}${esc(frDay(expiry(s, p)))}</span>${p.email ? `<span class="chip">${esc(p.email)}</span>` : ''}</div>
      <p class="section">Document signé</p>${sheetHTML(s, p, true)}
      <p class="section">&nbsp;</p><div class="group"><button class="cell tap danger" id="delsign">Supprimer cette autorisation</button></div>`,
    dock: `<div class="${share ? 'duo' : ''}">${share ? `<button class="btn plain" data-pdf="${p.id}" data-mode="dl" aria-label="Télécharger">PDF</button><button class="btn" data-pdf="${p.id}" data-mode="share">${I.share}Envoyer le PDF</button>` : `<button class="btn" data-pdf="${p.id}" data-mode="dl">Télécharger le PDF</button>`}</div>`
  };
}
function vListe(id) {
  const s = seanceOf(id); if (!s) return vHome();
  const rs = rosterStatus(s);
  return {
    top: { l: backLink('#seance-' + s.id, s.nom), mid: 'Liste' },
    body: `<h1 class="large">Liste</h1><p class="sub">${rs.length} personne${rs.length > 1 ? 's' : ''}${s.public === 'enfants' ? ' (noms des enfants)' : ''}.</p>
      <p class="section">Ajouter des noms</p><div class="group"><label class="field"><span>Un nom par ligne</span><textarea id="add" rows="4" placeholder="Léo Martin&#10;Inès Robert"></textarea></label></div>
      <div class="row-btns"><button class="btn inline" id="addbtn">Ajouter</button></div>
      ${rs.length ? `<p class="section">Personnes</p><div class="group">${rs.map(r => `<div class="cell"><span class="av round ${r.sign ? '' : 'todo'}">${esc(initials(r.nom))}</span><span class="grow"><span class="t">${esc(r.nom)}</span><span class="m">${r.sign ? 'Signé' : 'Pas encore signé'}</span></span>${r.sign ? '' : `<button class="icon-btn" data-rm="${r.id}" aria-label="Retirer ${esc(r.nom)}">✕</button>`}</div>`).join('')}</div>
      <p class="note">On ne peut pas retirer une personne qui a déjà signé : supprimez d'abord son autorisation.</p>` : ''}`,
    dock: `<a class="btn" href="#seance-${s.id}">Terminé</a>`
  };
}
function vReglages() {
  return {
    top: { l: backLink('#accueil', 'Séances'), mid: 'Réglages' },
    body: `<h1 class="large">Réglages</h1>
    <p class="section">Vos documents</p><div class="group">
      <label class="cell tap" for="logoin"><span class="logo-prev">${prefs.get('logo') ? `<img src="${prefs.get('logo')}" alt="">` : 'Logo'}</span><span class="grow"><span class="t">${prefs.get('logo') ? 'Changer le logo' : 'Ajouter votre logo'}</span><span class="m">En haut de chaque autorisation</span></span>${I.chev}</label>
      <input type="file" id="logoin" accept="image/png,image/jpeg,image/webp" hidden>
      ${prefs.get('logo') ? '<button class="cell tap danger" id="logorm">Retirer le logo</button>' : ''}
      <div class="cell"><span class="grow"><span class="t">Couleur du titre</span><span class="swatches">${COLORS.map(c => `<button class="swatch ${(prefs.get('color') || '#111827') === c ? 'on' : ''}" data-color="${c}" style="background:${c}" aria-label="Couleur ${c}"></button>`).join('')}</span></span></div></div>
    <p class="note">S'applique aux nouvelles séances.</p>
    <p class="section">Sauvegarde</p><div class="group">
      <button class="cell tap" id="export"><span class="grow"><span class="t">Exporter une sauvegarde</span><span class="m">Un fichier avec toutes vos autorisations</span></span>${I.chev}</button>
      <label class="cell tap" for="imp"><span class="grow"><span class="t">Importer une sauvegarde</span><span class="m">Pour changer de téléphone</span></span>${I.chev}</label>
      <input type="file" id="imp" accept="application/json,.json" hidden></div>
    <p class="note" id="usage"></p>
    <p class="section">Confidentialité</p><div class="group prose" style="padding:14px 0 8px"><p>Feu vert ne crée pas de compte et n'envoie rien sur internet : noms, e-mails et signatures restent sur ce téléphone. Vous êtes responsable de ces données ; supprimez-les à la fin de la durée de l'autorisation.</p></div>
    <p class="section">Valeur du document</p><div class="group prose" style="padding:14px 0 8px"><p>La signature au doigt est une signature électronique simple : elle a une valeur de preuve, renforcée par la date, l'heure et le détail des utilisations acceptées. Le texte est un modèle ; il ne remplace pas un conseil juridique.</p></div>
    <p class="note">Feu vert ${VERSION} · PDF générés avec jsPDF (licence MIT).</p>`,
    dock: ''
  };
}

/* ---------- signature ---------- */
const pad = { dirty: false, data: () => null };
function setupPad() {
  const c = $('#pad'), box = $('#padbox'); let ctx, drawing = false, last = null;
  const size = () => {
    const r = c.getBoundingClientRect(), k = window.devicePixelRatio || 1;
    c.width = Math.round(r.width * k); c.height = Math.round(r.height * k); ctx = c.getContext('2d'); ctx.scale(k, k);
    ctx.lineWidth = 2.8; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = ctx.fillStyle = '#1B2A6B';
    pad.dirty = false; box.classList.remove('on'); updSign();
  };
  const pt = e => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  c.addEventListener('pointerdown', e => { e.preventDefault(); drawing = true; last = pt(e); c.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.arc(last.x, last.y, 1.3, 0, 7); ctx.fill(); });
  c.addEventListener('pointermove', e => {
    if (!drawing) return; e.preventDefault(); const q = pt(e);
    ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.quadraticCurveTo(last.x, last.y, (last.x + q.x) / 2, (last.y + q.y) / 2); ctx.lineTo(q.x, q.y); ctx.stroke(); last = q;
    if (!pad.dirty) { pad.dirty = true; box.classList.add('on'); updSign(); }
  });
  const end = () => { drawing = false; };
  c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
  $('#clear').onclick = size;
  pad.data = () => { if (!pad.dirty) return null; const o = document.createElement('canvas'), w = 600; o.width = w; o.height = Math.round(w * c.height / c.width); o.getContext('2d').drawImage(c, 0, 0, o.width, o.height); return o.toDataURL('image/png'); };
  new ResizeObserver(() => { if (!pad.dirty) size(); }).observe(box); size();
}
function readStep() {
  if (!draft) return;
  if (draft.step === 1) { draft.nom = $('#pnom').value.trim(); draft.mineur = $('input[name=mineur]').checked; draft.enfant = $('#penf').value.trim(); draft.email = $('#pmail').value.trim(); $('#ewrap').hidden = !draft.mineur; }
  if (draft.step === 2) draft.uses = [...document.querySelectorAll('input[name=puses]:checked')].map(i => i.value);
  if (draft.step === 3) draft.lu = $('input[name=lu]').checked;
}
function missing() {
  const m = [];
  if (draft.step === 1) { if (!draft.nom) m.push('votre nom'); if (draft.mineur && !draft.enfant) m.push("le nom de l'enfant"); }
  if (draft.step === 3) { if (!pad.dirty) m.push('la signature'); if (!draft.lu) m.push('la case « J\'ai lu »'); }
  return m;
}
function updSign() {
  if (!draft || !$('#miss')) return; readStep();
  const m = missing(), b = $('#next') || $('#sign');
  if (b) b.disabled = m.length > 0;
  $('#miss').textContent = m.length ? 'Il manque ' + m.join(' et ') + '.' : (draft.step === 2 && !draft.uses.length ? 'Vous refusez toutes les utilisations.' : '');
}

/* ---------- routeur ---------- */
const curRoute = () => (location.hash || '#accueil').slice(1);
function route() {
  const h = curRoute(); let v;
  if (h === 'nouvelle') v = vForm(null);
  else if (h === 'reglages') v = vReglages();
  else if (h.startsWith('seance-')) v = vSeance(h.slice(7));
  else if (h.startsWith('signer-')) { const [sid, rid] = h.slice(7).split('~'); v = vSigner(sid, rid); }
  else if (h.startsWith('liste-')) v = vListe(h.slice(6));
  else if (h.startsWith('modifier-')) { const s = seanceOf(h.slice(9)); v = s && !signsOf(s.id).length ? vForm(s) : vHome(); }
  else if (h.startsWith('ok-')) v = vDone(h.slice(3), true);
  else if (h.startsWith('doc-')) v = vDone(h.slice(4), false);
  else v = vHome();
  if (!h.startsWith('signer-')) draft = null;
  $('#topin').innerHTML = `<div class="l">${v.top.l || ''}</div><div class="mid">${esc(v.top.mid || '')}</div><div class="r">${v.top.r || ''}</div>`;
  $('#app').innerHTML = `<div class="wrap ${h.startsWith('signer-') && draft && draft.step === 3 ? 'wide' : ''} view">${v.body}</div>`;
  $('#dock').innerHTML = v.dock ? `<div class="dock"><div class="wrap">${v.dock}</div></div>` : '';
  window.scrollTo(0, 0); onScroll(); bind(h);
}
function onScroll() { $('#top').classList.toggle('scrolled', scrollY > 36); }
function twoTap(btn, label, fn) { btn.onclick = () => { if (btn.dataset.sure) fn(); else { btn.dataset.sure = 1; btn.textContent = label; } }; }
function bind(h) {
  document.querySelectorAll('[data-pdf]').forEach(b => b.onclick = () => deliver(b.dataset.pdf, b.dataset.mode));
  const inst = $('#install'); if (inst) inst.onclick = async () => { installEvt.prompt(); await installEvt.userChoice.catch(() => {}); installEvt = null; route(); };
  const noi = $('#noinst'); if (noi) noi.onclick = () => { prefs.set('hideInstall', '1'); route(); };

  const f = $('#f');
  if (f) {
    f.addEventListener('change', e => {
      $('#mwrap').hidden = f.querySelector('input[name=prix]:checked').value !== 'paye';
      if (e.target.name === 'type') { const t = TYPES.find(x => x[0] === e.target.value); f.querySelectorAll('input[name=uses]').forEach(i => { i.checked = t[2].includes(i.value); }); if (e.target.value === 'ecole') f.querySelector('input[name=public][value=enfants]').checked = true; }
    });
    $('#create').onclick = async () => {
      const v = id => $('#' + id).value.trim(), uses = [...f.querySelectorAll('input[name=uses]:checked')].map(i => i.value), miss = [];
      if (!v('structure')) miss.push('votre nom'); if (!/^\S+@\S+\.\S+$/.test(v('email'))) miss.push('un e-mail valide'); if (!v('nom')) miss.push('le nom de la séance'); if (!uses.length) miss.push('une utilisation');
      const prix = f.querySelector('input[name=prix]:checked').value; if (prix === 'paye' && !v('montant')) miss.push('le montant');
      if (miss.length) { $('#miss').textContent = 'Il manque ' + miss.join(', ') + '.'; return; }
      const type = f.querySelector('input[name=type]:checked').value, editId = $('#create').dataset.edit;
      prefs.set('structure', v('structure')); prefs.set('email', v('email')); prefs.set('type', type);
      if (editId) {
        const s = seanceOf(editId);
        Object.assign(s, { structure: v('structure'), email: v('email'), nom: v('nom'), date: v('date') || s.date, lieu: v('lieu'), uses, duree: f.querySelector('input[name=duree]:checked').value, zone: f.querySelector('input[name=zone]:checked').value, prix, montant: v('montant'), type, public: f.querySelector('input[name=public]:checked').value });
        try { await putSeance(s); toast('Séance modifiée.'); location.hash = 'seance-' + s.id; } catch (err) { toast("Impossible d'enregistrer."); }
        return;
      }
      const s = { id: uid(), created: Date.now(), structure: v('structure'), email: v('email'), nom: v('nom'), date: v('date') || today(), lieu: v('lieu'), uses, duree: f.querySelector('input[name=duree]:checked').value, zone: f.querySelector('input[name=zone]:checked').value, prix, montant: v('montant'),
        type, public: f.querySelector('input[name=public]:checked').value, roster: parseNames($('#roster').value).map(nom => ({ id: uid(), nom })), logo: prefs.get('logo'), color: prefs.get('color') || '#111111' };
      try { await putSeance(s); location.hash = 'seance-' + s.id; } catch (err) { toast("Impossible d'enregistrer sur cet appareil."); }
    };
  }
  const del = $('#del');
  if (del) twoTap(del, 'Toucher encore pour tout supprimer', async () => {
    const id = h.slice(7);
    for (const p of signsOf(id)) await DB.del('signs', p.id);
    await DB.del('seances', id);
    state.signs = state.signs.filter(x => x.seance !== id); state.seances = state.seances.filter(s => s.id !== id);
    location.hash = 'accueil'; toast('Séance supprimée.');
  });
  const ds = $('#delsign');
  if (ds) twoTap(ds, 'Toucher encore pour supprimer', async () => {
    const pid = h.slice(4), p = state.signs.find(x => x.id === pid);
    await DB.del('signs', pid); state.signs = state.signs.filter(x => x.id !== pid); location.hash = 'seance-' + p.seance; toast('Autorisation supprimée.');
  });
  const np = $('#nextp'); if (np) np.onclick = () => { draft = null; };
  const q = $('#q');
  if (q) q.oninput = () => { $('#results').innerHTML = searchResults(q.value); };
  const dm = $('#demo'); if (dm) dm.onclick = async () => { try { const s = await addDemo(); location.hash = 'seance-' + s.id; } catch (e) { toast("Impossible de créer l'exemple."); } };
  if (h.startsWith('seance-')) {
    const s = seanceOf(h.slice(7));
    const ap = $('#allpdf'); if (ap) ap.onclick = () => { if (!window.jspdf) return toast('Le PDF se prépare, réessayez.'); sendFile(makeSeancePdf(s), `Autorisations-${slug(s.nom)}.pdf`, 'application/pdf'); };
    const cv = $('#csv'); if (cv) cv.onclick = () => sendFile(new Blob([seanceCsv(s)], { type: 'text/csv' }), `Autorisations-${slug(s.nom)}.csv`, 'text/csv');
    const du = $('#dup');
    if (du) du.onclick = async () => {
      const c = { ...s, id: uid(), created: Date.now(), date: today(), demo: false, nom: s.nom.replace(/^Exemple : /, '') + ' (copie)', roster: (s.roster || []).map(r => ({ id: uid(), nom: r.nom })) };
      await putSeance(c); toast('Séance dupliquée : pensez à la renommer.'); location.hash = 'modifier-' + c.id;
    };
  }
  const tabs = $('#tabs'); if (tabs) tabs.onchange = e => { prefs.set('tab', e.target.value); route(); };
  const cp = $('#copy');
  if (cp) cp.onclick = async () => {
    const s = seanceOf(h.slice(7)), names = rosterStatus(s).filter(r => !r.sign).map(r => r.nom).join('\n');
    try { await navigator.clipboard.writeText(names); toast('Noms copiés : collez-les dans un message.'); } catch (e) { toast("Copie impossible ici."); }
  };
  if (h.startsWith('liste-')) {
    const s = seanceOf(h.slice(6));
    $('#addbtn').onclick = async () => { const names = parseNames($('#add').value); if (!names.length) return; s.roster = (s.roster || []).concat(names.map(nom => ({ id: uid(), nom }))); await putSeance(s); toast(names.length + ' nom' + (names.length > 1 ? 's' : '') + ' ajouté' + (names.length > 1 ? 's' : '') + '.'); route(); };
    document.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => { s.roster = s.roster.filter(r => r.id !== b.dataset.rm); await putSeance(s); route(); });
  }
  const li = $('#logoin');
  if (li) {
    li.onchange = async e => {
      const file = e.target.files[0]; if (!file) return;
      try {
        const url = URL.createObjectURL(file), img = new Image(); img.src = url; await img.decode();
        const k = Math.min(1, 480 / img.width, 200 / img.height), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        prefs.set('logo', c.toDataURL('image/png')); toast('Logo enregistré.'); route();
      } catch (err) { toast("Cette image n'a pas pu être lue."); }
    };
    const rm = $('#logorm'); if (rm) rm.onclick = () => { try { localStorage.removeItem('fv.logo'); } catch (e) {} route(); };
    document.querySelectorAll('[data-color]').forEach(b => b.onclick = () => { prefs.set('color', b.dataset.color); route(); });
  }

  $('#app').oninput = null; $('#app').onchange = null;
  if (h.startsWith('signer-') && draft) {
    const app = $('#app');
    app.oninput = updSign; app.onchange = updSign;
    if (draft.step === 3) setupPad();
    updSign();
    const q = $('#quit'); if (q) twoTap(q, 'Confirmer', () => { draft = null; location.hash = 'seance-' + h.slice(7).split('~')[0]; });
    const pv = $('#prev'); if (pv) pv.onclick = () => { readStep(); draft.step--; route(); };
    const nx = $('#next'); if (nx) nx.onclick = () => { readStep(); if (missing().length) return; draft.step++; route(); };
    const sg = $('#sign');
    if (sg) sg.onclick = async () => {
      readStep(); if (missing().length) return;
      const p = { id: uid(), seance: draft.seance, rosterId: draft.rosterId, nom: draft.nom, mineur: draft.mineur, enfant: draft.enfant, email: draft.email, uses: draft.uses.slice(), sig: pad.data(), at: Date.now() };
      try { await putSign(p); draft = null; try { navigator.vibrate && navigator.vibrate([30, 40, 60]); } catch (e) {} location.hash = 'ok-' + p.id; } catch (err) { toast("Impossible d'enregistrer la signature."); }
    };
  }

  const ex = $('#export');
  if (ex) {
    ex.onclick = () => { downloadBlob(new Blob([JSON.stringify({ app: 'feu-vert', version: 1, exported: Date.now(), ...state })], { type: 'application/json' }), `feu-vert-sauvegarde-${today()}.json`); toast('Sauvegarde exportée.'); };
    $('#imp').onchange = async e => {
      const file = e.target.files[0]; if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        if (data.app !== 'feu-vert' || !Array.isArray(data.seances) || !Array.isArray(data.signs)) throw new Error('format');
        let n = 0;
        for (const s of data.seances) if (s && typeof s.id === 'string' && !seanceOf(s.id)) await putSeance(s);
        for (const p of data.signs) if (p && typeof p.id === 'string' && !state.signs.some(x => x.id === p.id) && typeof p.sig === 'string' && p.sig.startsWith('data:image/png')) { await putSign(p); n++; }
        toast(`${n} autorisation${n > 1 ? 's' : ''} importée${n > 1 ? 's' : ''}.`);
      } catch (err) { toast("Ce fichier n'est pas une sauvegarde Feu vert."); }
      e.target.value = '';
    };
    if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(r => { const u = $('#usage'); if (u) u.textContent = `${state.signs.length} autorisation${state.signs.length > 1 ? 's' : ''} sur ce téléphone · ${(r.usage / 1048576).toFixed(1)} Mo utilisés.`; });
  }
}

/* ---------- démarrage ---------- */
(async () => {
  try {
    await DB.open();
    state.seances = await DB.all('seances'); state.signs = await DB.all('signs');
  } catch (e) {
    $('#app').innerHTML = '<div class="wrap"><div class="empty">Ce navigateur bloque le stockage (navigation privée ?). Ouvrez Feu vert normalement pour l\'utiliser.</div></div>';
    return;
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  addEventListener('hashchange', route); addEventListener('scroll', onScroll, { passive: true }); route();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
})();
