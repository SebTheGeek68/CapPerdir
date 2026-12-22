/* Onglet Situations : lire un dossier simulé, l'analyser, choisir les actions. */
'use strict';

const TYPES_SIT = ['Au hasard', 'Collège', 'Collège REP', 'Collège REP+', 'Collège avec SEGPA et ULIS', 'Lycée général et technologique', 'Lycée professionnel', 'Lycée polyvalent avec internat'];
let choixSit = { type: 0, theme: '', long: true, precision: '' }, fabrique = null, exempleSit = null;
const enPrep = new Map(); // id de situation -> '' (en cours) ou message d'erreur
const trouverSit = id => etat.sit.find(s => s.id === id);
const garderSit = s => { s.t = Date.now(); enregistrer(); };
const surSit = id => !seance && location.hash === '#situations.' + id;
const duree = s => s < 60 ? 'moins d’une minute' : Math.round(s / 60) + ' min';
const toutesFiches = () => Object.values(fiches).filter(f => f.cat !== 'strasbourg').map(f => '# ' + f.titre + '\n' + f.sections.map(x => '## ' + x.titre + '\n' + x.points.map(p => '- ' + p).join('\n')).join('\n')).join('\n\n');

/* Paragraphes, listes et tableaux. Tout est échappé, et les sigles restent interrogeables. */
function docHtml(t) {
  const riche = x => sigler(gras(x)); let h = '', bloc = '', lignes = [];
  const fermer = () => {
    if (bloc === 'ul') h += '<ul>' + lignes.map(l => `<li>${riche(l)}</li>`).join('') + '</ul>';
    if (bloc === 'table') {
      const c = lignes.map(l => l.replace(/^\||\|$/g, '').split('|').map(x => x.trim())).filter(l => !l.every(x => /^:?-*:?$/.test(x)));
      if (c.length) h += '<div class="tableau"><table><thead><tr>' + c[0].map(x => `<th scope="col">${riche(x)}</th>`).join('') + '</tr></thead><tbody>' + c.slice(1).map(l => '<tr>' + l.map((x, i) => i ? `<td>${riche(x)}</td>` : `<th scope="row">${riche(x)}</th>`).join('') + '</tr>').join('') + '</tbody></table></div>';
    }
    bloc = ''; lignes = [];
  };
  for (const brute of t.split('\n')) {
    const l = brute.trim(), type = /^\|.*\|$/.test(l) ? 'table' : /^[-•] /.test(l) ? 'ul' : '';
    if (type !== bloc) { fermer(); bloc = type; }
    if (type) lignes.push(type === 'ul' ? l.slice(2) : l); else if (l) h += `<p>${riche(l.replace(/^#+\s*/, ''))}</p>`;
  }
  fermer(); return h;
}

/* ---------- Liste et préparation ---------- */
function vueSituations(id) {
  const s = id && trouverSit(id);
  if (s) return s.etape === 'bilan' ? vueBilan(s) : s.etape === 'analyse' ? vueAnalyse(s) : vueLecture(s);
  const statut = s => s.etape === 'bilan' ? Math.round(noteSit(s) * 100) + ' %' : s.etape === 'analyse' ? `question ${s.i + 1} sur ${s.questions.length}` : s.lu ? 'lecture en cours' : 'à lire';
  app.innerHTML = `<h1 class="titre-page">Situations</h1>
  <p>Un dossier simulé, comme à l’écrit : tu lis les documents, tu repères constats, enjeux, leviers et freins, puis tu choisis les actions. La « bonne » réponse est l’analyse de Claude : discute-la si tu n’es pas d’accord.</p>
  ${etat.sit.length ? `<h2>Mes dossiers</h2><ul class="liste-fiches">${etat.sit.map(s => `<li><a href="#situations.${esc(s.id)}"><b>${esc(s.titre)}</b><span>${statut(s)}</span></a></li>`).join('')}</ul>` : ''}
  ${exempleSit && !trouverSit(exempleSit.id) ? `<p class="note">Un premier dossier est prêt, sans clé API : « ${esc(exempleSit.titre)} ». <button class="lien" id="exemple">Commencer</button></p>` : ''}
  <h2>Nouveau dossier avec Claude</h2>
  <form id="fsit" class="reglettes">
    <label>Établissement<select id="stype">${TYPES_SIT.map((t, i) => `<option value="${i}"${i === choixSit.type ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
    <label>Thème<select id="stheme"><option value="">Au hasard</option>${Object.entries(CATS).filter(([c]) => !['sigles', 'strasbourg', 'actu', 'lois'].includes(c)).map(([c, [n]]) => `<option value="${c}"${c === choixSit.theme ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
    <label>Taille<select id="slong"><option value="1"${choixSit.long ? ' selected' : ''}>6 documents, 40 min de lecture</option><option value=""${choixSit.long ? '' : ' selected'}>4 documents, 20 min de lecture</option></select></label>
    <label class="large">Précision, si tu veux<input id="sprec" maxlength="300" value="${esc(choixSit.precision)}" placeholder="Par exemple : tensions entre équipes, arrivée d’un nouveau chef"></label>
    <button class="principal" ${fabrique && !fabrique.erreur ? 'disabled' : ''}>Préparer le dossier</button>
  </form>
  <div id="fab" aria-live="polite">${etatFabrique()}</div>
  <p class="aide">Compte une à trois minutes, app ouverte. Établissement, personnes et chiffres sont inventés. Le coût réel s’affiche dans le bilan.</p>`;
  const ex = $('#exemple'); if (ex) ex.onclick = () => {
    const s = Object.assign(JSON.parse(JSON.stringify(exempleSit)), { cree: Date.now(), etape: 'lecture', i: 0, lu: 0, notes: '', cout: 0 });
    etat.sit.unshift(s); garderSit(s); location.hash = 'situations.' + s.id;
  };
  $('#fsit').onsubmit = e => {
    e.preventDefault();
    choixSit = { type: +$('#stype').value, theme: $('#stheme').value, long: !!$('#slong').value, precision: $('#sprec').value.trim() };
    if (!lireCle()) { $('#fab').innerHTML = SANS_CLE; return; }
    fabriquer();
  };
}
const etatFabrique = () => !fabrique ? '' : fabrique.erreur ? `<p class="note">${esc(fabrique.erreur)}</p>` : `<p class="charge">${esc(fabrique.texte)}</p>`;
function direFabrique(f) { fabrique = f; const z = $('#fab'); if (z) z.innerHTML = etatFabrique(); const b = $('#fsit .principal'); if (b) b.disabled = !!f && !f.erreur; }

async function fabriquer() {
  if (fabrique && !fabrique.erreur) return;
  const c = choixSit, hasard = t => t[Math.random() * t.length | 0];
  const type = c.type ? TYPES_SIT[c.type] : hasard(TYPES_SIT.slice(1));
  const theme = c.theme || hasard(['climat', 'orientation', 'inclusion', 'peda', 'ep', 'rh', 'discipline', 'num', 'gouv', type.includes('internat') ? 'internat' : 'climat', type.includes('professionnel') ? 'lpro' : 'peda']);
  direFabrique({ texte: 'Claude imagine l’établissement…' });
  try {
    const { dossier, cout } = await genererDossier({ type, theme: CATS[theme][0], precision: c.precision, long: c.long, fiches: toutesFiches(), dejaVus: etat.sit.slice(0, 15).map(s => s.titre + ' : ' + s.etab), modele: conf().modele,
      suivi: t => { const n = (t.match(/"contenu"/g) || []).length; if (n && fabrique.n !== n) direFabrique({ n, texte: `Claude rédige le document ${n} sur ${c.long ? 6 : 4}…` }); } });
    const s = Object.assign({ id: 'S' + Date.now().toString(36) + appareil }, dossier, { cree: Date.now(), duree: c.long ? 40 : 20, etape: 'lecture', i: 0, lu: 0, notes: '', questions: null, cout });
    etat.sit.unshift(s); garderSit(s); direFabrique(null); preparerAnalyse(s.id);
    if (!seance && location.hash === '#situations') location.hash = 'situations.' + s.id; else dire('Ton dossier est prêt, dans Situations.');
  } catch (e) { direFabrique({ erreur: e.message }); if (location.hash !== '#situations' || seance) dire('Le dossier n’a pas pu être préparé.'); }
}

/* Les questions s'écrivent pendant la lecture. */
async function preparerAnalyse(id) {
  let s = trouverSit(id);
  if (!s || s.questions || enPrep.get(id) === '') return;
  enPrep.set(id, ''); direPret(id);
  try {
    const r = await genererAnalyse(s, { modele: conf().modele, fiches: toutesFiches() });
    enPrep.delete(id); s = trouverSit(id);
    if (s && !s.questions) { Object.assign(s, r.analyse); s.cout += r.cout; garderSit(s); }
  } catch (e) { enPrep.set(id, e.message); }
  direPret(id);
}
function direPret(id) {
  const z = $('#pret'), s = trouverSit(id); if (!z || !s || !surSit(id)) return;
  const err = enPrep.get(id);
  z.innerHTML = s.questions ? '<button class="principal" id="analyser">J’ai lu, passer à l’analyse</button>'
    : err === '' ? '<p class="charge">Claude prépare les questions pendant ta lecture…</p>'
    : `<p class="note">${err ? esc(err) : 'Les questions de ce dossier ne sont pas encore écrites.'}</p><button class="secondaire" id="reprep">Préparer les questions</button>`;
  const a = $('#analyser'), r = $('#reprep');
  if (a) a.onclick = () => { s.etape = 'analyse'; s.i = 0; garderSit(s); router(); };
  if (r) r.onclick = () => { if (!lireCle()) z.innerHTML = SANS_CLE; else preparerAnalyse(id); };
}

/* ---------- Lecture ---------- */
const enTeteSit = s => `<p class="retour"><a href="#situations">Tous les dossiers</a></p>`;
const blocCommande = s => `<div class="commande">${docHtml(s.commande)}</div><h2>${s.problematiques.length > 1 ? 'Problématiques' : 'Problématique'}</h2><ul>${s.problematiques.map(p => `<li>${sigler(esc(p))}</li>`).join('')}</ul>`;

function lecteurDocs(zone, s) {
  let k = Math.min(s.doc || 0, s.docs.length - 1);
  const rendre = haut => {
    const d = s.docs[k];
    zone.innerHTML = `<div class="onglets" role="group" aria-label="Documents">${s.docs.map((x, i) => `<button type="button" data-doc="${i}" aria-pressed="${i === k}" title="${esc(x.titre)}">Doc. ${i + 1}</button>`).join('')}</div>
      <article class="document"><p class="aide">Document ${k + 1} sur ${s.docs.length}${d.nature ? ', ' + esc(d.nature) : ''}</p><h3>${sigler(esc(d.titre))}</h3>${docHtml(d.contenu)}</article>
      ${k < s.docs.length - 1 ? '<button type="button" class="secondaire" data-suivant>Document suivant</button>' : ''}`;
    zone.querySelectorAll('[data-doc]').forEach(b => b.onclick = () => aller(+b.dataset.doc));
    const n = $('[data-suivant]', zone); if (n) n.onclick = () => aller(k + 1);
    if (haut) zone.scrollIntoView({ block: 'start' });
  };
  const aller = i => { k = s.doc = i; garderSit(s); rendre(true); };
  rendre();
}
const blocNotes = s => `<label class="notes">Mes notes<textarea id="notes" rows="5" placeholder="Chiffres à croiser, contradictions, idées d’action…">${esc(s.notes || '')}</textarea></label>`;
function brancherNotes(s) { const n = $('#notes'); if (n) { n.oninput = () => { s.notes = n.value; }; n.onchange = () => garderSit(s); } }

function vueLecture(s) {
  app.innerHTML = `${enTeteSit(s)}<h1 class="titre-page">${esc(s.titre)}</h1>
  <p class="chrono"><b id="chrono"></b> sur ${s.duree} min conseillées</p>
  <p>${sigler(esc(s.etab))}</p>
  <h2>La commande</h2>${blocCommande(s)}
  <h2>Le dossier</h2><div id="docs"></div>
  ${blocNotes(s)}
  <div id="pret" class="actions"></div>
  <p class="aide">Situation simulée : établissement, personnes et chiffres sont inventés. Tu pourras rouvrir les documents pendant l’analyse.</p>
  ${boutonSupprimer()}`;
  lecteurDocs($('#docs'), s); brancherNotes(s); brancherSupprimer(s); battre(s); direPret(s.id);
  if (!s.questions && !enPrep.has(s.id) && lireCle()) preparerAnalyse(s.id);
}
function battre(s) { const c = $('#chrono'); if (c) c.textContent = `${Math.floor(s.lu / 60)} min ${String(s.lu % 60).padStart(2, '0')}`; }
setInterval(() => {
  const m = /^#situations\.(.+)$/.exec(location.hash), s = m && !seance && !document.hidden && trouverSit(m[1]);
  if (!s || s.etape !== 'lecture') return;
  s.lu++; battre(s); if (s.lu % 15 === 0) garderSit(s);
}, 1000);
addEventListener('pagehide', () => { const m = /^#situations\.(.+)$/.exec(location.hash), s = m && trouverSit(m[1]); if (s) garderSit(s); });

const boutonSupprimer = () => '<p><button class="lien" id="suppr">Supprimer ce dossier</button></p>';
function brancherSupprimer(s) {
  const b = $('#suppr'); b.onclick = () => {
    if (!b.dataset.sur) { b.dataset.sur = 1; b.textContent = 'Confirmer la suppression'; return; }
    etat.sit = etat.sit.filter(x => x.id !== s.id); enregistrer(); location.hash = 'situations';
  };
}

/* ---------- Analyse et actions ---------- */
let cochees = { cle: '', liste: [] };
function vueAnalyse(s) {
  const q = s.questions[s.i], r = !!q.choix, cle = s.id + s.i;
  if (cochees.cle !== cle) cochees = { cle, liste: [] };
  const pris = r ? q.choix : cochees.liste, [nom, aide] = PHASES[q.phase], phases = Object.keys(PHASES), dans = s.questions.filter(x => x.phase === q.phase);
  const manque = q.options.filter((o, i) => o.juste && !pris.includes(i)).length, trop = pris.filter(i => !q.options[i].juste).length, bonnes = q.options.filter(o => o.juste).length;
  const parfait = r && !manque && !trop;
  app.innerHTML = `${enTeteSit(s)}
  <ol class="etapes">${phases.map(p => `<li${p === q.phase ? ' aria-current="step"' : phases.indexOf(p) < phases.indexOf(q.phase) ? ' class="fait"' : ''}>${PHASES[p][0]}</li>`).join('')}</ol>
  <div class="avance"><i style="width:${(s.i + (r ? 1 : 0)) / s.questions.length * 100}%"></i></div>
  <details class="revoir"><summary>Rouvrir les documents, la commande et mes notes</summary>${blocCommande(s)}<div id="docs"></div>${blocNotes(s)}</details>
  <article class="question">
    <p class="repere"><span>${nom}, ${dans.indexOf(q) + 1} sur ${dans.length}</span></p><p class="aide">${aide}</p>
    <h1>${sigler(esc(q.question))}</h1>
    <p class="consigne multi"><b>Une ou plusieurs</b> réponses : coche tout ce qui convient</p>
    <div class="options multi situation" role="group" aria-label="Réponses">${q.options.map((o, i) => {
      const p = pris.includes(i), cl = r ? (o.juste ? (p ? 'juste' : 'manque') : p ? 'faux' : 'neutre') : p ? 'pris' : '';
      return `<div><button class="${cl}" data-o="${i}" aria-pressed="${p}" ${r ? 'aria-disabled="true"' : ''}><span class="num">${i + 1}</span><span>${sigler(esc(o.texte), null, true)}</span>${r ? `<em>${o.juste ? (p ? 'Bien vu' : 'Manquée') : p ? 'En trop' : 'À écarter'}</em>` : ''}</button>${r ? `<p class="pourquoi ${cl}">${sigler(gras(o.pourquoi))}</p>` : ''}</div>`;
    }).join('')}</div>
    ${r ? `<section class="correction ${parfait ? 'juste' : 'faux'}" aria-live="polite"><h2>${parfait ? 'Même analyse' : trop + manque === 1 ? 'Presque' : 'Analyse à reprendre'}</h2>
      <p class="bilan-multi"><span class="juste">${bonnes - manque} sur ${bonnes} trouvée${bonnes - manque > 1 ? 's' : ''}</span>${manque ? `<span class="manque">${pluriel(manque, 'manquée', 'manquées')}</span>` : ''}${trop ? `<span class="faux">${trop} en trop</span>` : ''}</p>
      <p>${sigler(gras(q.explication))}</p>
      <div class="actions"><button class="principal" id="suite">${s.i + 1 < s.questions.length ? (s.questions[s.i + 1].phase === q.phase ? 'Question suivante' : 'Étape suivante : ' + PHASES[s.questions[s.i + 1].phase][0]) : 'Voir le bilan'}</button><button class="secondaire" id="demande">Discuter avec Claude</button></div><div id="dialogue"></div></section>`
      : `<div class="actions"><button class="principal" id="valider" ${pris.length ? '' : 'disabled'}>Valider${pris.length ? ` (${pluriel(pris.length, 'cochée', 'cochées')})` : ''}</button></div>`}
  </article>`;
  const det = $('.revoir'); det.ontoggle = () => { if (det.open && !$('#docs').innerHTML) lecteurDocs($('#docs'), s); }; brancherNotes(s);
  if (r) {
    $('#suite').onclick = () => { if (s.i + 1 < s.questions.length) s.i++; else s.etape = 'bilan'; garderSit(s); router(); };
    brancherDialogue($('#demande'), $('#dialogue'), () => contexteSit(s, q));
    return;
  }
  app.querySelectorAll('[data-o]').forEach(b => b.onclick = () => {
    const i = +b.dataset.o, ouvert = det.open; cochees.liste = pris.includes(i) ? pris.filter(x => x !== i) : pris.concat(i);
    const y = scrollY; vueAnalyse(s); if (ouvert) $('.revoir').open = true; scrollTo(0, y); const n = $(`[data-o="${i}"]`); if (n) n.focus({ preventScroll: true });
  });
  $('#valider').onclick = () => { if (!cochees.liste.length) return; q.choix = cochees.liste.slice(); garderSit(s); vueAnalyse(s); $('.situation').scrollIntoView({ block: 'start' }); };
}
const contexteSit = (s, q) => `Le candidat s'entraîne sur ce dossier simulé.\n${texteDossier(s)}\n\n` + (q ? `Question (${PHASES[q.phase][0]}) : ${q.question}\n` + q.options.map((o, i) => `- ${o.texte} [${o.juste ? 'retenue' : 'écartée'} dans la correction, ${q.choix.includes(i) ? 'cochée' : 'non cochée'} par le candidat] ${o.pourquoi}`).join('\n') + `\nExplication : ${q.explication}\nSi le candidat conteste avec un bon argument tiré du dossier, reconnais-le.`
  : `Analyse modèle : ${s.synthese}\nPlan modèle : ${s.plan.map(a => a.action).join(' ; ')}\nNotes du candidat : ${s.notes || 'aucune'}`);

/* ---------- Bilan ---------- */
const noteSit = s => s.questions.reduce((t, q) => t + pointsSituation(q), 0) / s.questions.length;
function vueBilan(s) {
  const par = Object.keys(PHASES).map(p => { const l = s.questions.filter(q => q.phase === p); return [p, l.reduce((t, q) => t + pointsSituation(q), 0) / l.length]; });
  const bas = par.slice().sort((a, b) => a[1] - b[1])[0];
  app.innerHTML = `${enTeteSit(s)}<header class="entete"><p class="compte">${esc(s.titre)}</p><h1>${Math.round(noteSit(s) * 100)} % d’analyse partagée</h1><p>Lecture : ${duree(s.lu)}, pour ${s.duree} min conseillées</p></header>
  <ul class="domaines bilan-sit">${par.map(([p, v]) => `<li><span>${PHASES[p][0]}</span><span class="double"><i style="width:${v * 100}%"></i></span><b>${Math.round(v * 100)} %</b></li>`).join('')}</ul>
  ${bas[1] < .8 ? `<p class="note">À travailler en priorité : ${PHASES[bas[0]][0].toLowerCase()}.</p>` : ''}
  <p class="aide">Chaque bonne réponse compte, chaque réponse en trop retire autant.</p>
  ${s.synthese ? `<h2>L’analyse modèle</h2>${docHtml(s.synthese)}` : ''}
  ${s.plan.length ? `<h2>Les actions modèles</h2>${s.plan.map(a => `<section class="contexte"><h3>${sigler(esc(a.action))}</h3><dl class="fiche-action">${[['constat', 'Pourquoi'], ['pilote', 'Pilote'], ['acteurs', 'Avec qui'], ['calendrier', 'Quand'], ['moyens', 'Moyens'], ['indicateur', 'Évaluation']].filter(([c]) => a[c]).map(([c, n]) => `<div><dt>${n}</dt><dd>${sigler(esc(a[c]))}</dd></div>`).join('')}</dl></section>`).join('')}` : ''}
  ${s.notes ? `<h2>Mes notes</h2><p class="mes-notes">${esc(s.notes)}</p>` : ''}
  <h2>Revoir les questions</h2>${s.questions.map(q => `<details class="revoir"><summary>${esc(q.question)} (${Math.round(pointsSituation(q) * 100)} %)</summary><ul>${q.options.map((o, i) => `<li><b>${o.juste ? 'Retenue' : 'Écartée'}${q.choix && q.choix.includes(i) ? ', cochée' : ''} :</b> ${sigler(esc(o.texte))}<br><span class="aide">${sigler(gras(o.pourquoi))}</span></li>`).join('')}</ul></details>`).join('')}
  <details class="revoir"><summary>Relire le dossier</summary>${blocCommande(s)}<div id="docs"></div></details>
  <div class="actions"><a class="principal" href="#situations">Un autre dossier</a><button class="secondaire" id="demande">Poser une question à Claude</button><button class="secondaire" id="refaire">Refaire les questions</button></div><div id="dialogue"></div>
  ${s.cout ? `<p class="aide">Coût de ce dossier : ${euros(s.cout)}</p>` : ''}${boutonSupprimer()}`;
  lecteurDocs($('#docs'), s); brancherSupprimer(s); brancherDialogue($('#demande'), $('#dialogue'), () => contexteSit(s));
  $('#refaire').onclick = () => { for (const q of s.questions) { q.choix = null; q.options = melange(q.options); } cochees = { cle: '', liste: [] }; s.i = 0; s.etape = 'analyse'; garderSit(s); router(); };
}
