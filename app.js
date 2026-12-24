/* Interface de CapPerdir. */
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const gras = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
/* Fiches seulement : [texte](adresse). Le texte du lien ne doit pas contenir de sigle. */
const liens = t => t.replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
/* Rend les sigles interrogeables. t est déjà échappé ; en option, une balise neutre car un bouton n'en contient pas un autre. */
let parSigle = {}, motif = null;
const sigler = (t, q, enOption) => !motif ? t : t.replace(motif, s => q && sigleMuet(q, parSigle[s]) ? s
  : enOption ? `<span class="sigle" data-s="${s}">${s}</span>` : `<button type="button" class="sigle" data-s="${s}">${s}</button>`);
const app = $('#app');
let etat = charger(), base = [], sigles = [], lois = [], structures = { niveaux: [], domaines: [] }, fiches = {}, toutes = [], banque = [], seance = null, controle = null;
const conf = () => Object.assign({ modele: 'claude-opus-5-6', web: true, suite: true }, etat.conf);
const enregistrer = () => { if (!sauver(etat)) dire('Mémoire de l’appareil pleine ou bloquée : tes résultats ne sont plus enregistrés.'); };
/* toutes : la banque entière. banque : ce qui peut être posé, sans les questions retirées. */
const reunir = () => { toutes = base.concat(etat.ia.filter(q => q && CATS[q.cat] && Array.isArray(q.options))).map(q => corriger(q, etat.corr)); banque = toutes.filter(q => !ecartee(etat, q.id)); };
const pluriel = (n, un, des) => n + ' ' + (n > 1 ? des : un);
const euros = c => c < .01 ? 'moins de 1 centime' : (c * 100).toFixed(0) + (c >= .02 ? ' centimes' : ' centime');

let minuterie;
function dire(t) { const b = $('#toast'); b.textContent = t; b.classList.add('vu'); clearTimeout(minuterie); minuterie = setTimeout(() => b.classList.remove('vu'), 4500); }

/* ---------- Liens vers les sources ---------- */
const LIENS = [
  ['Procédures disciplinaires', 'https://www.ih2ef.gouv.fr/procedures-disciplinaires'],
  ['Conseil de discipline', 'https://www.ih2ef.gouv.fr/conseil-de-discipline'],
  ['De la préparation du budget', 'https://www.ih2ef.gouv.fr/de-la-preparation-du-budget-son-execution'],
  ['IH2EF, Conseil d\'administration', 'https://www.ih2ef.gouv.fr/node/1025/pdf'],
  ['Collèges en progrès', 'https://www.education.gouv.fr/bo/2026/Special2/MENE2622792J'],
  ['internat d\'excellence', 'https://eduscol.education.gouv.fr/4797/l-internat-d-excellence-lieu-de-vie-et-d-epanouissement'],
  ['2026-369', 'https://eduscol.education.gouv.fr/4797/l-internat-d-excellence-lieu-de-vie-et-d-epanouissement'],
  ['port d\'arme', 'https://www.education.gouv.fr/saisine-obligatoire-du-conseil-de-discipline-en-cas-de-port-d-arme-blanche-dans-les-etablissements-463011'],
  ['2025-609', 'https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000051836148'],
  ['irculaire de rentrée 2026', 'https://eduscol.education.gouv.fr/7087/rentree-2026-2027'],
  ['irculaire du 6 mai 2026', 'https://eduscol.education.gouv.fr/7087/rentree-2026-2027'],
  ['entrée 2026-2027', 'https://www.education.gouv.fr/sites/default/files/document/rentree-scolaire-2026-2027-l-ecole-au-coeur-519805.pdf'],
  ['PISA', 'https://www.education.gouv.fr/depp/pisa-programme-international-pour-le-suivi-des-acquis-des-eleves-41558'],
  ['INCLUSCOL', 'https://eduscol.education.gouv.fr/5454/incluscol-application-des-demandes-d-amenagements-d-examen'],
  ['Service-public.gouv.fr', 'https://www.service-public.gouv.fr/particuliers/actualites/A18824'],
  ['Projet académique 2023-2027', 'https://www.ac-strasbourg.fr/projet-d-academie-122780'],
  ['Ambitions Mulhouse', 'https://www.ac-strasbourg.fr/ambitions-mulhouse-ville-educative-122873'],
  ['L\'Étudiant', 'https://www.letudiant.fr/lycee/edouard-geffray-sur-la-mobilisation-lyceenne-j-aurais-peut-etre-manifeste-je-comprends-ces-jeunes.html'],
  ['26 octobre 2026', 'https://www.cafepedagogique.net/2026/11/02/mesures-pour-le-lycee-des-miettes-qui-ne-suffisent-pas-a-calmer-la-mobilisation/'],
  ['7 décembre 2026', 'https://www.info.gouv.fr/public/index.php/actualite/budget-2027-des-mesures-en-faveur-des-lyceens-et-des-etudiants'],
  ['budget 2027', 'https://www.cafepedagogique.net/2026/10/02/budget-de-leducation-2027-1-588-suppressions-de-postes/']
];
function source(q) {
  let url = q.url || '';
  if (!url) { const l = LIENS.find(([m]) => q.src.includes(m)); if (l) url = l[1]; }
  if (!url) { const a = /\b([LRD]) ?\.? ?(\d{3,4}(?:-\d+)+)/.exec(q.src); if (a) url = 'https://www.legifrance.gouv.fr/search/all?tab_selection=all&searchField=ALL&query=' + a[1] + a[2]; }
  return '<p class="source">Source : ' + (/^https:\/\//.test(url) ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(q.src)}</a>` : esc(q.src)) + (q.ia ? '. Question rédigée par Claude : recoupe un chiffre avant de le citer.' : '') + (q.corrigee ? (q.ia ? ' ' : '. ') + 'Question corrigée par Claude après un doute.' : '') + '</p>';
}

/* ---------- Navigation ---------- */
const VUES = { jour: vueJour, entrainement: vueEntrainement, situations: id => vueSituations(id), fiches: vueFiches, progres: vueProgres, reglages: vueReglages };
function router() {
  if (seance) return vueQuestion();
  const h = location.hash.slice(1) || 'jour', [v, arg] = h.split('.');
  const nom = VUES[v] ? v : 'jour';
  document.body.classList.remove('en-seance');
  for (const a of document.querySelectorAll('#nav a')) a.toggleAttribute('aria-current', a.hash === '#' + nom);
  VUES[nom](arg); scrollTo(0, 0);
}
addEventListener('hashchange', () => { if (seance) finSeance(true); router(); });

/* ---------- Aujourd'hui ---------- */
let jourVu = null;
const cleBloc = (j, b) => j + ':' + b.id;
const NOMJOUR = iso => enDate(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

function vueJour() {
  const auj = jourISO(), reste = ecart(auj, EXAMEN), jours = Object.keys(PROGRAMME).sort();
  const j = jourVu && jourVu in PROGRAMME ? jourVu : (auj in PROGRAMME ? auj : reste > 0 ? jours[0] : EXAMEN);
  const p = PROGRAMME[j], du = aRevoir(etat, banque).length;
  const blocs = p ? p[1] : [], total = blocs.reduce((s, b) => s + minutes(b), 0);
  const fait = b => Math.min(1, (etat.prog[cleBloc(j, b)] || 0) / b.n);
  const suivant = blocs.find(b => fait(b) < 1);
  app.innerHTML = `
  <header class="entete">
    <p class="compte">${reste > 1 ? `<b>${reste}</b> jours avant l’écrit` : reste === 1 ? '<b>Demain</b>, l’écrit' : reste === 0 ? '<b>C’est aujourd’hui.</b> Bon courage' : 'L’écrit est passé'}</p>
    <h1>${p ? esc(p[0]) : 'Jour de repos'}</h1>
    <p>${esc(NOMJOUR(j))}${blocs.length ? `, environ ${total >= 60 ? Math.floor(total / 60) + ' h ' + String(total % 60).padStart(2, '0') : total + ' min'}` : ''}</p>
    ${suivant ? `<button class="principal" data-bloc="${blocs.indexOf(suivant)}">${blocs.some(b => fait(b) > 0) ? 'Continuer' : 'Commencer'} : ${esc(suivant.titre)}</button>` : blocs.length ? '<p class="fini">Programme terminé pour ce jour.</p>' : ''}
  </header>
  ${!p ? '<p class="note">Rien de prévu. Si tu veux garder le fil, une séance de révisions suffit.</p>' : ''}
  ${j === EXAMEN ? '<p class="note">Convocation, pièce d’identité, montre, plusieurs stylos. Repère : lecture 1 h à 1 h 30, rédaction 3 h à 3 h 30, relecture 10 à 20 min.</p>' : ''}
  ${blocs.length ? `<ol class="programme">${blocs.map((b, i) => `
    <li class="${fait(b) >= 1 ? 'ok' : ''}"><button data-bloc="${i}"><span class="titre">${esc(b.titre)}</span><span class="detail">${b.type === 'fiche' ? 'lecture' : b.type === 'revoir' ? 'jusqu’à ' + b.n + ' questions' : b.n + ' questions'}, ${minutes(b)} min</span><span class="jauge"><i style="width:${fait(b) * 100}%"></i></span><span class="etatb">${fait(b) >= 1 ? 'Fait' : fait(b) ? Math.round(fait(b) * 100) + ' %' : ''}</span></button></li>`).join('')}</ol>` : ''}
  <p class="note">${du ? `${pluriel(du, 'question est à revoir', 'questions sont à revoir')} aujourd’hui.` : 'Aucune question à revoir pour l’instant.'} <button class="lien" data-libre="${du ? 'revoir' : 'mix'}">${du ? 'Réviser maintenant' : 'Séance libre de 10 questions'}</button></p>
  <h2>Jusqu’à l’écrit</h2>
  <div class="calendrier">${jours.map(d => { const q = PROGRAMME[d], bl = q ? q[1] : [], part = bl.length ? bl.reduce((s, b) => s + Math.min(1, (etat.prog[cleBloc(d, b)] || 0) / b.n), 0) / bl.length : 0;
    return `<button data-jour="${d}" class="${d === j ? 'choisi ' : ''}${d === auj ? 'auj ' : ''}${!q ? 'repos' : ''}" title="${esc(q ? q[0] : 'Repos')}"><span>${enDate(d).toLocaleDateString('fr-FR', { weekday: 'short' }).slice(0, 3)}</span><b>${enDate(d).getDate()}</b><i style="height:${part * 100}%"></i></button>`; }).join('')}</div>
  <p class="aide">Un jour manqué ? Touche-le pour reprendre son programme.</p>`;
  app.querySelectorAll('[data-bloc]').forEach(x => x.onclick = () => lancerBloc(j, blocs[+x.dataset.bloc]));
  app.querySelectorAll('[data-jour]').forEach(x => x.onclick = () => { jourVu = x.dataset.jour; vueJour(); scrollTo(0, 0); });
  $('[data-libre]').onclick = e => demarrer({ titre: 'Séance libre', liste: choisir(etat, banque, { n: 20, mode: e.target.dataset.libre === 'revoir' ? 'revoir' : 'auto' }).slice(0, du ? 20 : 10) });
}

function lancerBloc(j, b) {
  const cle = cleBloc(j, b);
  if (b.type === 'fiche') { etat.prog[cle] = 1; enregistrer(); location.hash = 'fiches.' + b.cat; return; }
  const reste = Math.max(1, b.n - ((etat.prog[cle] || 0) >= b.n ? 0 : (etat.prog[cle] || 0)));
  const liste = choisir(etat, banque, { n: reste, cats: b.cat ? [b.cat] : null, serie: b.serie, mode: { theme: 'auto', mix: 'auto', test: 'test', revoir: 'revoir', erreurs: 'erreurs' }[b.type] });
  if (!liste.length) { etat.prog[cle] = b.n; enregistrer(); dire(b.type === 'erreurs' ? 'Aucune erreur à reprendre.' : 'Rien à revoir : ce bloc est validé.'); return vueJour(); }
  if (liste.length < reste) etat.prog[cle] = b.n - liste.length; // moins de questions disponibles que prévu
  demarrer({ titre: b.titre, liste, cle, plein: b.n });
}

/* ---------- Séance ---------- */
function demarrer({ titre, liste, cle, plein }) {
  if (!liste.length) return dire('Aucune question ne correspond. Élargis la sélection.');
  seance = { titre, file: liste.slice(), total: liste.length, faites: 0, justes: 0, rates: [], repris: new Set(), deja: new Set(), cle, plein, debut: Date.now() };
  prochaine();
}
function prochaine() {
  const s = seance;
  if (!s.file.length) return finSeance();
  s.q = s.file.shift(); s.deja.add(s.q.id); s.rendu = null; s.complement = ''; s.choix = []; s.t0 = Date.now(); s.hesite = false;
  const q = s.q;
  s.options = q.type === 'vf' ? ['Vrai', 'Faux'] : q.type === 'ordre' ? melange(q.ordre) : q.type === 'assoc' ? melange(q.paires.map(p => p[1])) : melange(q.options);
  if (q.type === 'ordre' && s.options.join() === q.ordre.join()) s.options.push(s.options.shift());
  if (q.type === 'assoc') { s.gauche = q.groupes ? q.paires.map(p => p[0]) : melange(q.paires.map(p => p[0])); s.choix = Object.fromEntries(s.gauche.map(g => [g, ''])); }
  // Les dates restent dans l'ordre chronologique, plus facile à parcourir.
  s.groupes = q.groupes ? s.gauche.flatMap(g => (g === 'Année' ? q.groupes[g] : melange(q.groupes[g])).map(o => [g, o])) : null;
  vueQuestion(); scrollTo(0, 0);
}
const CONSIGNE = { qcm: '<b>Une seule</b> bonne réponse', multi: '<b>Plusieurs</b> bonnes réponses : coche-les toutes', vf: 'Vrai ou faux', ordre: 'Touche les étapes dans l’ordre', assoc: 'Associe chaque élément' };
const complet = s => s.q.type === 'assoc' ? Object.values(s.choix).every(Boolean) : s.q.type === 'ordre' ? s.choix.length === s.q.ordre.length : s.choix.length > 0;

function vueQuestion() {
  const s = seance, q = s.q, r = s.rendu;
  document.body.classList.add('en-seance');
  let corps;
  if (s.groupes) corps = s.gauche.map(g => `<h2 class="rubrique">${esc(g)}</h2><div class="options qcm" role="group" aria-label="${esc(g)}">${s.groupes.map(([k, o], i) => {
    if (k !== g) return '';
    const pris = s.choix[g] === o, bon = r && q.paires.find(p => p[0] === g)[1] === o;
    const cl = r ? (bon ? (pris ? 'juste' : 'manque') : pris ? 'faux' : 'neutre') : pris ? 'pris' : '';
    const verdict = bon ? (pris ? 'Bien vu' : r.passe ? 'Bonne réponse' : 'C’était celle-ci') : pris ? 'Ta réponse' : '';
    return `<button class="${cl}" data-o="${i}" aria-pressed="${pris}" ${r ? 'aria-disabled="true"' : ''}><span class="num">${i + 1}</span><span>${r ? sigler(esc(o), null, true) : esc(o)}</span>${r ? `<em>${verdict}</em>` : ''}</button>`;
  }).join('')}</div>`).join('');
  else if (q.type === 'assoc') corps = `<div class="assoc">${s.gauche.map((g, i) => {
    const bon = q.paires.find(p => p[0] === g)[1], juste = s.choix[g] === bon;
    return `<div class="${r ? (juste ? 'juste' : 'faux') : ''}"><label for="a${i}">${r ? sigler(esc(g)) : esc(g)}</label>${r ? `<p>${juste ? '' : `<s>${esc(s.choix[g])}</s> `}<b>${sigler(esc(bon))}</b></p>` : `<select id="a${i}" data-g="${i}"><option value="">Choisir…</option>${s.options.map(o => `<option${s.choix[g] === o ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`}</div>`;
  }).join('')}</div>`;
  else if (q.type === 'ordre' && r) corps = `<ol class="ordre-final">${q.ordre.map((o, i) => { const k = s.choix.indexOf(o); return `<li class="${k === i ? 'juste' : 'faux'}"><span>${sigler(esc(o))}</span>${k === i ? '' : `<em>tu l’avais mis en ${k + 1}</em>`}</li>`; }).join('')}</ol>`;
  else corps = `<div class="options ${q.type}" role="group" aria-label="Réponses">${s.options.map((o, i) => {
    const pris = s.choix.includes(o), bon = r && q.bonnes.includes(o);
    const cl = r ? (bon ? (pris ? 'juste' : 'manque') : pris ? 'faux' : 'neutre') : pris ? 'pris' : '';
    const verdict = bon ? (pris ? 'Bien vu' : r.passe ? 'Bonne réponse' : q.type === 'multi' ? 'Manquée' : 'C’était celle-ci') : pris ? (q.type === 'multi' ? 'En trop' : 'Ta réponse') : '';
    const marque = q.type === 'ordre' ? (pris ? s.choix.indexOf(o) + 1 : '') : i + 1;
    return `<button class="${cl}" data-o="${i}" aria-pressed="${pris}" ${r ? 'aria-disabled="true"' : ''}><span class="num">${marque}</span><span>${sigler(esc(o), r ? null : q, true)}</span>${r ? `<em>${verdict}</em>` : ''}</button>`;
  }).join('')}</div>`;
  app.innerHTML = `
  <div class="barre"><button class="lien" id="quitter">Terminer</button><span>${esc(s.titre)}</span><span>${Math.min(s.faites + (r ? 0 : 1), s.total)} / ${s.total}</span></div>
  <div class="avance"><i style="width:${s.faites / s.total * 100}%"></i></div>
  <article class="question">
    <p class="repere"><span>${esc(CATS[q.cat][0])} · ${NIVEAUX[q.niv]}${(r ? r.reprise : s.repris.has(q.id)) ? ' · deuxième passage' : ''}</span><span class="outils"><button type="button" class="lien" id="retirer">Retirer</button><button type="button" class="lien" id="doute">Doute ?</button></span></p>
    <h1>${sigler(esc(q.q), r ? null : q)}</h1>
    <p class="consigne ${q.type}">${s.groupes ? '<b>Deux réponses : une par rubrique</b>' : CONSIGNE[q.type]}</p>
    ${corps}
    ${r ? '' : siglesDesOptions(s, q)}
    ${r ? correction(s, q, r) : `<div class="actions"><button class="principal" id="valider" ${complet(s) ? '' : 'disabled'}>Valider${q.type === 'multi' && s.choix.length ? ` (${pluriel(s.choix.length, 'cochée', 'cochées')})` : ''}</button><button class="secondaire" id="passer">Je ne sais pas</button></div>`}
  </article>`;
  $('#quitter').onclick = () => finSeance(true);
  $('#doute').onclick = () => ouvrirDoute(s, q);
  const retirer = () => ouvrirRetrait(q, () => { retirerReponse(s, q); remplacer(s, q); prochaine(); });
  $('#retirer').onclick = retirer;
  const rr = $('#retirer2'); if (rr) rr.onclick = retirer;
  if (r) {
    $('#suite').onclick = prochaine; $('#suite').focus({ preventScroll: true });
    const h = $('#hesite'); if (h) h.onclick = hesiter;
    $('#plus').onclick = approfondir;
    brancherDialogue($('#demande'), $('#dialogue'), () => contexteQuestion(s, q), (tour, question, r) => creerSuite(s, q, tour, question, r));
    return;
  }
  app.querySelectorAll('[data-o]').forEach(b => b.onclick = () => cocher(+b.dataset.o));
  app.querySelectorAll('[data-g]').forEach(b => b.onchange = () => { s.choix[s.gauche[+b.dataset.g]] = b.value; $('#valider').disabled = !complet(s); });
  $('#valider').onclick = () => valider();
  $('#passer').onclick = () => valider(true);
}

/* Au doigt, toucher une proposition la coche : ses sigles sont donc repris sous la liste. Masqué quand il y a une souris. */
function siglesDesOptions(s, q) {
  if (!motif || q.type === 'assoc') return '';
  const vus = [...new Set(s.options.flatMap(o => esc(o).match(motif) || []))].filter(x => !sigleMuet(q, parSigle[x]));
  return vus.length ? `<p class="sigles-options">Sigles des réponses : ${vus.map(x => sigler(x)).join(' ')}</p>` : '';
}

/* ---------- Bulle des sigles : survol à la souris, toucher sur iPhone, clic ou Entrée au clavier ---------- */
const bulle = $('#bulle'); let ancre = null;
function montrerSigle(el) {
  const x = parSigle[el.dataset.s]; if (!x) return;
  const cache = seance && !seance.rendu; // la précision peut contenir la réponse : elle attend la correction
  bulle.innerHTML = `<b>${esc(x.s)}</b> ${esc(x.d)}${x.note && !cache ? `<span>${esc(x.note)}</span>` : ''}`;
  bulle.classList.add('vu'); ancre = el;
  const r = el.getBoundingClientRect(), b = bulle.getBoundingClientRect(), haut = r.top - b.height - 8;
  bulle.style.left = Math.max(12, Math.min(r.left + r.width / 2 - b.width / 2, document.documentElement.clientWidth - b.width - 12)) + 'px';
  bulle.style.top = (haut > 8 ? haut : r.bottom + 8) + 'px';
}
const cacherSigle = () => { bulle.classList.remove('vu'); ancre = null; };
const sigleDe = e => e.target.closest && e.target.closest('.sigle');
document.addEventListener('pointerover', e => { if (e.pointerType !== 'mouse') return; const el = sigleDe(e); if (el) montrerSigle(el); else if (ancre) cacherSigle(); });
document.addEventListener('click', e => {
  const el = sigleDe(e), option = el && el.closest('[data-o]');
  if (!el || option && option.getAttribute('aria-disabled') !== 'true') return cacherSigle(); // le clic sert à cocher
  e.preventDefault(); if (ancre === el && !matchMedia('(hover:hover)').matches) cacherSigle(); else montrerSigle(el);
});
addEventListener('scroll', cacherSigle, { passive: true });
addEventListener('hashchange', cacherSigle);

function cocher(i) {
  const s = seance, o = s.options[i], q = s.q;
  if (s.groupes) { const [g, v] = s.groupes[i]; s.choix[g] = v; }
  else if (q.type === 'multi' || q.type === 'ordre') s.choix = s.choix.includes(o) ? s.choix.filter(x => x !== o) : s.choix.concat(o);
  else s.choix = [o];
  const y = scrollY; vueQuestion(); scrollTo(0, y);
  const b = $(`[data-o="${i}"]`); if (b) b.focus({ preventScroll: true });
}

function valider(passe) {
  const s = seance, q = s.q;
  if (!passe && !complet(s)) return;
  let juste;
  if (passe) { juste = false; if (q.type !== 'assoc') s.choix = []; else if (s.groupes) for (const g of s.gauche) s.choix[g] = ''; }
  else if (q.type === 'assoc') juste = q.paires.every(([g, d]) => s.choix[g] === d);
  else if (q.type === 'ordre') juste = q.ordre.every((o, i) => s.choix[i] === o);
  else juste = s.choix.length === q.bonnes.length && q.bonnes.every(b => s.choix.includes(b));
  const reprise = s.repris.has(q.id);
  s.avant = JSON.stringify(etat.q[q.id] || null); s.ms = Date.now() - s.t0; s.jour = jourISO();
  noter(etat, q, juste, false, s.ms, reprise);
  s.rendu = { juste, passe, reprise };
  if (!reprise) {
    s.faites++; if (juste) s.justes++; else s.rates.push(q);
    if (s.cle) etat.prog[s.cle] = Math.min(s.plein, (etat.prog[s.cle] || 0) + 1);
  }
  if (!juste && !reprise) { s.repris.add(q.id); s.file.splice(Math.min(5, s.file.length), 0, q); } // la question revient un peu plus tard
  enregistrer(); vueQuestion();
  const c = $('.correction'); if (c && c.getBoundingClientRect().top > innerHeight * .7) c.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
}

function hesiter() {
  const s = seance, auj = jourISO(), av = JSON.parse(s.avant);
  if (av) etat.q[s.q.id] = av; else delete etat.q[s.q.id];
  const m = etat.jours[auj][appareil]; m.n--; m.ok--; m.ms -= Math.min(s.ms, 120000);
  noter(etat, s.q, true, true, s.ms, s.rendu.reprise); enregistrer();
  const h = $('#hesite'); h.disabled = true; h.textContent = 'Noté, elle reviendra plus tôt';
}

function correction(s, q, r) {
  const c = contexte(q, fiches);
  const bloc = c ? `<div class="contexte"><h3>Le contexte : ${esc(c.section.titre)}</h3><ul>${c.section.points.map(p => `<li>${sigler(gras(p))}</li>`).join('')}</ul><p><a href="#fiches.${c.cat}">Ouvrir la fiche « ${esc(c.titre)} »</a></p></div>` : '';
  const rappel = q.type === 'qcm' || q.type === 'multi' || q.type === 'vf' ? `<p class="bonne"><b>${q.bonnes.length > 1 ? 'Les bonnes réponses' : 'La bonne réponse'} :</b> ${q.bonnes.map(b => sigler(esc(b))).join(' ; ')}</p>` : '';
  return `<section class="correction ${r.juste ? 'juste' : 'faux'}" aria-live="polite">
    <h2>${r.juste ? 'Juste' : r.passe ? 'À apprendre' : 'Ce n’est pas ça'}</h2>
    ${q.type === 'multi' && !r.juste && !r.passe ? `<p class="bilan-multi">${bilanMulti(s, q)}</p>` : ''}
    ${r.juste ? '' : rappel}
    <p>${sigler(esc(q.exp))}</p>
    ${bloc ? (r.juste ? `<details><summary>Voir le contexte</summary>${bloc}</details>` : bloc) : ''}
    ${source(q)}
    <div id="ia"></div>
    <div class="actions"><button class="principal" id="suite">Question suivante</button>
    ${r.juste ? '<button class="secondaire" id="hesite">J’ai hésité</button>' : ''}
    <button class="secondaire" id="plus">Approfondir avec Claude</button>
    <button class="secondaire" id="demande">Poser une question à Claude</button></div>
    <div id="dialogue"></div>
    ${proposerRetrait(q, r)}
    ${r.juste || r.reprise ? '' : '<p class="aide">Cette question reviendra dans la séance, puis demain.</p>'}
  </section>`;
}

function bilanMulti(s, q) {
  const vues = q.bonnes.filter(b => s.choix.includes(b)).length, manque = q.bonnes.length - vues, trop = s.choix.length - vues;
  return [`<span class="juste">${vues} sur ${q.bonnes.length} ${vues > 1 ? 'trouvées' : 'trouvée'}</span>`, manque && `<span class="manque">${pluriel(manque, 'manquée', 'manquées')}</span>`, trop && `<span class="faux">${trop} en trop</span>`].filter(Boolean).join(' ');
}

/* ---------- Questions libres à Claude ---------- */
const reponseDonnee = (s, q) => q.type === 'assoc' ? Object.entries(s.choix).map(([g, d]) => g + ' : ' + (d || 'rien')).join(' ; ') : s.choix.join(' ; ');
const contexteQuestion = (s, q) => `Le candidat vient de répondre à cette question (${CATS[q.cat][0]}).
Question : ${q.q}${q.options ? '\nPropositions : ' + q.options.join(' ; ') : q.groupes ? '\nPropositions : ' + Object.values(q.groupes).flat().join(' ; ') : ''}
Bonne réponse : ${bonneReponse(q)}
Sa réponse : ${reponseDonnee(s, q) || 'aucune'} (${s.rendu.juste ? 'juste' : 'fausse'})
Explication affichée : ${q.exp}
Source : ${q.src}${s.complement ? '\nComplément déjà rédigé par Claude : ' + s.complement : ''}`;
const contexteFiche = f => `Le candidat lit sa fiche « ${f.titre} ».\n` + f.sections.map(x => '## ' + x.titre + '\n' + x.points.map(p => '- ' + p).join('\n')).join('\n')
  + (f.cat === 'structures' ? '\n## Organigramme\n' + structures.niveaux.map(n => `- ${n.nom} : ${n.qui}. ${n.services} ${n.exemple}`).join('\n') + '\n## Relais par domaine\n' + structures.domaines.map(d => `- ${d.nom} : ` + d.relais.map((r, i) => r && structures.niveaux[i].nom + ' = ' + r).filter(Boolean).join(' ; ')).join('\n') : '');

function enHtml(t) { // paragraphes, listes à tirets et gras : rien d'autre n'est interprété
  let h = '', liste = false;
  for (const l of t.trim().split(/\n+/)) {
    const p = /^\s*(?:[-*•]|\d+[.)])\s+(.*)/.exec(l);
    if (!!p !== liste) { h += p ? '<ul>' : '</ul>'; liste = !!p; }
    h += p ? `<li>${gras(p[1])}</li>` : l.trim() ? `<p>${gras(l.replace(/^#+\s*/, ''))}</p>` : '';
  }
  return h + (liste ? '</ul>' : '');
}

/* Après chaque réponse à une question libre, de nouvelles questions rejoignent la banque, même si le candidat est déjà passé à la suite. */
async function creerSuite(s, q, tour, question, rep) {
  if (!conf().suite) return;
  const z = document.createElement('div'); z.className = 'suite'; z.setAttribute('role', 'status');
  z.innerHTML = '<p class="charge">Claude prépare des questions sur ce point…</p>'; tour.append(z);
  const cat = q.theme === 'structures' ? 'gouv' : q.cat === 'sigles' && CATS[q.theme] ? q.theme : q.cat;
  try {
    const r = await questionsAssociees({ q, cat, question, reponse: rep.texte, sources: rep.sources, modele: conf().modele, connues: toutes.filter(x => x.cat === cat && !x.serie).map(x => x.q).slice(-120) });
    const vus = new Set(toutes.map(x => x.id)), neuves = r.questions.filter(x => !vus.has(x.id) && vus.add(x.id)), n = neuves.length;
    if (!n) { z.innerHTML = `<p class="aide">Rien de nouveau à transformer en question. Coût : ${euros(r.cout)}</p>`; return; }
    etat.ia.push(...neuves); reunir(); enregistrer();
    if (!z.isConnected) return dire(pluriel(n, 'question ajoutée', 'questions ajoutées') + ' à ta banque, à partir de ton échange avec Claude.');
    z.innerHTML = `<p class="note">${pluriel(n, 'nouvelle question', 'nouvelles questions')} sur ce point dans ta banque (${esc(CATS[cat][0])}), coût ${euros(r.cout)}. <button type="button" class="lien">${n > 1 ? 'Les faire' : 'La faire'} juste après</button></p>`;
    $('button', z).onclick = e => {
      if (seance !== s) return;
      s.file.unshift(...neuves); s.total += n;
      e.target.replaceWith(n > 1 ? 'Elles arrivent juste après.' : 'Elle arrive juste après.');
    };
  } catch (err) { if (z.isConnected) z.innerHTML = `<p class="aide">Pas de nouvelle question cette fois. ${esc(err.message)}</p>`; }
}

function brancherDialogue(bouton, zone, contexte, suite) {
  bouton.onclick = () => {
    if (!lireCle()) { zone.innerHTML = SANS_CLE; return; }
    bouton.hidden = true;
    const fil = { messages: [], web: false, modele: conf().modele };
    zone.innerHTML = `<section class="dialogue"><h3>Ta question à Claude</h3><div class="fil" aria-live="polite"></div>
      <form><textarea rows="2" aria-label="Ta question" placeholder="Par exemple : et si l’élève est majeur ?"></textarea>
      <label class="case"><input type="checkbox" ${conf().web ? 'checked' : ''}>Vérifier sur les sites officiels (plus lent, un peu plus cher)</label>
      <button class="principal">Envoyer</button></form></section>`;
    const fl = $('.fil', zone), form = $('form', zone), champ = $('textarea', zone), web = $('input', zone), envoi = $('button', form);
    champ.focus();
    champ.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(hover:hover)').matches) { e.preventDefault(); form.requestSubmit(); } };
    form.onsubmit = async e => {
      e.preventDefault();
      const question = champ.value.trim(); if (!question || envoi.disabled) return;
      const debut = !fil.messages.length; if (debut) fil.web = web.checked;
      envoi.disabled = true; web.disabled = true; champ.value = '';
      const tour = document.createElement('div');
      tour.innerHTML = `<p class="moi">${esc(question)}</p><div class="rep"><p class="charge">${fil.web ? 'Claude cherche et rédige…' : 'Claude répond…'}</p></div>`;
      fl.append(tour); tour.scrollIntoView({ block: 'nearest' });
      try {
        const r = await converser(fil, question, debut ? contexte() : '');
        $('.rep', tour).innerHTML = enHtml(r.texte) + (r.sources.length ? `<p class="source">Sources : ${r.sources.slice(0, 5).map(([u, t]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`).join(', ')}</p>` : '') + `<p class="aide">Coût : ${euros(r.cout)}</p>`;
        if (suite) suite(tour, question, r);
        $('.case', zone).hidden = true; champ.placeholder = 'Une autre question ?';
      } catch (err) {
        $('.rep', tour).innerHTML = `<p class="note">${esc(err.message)}</p>`;
        if (!champ.value) champ.value = question;
        if (debut) web.disabled = false;
      }
      envoi.disabled = false;
    };
  };
}
const SANS_CLE = '<p class="note">Cette fonction demande une clé API. <a href="#reglages">L’ajouter dans les réglages</a>. Le reste de l’app fonctionne sans elle.</p>';

async function approfondir() {
  const s = seance, q = s.q, z = $('#ia');
  if (!lireCle()) { z.innerHTML = SANS_CLE; return; }
  $('#plus').disabled = true; z.innerHTML = '<p class="charge">Claude rédige un complément…</p>';
  try {
    const r = await expliquer(q, reponseDonnee(s, q), s.rendu.juste, conf().modele);
    if (seance === s && s.q === q) s.complement = r.texte;
    if (seance && seance.q === q) z.innerHTML = `<div class="contexte ia"><h3>Le complément de Claude</h3>${r.texte.trim().split(/\n{2,}/).map(p => `<p>${gras(p)}</p>`).join('')}<p class="aide">Coût : ${euros(r.cout)}</p></div>`;
  } catch (e) { if (seance && seance.q === q) { z.innerHTML = `<p class="note">${esc(e.message)}</p>`; $('#plus').disabled = false; } }
}

/* ---------- Douter d'une question ---------- */
const enTexte = q => `<p><b>${esc(q.q)}</b></p>` + (q.type === 'ordre' ? `<ol>${q.ordre.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : q.type === 'assoc' ? `<ul>${q.paires.map(p => `<li>${esc(p[0])} : ${esc(p[1])}</li>`).join('')}</ul>`
  : `<p>${q.bonnes.length > 1 ? 'Bonnes réponses' : 'Bonne réponse'} : ${q.bonnes.map(esc).join(' ; ')}</p>${q.type === 'vf' ? '' : `<p>Propositions fausses : ${q.options.filter(o => !q.bonnes.includes(o)).map(esc).join(' ; ')}</p>`}`) + `<p>${esc(q.exp)}</p>`;

/* La question ne compte plus : ni dans la séance, ni dans le suivi. */
function retirerReponse(s, q) {
  const premier = s.rendu ? !s.rendu.reprise : !s.repris.has(q.id);
  if (s.rendu) {
    const av = JSON.parse(s.avant), j = etat.jours[s.jour], m = j && j[appareil];
    if (av) etat.q[q.id] = av; else delete etat.q[q.id];
    if (m) { m.n--; if (s.rendu.juste) m.ok--; m.ms -= Math.min(s.ms, 120000); }
    if (premier) {
      s.faites--; if (s.rendu.juste) s.justes--; else s.rates = s.rates.filter(x => x.id !== q.id);
      if (s.cle) etat.prog[s.cle] = Math.max(0, (etat.prog[s.cle] || 0) - 1);
    }
  }
  if (premier) s.total--;
  s.file = s.file.filter(x => x.id !== q.id);
  enregistrer();
}

/* ---------- Retirer une question ---------- */
function proposerRetrait(q, r) {
  const x = etat.q[q.id], manques = x ? x.n - x.ok : 0;
  return r.juste || manques < 3 ? '' : `<p class="note">Tu as manqué cette question ${manques} fois. Si elle te semble trop difficile ou non pertinente, tu peux <button type="button" class="lien" id="retirer2">la retirer</button>.</p>`;
}
function ouvrirRetrait(q, ensuite) {
  const d = $('#fdoute');
  d.innerHTML = `<h2>Retirer cette question ?</h2><p>${esc(q.q)}</p><p class="aide">Elle ne te sera plus posée. Tu pourras la remettre depuis les Réglages.</p>
    <div class="actions">${Object.entries(MOTIFS).map(([m, t]) => `<button type="button" class="principal" data-motif="${m}">${t}</button>`).join('')}<button type="button" class="secondaire" data-fermer>Annuler</button></div>`;
  d.onclose = null;
  $('[data-fermer]', d).onclick = () => d.close();
  d.querySelectorAll('[data-motif]').forEach(b => b.onclick = () => {
    etat.ecart[q.id] = { t: Date.now(), motif: b.dataset.motif };
    reunir(); d.close(); ensuite(); enregistrer();
    dire('Question retirée. Tu peux la remettre depuis les Réglages.');
  });
  d.showModal();
}
/* Dans un bloc du programme, une autre question du même domaine prend la place, pour que le bloc puisse être terminé. */
function remplacer(s, q) {
  s.rates = s.rates.filter(x => x.id !== q.id);
  if (!s.cle) return;
  const pris = new Set([...s.deja, ...s.file.map(x => x.id)]), [autre] = choisir(etat, banque.filter(x => !pris.has(x.id)), { cats: [q.cat], n: 1 });
  if (autre) { s.file.push(autre); s.total++; }
  else etat.prog[s.cle] = Math.min(s.plein, (etat.prog[s.cle] || 0) + 1);
}
function remettre(ids) { for (const id of ids) etat.ecart[id] = { t: Date.now() }; reunir(); enregistrer(); }

function ouvrirDoute(s, q) {
  const d = $('#fdoute'), avant = !s.rendu, arret = new AbortController(); let passer = false;
  d.innerHTML = `<h2>Un doute sur cette question ?</h2>` + (lireCle() ? `<form>
    <label for="tdoute">Qu’est-ce qui te semble faux ?</label>
    <textarea id="tdoute" rows="4" placeholder="Par exemple : ce délai a changé, ou cette réponse me paraît juste aussi."></textarea>
    <p class="aide">Claude vérifie sur les sites officiels. Si la question est fausse, il la corrige.${avant ? ' L’analyse dévoile la réponse : cette question ne sera pas comptée.' : ''}</p>
    <div class="actions"><button class="principal">Vérifier</button><button type="button" class="secondaire" data-fermer>Annuler</button></div></form><div id="verdict" aria-live="polite"></div>`
    : SANS_CLE + '<div class="actions"><button type="button" class="secondaire" data-fermer>Fermer</button></div>');
  const brancher = () => d.querySelectorAll('[data-fermer]').forEach(b => b.onclick = () => d.close());
  brancher(); d.querySelectorAll('a[href^="#"]').forEach(a => a.addEventListener('click', () => d.close()));
  d.onclose = () => { arret.abort(); if (passer && seance === s) prochaine(); };
  d.showModal();
  const form = $('form', d); if (!form) return;
  const v = $('#verdict'), envoi = $('.principal', form), champ = $('textarea', form);
  form.onsubmit = async e => {
    e.preventDefault();
    const doute = champ.value.trim(); if (!doute) return champ.focus();
    envoi.disabled = champ.disabled = true; v.innerHTML = '<p class="charge">Claude vérifie dans les textes. Cela peut prendre une minute…</p>';
    try {
      const f = fiches[q.cat === 'sigles' ? q.theme : q.cat], r = await examinerDoute(q, doute, f ? contexteFiche(f) : 'aucune', { modele: conf().modele, signal: arret.signal });
      if (!d.open || seance !== s || s.q !== q) return;
      const corrigee = !!r.correction;
      if (corrigee) {
        const origine = trouverOrigine(q.id);
        etat.corr[q.id] = { t: Date.now(), sig: signature(origine), nouveau: r.correction, ancien: q.q, doute, analyse: r.analyse };
        reunir();
      }
      if (corrigee || avant) { retirerReponse(s, q); passer = true; }
      const titre = { juste: 'La question est juste', fausse: corrigee ? 'Tu as raison, la question est corrigée' : 'Tu as raison, mais la correction proposée est inutilisable', incertain: 'Impossible de trancher' }[r.verdict];
      form.hidden = true;
      v.innerHTML = `<p class="moi">${esc(doute)}</p><h3 class="v-${r.verdict}">${titre}</h3>${enHtml(r.analyse)}
        ${r.sources.length ? `<p class="source">Sources : ${r.sources.slice(0, 5).map(([u, t]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`).join(', ')}</p>` : '<p class="source">Aucune source en ligne citée : recoupe avant de t’y fier.</p>'}
        ${corrigee ? `<div class="contexte"><h3>Nouvelle version</h3>${enTexte(r.correction)}</div><p class="aide">Ta réponse n’est pas comptée. La question reviendra dans sa nouvelle version.</p>` : r.verdict === 'juste' ? '' : '<p class="aide">La question n’a pas été modifiée.</p>'}
        <p class="aide">Coût : ${euros(r.cout)}</p>
        <div class="actions"><button type="button" class="principal" data-fermer>${passer ? 'Question suivante' : 'Revenir à la correction'}</button>${corrigee ? '<button type="button" class="secondaire" id="retablir">Garder l’ancienne version</button>' : ''}</div>`;
      brancher(); d.scrollTop = 0; enregistrer();
      const rt = $('#retablir'); if (rt) rt.onclick = () => { retablir(q.id); rt.disabled = true; rt.textContent = 'Ancienne version rétablie'; };
    } catch (err) {
      if (err.name === 'AbortError') return;
      v.innerHTML = `<p class="note">${esc(err.message)}</p>`; envoi.disabled = champ.disabled = false;
    }
  };
}
const trouverOrigine = id => base.find(q => q.id === id) || etat.ia.find(q => q.id === id);
function retablir(id) { etat.corr[id] = { t: Date.now() }; reunir(); enregistrer(); } // trace datée, pour que la fusion entre appareils garde ce choix

function finSeance(interrompue) {
  if ($('#fdoute').open) { $('#fdoute').onclose = null; $('#fdoute').close(); }
  const s = seance; seance = null; document.body.classList.remove('en-seance');
  if (!s.faites) return router();
  if (interrompue && location.hash.startsWith('#fiches.')) return router();
  const min = Math.max(1, Math.round((Date.now() - s.debut) / 6e4)), cats = {};
  for (const q of s.rates) cats[q.cat] = (cats[q.cat] || 0) + 1;
  app.innerHTML = `<header class="entete"><p class="compte">${esc(s.titre)}</p><h1>${s.justes} sur ${s.faites} du premier coup</h1><p>${pluriel(min, 'minute', 'minutes')}</p>
    <button class="principal" id="ok">Revenir au programme</button></header>
    ${s.rates.length ? `<h2>À retenir</h2><ul class="rates">${s.rates.map(q => `<li><b>${esc(q.q)}</b><span>${esc(q.exp)}</span></li>`).join('')}</ul>
    <h2>Fiches utiles</h2><p class="puces">${Object.entries(cats).sort((a, b) => b[1] - a[1]).filter(([c]) => fiches[c]).map(([c, n]) => `<a href="#fiches.${c}">${esc(CATS[c][0])} (${n})</a>`).join('')}</p>` : '<p class="note">Aucune erreur. Ces questions reviendront plus tard, pour vérifier que tu les gardes en mémoire.</p>'}`;
  $('#ok').onclick = () => { if (location.hash === '#jour') router(); else location.hash = 'jour'; };
  scrollTo(0, 0);
}

addEventListener('keydown', e => {
  if ($('#fdoute').open) return;
  if (e.key === 'Escape') cacherSigle();
  if (e.key === 'Enter' && sigleDe(e)) return;
  if (!seance || e.metaKey || e.ctrlKey || e.altKey || /SELECT|INPUT|TEXTAREA/.test(e.target.tagName)) return;
  if (!seance.rendu && /^[1-8]$/.test(e.key) && (seance.groupes || seance.q.type !== 'assoc' && seance.options)[+e.key - 1]) { cocher(+e.key - 1); e.preventDefault(); }
  else if (e.key === 'Enter' && !(seance.rendu && e.target.tagName === 'BUTTON')) { if (seance.rendu) prochaine(); else if (complet(seance)) valider(); e.preventDefault(); }
});

/* ---------- S'entraîner ---------- */
let filtre = { cats: new Set(), n: 20, mode: 'auto', niveau: 0 };
function vueEntrainement() {
  const err = choisir(etat, banque, { n: 999, mode: 'erreurs' }).length;
  app.innerHTML = `<h1 class="titre-page">S’entraîner</h1>
  <h2>Domaines</h2>
  <div class="puces">${Object.entries(CATS).map(([c, [nom, p]]) => `<button data-cat="${c}" aria-pressed="${filtre.cats.has(c)}">${esc(nom)}</button>`).join('')}</div>
  <p class="aide"><button class="lien" id="frag">Mes points fragiles</button> <button class="lien" id="tous">Tout décocher</button> Sans choix, tous les domaines sont tirés.</p>
  <div class="reglettes">
    <label>Questions<select id="n">${[10, 20, 30, 40, 60].map(n => `<option${n === filtre.n ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
    <label>Tirage<select id="mode">${[['auto', 'Progressif'], ['neuf', 'Seulement des nouvelles'], ['revoir', 'À revoir aujourd’hui'], ['erreurs', 'Mes erreurs (' + err + ')']].map(([v, t]) => `<option value="${v}"${v === filtre.mode ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
    <label>Niveau<select id="niv">${['Automatique', 'Bases', 'Maîtrise', 'Expert'].map((t, i) => `<option value="${i}"${i === filtre.niveau ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
  </div>
  <button class="principal" id="go">Lancer la séance</button>
  <h2>Lois : année, nom, contenu</h2>
  <p>On te donne une année, un nom ou un contenu. À toi de retrouver les deux autres.</p>
  <p><button class="secondaire" id="reperes">S’entraîner sur 15 repères</button></p>
  <h2>Nouvelles questions avec Claude</h2>
  <p>Claude écrit des questions inédites à partir de ta fiche, de tes erreurs et, si tu le veux, d’une recherche sur les sites officiels. Elles rejoignent ta banque.</p>
  <form id="gen" class="reglettes">
    <label>Domaine<select id="gcat">${Object.entries(CATS).filter(([c]) => c !== 'sigles').map(([c, [nom]]) => `<option value="${c}"${filtre.cats.has(c) ? ' selected' : ''}>${esc(nom)}</option>`).join('')}</select></label>
    <label>Nombre<select id="gn"><option>5</option><option selected>10</option><option>15</option></select></label>
    <label class="large">Précision, facultatif<input id="gp" autocomplete="off" placeholder="Exemple : les dernières annonces sur le lycée"></label>
    <label class="case"><input type="checkbox" id="gw" ${conf().web ? 'checked' : ''}>Vérifier sur le web (plus lent, indispensable pour l’actualité)</label>
    <button class="principal" id="ggo">Écrire les questions</button>
  </form>
  <div id="getat" role="status"></div>
  ${etat.ia.length ? `<p class="aide">${pluriel(etat.ia.length, 'question de Claude', 'questions de Claude')} dans ta banque. <button class="lien" id="gdel">Les supprimer</button></p>` : ''}`;
  app.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { const c = b.dataset.cat; filtre.cats.has(c) ? filtre.cats.delete(c) : filtre.cats.add(c); b.setAttribute('aria-pressed', filtre.cats.has(c)); });
  $('#frag').onclick = () => { filtre.cats = new Set(FRAGILES); vueEntrainement(); };
  $('#tous').onclick = () => { filtre.cats.clear(); vueEntrainement(); };
  $('#n').onchange = e => filtre.n = +e.target.value; $('#mode').onchange = e => filtre.mode = e.target.value; $('#niv').onchange = e => filtre.niveau = +e.target.value;
  $('#go').onclick = () => demarrer({ titre: 'Entraînement', liste: choisir(etat, banque, { cats: filtre.cats.size ? [...filtre.cats] : null, n: filtre.n, mode: filtre.mode, niveau: filtre.niveau }) });
  $('#reperes').onclick = lancerReperes;
  $('#gen').onsubmit = e => { e.preventDefault(); generer($('#gcat').value, +$('#gn').value, $('#gp').value.trim(), $('#gw').checked); };
  const d = $('#gdel'); if (d) d.onclick = () => { if (d.dataset.sur) { const ids = new Set(etat.ia.map(q => q.id)); etat.ia = []; for (const i of ids) delete etat.q[i]; reunir(); enregistrer(); vueEntrainement(); } else { d.dataset.sur = 1; d.textContent = 'Confirmer la suppression'; } };
}

const lancerReperes = () => demarrer({ titre: 'Lois : année, nom, contenu', liste: choisir(etat, banque, { cats: ['lois'], serie: 'reperes', n: 15 }) });

async function generer(cat, n, precision, web) {
  const z = $('#getat');
  if (!lireCle()) { z.innerHTML = '<p class="note">Ajoute d’abord ta clé API dans les <a href="#reglages">réglages</a>.</p>'; return; }
  const b = $('#ggo'); b.disabled = true;
  z.innerHTML = `<p class="charge">Claude ${web ? 'consulte les sources et ' : ''}écrit ${n} questions. Compte une à trois minutes, sans fermer cette page.</p>`;
  const liste = banque.filter(q => q.cat === cat), f = fiches[cat];
  const erreurs = liste.filter(q => etat.q[q.id] && etat.q[q.id].p < 2 && etat.q[q.id].ok < etat.q[q.id].n).slice(0, 12).map(q => q.q);
  try {
    const r = await genererQuestions({ cat, n, web, precision, modele: conf().modele, niveau: niveauOuvert(etat, liste), erreurs, connues: toutes.filter(q => q.cat === cat && !q.serie).map(q => q.q).slice(-120), fiche: f ? f.sections.map(s => s.titre + '\n' + s.points.join('\n')).join('\n\n') : '' });
    const vus = new Set(toutes.map(q => q.id)), neuves = r.questions.filter(q => !vus.has(q.id));
    if (!neuves.length) throw new Error('Aucune question exploitable reçue. Relance la génération.');
    etat.ia.push(...neuves); reunir(); enregistrer();
    if ($('#getat')) { $('#getat').innerHTML = `<p class="note">${pluriel(neuves.length, 'nouvelle question', 'nouvelles questions')}, coût ${euros(r.cout)}. <button class="lien" id="gjouer">Y répondre maintenant</button></p>`; $('#gjouer').onclick = () => demarrer({ titre: 'Questions de Claude', liste: melange(neuves) }); }
    else dire(neuves.length + ' nouvelles questions sont prêtes dans ta banque.');
  } catch (e) { const g = $('#getat'); if (g) g.innerHTML = `<p class="note">${esc(e.message)}</p>`; else dire(e.message); }
  const bb = $('#ggo'); if (bb) bb.disabled = false;
}

/* ---------- Fiches ---------- */
const organigramme = () => `<section><h2>L’organigramme, du ministre à ton collège</h2><ol class="organi">${structures.niveaux.map(n => `<li><div class="echelon"><h3>${esc(n.nom)}</h3><p class="qui">${sigler(esc(n.qui))}</p><p>${sigler(esc(n.services))}</p>${n.exemple ? `<p class="exemple"><b>Chez toi :</b> ${sigler(esc(n.exemple))}</p>` : ''}</div>${n.lien ? `<p class="lien-bas">${sigler(esc(n.lien))}</p>` : ''}</li>`).join('')}</ol></section>
  <section><h2>Qui relaie quoi, domaine par domaine</h2><p>Chaque politique part d’une direction du ministère et descend jusqu’à l’établissement. Un tiret, ou un échelon absent sur iPhone, veut dire que je n’ai pas trouvé de relais propre dans les sources officielles.</p>
  <table class="relais"><thead><tr>${structures.niveaux.map(n => `<th scope="col">${esc(n.nom)}</th>`).join('')}</tr></thead>${structures.domaines.map(d => `<tbody><tr><th colspan="5" scope="rowgroup">${esc(d.nom)}</th></tr><tr>${d.relais.map((r, i) => `<td class="${r ? '' : 'vide'}" data-n="${esc(structures.niveaux[i].nom)}"><span>${r ? sigler(esc(r)) : '–'}</span></td>`).join('')}</tr></tbody>`).join('')}</table></section>`;
const duDomaine = c => c === 'structures' ? banque.filter(q => q.theme === c) : banque.filter(q => q.cat === c);
function vueFiches(cat) {
  const f = fiches[cat];
  if (f) {
    app.innerHTML = `<p class="retour"><a href="#fiches">Toutes les fiches</a></p><article class="fiche"><h1 class="titre-page">${esc(f.titre)}</h1>${cat === 'structures' ? organigramme() : ''}
    ${f.sections.map(s => `<section><h2>${esc(s.titre)}</h2><ul>${s.points.map(p => `<li>${sigler(liens(gras(p)))}</li>`).join('')}</ul></section>`).join('')}
    ${cat === 'lois' ? `<section><h2>Toutes les lois à situer</h2><dl class="frise">${lois.map(x => `<div><dt>${esc(x.annee)}</dt><dd><b>${esc(x.nom)}</b> ${sigler(esc(x.contenu))}</dd></div>`).join('')}</dl></section>` : ''}</article>
    <div class="actions"><button class="principal" id="q">M’interroger sur cette fiche</button>${cat === 'lois' ? '<button class="secondaire" id="reperes">Année, nom, contenu : 15 repères</button>' : ''}<button class="secondaire" id="demande">Poser une question à Claude</button><a class="secondaire" href="#jour">Revenir au programme</a></div><div id="dialogue"></div>`;
    brancherDialogue($('#demande'), $('#dialogue'), () => contexteFiche(f));
    if (cat === 'lois') $('#reperes').onclick = lancerReperes;
    $('#q').onclick = () => demarrer({ titre: f.titre, liste: choisir(etat, duDomaine(cat), { n: 15 }) });
    return;
  }
  if (cat === 'sigles') {
    app.innerHTML = `<p class="retour"><a href="#fiches">Toutes les fiches</a></p><h1 class="titre-page">Sigles</h1><label class="recherche">Chercher un sigle ou un mot<input id="rs" type="search" autocomplete="off"></label><dl class="sigles" id="ls"></dl>`;
    const rendre = () => { const m = $('#rs').value.toLowerCase().trim(); $('#ls').innerHTML = sigles.filter(x => !m || (x.s + ' ' + x.d + ' ' + x.note).toLowerCase().includes(m)).map(x => `<div><dt>${esc(x.s)}</dt><dd>${esc(x.d)}${x.note ? `<span>${esc(x.note)}</span>` : ''}</dd></div>`).join('') || '<p>Aucun sigle trouvé.</p>'; };
    $('#rs').oninput = rendre; rendre(); return;
  }
  const ordre = [...FRAGILES, ...Object.keys(CATS).filter(c => !FRAGILES.includes(c)).flatMap(c => c === 'gouv' ? [c, 'structures'] : c)];
  app.innerHTML = `<h1 class="titre-page">Fiches</h1><p>Une page par domaine. Lis-la avant la série de questions, puis reviens-y après tes erreurs.</p>
  <p><button class="secondaire" id="demande">Poser une question à Claude</button></p><div id="dialogue"></div>
  <ul class="liste-fiches">${ordre.filter(c => fiches[c] || c === 'sigles').map(c => { const b = bilan(etat, duDomaine(c)); return `<li><a href="#fiches.${c}"><b>${esc(c === 'sigles' ? 'Glossaire des sigles' : fiches[c].titre)}</b><span>${b.vues ? Math.round(b.part * 100) + ' % acquis' : 'à découvrir'}</span></a></li>`; }).join('')}</ul>`;
  brancherDialogue($('#demande'), $('#dialogue'), () => '');
}

/* ---------- Progrès ---------- */
function vueProgres() {
  const tout = bilan(etat, banque), auj = jourISO();
  const jour = d => Object.values(etat.jours[d] || {}).reduce((s, x) => ({ n: s.n + x.n, ok: s.ok + x.ok, ms: s.ms + x.ms }), { n: 0, ok: 0, ms: 0 });
  const actifs = Object.keys(etat.jours).filter(d => jour(d).n > 0).sort();
  if (!tout.vues) { app.innerHTML = '<h1 class="titre-page">Progrès</h1><p class="note">Tes statistiques apparaîtront après ta première séance. Le test de positionnement est un bon début : il balaie tous les domaines en 40 questions.</p><p><a class="principal" href="#jour">Voir le programme</a></p>'; return; }
  const debut = actifs[0] < plusJours(auj, -13) ? plusJours(auj, -13) : actifs[0];
  const jours = []; for (let d = debut; d <= auj; d = plusJours(d, 1)) jours.push([d, jour(d)]);
  const max = Math.max(...jours.map(x => x[1].n), 1), ms = Object.keys(etat.jours).reduce((s, d) => s + jour(d).ms, 0);
  const cats = Object.keys(CATS).map(c => [c, bilan(etat, banque.filter(q => q.cat === c))]).filter(([, b]) => b.total).sort((a, b) => a[1].part - b[1].part || b[1].total - a[1].total);
  const faibles = cats.filter(([, b]) => b.n >= 5 && b.taux < .7).sort((a, b) => a[1].taux - b[1].taux).slice(0, 3);
  const dures = banque.filter(q => etat.q[q.id] && etat.q[q.id].n - etat.q[q.id].ok >= 2).sort((a, b) => (etat.q[b.id].n - etat.q[b.id].ok) - (etat.q[a.id].n - etat.q[a.id].ok)).slice(0, 8);
  app.innerHTML = `<h1 class="titre-page">${Math.round(tout.part * 100)} % de la banque acquis</h1>
  <dl class="chiffres"><div><dt>Réussite</dt><dd>${Math.round(tout.taux * 100)} %</dd></div><div><dt>Réponses données</dt><dd>${tout.n}</dd></div><div><dt>Questions vues</dt><dd>${tout.vues} sur ${tout.total}</dd></div><div><dt>Temps de réponse cumulé</dt><dd>${ms >= 36e5 ? Math.floor(ms / 36e5) + ' h ' + String(Math.round(ms % 36e5 / 6e4)).padStart(2, '0') : Math.max(1, Math.round(ms / 6e4)) + ' min'}</dd></div></dl>
  ${faibles.length ? `<p class="note">À travailler en priorité : ${faibles.map(([c, b]) => `${esc(CATS[c][0])} (${Math.round(b.taux * 100)} % de réussite)`).join(', ')}. <button class="lien" id="faible">Lancer 20 questions</button></p>` : ''}
  <h2>Par domaine</h2>
  <p class="aide">Barre pleine : questions acquises. Barre claire : questions déjà vues. Une question est acquise quand tu la sais du premier coup ou après trois révisions réussies.</p>
  <ul class="domaines">${cats.map(([c, b]) => `<li><button data-c="${c}"><span>${esc(CATS[c][0])}</span><span class="double"><i class="vu" style="width:${b.vues / b.total * 100}%"></i><i style="width:${b.part * 100}%"></i></span><b>${b.taux === null ? 'pas encore vu' : Math.round(b.taux * 100) + ' % justes'}</b></button></li>`).join('')}</ul>
  <h2>Jour par jour</h2>
  <div class="jours">${jours.map(([d, x]) => `<div title="${esc(NOMJOUR(d))} : ${x.n} réponses, ${x.ok} justes"><b>${x.n || ''}</b><span style="height:${x.n / max * 100}%"><i style="height:${x.n ? x.ok / x.n * 100 : 0}%"></i></span><em>${enDate(d).getDate()}/${enDate(d).getMonth() + 1}</em></div>`).join('')}</div>
  <p class="aide">Nombre de réponses par jour. La partie pleine correspond aux réponses justes.</p>
  ${dures.length ? `<h2>Questions qui résistent</h2><ul class="rates">${dures.map((q, i) => `<li><b>${esc(q.q)}</b><span>${esc(q.exp)}</span><button class="lien" data-retirer="${i}">Retirer cette question</button></li>`).join('')}</ul>` : ''}`;
  app.querySelectorAll('[data-retirer]').forEach(b => b.onclick = () => ouvrirRetrait(dures[+b.dataset.retirer], () => { const y = scrollY; vueProgres(); scrollTo(0, y); }));
  const f = $('#faible'); if (f) f.onclick = () => demarrer({ titre: 'Points faibles', liste: choisir(etat, banque, { cats: faibles.map(x => x[0]), n: 20 }) });
  app.querySelectorAll('[data-c]').forEach(b => b.onclick = () => demarrer({ titre: CATS[b.dataset.c][0], liste: choisir(etat, banque, { cats: [b.dataset.c], n: 15 }) }));
}

/* ---------- Réglages ---------- */
function vueReglages() {
  const corrigees = Object.entries(etat.corr).filter(([id, c]) => c.nouveau && toutes.some(q => q.id === id && q.corrigee));
  const retirees = toutes.filter(q => ecartee(etat, q.id)).sort((a, b) => etat.ecart[b.id].t - etat.ecart[a.id].t);
  const cle = lireCle(), c = conf(); let durable = true; try { durable = !cle || !!localStorage.getItem('capperdir.cle'); } catch { }
  app.innerHTML = `<h1 class="titre-page">Réglages</h1>
  <section><h2>Clé API Claude</h2><p>Facultative. Elle sert à écrire de nouvelles questions, à approfondir une correction, à préparer des situations, à vérifier un doute et à répondre à tes propres questions. Elle reste sur cet appareil et part uniquement vers l’API d’Anthropic. Elle ne figure pas dans les sauvegardes.</p>
  <form id="fcle" class="reglettes"><label class="large">Clé<input id="cle" type="password" autocomplete="off" spellcheck="false" placeholder="${cle ? 'Une clé est enregistrée (…' + esc(cle.slice(-4)) + ')' : 'sk-ant-…'}"></label>
  <label class="case"><input type="checkbox" id="dur" ${durable ? 'checked' : ''}>Se souvenir de la clé sur cet appareil</label>
  <button class="principal">Enregistrer la clé</button>${cle ? '<button type="button" class="secondaire" id="oubli">Oublier la clé</button>' : ''}</form>
  <div class="reglettes"><label>Modèle<select id="mod">${Object.entries(MODELES).map(([v, [t]]) => `<option value="${v}"${v === c.modele ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
  <label class="case"><input type="checkbox" id="web" ${c.web ? 'checked' : ''}>Recherche web cochée par défaut</label>
  <label class="case"><input type="checkbox" id="csuite" ${c.suite ? 'checked' : ''}>Créer de nouvelles questions après mes échanges avec Claude</label></div></section>
  <section><h2>Passer du Mac à l’iPhone</h2><p>Les résultats sont enregistrés sur chaque appareil. Pour les réunir, envoie la sauvegarde par AirDrop, puis importe-la sur l’autre. L’import fusionne : pour chaque question, la réponse la plus récente est gardée.</p>
  <div class="actions"><button class="principal" id="exp">Envoyer ma sauvegarde</button><label class="secondaire fichier">Importer une sauvegarde<input type="file" id="imp" accept=".json,application/json"></label></div></section>
  <section><h2>Installer l’app</h2><p>Sur iPhone : ouvre le site dans Safari, bouton Partager, puis « Sur l’écran d’accueil ». Sur Mac : Safari, menu Fichier, puis « Ajouter au Dock ». Après une première ouverture, les questions fonctionnent sans connexion.</p></section>
  ${corrigees.length ? `<section><h2>Questions corrigées</h2><p>Corrections faites par Claude après un doute. Elles passent d’un appareil à l’autre avec la sauvegarde.</p>${corrigees.map(([id, c]) => `<details><summary>${esc(c.nouveau.q)}</summary><p>Ton doute : ${esc(c.doute)}</p>${enHtml(c.analyse)}<div class="contexte">${enTexte(c.nouveau)}</div><button class="secondaire" data-retablir="${esc(id)}">Rétablir l’ancienne version</button></details>`).join('')}</section>` : ''}
  <section><h2>Questions retirées</h2>${retirees.length ? `<p>${pluriel(retirees.length, 'question ne t’est plus posée', 'questions ne te sont plus posées')}.${retirees.length > 1 ? ' <button class="lien" id="remettre-tout">Toutes les remettre</button>' : ''}</p>
  <ul class="rates">${retirees.map(q => `<li><b>${esc(q.q)}</b><span>${esc(CATS[q.cat][0])}. ${MOTIFS[etat.ecart[q.id].motif] || 'Retirée'}.</span><button class="lien" data-remettre="${esc(q.id)}">Remettre</button></li>`).join('')}</ul>` : '<p>Aucune pour l’instant. Pendant une séance, touche « Retirer » au-dessus d’une question trop difficile ou non pertinente.</p>'}</section>
  <section><h2>Repartir de zéro</h2><p>Efface les résultats, les situations et les questions de Claude sur cet appareil. La clé, les corrections et la liste des questions retirées sont conservées.</p><button class="secondaire" id="zero">Effacer mes résultats</button></section>`;
  $('#fcle').onsubmit = e => { e.preventDefault(); const v = $('#cle').value.trim() || cle; if (!v) return dire('Colle d’abord ta clé.'); if (!/^sk-ant-/.test(v)) return dire('Une clé Claude commence par sk-ant-.'); garderCle(v, $('#dur').checked); dire('Clé enregistrée sur cet appareil.'); vueReglages(); };
  const o = $('#oubli'); if (o) o.onclick = () => { garderCle(''); dire('Clé oubliée.'); vueReglages(); };
  $('#mod').onchange = e => { etat.conf.modele = e.target.value; enregistrer(); }; $('#web').onchange = e => { etat.conf.web = e.target.checked; enregistrer(); };
  $('#csuite').onchange = e => { etat.conf.suite = e.target.checked; enregistrer(); };
  app.querySelectorAll('[data-retablir]').forEach(b => b.onclick = () => { retablir(b.dataset.retablir); dire('Ancienne version rétablie.'); vueReglages(); });
  app.querySelectorAll('[data-remettre]').forEach(b => b.onclick = () => { const y = scrollY; remettre([b.dataset.remettre]); dire('Question remise dans ta banque.'); vueReglages(); scrollTo(0, y); });
  const rt = $('#remettre-tout'); if (rt) rt.onclick = () => { remettre(retirees.map(q => q.id)); dire('Questions remises dans ta banque.'); vueReglages(); };
  $('#exp').onclick = exporter; $('#imp').onchange = importer;
  const z = $('#zero'); z.onclick = () => { if (!z.dataset.sur) { z.dataset.sur = 1; z.textContent = 'Confirmer : tout effacer'; return; } etat = Object.assign(etatVide(), { conf: etat.conf, corr: etat.corr, ecart: etat.ecart }); reunir(); enregistrer(); dire('Résultats effacés.'); vueReglages(); };
}
async function exporter() {
  const nom = 'capperdir-' + jourISO() + '.json', f = new File([JSON.stringify(etat)], nom, { type: 'application/json' });
  try { if (navigator.canShare && navigator.canShare({ files: [f] })) return await navigator.share({ files: [f], title: 'Sauvegarde CapPerdir' }); } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = nom; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function importer(e) {
  const f = e.target.files[0]; if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (!d || d.v !== 1 || typeof d.q !== 'object') throw 0;
    const avant = Object.keys(etat.q).length; etat = fusionner(etat, d); reunir(); enregistrer();
    dire('Sauvegarde fusionnée : ' + pluriel(Object.keys(etat.q).length - avant, 'question ajoutée', 'questions ajoutées') + ' à ton suivi.'); vueReglages();
  } catch { dire('Ce fichier n’est pas une sauvegarde CapPerdir.'); }
}

/* ---------- Démarrage ---------- */
(async () => {
  const lire = async n => { const r = await fetch('data/' + n + '.txt'); if (!r.ok) throw new Error(n); return insecables(await r.text()); };
  try {
    const noms = ['q1-discipline-lois', 'q2-budget-pro-ep', 'q3-eleves', 'q4-pilotage', 'q5-contexte', 'q6-strasbourg-actu', 'q7-internat-progres', 'q8-registres'];
    const [s, plus, l, st, f, ...qs] = await Promise.all(['sigles', 'sigles-plus', 'lois', 'structures', 'fiches', ...noms].map(lire));
    sigles = lireSigles(s); const extra = lireSigles(plus);
    parSigle = Object.fromEntries(sigles.concat(extra).map(x => [x.s, x])); motif = motifSigles(Object.values(parSigle)); fiches = lireFiches(f); lois = lireLois(l); structures = lireStructures(st); base = qs.flatMap(lireQuestions).concat(questionsLois(lois), questionsSigles(sigles));
    sigles = Object.values(parSigle).sort((a, b) => a.s.localeCompare(b.s, 'fr')); reunir();
    exempleSit = await fetch('data/situation-exemple.json').then(r => r.ok ? r.text() : null).then(t => t && JSON.parse(insecables(t))).catch(() => null);
    router();
  } catch (e) { app.innerHTML = '<p class="note">Les questions n’ont pas pu être chargées. Vérifie ta connexion, puis recharge la page.</p>'; console.error(e); }
  if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => { });
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { });
})();
