/* Autorisations photo : autorisations de droit à l'image signées sur le téléphone.
   Tout reste sur l'appareil (IndexedDB). Aucun serveur, aucun compte. */
(() => {
'use strict';

const VERSION = '2.0';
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
function makePdf(s, p) { const doc = newDoc(); drawAuth(doc, s, p); doc.setProperties({ title: "Autorisation de droit à l'image – " + p.nom, creator: 'Autorisations photo' }); return doc.output('blob'); }
function makeSeancePdf(s) {
  const doc = newDoc(), list = signsOf(s.id).slice().sort((a, b) => (a.mineur ? a.enfant : a.nom).localeCompare(b.mineur ? b.enfant : b.nom, 'fr'));
  list.forEach((p, i) => { if (i) doc.addPage(); drawAuth(doc, s, p); });
  doc.setProperties({ title: "Autorisations de droit à l'image – " + s.nom, creator: 'Autorisations photo' }); return doc.output('blob');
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
  doc.text(doc.splitTextToSize(`Signature électronique simple recueillie sur l'appareil de ${s.structure}. Valable jusqu'au ${frDay(expiry(s, p))}. Référence ${p.id}. `, TW), M, y);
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

/* ---------- interface : composants natifs iOS ---------- */
const I = {
  chev: '<svg class="chev" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  back: '<svg viewBox="0 0 12 21" width="12" height="21" aria-hidden="true"><path d="M10.5 1.5L1.5 10.5l9 9" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  check: '<svg class="ck" viewBox="0 0 16 13" aria-hidden="true"><path d="M1.5 7l4.5 4.5L14.5 1.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  plus: '<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M10 3v14M3 10h14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
  gear: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  share: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7.5 7.5L12 3l4.5 4.5M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>',
  ico: {
    pdf: ['#FF3B30', '<path d="M7 3h7l4 4v14H7z M14 3v4h4" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/>'],
    table: ['#34C759', '<rect x="4" y="5" width="16" height="14" rx="2" fill="none" stroke="#fff" stroke-width="1.8"/><path d="M4 10h16M10 5v14" stroke="#fff" stroke-width="1.8"/>'],
    list: ['#FF9500', '<path d="M9 7h10M9 12h10M9 17h10" stroke="#fff" stroke-width="1.9" stroke-linecap="round"/><circle cx="5" cy="7" r="1.3" fill="#fff"/><circle cx="5" cy="12" r="1.3" fill="#fff"/><circle cx="5" cy="17" r="1.3" fill="#fff"/>'],
    edit: ['#8E8E93', '<path d="M5 19l1-4L16 5l3 3L9 18z" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/>'],
    copy: ['#007AFF', '<rect x="8" y="8" width="11" height="11" rx="2" fill="none" stroke="#fff" stroke-width="1.8"/><path d="M5 15V6a1 1 0 0 1 1-1h9" fill="none" stroke="#fff" stroke-width="1.8"/>'],
    logo: ['#5856D6', '<rect x="4" y="5" width="16" height="14" rx="2" fill="none" stroke="#fff" stroke-width="1.8"/><circle cx="9.5" cy="10" r="1.8" fill="#fff"/><path d="M5 18l5-5 3 3 2-2 4 4" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/>'],
    save: ['#007AFF', '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19h14" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>'],
    open: ['#34C759', '<path d="M12 20V9M7.5 13.5L12 9l4.5 4.5M5 5h14" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>'],
    lock: ['#8E8E93', '<rect x="6" y="11" width="12" height="9" rx="2" fill="#fff"/><path d="M9 11V8a3 3 0 0 1 6 0v3" fill="none" stroke="#fff" stroke-width="1.9"/>'],
    doc: ['#8E8E93', '<path d="M7 3h10v18H7z M10 8h4M10 12h4M10 16h2" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>']
  }
};
const icon = k => `<span class="ico" style="background:${I.ico[k][0]}"><svg viewBox="0 0 24 24" width="18" height="18">${I.ico[k][1]}</svg></span>`;
const initials = n => String(n).split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';
const first = n => String(n).split(/\s+/)[0];
const backBtn = (href, label) => `<a class="nb-back" href="${href}">${I.back}<span>${esc(label)}</span></a>`;
const row = (o) => {
  const tag = o.href ? 'a' : o.id || o.btn ? 'button' : 'div';
  const attrs = (o.href ? ` href="${o.href}"` : '') + (o.id ? ` id="${o.id}"` : '') + (o.data || '') + (tag === 'button' ? ' type="button"' : '');
  return `<${tag} class="r${o.href || o.id || o.btn ? ' tap' : ''}${o.cls ? ' ' + o.cls : ''}"${attrs}>${o.icon || ''}<span class="r-main"><span class="r-t">${o.t}</span>${o.sub ? `<span class="r-s">${o.sub}</span>` : ''}</span>${o.val ? `<span class="r-v">${o.val}</span>` : ''}${o.end || ''}${o.href && !o.noChev ? I.chev : ''}</${tag}>`;
};
const sw = (id, on) => `<span class="sw"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}><i></i></span>`;
const seg = (name, opts, cur) => `<div class="seg" role="radiogroup">${opts.map(([v, l]) => `<label><input type="radio" name="${name}" value="${v}" ${v === cur ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div>`;
function modal(title, html) {
  const m = document.createElement('div'); m.className = 'modal'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
  m.innerHTML = `<div class="sheetw"><div class="mhd"><span></span><b>${esc(title)}</b><button class="tb" type="button">OK</button></div><div class="mbody">${html}</div></div>`;
  document.body.appendChild(m); requestAnimationFrame(() => m.classList.add('on'));
  const close = () => { m.classList.remove('on'); setTimeout(() => m.remove(), 280); };
  m.querySelector('.tb').onclick = close; m.onclick = e => { if (e.target === m) close(); };
}
const evOrder = () => state.seances.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.created - a.created);
function evRow(s) {
  const rs = rosterStatus(s), n = signsOf(s.id).length;
  const done = rs.filter(r => r.sign).length, full = rs.length && done === rs.length;
  const val = rs.length ? (full ? `<span class="okv">${I.check}${rs.length}</span>` : `${done}/${rs.length}`) : String(n);
  return row({ href: '#e-' + s.id, t: esc(s.nom), sub: esc([frDate(s.date), s.lieu].filter(Boolean).join(' · ')), val });
}

/* ---------- installation ---------- */
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (curRoute() === 'accueil') route(); });
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function installBanner() {
  if (standalone() || prefs.get('hideInstall') || !(installEvt || isIOS())) return '';
  return `<div class="list tip">${row({ t: 'Installer l\'appli', sub: installEvt ? 'Elle marche même sans réseau.' : 'Touchez Partager, puis « Sur l\'écran d\'accueil ».', end: `${installEvt ? '<button class="pill" id="install" type="button">Installer</button>' : ''}<button class="x" id="noinst" type="button" aria-label="Masquer">✕</button>` })}</div>`;
}

/* ---------- écrans : chacun renvoie { nav, body, bar } ---------- */
function vHome() {
  const list = evOrder();
  const next = list[0];
  const empty = `<div class="empty"><div class="emoji" aria-hidden="true">${icon('doc').replace('class="ico"', 'class="ico big"')}</div>
    <h2>Aucun événement</h2><p>Créez un événement, puis tendez le téléphone : chaque personne coche ce qu'elle accepte et signe du doigt.</p>
    <button class="tlink" id="demo" type="button">Voir un exemple</button></div>`;
  return {
    nav: { title: 'Événements', r: `<a class="nb-icon" href="#reglages" aria-label="Réglages">${I.gear}</a><a class="nb-icon" href="#nouvel" aria-label="Nouvel événement">${I.plus}</a>` },
    body: `<h1 class="lt">Événements</h1>${installBanner()}
      ${list.length ? `<label class="search"><svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><circle cx="8.5" cy="8.5" r="6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M13 13l5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><input type="search" id="q" placeholder="Rechercher" autocomplete="off"></label>
      <div id="results"><div class="list">${list.map(evRow).join('')}</div></div>` : empty}`,
    bar: next ? `<a class="btn" href="#signer-${next.id}${nextTodo(next)}">Faire signer</a><p class="bar-s">${esc(next.nom)}</p>` : `<a class="btn" href="#nouvel">Créer un événement</a>`
  };
}
const nextTodo = s => { const t = rosterStatus(s).find(r => !r.sign); return t ? '~' + t.id : ''; };
function searchResults(q) {
  const k = norm(q);
  if (!k) return `<div class="list">${evOrder().map(evRow).join('')}</div>`;
  const ev = state.seances.filter(s => norm(s.nom + ' ' + s.lieu).includes(k));
  const ps = state.signs.filter(p => norm(p.nom + ' ' + p.enfant).includes(k)).slice(0, 30);
  const todo = []; state.seances.forEach(s => rosterStatus(s).forEach(r => { if (!r.sign && norm(r.nom).includes(k)) todo.push([s, r]); }));
  const out = (ev.length ? `<p class="hd">Événements</p><div class="list">${ev.map(evRow).join('')}</div>` : '')
    + (ps.length ? `<p class="hd">Signées</p><div class="list">${ps.map(p => row({ href: '#doc-' + p.id, icon: `<span class="av">${esc(initials(p.mineur ? p.enfant : p.nom))}</span>`, t: esc(p.mineur ? p.enfant : p.nom), sub: esc((seanceOf(p.seance) || {}).nom || '') })).join('')}</div>` : '')
    + (todo.length ? `<p class="hd">Pas encore signé</p><div class="list">${todo.map(([s, r]) => row({ href: `#signer-${s.id}~${r.id}`, icon: `<span class="av off">${esc(initials(r.nom))}</span>`, t: esc(r.nom), sub: esc(s.nom), val: '<span class="tint">Faire signer</span>', noChev: true })).join('')}</div>` : '');
  return out || `<p class="ft c">Aucun résultat.</p>`;
}

function vForm(e) {
  const t0 = TYPES.find(x => x[0] === (e ? e.type : prefs.get('type'))) || TYPES[0];
  const has = k => e ? e.uses.includes(k) : t0[2].includes(k);
  const me = prefs.get('structure') && prefs.get('email');
  const uses = USES.map(([k, l]) => `<label class="r tap chk"><span class="r-main"><span class="r-t">${esc(l.split(' (')[0])}</span>${l.includes('(') ? `<span class="r-s">${esc(l.split('(')[1].replace(')', ''))}</span>` : ''}</span><input type="checkbox" name="uses" value="${k}" ${has(k) ? 'checked' : ''}>${I.check}</label>`).join('');
  const condSum = () => '';
  return {
    nav: { l: `<a class="nb-txt" href="${e ? '#e-' + e.id : '#accueil'}">Annuler</a>`, title: e ? 'Modifier' : 'Nouvel événement', r: `<button class="nb-txt b" id="save" type="button">${e ? 'OK' : 'Créer'}</button>` },
    body: `<form id="f" novalidate>
      <div class="list mt">
        <label class="r in"><input type="text" id="nom" placeholder="Nom de l'événement" value="${esc(e ? e.nom : '')}" autocomplete="off"></label>
        <label class="r in"><span class="r-t lbl">Date</span><input type="date" id="date" value="${esc(e ? e.date : today())}"></label>
        <label class="r in"><span class="r-t lbl">Lieu</span><input type="text" id="lieu" placeholder="Facultatif" value="${esc(e ? e.lieu : '')}"></label>
      </div>
      <p class="hd">Qui est photographié ?</p>
      <div class="list p8">${seg('public', [['adultes', 'Des adultes'], ['enfants', 'Des enfants']], e ? e.public || 'adultes' : 'adultes')}</div>
      <p class="ft">Pour des enfants, ce sont les parents qui signent.</p>
      ${e ? '' : `<p class="hd">Liste des personnes</p>
      <div class="list"><label class="r in"><textarea id="roster" rows="3" placeholder="Facultatif. Un nom par ligne : collez votre liste d'équipe, de classe ou d'invités."></textarea></label></div>
      <p class="ft">Vous verrez qui a signé et qui manque.</p>`}
      <p class="hd">Vous</p>
      <div class="list ${me && !e ? 'collapsed' : ''}" id="mebox">
        ${me && !e ? row({ id: 'meopen', t: esc(prefs.get('structure')), sub: esc(prefs.get('email')), val: 'Modifier' }) : ''}
        <label class="r in"><span class="r-t lbl">Nom</span><input type="text" id="structure" placeholder="Studio, club, école…" value="${esc(e ? e.structure : prefs.get('structure'))}" autocomplete="organization"></label>
        <label class="r in"><span class="r-t lbl">E-mail</span><input type="email" id="email" placeholder="contact@exemple.fr" value="${esc(e ? e.email : prefs.get('email'))}" autocomplete="email"></label>
      </div>
      <p class="ft">Apparaît sur l'autorisation. L'e-mail sert à retirer son accord.</p>
      <p class="hd">Ce que vous demandez</p>
      <div class="list">${uses}</div>
      <div class="list mt">
        <div class="r col"><span class="r-t">Durée</span>${seg('duree', DUREES, e ? e.duree : '5')}</div>
        <div class="r col"><span class="r-t">Diffusion</span>${seg('zone', [['France', 'France'], ['Monde', 'Monde entier']], e ? e.zone : 'France')}</div>
        <div class="r col"><span class="r-t">Contrepartie</span>${seg('prix', [['gratuit', 'Gratuite'], ['paye', 'Payée']], e ? e.prix : 'gratuit')}</div>
        <label class="r in" id="mwrap" ${e && e.prix === 'paye' ? '' : 'hidden'}><span class="r-t lbl">Montant</span><input type="number" id="montant" min="0" inputmode="numeric" placeholder="€" value="${esc(e ? e.montant : '')}"></label>
      </div>
      <p class="ft" id="miss"></p>
    </form>`,
    bar: ''
  };
}

function vEvent(id) {
  const s = seanceOf(id); if (!s) return vHome();
  const rs = rosterStatus(s), todo = rs.filter(r => !r.sign), done = rs.length - todo.length, n = signsOf(id).length;
  const tab = prefs.get('tab') === 'done' ? 'done' : 'todo';
  const signRow = p => { const all = p.uses.length === s.uses.length; return row({ href: '#doc-' + p.id, icon: `<span class="av">${esc(initials(p.mineur ? p.enfant : p.nom))}</span>`, t: esc(p.mineur ? p.enfant : p.nom), sub: esc(p.mineur ? 'Signé par ' + p.nom : frStamp(p.at)), val: all ? '' : `<span class="warn">${p.uses.length}/${s.uses.length}</span>` }); };
  const meta = [frDate(s.date), s.lieu].filter(Boolean).join(' · ');
  const people = rs.length ? `
      <div class="pad0">${seg('tab', [['todo', `À faire (${todo.length})`], ['done', `Signées (${done})`]], tab)}</div>
      <div class="list mt8">${tab === 'todo'
        ? (todo.map(r => row({ href: `#signer-${s.id}~${r.id}`, icon: `<span class="av off">${esc(initials(r.nom))}</span>`, t: esc(r.nom), val: '<span class="tint">Signer</span>', noChev: true })).join('') || `<div class="r"><span class="r-main"><span class="r-s">Tout le monde a signé.</span></span></div>`)
        : (rs.filter(r => r.sign).map(r => signRow(r.sign)).join('') || `<div class="r"><span class="r-main"><span class="r-s">Personne n'a encore signé.</span></span></div>`)}</div>`
    : `<p class="hd">${n} signature${n > 1 ? 's' : ''}</p><div class="list">${signsOf(id).map(signRow).join('') || '<div class="r"><span class="r-main"><span class="r-s">Personne n\'a encore signé.</span></span></div>'}</div>`;
  const others = rs.length ? signsOf(id).filter(p => !rs.some(r => r.sign && r.sign.id === p.id)) : [];
  const nx = todo[0];
  return {
    nav: { l: backBtn('#accueil', 'Événements'), title: s.nom },
    body: `<h1 class="lt">${esc(s.nom)}</h1><p class="lt-s">${esc(meta)}</p>
      ${rs.length ? `<div class="stat"><span class="big">${done}</span><span class="of"> sur ${rs.length} signées</span><div class="track"><i style="width:${Math.round(100 * done / rs.length)}%"></i></div></div>` : ''}
      ${people}
      ${others.length ? `<p class="hd">Hors liste</p><div class="list">${others.map(signRow).join('')}</div>` : ''}
      <div class="list mt">
        ${n ? row({ id: 'allpdf', icon: icon('pdf'), t: 'Toutes les autorisations', sub: `Un PDF de ${n} page${n > 1 ? 's' : ''}` }) : ''}
        ${n || rs.length ? row({ id: 'csv', icon: icon('table'), t: 'Tableau Excel', sub: 'Qui a signé, quoi, jusqu\'à quand' }) : ''}
        ${todo.length ? row({ id: 'copy', icon: icon('copy'), t: 'Copier les noms manquants', sub: 'Pour relancer par message' }) : ''}
        ${row({ href: '#liste-' + s.id, icon: icon('list'), t: rs.length ? 'Modifier la liste' : 'Ajouter une liste de noms' })}
        ${n ? '' : row({ href: '#modifier-' + s.id, icon: icon('edit'), t: 'Modifier l\'événement' })}
        ${row({ id: 'dup', icon: icon('copy'), t: 'Dupliquer', sub: 'Mêmes réglages, pour la prochaine fois' })}
      </div>
      <p class="hd">Ce qui est demandé</p>
      <div class="list">${row({ t: esc(USES.filter(u => s.uses.includes(u[0])).map(u => u[1].split(' (')[0]).join(', ')), sub: esc([dureeLabel(s.duree), s.zone === 'Monde' ? 'monde entier' : 'France', s.prix === 'paye' ? s.montant + ' €' : 'gratuit'].join(' · ')) })}</div>
      <div class="list mt">${row({ id: 'del', t: 'Supprimer l\'événement', cls: 'danger' })}</div>`,
    bar: `<a class="btn" href="#signer-${s.id}${nx ? '~' + nx.id : ''}">${nx ? 'Faire signer ' + esc(first(nx.nom)) : 'Faire signer'}</a>`
  };
}

/* --- signature : 3 écrans, une question par écran --- */
let draft = null;
function vSigner(id, rosterId) {
  const s = seanceOf(id); if (!s) return vHome();
  const kid = s.public === 'enfants', rr = rosterId ? (s.roster || []).find(r => r.id === rosterId) : null;
  if (!draft || draft.seance !== id || draft.rosterId !== (rosterId || null)) draft = { seance: id, rosterId: rosterId || null, step: 1, nom: rr && !kid ? rr.nom : '', mineur: kid, enfant: rr && kid ? rr.nom : '', email: '', uses: s.uses.slice(), sig: null, lu: false };
  const who = draft.mineur ? (draft.enfant || "l'enfant") : 'vous';
  const nav = { l: draft.step === 1 ? '<button class="nb-txt" id="quit" type="button">Annuler</button>' : `<button class="nb-back" id="prev" type="button">${I.back}<span>Retour</span></button>`, title: `${draft.step} sur 3` };
  const head = `<div class="org">${s.logo ? `<img src="${s.logo}" alt="">` : `<span class="av sm">${esc(initials(s.structure))}</span>`}<span>${esc(s.structure)}</span></div><div class="steps">${[1, 2, 3].map(i => `<i class="${i <= draft.step ? 'on' : ''}"></i>`).join('')}</div>`;
  if (draft.step === 1) return {
    nav, body: `${head}<h1 class="q">${kid && rr ? `Vous signez pour ${esc(rr.nom)}` : 'Qui signe ?'}</h1>
      <p class="q-s">Autorisation photo pour « ${esc(s.nom)} ».</p>
      <div class="list">
        <label class="r in"><input type="text" id="pnom" autocomplete="name" placeholder="${kid ? 'Votre nom et prénom (parent)' : 'Votre nom et prénom'}" value="${esc(draft.nom)}"></label>
        ${kid ? (rr ? '' : `<label class="r in"><input type="text" id="penf" placeholder="Nom et prénom de l'enfant" value="${esc(draft.enfant)}"></label>`) : row({ t: 'Je signe pour un enfant', end: sw('mineur', draft.mineur) })}
        ${!kid ? `<label class="r in" id="ewrap" ${draft.mineur ? '' : 'hidden'}><input type="text" id="penf" placeholder="Nom et prénom de l'enfant" value="${esc(draft.enfant)}"></label>` : ''}
      </div>
      <div class="list mt"><label class="r in"><input type="email" id="pmail" autocomplete="email" placeholder="E-mail (facultatif, pour recevoir le PDF)" value="${esc(draft.email)}"></label></div>`,
    bar: `<button class="btn" id="next" type="button">Continuer</button><p class="bar-s warn" id="miss"></p>`
  };
  if (draft.step === 2) {
    const items = USES.filter(u => s.uses.includes(u[0])).map(([k, l]) => `<label class="r tap chk big"><span class="r-main"><span class="r-t">${esc(l.split(' (')[0])}</span>${l.includes('(') ? `<span class="r-s">${esc(l.split('(')[1].replace(')', ''))}</span>` : ''}</span><input type="checkbox" name="puses" value="${k}" ${draft.uses.includes(k) ? 'checked' : ''}>${I.check}</label>`).join('');
    return {
      nav, body: `${head}<h1 class="q">Où peut-on publier les photos ${draft.mineur ? 'de ' + esc(first(who)) : 'de vous'} ?</h1>
        <p class="q-s">Touchez une ligne pour la retirer.</p>
        <div class="list">${items}</div>
        <p class="ft">Pendant ${esc(dureeLabel(s.duree))}, ${s.zone === 'Monde' ? 'dans le monde entier' : 'en France'}, ${s.prix === 'paye' ? 'contre ' + esc(s.montant) + ' €' : 'sans contrepartie'}. Vous pouvez retirer votre accord à tout moment.</p>`,
      bar: `<button class="btn" id="next" type="button">Continuer</button><p class="bar-s" id="miss"></p>`
    };
  }
  return {
    nav, body: `${head}<h1 class="q">Signez ici</h1><p class="q-s">${esc(draft.nom)}${draft.mineur ? ', pour ' + esc(draft.enfant) : ''}</p>
      <div class="pad" id="padbox"><canvas id="pad" aria-label="Zone de signature"></canvas><div class="line"></div><span class="ph">Signez avec le doigt</span><button type="button" class="pill clear" id="clear">Effacer</button></div>
      <div class="list mt">
        <label class="r tap chk"><span class="r-main"><span class="r-t">J'ai lu l'autorisation</span></span><input type="checkbox" id="lu" ${draft.lu ? 'checked' : ''}>${I.check}</label>
        ${row({ id: 'read', t: '<span class="tint">Lire l\'autorisation</span>' })}
      </div>`,
    bar: `<button class="btn" id="sign" type="button">Signer</button><p class="bar-s warn" id="miss"></p>`
  };
}
function vDone(pid) {
  const p = state.signs.find(x => x.id === pid); if (!p) return vHome(); const s = seanceOf(p.seance);
  const nx = rosterStatus(s).find(r => !r.sign);
  const items = USES.filter(u => s.uses.includes(u[0])).map(([k, l]) => row({ t: esc(l.split(' (')[0]), end: p.uses.includes(k) ? `<span class="yes">${I.check}</span>` : '<span class="no">Refusé</span>' })).join('');
  return {
    nav: { title: '' },
    body: `<div class="done"><svg class="ok" viewBox="0 0 96 96" aria-hidden="true"><circle cx="48" cy="48" r="46"/><path d="M28 49l13 13 27-28"/></svg>
      <h1 class="q c">C'est signé</h1><p class="q-s c">Merci ${esc(first(p.nom))}${p.mineur ? ', ' + esc(first(p.enfant)) + ' est en règle' : ''}.</p></div>
      <div class="list">${items}</div>
      <div class="list mt">${row({ href: '#doc-' + p.id, t: 'Voir le document' })}</div>`,
    bar: `<a class="btn" href="#signer-${s.id}${nx ? '~' + nx.id : ''}" id="nextp">${nx ? 'Suivant : ' + esc(nx.nom) : 'Personne suivante'}</a><a class="btn plain" href="#e-${s.id}">Terminé</a>`
  };
}
function vDoc(pid) {
  const p = state.signs.find(x => x.id === pid); if (!p) return vHome(); const s = seanceOf(p.seance);
  const exp = expiry(s, p), late = exp < new Date();
  return {
    nav: { l: backBtn('#e-' + s.id, s.nom.length > 16 ? 'Retour' : s.nom), title: p.mineur ? p.enfant : p.nom, r: canShareFiles() ? `<button class="nb-icon" data-pdf="${p.id}" data-mode="share" type="button" aria-label="Partager le PDF">${I.share}</button>` : '' },
    body: `<h1 class="lt">${esc(p.mineur ? p.enfant : p.nom)}</h1><p class="lt-s">${p.mineur ? 'Signé par ' + esc(p.nom) + ' · ' : ''}${esc(frStamp(p.at))}</p>
      <div class="list">${row({ t: late ? 'Expirée' : 'Valable', val: `<span class="${late ? 'warn' : ''}">${late ? 'depuis le ' : 'jusqu\'au '}${esc(frDay(exp))}</span>` })}${p.email ? row({ t: 'E-mail', val: esc(p.email) }) : ''}</div>
      <p class="hd">Document</p>${sheetHTML(s, p, true)}
      <div class="list mt">${row({ id: 'delsign', t: 'Supprimer cette autorisation', cls: 'danger' })}</div>`,
    bar: `<button class="btn" data-pdf="${p.id}" data-mode="${canShareFiles() ? 'share' : 'dl'}" type="button">${canShareFiles() ? 'Envoyer le PDF' : 'Télécharger le PDF'}</button>`
  };
}
function vListe(id) {
  const s = seanceOf(id); if (!s) return vHome();
  const rs = rosterStatus(s);
  return {
    nav: { l: backBtn('#e-' + s.id, 'Retour'), title: 'Liste' },
    body: `<h1 class="lt">Liste</h1><p class="lt-s">${rs.length} personne${rs.length > 1 ? 's' : ''}${s.public === 'enfants' ? ' (noms des enfants)' : ''}</p>
      <div class="list"><label class="r in"><textarea id="add" rows="3" placeholder="Ajouter des noms, un par ligne"></textarea></label>${row({ id: 'addbtn', t: '<span class="tint">Ajouter</span>' })}</div>
      ${rs.length ? `<p class="hd">Personnes</p><div class="list">${rs.map(r => row({ icon: `<span class="av ${r.sign ? '' : 'off'}">${esc(initials(r.nom))}</span>`, t: esc(r.nom), sub: r.sign ? 'Signé' : 'Pas encore signé', end: r.sign ? '' : `<button class="x" data-rm="${r.id}" type="button" aria-label="Retirer ${esc(r.nom)}">✕</button>` })).join('')}</div>
      <p class="ft">Pour retirer une personne qui a signé, supprimez d'abord son autorisation.</p>` : ''}`,
    bar: ''
  };
}
function vReglages() {
  const logo = prefs.get('logo');
  return {
    nav: { l: backBtn('#accueil', 'Événements'), title: 'Réglages' },
    body: `<h1 class="lt">Réglages</h1>
      <p class="hd">Vos autorisations</p>
      <div class="list">
        <label class="r tap" for="logoin">${logo ? `<span class="ico logo"><img src="${logo}" alt=""></span>` : icon('logo')}<span class="r-main"><span class="r-t">${logo ? 'Changer le logo' : 'Ajouter votre logo'}</span></span>${I.chev}</label>
        ${logo ? row({ id: 'logorm', t: 'Retirer le logo', cls: 'danger' }) : ''}
        <div class="r col"><span class="r-t">Couleur du titre</span><span class="swatches">${COLORS.map(c => `<button class="swatch ${(prefs.get('color') || '#111827') === c ? 'on' : ''}" data-color="${c}" style="background:${c}" type="button" aria-label="Couleur ${c}"></button>`).join('')}</span></div>
      </div><input type="file" id="logoin" accept="image/png,image/jpeg,image/webp" hidden>
      <p class="ft">S'applique aux nouveaux événements.</p>
      <p class="hd">Sauvegarde</p>
      <div class="list">
        ${row({ id: 'export', icon: icon('save'), t: 'Exporter une sauvegarde' })}
        <label class="r tap" for="imp">${icon('open')}<span class="r-main"><span class="r-t">Importer une sauvegarde</span></span>${I.chev}</label>
      </div><input type="file" id="imp" accept="application/json,.json" hidden>
      <p class="ft" id="usage"></p>
      <p class="hd">Confidentialité</p>
      <div class="list">${row({ icon: icon('lock'), t: 'Tout reste sur ce téléphone', sub: 'Pas de compte, rien n\'est envoyé sur internet. Vous êtes responsable de ces données et devez les supprimer à la fin de la durée.' })}
      ${row({ icon: icon('doc'), t: 'Valeur du document', sub: 'Signature électronique simple : valeur de preuve, renforcée par la date, l\'heure et le détail des accords. Modèle de texte, pas un conseil juridique.' })}</div>
      <p class="ft c">Version ${VERSION} · PDF : jsPDF (MIT)</p>`,
    bar: ''
  };
}

/* ---------- signature au doigt ---------- */
const pad = { dirty: false, data: () => null };
function setupPad() {
  const c = $('#pad'), box = $('#padbox'); let ctx, drawing = false, last = null;
  const size = () => {
    const r = c.getBoundingClientRect(), k = window.devicePixelRatio || 1;
    c.width = Math.round(r.width * k); c.height = Math.round(r.height * k); ctx = c.getContext('2d'); ctx.scale(k, k);
    ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = ctx.fillStyle = '#111';
    pad.dirty = false; box.classList.remove('on'); updSign();
  };
  const pt = e => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  c.addEventListener('pointerdown', e => { e.preventDefault(); drawing = true; last = pt(e); c.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.arc(last.x, last.y, 1.2, 0, 7); ctx.fill(); });
  c.addEventListener('pointermove', e => {
    if (!drawing) return; e.preventDefault(); const q = pt(e);
    ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(q.x, q.y); ctx.stroke(); last = q;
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
  if (draft.step === 1) {
    draft.nom = $('#pnom').value.trim(); draft.email = $('#pmail').value.trim();
    const m = $('#mineur'); if (m) { draft.mineur = m.checked; $('#ewrap').hidden = !draft.mineur; }
    const en = $('#penf'); if (en) draft.enfant = en.value.trim();
  }
  if (draft.step === 2) draft.uses = [...document.querySelectorAll('input[name=puses]:checked')].map(i => i.value);
  if (draft.step === 3) draft.lu = $('#lu').checked;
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

/* ---------- navigation ---------- */
const curRoute = () => (location.hash || '#accueil').slice(1);
function route() {
  const h = curRoute(); let v;
  if (h === 'nouvel') v = vForm(null);
  else if (h === 'reglages') v = vReglages();
  else if (h.startsWith('e-')) v = vEvent(h.slice(2));
  else if (h.startsWith('signer-')) { const [sid, rid] = h.slice(7).split('~'); v = vSigner(sid, rid); }
  else if (h.startsWith('ok-')) v = vDone(h.slice(3));
  else if (h.startsWith('doc-')) v = vDoc(h.slice(4));
  else if (h.startsWith('liste-')) v = vListe(h.slice(6));
  else if (h.startsWith('modifier-')) { const s = seanceOf(h.slice(9)); v = s && !signsOf(s.id).length ? vForm(s) : vHome(); }
  else v = vHome();
  if (!h.startsWith('signer-')) draft = null;
  document.body.classList.toggle('signing', h.startsWith('signer-') || h.startsWith('ok-'));
  $('#nb').innerHTML = `<div class="nb-l">${v.nav.l || ''}</div><div class="nb-t">${esc(v.nav.title || '')}</div><div class="nb-r">${v.nav.r || ''}</div>`;
  $('#app').innerHTML = `<div class="view">${v.body}</div>`;
  $('#bar').innerHTML = v.bar ? `<div class="bar-in">${v.bar}</div>` : '';
  $('#bar').hidden = !v.bar;
  window.scrollTo(0, 0); onScroll(); bind(h);
}
function onScroll() { document.body.classList.toggle('scrolled', scrollY > 30); }
function twoTap(btn, label, fn) { btn.onclick = () => { if (btn.dataset.sure) fn(); else { btn.dataset.sure = 1; const t = btn.querySelector('.r-t') || btn; t.textContent = label; } }; }
function bind(h) {
  document.querySelectorAll('[data-pdf]').forEach(b => b.onclick = () => deliver(b.dataset.pdf, b.dataset.mode));
  const inst = $('#install'); if (inst) inst.onclick = async () => { installEvt.prompt(); await installEvt.userChoice.catch(() => {}); installEvt = null; route(); };
  const noi = $('#noinst'); if (noi) noi.onclick = () => { prefs.set('hideInstall', '1'); route(); };
  const q = $('#q'); if (q) q.oninput = () => { $('#results').innerHTML = searchResults(q.value); };
  const dm = $('#demo'); if (dm) dm.onclick = async () => { try { const s = await addDemo(); location.hash = 'e-' + s.id; } catch (e) { toast("Impossible de créer l'exemple."); } };

  const f = $('#f');
  if (f) {
    const mo = $('#meopen'); if (mo) mo.onclick = () => $('#mebox').classList.remove('collapsed');
    f.onchange = () => { $('#mwrap').hidden = f.querySelector('input[name=prix]:checked').value !== 'paye'; };
    $('#save').onclick = async () => {
      const v = id => ($('#' + id) ? $('#' + id).value.trim() : ''), uses = [...f.querySelectorAll('input[name=uses]:checked')].map(i => i.value), miss = [];
      if (!v('nom')) miss.push("le nom de l'événement"); if (!v('structure')) miss.push('votre nom'); if (!/^\S+@\S+\.\S+$/.test(v('email'))) miss.push('un e-mail valide'); if (!uses.length) miss.push('une utilisation');
      const prix = f.querySelector('input[name=prix]:checked').value; if (prix === 'paye' && !v('montant')) miss.push('le montant');
      if (miss.length) { $('#miss').textContent = 'Il manque ' + miss.join(', ') + '.'; $('#miss').classList.add('warn'); if (!v('structure') || !v('email')) $('#mebox').classList.remove('collapsed'); $('#miss').scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
      prefs.set('structure', v('structure')); prefs.set('email', v('email'));
      const base = { structure: v('structure'), email: v('email'), nom: v('nom'), date: v('date') || today(), lieu: v('lieu'), uses, duree: f.querySelector('input[name=duree]:checked').value, zone: f.querySelector('input[name=zone]:checked').value, prix, montant: v('montant'), public: f.querySelector('input[name=public]:checked').value };
      const editId = h.startsWith('modifier-') ? h.slice(9) : '';
      try {
        if (editId) { const s = Object.assign(seanceOf(editId), base); await putSeance(s); toast('Modifié.'); location.hash = 'e-' + s.id; return; }
        const s = Object.assign({ id: uid(), created: Date.now(), type: base.public === 'enfants' ? 'club' : 'photo', roster: parseNames($('#roster').value).map(nom => ({ id: uid(), nom })), logo: prefs.get('logo'), color: prefs.get('color') || '#111827' }, base);
        await putSeance(s); location.hash = 'e-' + s.id;
      } catch (err) { toast("Impossible d'enregistrer sur cet appareil."); }
    };
  }

  if (h.startsWith('e-')) {
    const s = seanceOf(h.slice(2)); if (!s) return;
    const tb = document.querySelector('input[name=tab]'); if (tb) document.querySelectorAll('input[name=tab]').forEach(i => i.onchange = () => { prefs.set('tab', i.value); route(); });
    const ap = $('#allpdf'); if (ap) ap.onclick = () => { if (!window.jspdf) return toast('Le PDF se prépare, réessayez.'); sendFile(makeSeancePdf(s), `Autorisations-${slug(s.nom)}.pdf`, 'application/pdf'); };
    const cv = $('#csv'); if (cv) cv.onclick = () => sendFile(new Blob([seanceCsv(s)], { type: 'text/csv' }), `Autorisations-${slug(s.nom)}.csv`, 'text/csv');
    const cp = $('#copy'); if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(rosterStatus(s).filter(r => !r.sign).map(r => r.nom).join('\n')); toast('Noms copiés.'); } catch (e) { toast('Copie impossible ici.'); } };
    const du = $('#dup'); if (du) du.onclick = async () => { const c = { ...s, id: uid(), created: Date.now(), date: today(), demo: false, nom: s.nom.replace(/^Exemple : /, '') + ' (copie)', roster: (s.roster || []).map(r => ({ id: uid(), nom: r.nom })) }; await putSeance(c); toast('Dupliqué : renommez-le.'); location.hash = 'modifier-' + c.id; };
    const del = $('#del'); if (del) twoTap(del, 'Toucher encore pour supprimer', async () => {
      for (const p of signsOf(s.id)) await DB.del('signs', p.id);
      await DB.del('seances', s.id); state.signs = state.signs.filter(x => x.seance !== s.id); state.seances = state.seances.filter(x => x.id !== s.id);
      location.hash = 'accueil'; toast('Événement supprimé.');
    });
  }
  const ds = $('#delsign');
  if (ds) twoTap(ds, 'Toucher encore pour supprimer', async () => { const pid = h.slice(4), p = state.signs.find(x => x.id === pid); await DB.del('signs', pid); state.signs = state.signs.filter(x => x.id !== pid); location.hash = 'e-' + p.seance; toast('Autorisation supprimée.'); });
  const np = $('#nextp'); if (np) np.onclick = () => { draft = null; };

  $('#app').oninput = null; $('#app').onchange = null;
  if (h.startsWith('signer-') && draft) {
    $('#app').oninput = updSign; $('#app').onchange = updSign;
    if (draft.step === 3) { setupPad(); $('#read').onclick = () => { readStep(); modal("Autorisation", sheetHTML(seanceOf(draft.seance), draft, false)); }; }
    updSign();
    const qt = $('#quit'); if (qt) twoTap(qt, 'Confirmer', () => { draft = null; location.hash = 'e-' + h.slice(7).split('~')[0]; });
    const pv = $('#prev'); if (pv) pv.onclick = () => { readStep(); draft.step--; route(); };
    const nx = $('#next'); if (nx) nx.onclick = () => { readStep(); if (missing().length) return; draft.step++; route(); };
    const sg = $('#sign');
    if (sg) sg.onclick = async () => {
      readStep(); if (missing().length) return;
      const p = { id: uid(), seance: draft.seance, rosterId: draft.rosterId, nom: draft.nom, mineur: draft.mineur, enfant: draft.enfant, email: draft.email, uses: draft.uses.slice(), sig: pad.data(), at: Date.now() };
      try { await putSign(p); draft = null; try { navigator.vibrate && navigator.vibrate([30, 40, 60]); } catch (e) {} location.hash = 'ok-' + p.id; } catch (err) { toast("Impossible d'enregistrer la signature."); }
    };
  }
  if (h.startsWith('liste-')) {
    const s = seanceOf(h.slice(6));
    $('#addbtn').onclick = async () => { const names = parseNames($('#add').value); if (!names.length) return; s.roster = (s.roster || []).concat(names.map(nom => ({ id: uid(), nom }))); await putSeance(s); toast(names.length + ' ajouté' + (names.length > 1 ? 's' : '') + '.'); route(); };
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
  const ex = $('#export');
  if (ex) {
    ex.onclick = () => { downloadBlob(new Blob([JSON.stringify({ app: 'feu-vert', version: 1, exported: Date.now(), ...state })], { type: 'application/json' }), `sauvegarde-autorisations-${today()}.json`); toast('Sauvegarde exportée.'); };
    $('#imp').onchange = async e => {
      const file = e.target.files[0]; if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        if (data.app !== 'feu-vert' || !Array.isArray(data.seances) || !Array.isArray(data.signs)) throw new Error('format');
        let n = 0;
        for (const s of data.seances) if (s && typeof s.id === 'string' && !seanceOf(s.id)) await putSeance(s);
        for (const p of data.signs) if (p && typeof p.id === 'string' && !state.signs.some(x => x.id === p.id) && typeof p.sig === 'string' && p.sig.startsWith('data:image/png')) { await putSign(p); n++; }
        toast(`${n} autorisation${n > 1 ? 's' : ''} importée${n > 1 ? 's' : ''}.`);
      } catch (err) { toast("Ce fichier n'est pas une sauvegarde valide."); }
      e.target.value = '';
    };
    if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(r => { const u = $('#usage'); if (u) u.textContent = `${state.signs.length} autorisation${state.signs.length > 1 ? 's' : ''} · ${(r.usage / 1048576).toFixed(1)} Mo utilisés`; });
  }
}

/* ---------- démarrage ---------- */
(async () => {
  try { await DB.open(); state.seances = await DB.all('seances'); state.signs = await DB.all('signs'); }
  catch (e) { $('#app').innerHTML = '<p class="ft c" style="margin-top:40vh">Ce navigateur bloque le stockage (navigation privée ?). Ouvrez l\'appli normalement.</p>'; return; }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if (/^#seance-/.test(location.hash)) location.replace('#e-' + location.hash.slice(8));
  addEventListener('hashchange', route); addEventListener('scroll', onScroll, { passive: true }); route();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
})();
