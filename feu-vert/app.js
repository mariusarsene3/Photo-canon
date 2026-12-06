/* Feu vert : autorisations de droit à l'image signées sur le téléphone.
   Tout reste sur l'appareil (IndexedDB). Aucun serveur, aucun compte. */
(() => {
'use strict';

const VERSION = '1.0';
const USES = [
  ['reseaux', 'Réseaux sociaux (Instagram, Facebook…)'],
  ['site', 'Site internet'],
  ['portfolio', 'Portfolio et book du photographe'],
  ['print', 'Impression : affiches, flyers, expositions'],
  ['presse', 'Presse et magazines'],
  ['pub', 'Publicité et usage commercial']
];
const DUREES = [['1', '1 an'], ['3', '3 ans'], ['5', '5 ans'], ['10', '10 ans']];

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const frDate = s => { if (!s) return ''; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); };
const frStamp = t => new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const dureeLabel = k => (DUREES.find(x => x[0] === k) || DUREES[2])[1];

function toast(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toast.k); toast.k = setTimeout(() => t.hidden = true, 3500); }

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
async function putSeance(s) { await DB.put('seances', s); const i = state.seances.findIndex(x => x.id === s.id); if (i < 0) state.seances.push(s); else state.seances[i] = s; }
async function putSign(p) { await DB.put('signs', p); state.signs.push(p); }

/* ---------- texte de l'autorisation (écran et PDF) ---------- */
function docParts(s, p) {
  const nom = p.nom || '…', enf = p.enfant || '…';
  const qui = p.mineur ? `Je soussigné(e) ${nom}, agissant en qualité de représentant légal de ${enf}, mineur(e),` : `Je soussigné(e) ${nom},`;
  const objet = p.mineur ? "à photographier l'enfant" : 'à me photographier';
  const apparait = p.mineur ? "sur lesquelles l'enfant apparaît" : "sur lesquelles j'apparais";
  const intro = `${qui} autorise ${s.structure || '…'} ${objet} lors de « ${s.nom || '…'} », le ${frDate(s.date) || '…'}${s.lieu ? ' à ' + s.lieu : ''}, et à reproduire et diffuser les photographies ${apparait}, pour les utilisations suivantes :`;
  const uses = USES.filter(u => s.uses.includes(u[0])).map(u => [u[1], p.uses.includes(u[0])]);
  const prix = s.prix === 'paye' ? `moyennant la somme de ${s.montant || '…'} €` : 'à titre gratuit';
  const cond = `Cette autorisation est valable ${dureeLabel(s.duree)} à compter de sa signature, pour une diffusion ${s.zone === 'Monde' ? 'dans le monde entier' : 'en France'}. Elle est accordée ${prix}. Les photographies ne seront ni retouchées de façon à porter atteinte à la dignité ou à la réputation de la personne, ni utilisées dans un contexte qui lui serait préjudiciable.`;
  const droits = `Je peux retirer cette autorisation pour l'avenir à tout moment en écrivant à ${s.email || '…'}. Les informations de ce formulaire (nom, e-mail, signature) servent uniquement à prouver cette autorisation et sont conservées pendant sa durée.`;
  return { intro, uses, cond, droits };
}
function sheetHTML(s, p, signed) {
  const d = docParts(s, p);
  return `<div class="sheet">${signed ? '<div class="stamp">✓ Signée</div>' : ''}
  <h3>Autorisation de droit à l'image</h3><p class="sub">${esc(s.structure || '')}${s.email ? ' · ' + esc(s.email) : ''}</p>
  <p>${esc(d.intro)}</p>
  <ul>${d.uses.map(([l, ok]) => `<li><span class="box ${ok ? 'yes' : 'no'}">${ok ? 'Oui' : 'Non'}</span>${esc(l)}</li>`).join('')}</ul>
  <p>${esc(d.cond)}</p><p>${esc(d.droits)}</p>
  <div class="sign"><div>${signed ? `Signé le ${esc(frStamp(p.at))}<br>${esc(p.nom)}` : 'Signature'}</div>${p.sig ? `<img src="${p.sig}" alt="Signature de ${esc(p.nom)}">` : '<span class="blank">en attente</span>'}</div>
  ${signed ? `<p class="fine">Signature électronique simple recueillie sur l'appareil de ${esc(s.structure)}. Réf. ${esc(p.id)}</p>` : ''}</div>`;
}

/* ---------- PDF ---------- */
function makePdf(s, p) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true }), d = docParts(s, p);
  const W = 210, M = 20, TW = W - 2 * M; let y = 24;
  const para = (t, size = 11, style = 'normal', gap = 4) => { doc.setFont('helvetica', style); doc.setFontSize(size); const L = doc.splitTextToSize(t, TW); doc.text(L, M, y); y += L.length * size * .42 + gap; };
  doc.setProperties({ title: "Autorisation de droit à l'image – " + p.nom, creator: 'Feu vert' });
  doc.setFillColor(23, 154, 82); doc.circle(M + 3, y - 3, 3, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(90); doc.text('Feu vert', M + 9, y - 1.5); doc.setTextColor(0); y += 8;
  para("Autorisation de droit à l'image", 18, 'bold', 2);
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
  doc.text(doc.splitTextToSize(`Signature électronique simple recueillie sur l'appareil de ${s.structure}. Référence ${p.id}. Document généré par Feu vert.`, TW), M, y);
  return doc.output('blob');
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

/* ---------- installation ---------- */
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (curRoute() === 'accueil') route(); });
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function installBanner() {
  if (standalone() || prefs.get('hideInstall')) return '';
  if (installEvt) return `<div class="banner"><span>Installez Feu vert sur votre écran d'accueil : il marche même sans réseau.</span><div class="row"><button class="btn small" id="install">Installer</button><button class="btn ghost small" id="noinst">Plus tard</button></div></div>`;
  if (isIOS()) return `<div class="banner"><span>Pour l'installer : touchez <b>Partager</b> puis <b>Sur l'écran d'accueil</b>.</span><button class="btn ghost small" id="noinst">Compris</button></div>`;
  return '';
}

/* ---------- vues ---------- */
function home() {
  const cards = state.seances.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.created - a.created).map(s => {
    const n = signsOf(s.id).length;
    return `<a class="card" href="#seance-${s.id}"><b>${esc(s.nom)}</b><span class="meta">${esc(frDate(s.date))}${s.lieu ? ' · ' + esc(s.lieu) : ''}</span><span class="count"><span class="dot"></span>${n} autorisation${n > 1 ? 's' : ''} signée${n > 1 ? 's' : ''}</span></a>`;
  }).join('');
  const empty = `<div class="empty"><b>Comment ça marche</b><br>1. Créez une séance : ce que vous demandez, pour combien de temps.<br>2. Tendez le téléphone : la personne coche et signe du doigt.<br>3. Le PDF est prêt, à envoyer ou à garder.</div>`;
  return `<section class="view">${installBanner()}<h1>Vos séances</h1><p class="lead">Préparez l'autorisation une fois, puis faites signer chaque personne sur ce téléphone.</p>
  <div class="row" style="margin-bottom:22px"><a class="btn" href="#nouvelle">+ Nouvelle séance</a></div>
  <div class="cards">${cards || empty}</div>
  <p class="note">Tout reste sur cet appareil : rien n'est envoyé sur internet. Pensez à garder les PDF ou à faire une sauvegarde dans les réglages.</p></section>`;
}
function form() {
  const u = USES.map(([k, l], i) => `<label class="check"><input type="checkbox" name="uses" value="${k}" ${i < 3 ? 'checked' : ''}>${esc(l)}</label>`).join('');
  const d = DUREES.map(([k, l]) => `<label><input type="radio" name="duree" value="${k}" ${k === '5' ? 'checked' : ''}>${l}</label>`).join('');
  return `<section class="view"><a class="back" href="#accueil">← Séances</a><h1>Nouvelle séance</h1><p class="lead">Ce que vous demandez à chaque personne. Elle pourra refuser une utilisation au moment de signer.</p>
  <form id="f" class="panel" novalidate>
    <div class="two"><label class="f">Vous (photographe ou structure)<input type="text" id="structure" value="${esc(prefs.get('structure'))}" placeholder="Studio du Perche" autocomplete="organization"></label>
    <label class="f">E-mail de contact <small>pour retirer son accord</small><input type="email" id="email" value="${esc(prefs.get('email'))}" placeholder="contact@exemple.fr" autocomplete="email"></label></div>
    <label class="f">Nom de la séance<input type="text" id="nom" placeholder="Mariage de Camille et Léo"></label>
    <div class="two"><label class="f">Date<input type="date" id="date" value="${today()}"></label><label class="f">Lieu<input type="text" id="lieu" placeholder="Mortagne-au-Perche"></label></div>
    <fieldset><legend>Utilisations demandées</legend><div class="checks">${u}</div></fieldset>
    <fieldset><legend>Durée</legend><div class="seg">${d}</div></fieldset>
    <fieldset><legend>Diffusion</legend><div class="seg"><label><input type="radio" name="zone" value="France" checked>France</label><label><input type="radio" name="zone" value="Monde">Monde entier</label></div></fieldset>
    <fieldset><legend>Contrepartie</legend><div class="seg"><label><input type="radio" name="prix" value="gratuit" checked>Gratuite</label><label><input type="radio" name="prix" value="paye">Rémunérée</label></div>
      <label class="f" id="mwrap" hidden style="margin-top:10px">Montant en euros<input type="number" id="montant" min="0" step="1" inputmode="numeric" placeholder="50"></label></fieldset>
    <p class="missing" id="miss"></p>
    <button class="btn" type="submit" style="width:100%">Créer la séance</button>
  </form></section>`;
}
function seance(id) {
  const s = seanceOf(id); if (!s) return home();
  const share = canShareFiles();
  const list = signsOf(id).map(p => `<div class="item"><div><div class="who">${esc(p.nom)}${p.mineur ? ' <span class="meta">pour ' + esc(p.enfant) + '</span>' : ''}</div><div class="meta">${esc(frStamp(p.at))} · ${p.uses.length}/${s.uses.length} utilisation${s.uses.length > 1 ? 's' : ''} acceptée${p.uses.length > 1 ? 's' : ''}</div></div>
  <div class="row"><a class="btn ghost small" href="#doc-${p.id}">Voir</a><button class="btn small" data-pdf="${p.id}" data-mode="${share ? 'share' : 'dl'}">PDF</button></div></div>`).join('');
  const uses = USES.filter(u => s.uses.includes(u[0])).map(u => u[1].split(' (')[0]).join(', ');
  return `<section class="view"><a class="back" href="#accueil">← Séances</a>
  <h1>${esc(s.nom)}</h1><p class="lead">${esc(frDate(s.date))}${s.lieu ? ' · ' + esc(s.lieu) : ''} · ${esc(uses)} · ${dureeLabel(s.duree)}</p>
  <div class="row" style="margin-bottom:24px"><a class="btn" href="#signer-${s.id}">Faire signer quelqu'un</a></div>
  <h2>Signatures</h2><div class="list">${list || '<div class="empty">Personne n\'a encore signé.</div>'}</div>
  <p class="note"><button class="btn danger small" id="del">Supprimer la séance et ses autorisations</button></p></section>`;
}
function signer(id) {
  const s = seanceOf(id); if (!s) return home();
  const u = USES.filter(x => s.uses.includes(x[0])).map(([k, l]) => `<label class="check"><input type="checkbox" name="puses" value="${k}" checked>${esc(l)}</label>`).join('');
  return `<section class="view"><button class="back btn ghost small" id="quit" type="button">Terminer</button><h1>Autorisation</h1><p class="lead">${esc(s.structure)} vous demande votre accord pour utiliser les photos de « ${esc(s.nom)} ».</p>
  <div class="split"><form id="g" class="panel" novalidate>
    <label class="f">Votre nom et prénom<input type="text" id="pnom" autocomplete="name" placeholder="Camille Martin"></label>
    <label class="check" style="margin-bottom:14px"><input type="checkbox" id="mineur">La personne photographiée est mineure</label>
    <label class="f" id="ewrap" hidden>Nom de l'enfant<input type="text" id="penf" placeholder="Léo Martin"></label>
    <fieldset><legend>J'accepte ces utilisations</legend><div class="checks">${u}</div></fieldset>
    <label class="f">Votre e-mail <small>facultatif</small><input type="email" id="pmail" autocomplete="email" placeholder="camille@exemple.fr"></label>
    <span class="legend">Signez avec le doigt</span>
    <div class="sig" id="sig"><div class="line"></div><canvas id="pad" aria-label="Zone de signature"></canvas><span class="hint" id="hint">Signez ici</span></div>
    <div class="row" style="justify-content:flex-end;margin:8px 0 14px"><button type="button" class="btn ghost small" id="clear">Effacer</button></div>
    <label class="check" style="margin-bottom:12px"><input type="checkbox" id="lu">J'ai lu l'autorisation et je la signe</label>
    <p class="missing" id="miss2"></p>
    <button class="btn" type="submit" id="go" style="width:100%">Signer</button>
  </form><div id="live"></div></div></section>`;
}
function signed(pid, fresh) {
  const p = state.signs.find(x => x.id === pid); if (!p) return home(); const s = seanceOf(p.seance);
  const share = canShareFiles();
  return `<section class="view">${fresh ? '' : `<a class="back" href="#seance-${s.id}">← ${esc(s.nom)}</a>`}
  <div class="split"><div class="done panel"><span class="light" aria-hidden="true"></span><h1 style="font-size:32px">${fresh ? 'Feu vert' : 'Autorisation'}</h1><p class="lead" style="margin-inline:auto">Autorisation de ${esc(p.nom)} enregistrée sur cet appareil.</p>
  <div class="row" style="justify-content:center">${share ? `<button class="btn" data-pdf="${p.id}" data-mode="share">Envoyer le PDF</button>` : ''}<button class="btn ${share ? 'ghost' : ''}" data-pdf="${p.id}" data-mode="dl">Télécharger le PDF</button></div>
  ${fresh ? `<div class="row" style="justify-content:center;margin-top:12px"><a class="btn ghost" href="#signer-${s.id}">Personne suivante</a><a class="btn ghost" href="#seance-${s.id}">Terminer</a></div>` : `<p class="note"><button class="btn danger small" id="delsign">Supprimer cette autorisation</button></p>`}</div>
  <div>${sheetHTML(s, p, true)}</div></div></section>`;
}
function reglages() {
  return `<section class="view prose"><a class="back" href="#accueil">← Séances</a><h1>Réglages</h1>
  <h2>Sauvegarde</h2><p>Vos autorisations sont rangées dans ce téléphone. Faites une sauvegarde de temps en temps et gardez-la ailleurs (ordinateur, cloud). Elle sert aussi à changer de téléphone.</p>
  <div class="row"><button class="btn" id="export">Exporter une sauvegarde</button><label class="btn ghost" for="imp">Importer une sauvegarde</label><input type="file" id="imp" accept="application/json,.json" hidden></div>
  <p class="meta" id="usage" style="margin-top:10px"></p>
  <h2>Confidentialité</h2><p>Feu vert ne crée pas de compte et n'envoie rien sur internet : les noms, e-mails et signatures restent sur cet appareil. Le photographe ou la structure qui fait signer est responsable de ces données et doit les supprimer à la fin de la durée de l'autorisation.</p>
  <h2>Valeur du document</h2><p>La signature au doigt est une signature électronique simple : elle a une valeur de preuve, renforcée par la date, l'heure et le détail des utilisations acceptées. Le texte est un modèle à adapter si besoin ; il ne remplace pas un conseil juridique.</p>
  <p class="note">Feu vert ${VERSION}. Génération des PDF : jsPDF (licence MIT).</p></section>`;
}

/* ---------- signature ---------- */
const pad = { dirty: false, data: () => null };
function setupPad() {
  const c = $('#pad'), box = $('#sig'); let ctx, drawing = false, last = null;
  const size = () => {
    const r = c.getBoundingClientRect(), k = window.devicePixelRatio || 1;
    c.width = Math.round(r.width * k); c.height = Math.round(r.height * k); ctx = c.getContext('2d'); ctx.scale(k, k);
    ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = ctx.fillStyle = '#1B2A6B';
    pad.dirty = false; box.classList.remove('on'); $('#hint').hidden = false; updSign();
  };
  const pt = e => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  c.addEventListener('pointerdown', e => { e.preventDefault(); drawing = true; last = pt(e); c.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.arc(last.x, last.y, 1.2, 0, 7); ctx.fill(); });
  c.addEventListener('pointermove', e => {
    if (!drawing) return; e.preventDefault(); const q = pt(e);
    ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(q.x, q.y); ctx.stroke(); last = q;
    if (!pad.dirty) { pad.dirty = true; box.classList.add('on'); $('#hint').hidden = true; updSign(); }
  });
  const end = () => { drawing = false; };
  c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
  $('#clear').onclick = size;
  pad.data = () => { if (!pad.dirty) return null; const o = document.createElement('canvas'), w = 600; o.width = w; o.height = Math.round(w * c.height / c.width); o.getContext('2d').drawImage(c, 0, 0, o.width, o.height); return o.toDataURL('image/png'); };
  new ResizeObserver(() => { if (!pad.dirty) size(); }).observe(box); size();
}
function currentSign() { return { nom: $('#pnom').value.trim(), mineur: $('#mineur').checked, enfant: $('#penf').value.trim(), uses: [...document.querySelectorAll('input[name=puses]:checked')].map(i => i.value), sig: null }; }
function updSign() {
  const s = seanceOf(curRoute().slice(7)); if (!s || !$('#pnom')) return;
  const p = currentSign(); $('#ewrap').hidden = !p.mineur; $('#live').innerHTML = sheetHTML(s, p, false);
  const miss = []; if (!p.nom) miss.push('votre nom'); if (p.mineur && !p.enfant) miss.push("le nom de l'enfant"); if (!pad.dirty) miss.push('la signature'); if (!$('#lu').checked) miss.push('la case de lecture');
  $('#miss2').textContent = miss.length ? 'Il manque : ' + miss.join(', ') + '.' : ''; $('#go').disabled = miss.length > 0;
}

/* ---------- routeur ---------- */
const curRoute = () => (location.hash || '#accueil').slice(1);
function route() {
  const h = curRoute(); let html;
  if (h === 'nouvelle') html = form();
  else if (h === 'reglages') html = reglages();
  else if (h.startsWith('seance-')) html = seance(h.slice(7));
  else if (h.startsWith('signer-')) html = signer(h.slice(7));
  else if (h.startsWith('ok-')) html = signed(h.slice(3), true);
  else if (h.startsWith('doc-')) html = signed(h.slice(4), false);
  else html = home();
  $('#app').innerHTML = html; window.scrollTo(0, 0); bind(h);
}
function twoTap(btn, label, fn) { btn.onclick = () => { if (btn.dataset.sure) fn(); else { btn.dataset.sure = 1; btn.textContent = label; } }; }
function bind(h) {
  document.querySelectorAll('[data-pdf]').forEach(b => b.onclick = () => deliver(b.dataset.pdf, b.dataset.mode));
  const inst = $('#install'); if (inst) inst.onclick = async () => { installEvt.prompt(); await installEvt.userChoice.catch(() => {}); installEvt = null; route(); };
  const noi = $('#noinst'); if (noi) noi.onclick = () => { prefs.set('hideInstall', '1'); route(); };
  const f = $('#f');
  if (f) {
    f.addEventListener('change', () => { $('#mwrap').hidden = f.querySelector('input[name=prix]:checked').value !== 'paye'; });
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const v = id => $('#' + id).value.trim(), uses = [...f.querySelectorAll('input[name=uses]:checked')].map(i => i.value), miss = [];
      if (!v('structure')) miss.push('votre nom'); if (!/^\S+@\S+\.\S+$/.test(v('email'))) miss.push('un e-mail valide'); if (!v('nom')) miss.push('le nom de la séance'); if (!uses.length) miss.push('au moins une utilisation');
      const prix = f.querySelector('input[name=prix]:checked').value; if (prix === 'paye' && !v('montant')) miss.push('le montant');
      if (miss.length) { $('#miss').textContent = 'Il manque : ' + miss.join(', ') + '.'; return; }
      prefs.set('structure', v('structure')); prefs.set('email', v('email'));
      const s = { id: uid(), created: Date.now(), structure: v('structure'), email: v('email'), nom: v('nom'), date: v('date') || today(), lieu: v('lieu'), uses, duree: f.querySelector('input[name=duree]:checked').value, zone: f.querySelector('input[name=zone]:checked').value, prix, montant: v('montant') };
      try { await putSeance(s); location.hash = 'seance-' + s.id; } catch (err) { toast("Impossible d'enregistrer sur cet appareil."); }
    });
  }
  const del = $('#del');
  if (del) twoTap(del, 'Confirmer : tout supprimer', async () => {
    const id = h.slice(7);
    for (const p of signsOf(id)) await DB.del('signs', p.id);
    await DB.del('seances', id);
    state.signs = state.signs.filter(x => x.seance !== id); state.seances = state.seances.filter(s => s.id !== id);
    location.hash = 'accueil';
  });
  const ds = $('#delsign');
  if (ds) twoTap(ds, 'Confirmer la suppression', async () => {
    const pid = h.slice(4), p = state.signs.find(x => x.id === pid);
    await DB.del('signs', pid); state.signs = state.signs.filter(x => x.id !== pid); location.hash = 'seance-' + p.seance;
  });
  const g = $('#g');
  if (g) {
    setupPad(); g.addEventListener('input', updSign); g.addEventListener('change', updSign); updSign();
    twoTap($('#quit'), 'Confirmer : terminer', () => { location.hash = 'seance-' + h.slice(7); });
    g.addEventListener('submit', async e => {
      e.preventDefault(); if ($('#go').disabled) return;
      const s = seanceOf(h.slice(7));
      const p = Object.assign(currentSign(), { id: uid(), seance: s.id, email: $('#pmail').value.trim(), sig: pad.data(), at: Date.now() });
      try { await putSign(p); location.hash = 'ok-' + p.id; } catch (err) { toast("Impossible d'enregistrer la signature sur cet appareil."); }
    });
  }
  const ex = $('#export');
  if (ex) {
    ex.onclick = () => downloadBlob(new Blob([JSON.stringify({ app: 'feu-vert', version: 1, exported: Date.now(), ...state })], { type: 'application/json' }), `feu-vert-sauvegarde-${today()}.json`);
    $('#imp').onchange = async e => {
      const file = e.target.files[0]; if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        if (data.app !== 'feu-vert' || !Array.isArray(data.seances) || !Array.isArray(data.signs)) throw new Error('format');
        let n = 0;
        for (const s of data.seances) if (s && typeof s.id === 'string' && !seanceOf(s.id)) { await putSeance(s); }
        for (const p of data.signs) if (p && typeof p.id === 'string' && !state.signs.some(x => x.id === p.id) && typeof p.sig === 'string' && p.sig.startsWith('data:image/png')) { await putSign(p); n++; }
        toast(`${n} autorisation${n > 1 ? 's' : ''} importée${n > 1 ? 's' : ''}.`);
      } catch (err) { toast("Ce fichier n'est pas une sauvegarde Feu vert."); }
      e.target.value = '';
    };
    if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(r => { const u = $('#usage'); if (u) u.textContent = `${state.signs.length} autorisation${state.signs.length > 1 ? 's' : ''} sur cet appareil · ${(r.usage / 1048576).toFixed(1)} Mo utilisés.`; });
  }
}

/* ---------- démarrage ---------- */
(async () => {
  try {
    await DB.open();
    state.seances = await DB.all('seances'); state.signs = await DB.all('signs');
  } catch (e) {
    $('#app').innerHTML = '<div class="empty">Ce navigateur bloque le stockage (navigation privée ?). Ouvrez Feu vert normalement pour l\'utiliser.</div>';
    return;
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  addEventListener('hashchange', route); route();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
})();
