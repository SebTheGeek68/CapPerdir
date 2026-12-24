/* Moteur : lecture des données, répétition espacée, choix des questions, programme. Aucune interface ici. */
'use strict';

const EXAMEN = '2027-01-13';

const CATS = {
  discipline: ['Procédures disciplinaires', 3],
  lois: ['Textes de loi', 3],
  budget: ['Budget et finances', 3],
  lpro: ['Lycée professionnel, GRETA', 3],
  ep: ['REP+, éducation prioritaire', 3],
  internat: ['Internats', 3],
  inclusion: ['École inclusive, EBEP', 1.5],
  orientation: ['Orientation', 1.5],
  instances: ['Instances de l’EPLE', 1.5],
  rh: ['Ressources humaines', 1.5],
  peda: ['Pilotage pédagogique', 1.5],
  deonto: ['Déontologie, laïcité', 1.5],
  climat: ['Climat scolaire, protection', 1.5],
  gouv: ['Gouvernance, partenaires', 1.5],
  lgt: ['Lycée GT, collège, examens', 1.5],
  num: ['Outils numériques', 1.5],
  referents: ['Référents et dispositifs', 1.5],
  actu: ['Actualité', 2],
  strasbourg: ['Académie de Strasbourg', 1.5],
  registres: ['Registres de l’EPLE', 1.5],
  sigles: ['Sigles et acronymes', 1.5]
};
const FRAGILES = ['discipline', 'lois', 'budget', 'lpro', 'ep', 'internat'];
const NIVEAUX = ['', 'Bases', 'Maîtrise', 'Expert'];
const PAUSES = [0, 1, 2, 4, 7, 12]; // jours avant de revoir, selon le palier 0 à 5

/* ---------- Dates (locales) ---------- */
const jourISO = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const enDate = iso => { const [a, m, j] = iso.split('-').map(Number); return new Date(a, m - 1, j, 12); };
const plusJours = (iso, n) => { const d = enDate(iso); d.setDate(d.getDate() + n); return jourISO(d); };
const ecart = (a, b) => Math.round((enDate(b) - enDate(a)) / 864e5);

/* ---------- Lecture des fichiers de données ---------- */
const insecables = t => t.replace(/« /g, '«\u00a0').replace(/ ([»;:!?%€])/g, '\u00a0$1');
function empreinte(t) { let h = 5381; for (const c of t) h = ((h * 33) ^ c.codePointAt(0)) >>> 0; return h.toString(36); }

function lireQuestions(texte) {
  const out = [];
  for (const bloc of texte.trim().split(/\n\s*\n/)) {
    const L = bloc.split('\n').map(s => s.trim()).filter(Boolean);
    const tete = /^@(\w+) ([123]) \| (.+)$/.exec(L[0] || '');
    if (!tete || !CATS[tete[1]] || !(L[1] || '').startsWith('? ')) continue;
    const q = { cat: tete[1], niv: +tete[2], src: tete[3], q: L[1].slice(2), exp: '' };
    const bonnes = [], fausses = [], paires = [], ordre = [];
    for (const l of L.slice(2)) {
      if (l.startsWith('> ')) q.exp = l.slice(2);
      else if (l.startsWith('+ ')) bonnes.push(l.slice(2));
      else if (l.startsWith('- ')) fausses.push(l.slice(2));
      else if (l.startsWith('~ ')) paires.push(l.slice(2).split(' => '));
      else if (/^\d+\. /.test(l)) ordre.push(l.replace(/^\d+\. /, ''));
      else if (l === 'V' || l === 'F') q.vf = l === 'V';
    }
    if ('vf' in q) { q.type = 'vf'; q.bonnes = [q.vf ? 'Vrai' : 'Faux']; q.options = ['Vrai', 'Faux']; }
    else if (paires.length) { q.type = 'assoc'; q.paires = paires; }
    else if (ordre.length) { q.type = 'ordre'; q.ordre = ordre; }
    else { q.type = bonnes.length > 1 ? 'multi' : 'qcm'; q.bonnes = bonnes; q.options = bonnes.concat(fausses); }
    q.id = empreinte(q.cat + q.q);
    out.push(q);
  }
  return out;
}

function lireSigles(texte) {
  return texte.split('\n').filter(l => l && l[0] !== '#').map(l => {
    const [s, d, cat, note] = l.split(' | ');
    return { s, d, cat, note: note === '-' ? '' : note };
  });
}

/* Lois : année, nom, contenu. Seule l'année est demandée ; la date exacte reste dans la source. Un élément est donné, les deux autres sont à retrouver, chacun dans sa rubrique. */
const dateLongue = iso => { const [a, m, j] = iso.split('-').map(Number); return (j === 1 ? '1er' : j) + ' ' + 'janvier février mars avril mai juin juillet août septembre octobre novembre décembre'.split(' ')[m - 1] + ' ' + a; };
function lireLois(texte) {
  return texte.split('\n').filter(l => l && l[0] !== '#').map(l => {
    const [iso, nom, contenu, num, niv, theme, note] = l.split(' | ');
    return { iso, date: dateLongue(iso), annee: iso.slice(0, 4), nom, contenu, num: num === '-' ? '' : num, niv: +niv, theme, note };
  }).sort((a, b) => a.iso < b.iso ? -1 : 1);
}
const RUBRIQUES = { annee: 'Année', nom: 'Nom', contenu: 'Contenu principal' };
function questionsLois(lois) {
  const temps = x => enDate(x.iso).getTime(), out = [];
  for (const x of lois) {
    // Leurres : deux textes de la même époque, puis un texte du même thème. Toujours quatre années différentes, sinon deux réponses seraient justes.
    const reste = lois.filter(y => y.annee !== x.annee).sort((a, b) => Math.abs(temps(a) - temps(x)) - Math.abs(temps(b) - temps(x)));
    const leurres = [reste[0], reste.find(y => y.annee !== reste[0].annee)];
    const libres = reste.filter(y => leurres.every(z => z.annee !== y.annee)), parent = libres.find(y => y.theme === x.theme) || libres[0];
    const choix = lois.filter(y => y === x || y === parent || leurres.includes(y));
    const exp = `${x.nom}, ${x.annee}${x.num ? ` (n° ${x.num})` : ''} : ${x.contenu[0].toLowerCase() + x.contenu.slice(1)}. ${x.note}`;
    const src = x.num ? `${x.nom.startsWith('Ordonnance') ? 'Ordonnance' : 'Loi'} n° ${x.num} du ${x.date}` : `${x.nom}, ${x.date}`;
    const poser = (sens, niv, q) => {
      const r = Object.keys(RUBRIQUES).filter(k => k !== sens);
      out.push({ id: 'L' + (sens === 'annee' ? 'd' : sens[0]) + x.iso, cat: 'lois', serie: 'reperes', niv, type: 'assoc', q, exp, src, url: x.num ? 'https://www.legifrance.gouv.fr/search/all?tab_selection=all&searchField=ALL&query=' + x.num : '',
        paires: r.map(k => [RUBRIQUES[k], x[k]]), groupes: Object.fromEntries(r.map(k => [RUBRIQUES[k], choix.map(y => y[k])])) });
    };
    poser('contenu', x.niv, `Quel texte correspond à ce contenu : « ${x.contenu} » ?`);
    poser('nom', x.niv, `${x.nom} : de quelle année date ce texte, et que prévoit-il ?`);
    poser('annee', Math.min(3, x.niv + 1), `${x.annee} : lequel de ces textes est adopté, et que prévoit-il ?`);
  }
  return out;
}

/* Repérage des sigles dans un texte déjà échappé. Le plus long d'abord : IEN-IO avant IEN, REP+ avant REP. */
function motifSigles(sigles) {
  const tous = sigles.map(x => x.s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length);
  return new RegExp('(?<![\\p{L}\\p{N}&#])(?:' + tous.join('|') + ')(?![\\p{L}\\p{N}+])', 'gu');
}
/* Avant la réponse, un sigle reste muet si sa signification donnerait la réponse. */
function sigleMuet(q, x) {
  if (q.cat === 'sigles' || q.type === 'assoc' && q.paires.some(p => p[0].includes(x.s) || p[1].includes(x.s))) return true;
  if (/que signifie|que désigne|sigle/i.test(q.q)) return true;
  const deb = /^(?:qu'est-ce qu|que recouvre|que permet|à quoi sert)/i.exec(q.q); // la question porte sur le sigle lui-même
  if (deb && q.q.slice(deb[0].length, deb[0].length + 14 + x.s.length).includes(x.s)) return true;
  const def = mots(x.d), part = t => { const m = mots(t); let n = 0; for (const y of def) if (m.has(y)) n++; return def.size ? n / def.size : 0; };
  return (q.bonnes || []).some(b => part(b) >= .6 && !b.includes(x.s)) || (part(q.q) >= .6 && !q.q.includes(x.s));
}

function questionsSigles(sigles) {
  const proches = (x, champ) => {
    // Des leurres crédibles : même initiale d'abord, puis même domaine.
    const reste = sigles.filter(y => y !== x && y[champ] !== x[champ]);
    const note = y => (y.s[0] === x.s[0] ? 2 : 0) + (y.cat === x.cat ? 1.5 : 0) + (y.s.length === x.s.length ? .5 : 0) + (parseInt(empreinte(x.s + y.s), 36) % 100) / 100;
    return reste.sort((a, b) => note(b) - note(a)).slice(0, 3).map(y => y[champ]);
  };
  const out = [];
  for (const x of sigles) {
    const exp = x.s + ' : ' + x.d + '.' + (x.note ? ' ' + x.note + '.' : '');
    out.push({ id: 'S1' + x.s, cat: 'sigles', theme: x.cat, niv: 1, type: 'qcm', q: 'Que signifie ' + x.s + ' ?', bonnes: [x.d], options: [x.d, ...proches(x, 'd')], exp, src: 'Glossaire' });
    out.push({ id: 'S2' + x.s, cat: 'sigles', theme: x.cat, niv: 2, type: 'qcm', q: 'Quel sigle correspond à « ' + x.d + ' » ?', bonnes: [x.s], options: [x.s, ...proches(x, 's')], exp, src: 'Glossaire' });
  }
  return out;
}

function lireFiches(texte) {
  const fiches = {}; let f, s;
  for (const l of texte.split('\n')) {
    if (l.startsWith('# ')) { const [cat, titre] = l.slice(2).split(' | '); f = fiches[cat] = { cat, titre, sections: [] }; }
    else if (l.startsWith('## ')) f.sections.push(s = { titre: l.slice(3), points: [] });
    else if (l.startsWith('- ')) s.points.push(l.slice(2));
  }
  return fiches;
}

/* Organigramme des structures : les échelons, puis le relais de chaque domaine à chaque échelon. */
function lireStructures(texte) {
  const niveaux = [], domaines = [];
  for (const l of texte.split('\n')) {
    const [genre, nom, ...c] = l.split(' | ').map(x => x === '-' ? '' : x);
    if (genre === 'niveau') niveaux.push({ nom, qui: c[0], services: c[1], exemple: c[2], lien: c[3] });
    else if (genre === 'domaine') domaines.push({ nom, relais: c });
  }
  return { niveaux, domaines };
}

/* Le passage de la fiche le plus proche d'une question : sert de contexte dans la correction. */
const VIDES = new Set('quel quelle quels quelles dans pour avec une des les est son ses sur par que qui aux ton tes leur leurs plus entre comment associe chaque remets ordre suivant cette sont'.split(' '));
const mots = t => new Set((t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]{3,}/g) || []).filter(m => !VIDES.has(m)));
function contexte(q, fiches) {
  const f = fiches[q.cat === 'sigles' ? q.theme : q.cat];
  if (!f) return null;
  const cible = mots([q.q, q.exp, ...(q.bonnes || []), ...(q.ordre || []), ...(q.paires || []).flat()].join(' '));
  let mieux = null, max = 1;
  for (const s of f.sections) {
    if (s.titre.startsWith('Sources')) continue;
    let n = 0; const m = mots(s.titre + ' ' + s.points.join(' '));
    for (const x of m) if (cible.has(x)) n++;
    n = n / Math.sqrt(m.size || 1);
    if (n > max || !mieux) { max = Math.max(n, max); mieux = s; }
  }
  return mieux && { cat: f.cat, titre: f.titre, section: mieux };
}

/* ---------- Mémoire ---------- */
const CLE_ETAT = 'capperdir.v1';
let appareil;
try { appareil = localStorage.getItem('capperdir.appareil') || Math.random().toString(36).slice(2, 8); localStorage.setItem('capperdir.appareil', appareil); } catch { appareil = 'local'; }
const etatVide = () => ({ v: 1, q: {}, jours: {}, prog: {}, ia: [], conf: {}, corr: {}, ecart: {}, sit: [] });
function charger() { try { return Object.assign(etatVide(), JSON.parse(localStorage.getItem(CLE_ETAT) || '{}')); } catch { return etatVide(); } }
function sauver(e) { try { localStorage.setItem(CLE_ETAT, JSON.stringify(e)); return true; } catch { return false; } }

/* Fusion de deux appareils : pour chaque question, la réponse la plus récente l'emporte. */
function fusionner(a, b) {
  const r = Object.assign(etatVide(), a);
  for (const [id, x] of Object.entries(b.q || {})) if (!r.q[id] || x.t > r.q[id].t) r.q[id] = x;
  for (const [j, app] of Object.entries(b.jours || {})) {
    r.jours[j] = r.jours[j] || {};
    for (const [d, x] of Object.entries(app)) if (!r.jours[j][d] || x.n > r.jours[j][d].n) r.jours[j][d] = x;
  }
  for (const [k, n] of Object.entries(b.prog || {})) r.prog[k] = Math.max(r.prog[k] || 0, n);
  r.corr = Object.assign({}, r.corr);
  for (const [id, c] of Object.entries(b.corr || {})) if (!r.corr[id] || c.t > r.corr[id].t) r.corr[id] = c;
  r.ecart = Object.assign({}, r.ecart);
  for (const [id, c] of Object.entries(b.ecart || {})) if (c && (!r.ecart[id] || c.t > r.ecart[id].t)) r.ecart[id] = c;
  const sit = new Map((r.sit || []).map(s => [s.id, s]));
  for (const s of b.sit || []) if (s && s.id && (!sit.has(s.id) || s.t > sit.get(s.id).t)) sit.set(s.id, s);
  r.sit = [...sit.values()].sort((x, y) => y.cree - x.cree);
  const vus = new Set(r.ia.map(q => q.id));
  for (const q of b.ia || []) if (q && q.id && !vus.has(q.id)) r.ia.push(q);
  return r;
}

/* ---------- Corrections après un doute ----------
   La correction remplace le contenu mais garde l'identifiant, donc le suivi. Elle ne s'applique qu'à la version de la question
   qui a été analysée : si le fichier de données change entre-temps, c'est lui qui l'emporte. */
const contenu = q => ({ type: q.type, q: q.q, bonnes: q.bonnes, options: q.type === 'vf' ? undefined : q.options, paires: q.paires, ordre: q.ordre, exp: q.exp });
const signature = q => empreinte(JSON.stringify(contenu(q)));
function corriger(q, corr) {
  const c = corr && corr[q.id];
  if (!c || !c.nouveau || c.sig !== signature(q)) return q;
  return Object.assign({ id: q.id, cat: q.cat, niv: q.niv, theme: q.theme, serie: q.serie, ia: q.ia, date: q.date }, c.nouveau, { corrigee: c.t });
}
/* Contrôle de la question proposée par Claude : même type que l'originale, et jouable. Renvoie null sinon. */
function verifierCorrection(n, q) {
  const txt = v => typeof v === 'string' && !!v.trim(), liste = (t, min, max) => Array.isArray(t) && t.length >= min && t.length <= max && t.every(txt) && new Set(t).size === t.length;
  if (!n || !txt(n.question) || !txt(n.explication)) return null;
  const r = { q: n.question.trim(), exp: n.explication.trim(), src: txt(n.source) ? n.source.trim() : q.src, url: /^https:\/\//.test(n.url || '') ? n.url : '' };
  if (q.type === 'vf') { if (typeof n.vrai !== 'boolean') return null; Object.assign(r, { type: 'vf', bonnes: [n.vrai ? 'Vrai' : 'Faux'], options: ['Vrai', 'Faux'] }); }
  else if (q.type === 'ordre') { if (!liste(n.ordre, 3, 8)) return null; Object.assign(r, { type: 'ordre', ordre: n.ordre }); }
  else if (q.type === 'assoc') {
    if (!Array.isArray(n.paires) || n.paires.length < 2 || n.paires.length > 8 || !n.paires.every(p => liste(p, 2, 2)) || new Set(n.paires.map(p => p[0])).size !== n.paires.length) return null;
    if (q.groupes) { // les rubriques restent les mêmes ; la bonne réponse corrigée remplace l'ancienne parmi les choix
      if (n.paires.length !== q.paires.length || !q.paires.every(p => n.paires.some(x => x[0] === p[0]))) return null;
      r.groupes = Object.fromEntries(q.paires.map(([g, avant]) => { const apres = n.paires.find(p => p[0] === g)[1]; return [g, [...new Set(q.groupes[g].map(o => o === avant ? apres : o))]]; }));
    }
    Object.assign(r, { type: 'assoc', paires: n.paires });
  } else {
    if (!liste(n.bonnes, 1, 6) || !liste(n.fausses, 1, 6) || n.bonnes.length + n.fausses.length > 7 || n.bonnes.some(b => n.fausses.includes(b))) return null;
    Object.assign(r, { type: n.bonnes.length > 1 ? 'multi' : 'qcm', bonnes: n.bonnes, options: n.bonnes.concat(n.fausses) });
  }
  return r;
}

/* ---------- Questions retirées par le candidat ----------
   etat.ecart[id] = { t, motif }. Sans motif : question remise. La trace datée permet à la fusion entre appareils de garder le dernier choix. */
const MOTIFS = { dur: 'Trop difficile', hors: 'Non pertinente' };
const ecartee = (etat, id) => !!(etat.ecart[id] && etat.ecart[id].motif);

/* ---------- Situations d'analyse ---------- */
const PHASES = {
  constats: ['Constats', 'Ce que les documents établissent vraiment'],
  enjeux: ['Enjeux', 'Ce qui se joue pour les élèves, l’établissement et l’institution'],
  leviers: ['Leviers', 'Les ressources sur lesquelles t’appuyer'],
  freins: ['Freins', 'Ce qui peut faire échouer l’action'],
  actions: ['Propositions d’actions', 'Ce que tu ferais, en pilote de l’établissement']
};
const plein = v => typeof v === 'string' && !!v.trim();
function verifierDossier(d) {
  if (!d || !plein(d.titre) || !plein(d.commande) || !Array.isArray(d.documents)) return null;
  const docs = d.documents.filter(x => x && plein(x.titre) && plein(x.contenu)).map(x => ({ titre: x.titre.trim(), nature: plein(x.nature) ? x.nature.trim() : '', contenu: x.contenu.trim() }));
  const pbs = (d.problematiques || []).filter(plein);
  return docs.length < 3 || !pbs.length ? null : { titre: d.titre.trim(), etab: plein(d.etablissement) ? d.etablissement.trim() : '', commande: d.commande.trim(), problematiques: pbs, docs };
}
function verifierAnalyse(d) {
  if (!d) return null;
  const questions = [];
  for (const phase of Object.keys(PHASES)) {
    const ok = (Array.isArray(d[phase]) ? d[phase] : []).filter(q => q && plein(q.question) && Array.isArray(q.options) && q.options.length >= 3 && q.options.length <= 7
      && q.options.every(o => o && plein(o.texte) && typeof o.juste === 'boolean' && plein(o.pourquoi)) && q.options.some(o => o.juste) && q.options.some(o => !o.juste) && new Set(q.options.map(o => o.texte)).size === q.options.length);
    if (!ok.length) return null;
    for (const q of ok) questions.push({ phase, question: q.question.trim(), options: melange(q.options.map(o => ({ texte: o.texte, juste: o.juste, pourquoi: o.pourquoi }))), explication: plein(q.explication) ? q.explication : '', choix: null });
  }
  const plan = (Array.isArray(d.plan) ? d.plan : []).filter(a => a && plein(a.action));
  return { questions, synthese: plein(d.synthese) ? d.synthese : '', plan };
}
/* Points d'une question : chaque bonne réponse trouvée compte, chaque réponse en trop retire autant. */
function pointsSituation(q) {
  if (!q.choix) return 0;
  const bonnes = q.options.filter(o => o.juste).length, vues = q.choix.filter(i => q.options[i].juste).length;
  return Math.max(0, (vues - (q.choix.length - vues)) / bonnes);
}

/* ---------- Réponse et répétition espacée ---------- */
function noter(etat, q, juste, hesite, ms, rattrapage) {
  const auj = jourISO(), x = etat.q[q.id] || { p: 0, n: 0, ok: 0 };
  const premiere = !x.n;
  x.n++; if (juste) x.ok++;
  if (!juste) { x.p = 0; x.du = auj; }
  else if (rattrapage) { x.p = 1; }              // juste après une erreur : à revoir demain
  else if (hesite) x.p = Math.max(1, Math.min(x.p, 2));
  else x.p = premiere ? 3 : Math.min(5, x.p + 1); // su du premier coup : on n'y revient que dans 4 jours
  if (juste) {
    x.du = plusJours(auj, PAUSES[x.p]);
    const veille = plusJours(EXAMEN, -1);
    if (x.p < 4 && x.du > veille && auj < veille) x.du = veille; // un dernier passage avant l'écrit
  }
  x.t = Date.now(); x.j = juste ? 1 : 0; x.h = hesite ? 1 : 0;
  etat.q[q.id] = x;
  const j = etat.jours[auj] = etat.jours[auj] || {}, m = j[appareil] = j[appareil] || { n: 0, ok: 0, ms: 0 };
  m.n++; if (juste) m.ok++; m.ms += Math.min(ms, 120000);
}

function bilan(etat, liste) {
  let vues = 0, n = 0, ok = 0, su = 0, points = 0;
  for (const q of liste) {
    const x = etat.q[q.id]; if (!x) continue;
    vues++; n += x.n; ok += x.ok; if (x.p >= 3) su++; points += x.p / 5;
  }
  return { total: liste.length, vues, n, ok, su, taux: n ? ok / n : null, part: liste.length ? su / liste.length : 0 };
}

function niveauOuvert(etat, liste) {
  const b = bilan(etat, liste);
  const finies = k => liste.filter(q => q.niv <= k).every(q => etat.q[q.id]);
  if ((b.n >= 10 && b.taux >= .7) || finies(2)) return 3;
  if ((b.n >= 5 && b.taux >= .6) || finies(1)) return 2;
  return 1;
}

/* ---------- Choix des questions ---------- */
const melange = t => { t = t.slice(); for (let i = t.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0;[t[i], t[j]] = [t[j], t[i]]; } return t; };

function aRevoir(etat, banque) {
  const auj = jourISO();
  return banque.filter(q => etat.q[q.id] && etat.q[q.id].du <= auj)
    .sort((a, b) => etat.q[a.id].p - etat.q[b.id].p || etat.q[a.id].t - etat.q[b.id].t);
}

function choisir(etat, banque, { cats, n, mode = 'auto', niveau = 0, serie }) {
  const champ = banque.filter(q => (!cats || cats.includes(q.cat)) && (!niveau || q.niv === niveau) && (serie === undefined || (q.serie || '') === serie));
  if (mode === 'revoir') return melange(aRevoir(etat, champ).slice(0, n));
  if (mode === 'erreurs') return melange(champ.filter(q => etat.q[q.id] && etat.q[q.id].j === 0 || (etat.q[q.id] && etat.q[q.id].ok < etat.q[q.id].n && etat.q[q.id].p < 3))).slice(0, n);
  if (mode === 'test') { // positionnement : on balaie tous les domaines
    const parCat = {}; for (const q of melange(champ)) if (q.cat !== 'sigles') (parCat[q.cat] = parCat[q.cat] || []).push(q);
    const out = []; let tour = 0;
    while (out.length < n && tour < 40) { for (const c of melange(Object.keys(parCat))) { const q = parCat[c].find(x => !out.includes(x) && !etat.q[x.id]); if (q && out.length < n && (tour < 2 || CATS[c][1] === 3)) out.push(q); } tour++; }
    return out;
  }
  const out = mode === 'neuf' ? [] : aRevoir(etat, champ).slice(0, Math.ceil(n * .5));
  const parCat = {}; for (const q of champ) (parCat[q.cat] = parCat[q.cat] || []).push(q);
  const file = [];
  for (const [c, liste] of Object.entries(parCat)) {
    const max = niveau || niveauOuvert(etat, liste), b = bilan(etat, liste);
    const poids = CATS[c][1] * (1.4 - b.part) * (b.taux === null ? 1 : 1.5 - b.taux * .8);
    const neuves = melange(liste.filter(q => !etat.q[q.id])).sort((a, b) => a.niv - b.niv);
    // Un aperçu du niveau suivant est autorisé quand il ne reste rien au niveau ouvert.
    const ok = neuves.filter(q => q.niv <= max), pool = ok.length ? ok : neuves;
    pool.forEach((q, i) => file.push([(i + .5 + Math.random() * .6) / poids, q]));
  }
  file.sort((a, b) => a[0] - b[0]);
  for (const [, q] of file) { if (out.length >= n) break; out.push(q); }
  if (out.length < n) { // tout a été vu : on reprend les plus fragiles
    const deja = new Set(out.map(q => q.id));
    out.push(...champ.filter(q => !deja.has(q.id) && etat.q[q.id]).sort((a, b) => etat.q[a.id].p - etat.q[b.id].p || etat.q[a.id].t - etat.q[b.id].t).slice(0, n - out.length));
  }
  return melange(out);
}

/* ---------- Programme jusqu'à l'écrit ---------- */
const T = (cat, n) => ({ id: 't-' + cat, type: 'theme', cat, n, titre: CATS[cat][0] });
const F = cat => ({ id: 'f-' + cat, type: 'fiche', cat, n: 1, titre: 'Lire la fiche : ' + CATS[cat][0] });
const REV = n => ({ id: 'rev', type: 'revoir', n, titre: 'Révisions du jour' });
const SIG = n => ({ id: 'sig', type: 'theme', cat: 'sigles', n, titre: 'Sigles et acronymes' });
const LOIS = n => ({ id: 'reperes', type: 'theme', cat: 'lois', serie: 'reperes', n, titre: 'Lois : année, nom, contenu' });
const MIX = n => ({ id: 'mix', type: 'mix', n, titre: 'Mélange, tous domaines' });
const ERR = n => ({ id: 'err', type: 'erreurs', n, titre: 'Reprendre mes erreurs' });
const PROGRAMME = {
  '2026-12-22': ['Faire le point', [{ id: 'test', type: 'test', n: 40, titre: 'Test de positionnement' }, F('discipline'), T('discipline', 20), SIG(35), MIX(20)]],
  '2026-12-23': ['Procédures disciplinaires', [REV(40), F('discipline'), T('discipline', 25), SIG(45), MIX(50)]],
  '2026-12-24': ['Textes de loi', [REV(40), F('lois'), Object.assign(T('lois', 25), { serie: '' }), LOIS(24), SIG(35), MIX(30)]],
  '2026-12-25': null,
  '2026-12-26': ['Budget et finances', [REV(50), F('budget'), T('budget', 35), SIG(40), MIX(40)]],
  '2026-12-27': ['Lycée professionnel et GRETA', [REV(50), F('lpro'), T('lpro', 28), SIG(40), MIX(45)]],
  '2026-12-28': ['REP+ et académie de Strasbourg', [REV(50), F('ep'), T('ep', 30), F('strasbourg'), T('strasbourg', 14), MIX(40)]],
  '2026-12-29': ['Inclusion et orientation', [REV(55), F('inclusion'), T('inclusion', 18), F('orientation'), T('orientation', 16), SIG(35), MIX(25)]],
  '2026-12-30': ['Internats, instances et retour sur le budget', [REV(55), F('internat'), T('internat', 21), F('instances'), T('instances', 16), T('budget', 15), SIG(25), MIX(10)]],
  '2026-12-31': ['Climat scolaire, déontologie et registres', [REV(55), F('climat'), T('climat', 18), F('deonto'), T('deonto', 12), F('registres'), T('registres', 20), SIG(25), MIX(10)]],
  '2027-01-01': null,
  '2027-01-02': ['Pilotage et ressources humaines', [REV(60), F('peda'), T('peda', 12), F('rh'), T('rh', 14), F('gouv'), T('gouv', 14), SIG(25), MIX(10)]],
  '2027-01-03': ['Actualité, lycée, outils', [REV(60), F('actu'), T('actu', 26), T('lgt', 12), T('num', 8), T('referents', 8), T('internat', 6), ERR(15)]]
};
for (let j = '2027-01-04'; j < EXAMEN; j = plusJours(j, 1)) PROGRAMME[j] = ['Dix minutes', [REV(8), j < '2027-01-11' ? MIX(5) : T('actu', 5)]];
PROGRAMME['2027-01-12'] = ['Veille de l’écrit', [REV(8), ERR(5), F('peda'), F('actu')]];
PROGRAMME[EXAMEN] = ['Jour de l’écrit, 9 h à 14 h', []];

const minutes = b => b.type === 'fiche' ? 6 : Math.max(2, Math.round(b.n * (b.cat === 'sigles' ? .4 : b.type === 'revoir' ? .7 : 1)));

if (typeof module !== 'undefined') module.exports = { verifierDossier, verifierAnalyse, pointsSituation, PHASES, signature, corriger, verifierCorrection, motifSigles, sigleMuet, lireLois, questionsLois, lireQuestions, lireSigles, questionsSigles, lireFiches, contexte, noter, choisir, fusionner, etatVide, bilan, aRevoir, niveauOuvert, PROGRAMME, CATS, jourISO, plusJours, ecart, minutes };
