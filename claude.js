/* Appels à l'API Claude, directement depuis le navigateur. La clé reste sur l'appareil : aucun serveur ne la voit, à part l'API d'Anthropic. */
'use strict';

const MODELES = {
  'claude-opus-5-6': ['Opus 5.6, le plus fiable', 4, 20],
  'claude-sonnet-5-6': ['Sonnet 5.6, deux fois moins cher', 2, 10]
};
const SITES = ['education.gouv.fr', 'eduscol.education.gouv.fr', 'ih2ef.gouv.fr', 'legifrance.gouv.fr', 'vie-publique.fr', 'info.gouv.fr', 'ac-strasbourg.fr', 'cafepedagogique.net'];

const lireCle = () => { try { return localStorage.getItem('capperdir.cle') || sessionStorage.getItem('capperdir.cle') || ''; } catch { return ''; } };
function garderCle(cle, durable) {
  try { localStorage.removeItem('capperdir.cle'); sessionStorage.removeItem('capperdir.cle'); if (cle) (durable ? localStorage : sessionStorage).setItem('capperdir.cle', cle); } catch { }
}

/* message : un texte, ou la liste des messages d'une conversation en cours. */
async function demander(consigne, message, { web = false, modele = 'claude-opus-5-6', max = 16000, signal } = {}) {
  const cle = lireCle();
  if (!cle) throw new Error('Ajoute ta clé API dans les réglages.');
  const messages = Array.isArray(message) ? message.slice() : [{ role: 'user', content: message }], sources = new Map();
  let entree = 0, sortie = 0, recherches = 0, texte = '';
  for (let tour = 0; tour < 5; tour++) {
    const corps = { model: modele, max_tokens: max, system: consigne, messages };
    if (web) corps.tools = [{ type: 'web_search_20250305', name: 'web_search', max_uses: 5, allowed_domains: SITES }];
    let r;
    try {
      r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', signal,
        headers: { 'content-type': 'application/json', 'x-api-key': cle, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        body: JSON.stringify(corps)
      });
    } catch (e) { if (e.name === 'AbortError') throw e; throw new Error('Pas de connexion à l’API. Les questions déjà dans l’app restent disponibles.'); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      const m = (d.error && d.error.message) || '';
      if (r.status === 401) throw new Error('Clé API refusée. Vérifie-la dans les réglages.');
      if (/credit|billing/i.test(m)) throw new Error('Crédit API épuisé. Recharge ton compte sur la console Claude.');
      if (r.status === 429) throw new Error('Trop de demandes à la suite. Réessaie dans une minute.');
      if (r.status >= 500) throw new Error('L’API est surchargée. Réessaie dans un instant.');
      throw new Error('Demande refusée par l’API : ' + (m || r.status));
    }
    const u = d.usage || {};
    entree += (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0); sortie += u.output_tokens || 0;
    recherches += (u.server_tool_use && u.server_tool_use.web_search_requests) || 0;
    texte += (d.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
    for (const b of d.content || []) for (const c of b.citations || []) if (/^https:\/\//.test(c.url || '')) sources.set(c.url, c.title || c.url);
    if (d.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: d.content }); continue; }
    if (d.stop_reason === 'max_tokens') throw new Error('Réponse trop longue, coupée avant la fin. Fais une demande plus courte.');
    if (d.stop_reason === 'refusal') throw new Error('Claude n’a pas répondu à cette demande.');
    messages.push({ role: 'assistant', content: d.content });
    break;
  }
  const [, pe, ps] = MODELES[modele];
  return { texte, messages, sources: [...sources], cout: entree / 1e6 * pe + sortie / 1e6 * ps + recherches * .01 };
}

const ROLE = `Tu prépares un candidat à l'écrit du concours interne de personnel de direction (CRPD), le 13 janvier 2027 : une note de synthèse de 5 heures suivie de pistes d'action concrètes. Il est faisant fonction de principal adjoint en collège depuis deux mois et maîtrise la méthode. Il révise ses connaissances du système éducatif, à la rentrée 2026-2027.
Exactitude avant tout : appuie-toi sur les textes en vigueur. Si tu n'es pas certain d'un chiffre, d'un délai ou d'un article, ne l'utilise pas. Distingue ce qui est en vigueur, annoncé ou en débat. Reste neutre sur les débats politiques.
Écris en français clair, tutoie le candidat, phrases courtes, sigles développés à la première occurrence.`;

function verifierQuestions(brut, cat) {
  const m = /<json>([\s\S]*?)<\/json>/.exec(brut) || /(\[[\s\S]*\])/.exec(brut);
  let t; try { t = JSON.parse(m[1]); } catch { throw new Error('Réponse illisible. Relance la génération.'); }
  const txt = v => typeof v === 'string' && v.trim();
  return (Array.isArray(t) ? t : []).filter(q => q && txt(q.question) && txt(q.explication) && Array.isArray(q.bonnes) && q.bonnes.length && q.bonnes.every(txt)
    && Array.isArray(q.fausses) && q.fausses.length && q.fausses.every(txt) && q.bonnes.length + q.fausses.length <= 7 && !q.bonnes.some(b => q.fausses.includes(b))
  ).map(q => ({
    id: 'IA' + empreinte(cat + q.question), cat, niv: [1, 2, 3].includes(q.niveau) ? q.niveau : 2, type: q.bonnes.length > 1 ? 'multi' : 'qcm',
    q: q.question.trim(), bonnes: q.bonnes, options: q.bonnes.concat(q.fausses), exp: q.explication, src: txt(q.source) || 'Claude, sans source citée',
    url: /^https:\/\//.test(q.url || '') ? q.url : '', ia: 1, date: jourISO()
  }));
}

async function genererQuestions({ cat, n, web, modele, fiche, connues, erreurs, niveau, precision, signal }) {
  const message = `Écris ${n} questions à choix multiple sur le thème « ${CATS[cat][0]} ».
Niveau visé : ${NIVEAUX[niveau]}. ${niveau === 3 ? 'Privilégie des mini-cas où il faut décider comme un chef d\'établissement.' : 'Mélange connaissances précises et une ou deux mises en situation courtes.'}
${precision ? 'Demande du candidat : ' + precision + '\n' : ''}${web ? 'Fais d\'abord une recherche web sur les sources officielles pour vérifier les textes et l\'actualité la plus récente, et donne l\'adresse exacte de la page utilisée.\n' : ''}
<fiche_du_candidat>
${fiche}
</fiche_du_candidat>

<questions_deja_posees>
${connues.join('\n')}
</questions_deja_posees>
${erreurs.length ? '\n<erreurs_recentes_a_retravailler_sous_un_autre_angle>\n' + erreurs.join('\n') + '\n</erreurs_recentes_a_retravailler_sous_un_autre_angle>\n' : ''}
Règles :
- Ne répète aucune question déjà posée, même reformulée.
- 1 à 3 bonnes réponses et 2 à 4 mauvaises. Les mauvaises sont plausibles, de longueur voisine des bonnes, et clairement fausses pour un spécialiste.
- L'explication (2 à 4 phrases) dit pourquoi la bonne réponse est juste, replace la règle dans son contexte et, si c'est utile, son usage dans une piste d'action.
- source : le texte ou l'article précis.

Réponds uniquement avec un tableau JSON entre <json> et </json> :
[{"question":"…","bonnes":["…"],"fausses":["…"],"explication":"…","source":"…","url":"https://… ou vide","niveau":1}]`;
  const r = await demander(ROLE, message, { web, modele, signal });
  return { questions: verifierQuestions(r.texte, cat), cout: r.cout };
}

const bonneReponse = q => q.type === 'assoc' ? q.paires.map(p => p.join(' : ')).join(' ; ') : q.type === 'ordre' ? q.ordre.map((x, i) => (i + 1) + '. ' + x).join(' ') : q.bonnes.join(' ; ');

function expliquer(q, reponse, juste, modele) {
  return demander(ROLE, `Question : ${q.q}
Bonne réponse : ${bonneReponse(q)}
Réponse du candidat : ${reponse || 'aucune'} (${juste ? 'juste' : 'fausse'})
Explication déjà affichée : ${q.exp}

Complète cette explication en 150 mots au plus, sans la répéter, en trois courts paragraphes sans titre ni liste :
${juste ? 'le point de vigilance ou le piège voisin' : 'la confusion probable derrière sa réponse, et comment ne plus la faire'} ; un exemple concret en établissement ; une phrase réutilisable dans une copie.
Si la question ou l'explication te paraît inexacte ou périmée, dis-le en premier.`, { modele, max: 6000 });
}

/* Conversation libre. L'historique est renvoyé tel quel, blocs de réflexion compris : l'API refuse un historique modifié.
   Le modèle et la recherche web restent donc ceux du premier message. */
const CONSIGNE_LIBRE = ROLE + `
Le candidat te pose ses propres questions pendant ses révisions. Réponds directement à sa question, en 200 mots au plus sauf s'il demande davantage. Paragraphes courts, listes à tirets si elles aident, **gras** pour les mots clés, pas de titre ni de tableau.
Si le contexte fourni (question, correction ou fiche) te paraît inexact ou périmé, dis-le. Si tu n'es pas sûr d'un point, dis-le et indique où le vérifier.`;

async function converser(fil, question, contexte) {
  const texte = contexte ? `<contexte>\n${contexte}\n</contexte>\n\n${question}` : question;
  const r = await demander(CONSIGNE_LIBRE, fil.messages.concat({ role: 'user', content: texte }), { web: fil.web, modele: fil.modele });
  if (!r.texte.trim()) throw new Error('Claude n’a rien répondu. Repose ta question.');
  fil.messages = r.messages; // en cas d'erreur, on n'arrive pas ici : le fil reste intact et la question peut être renvoyée
  return r;
}

/* Doute sur une question : Claude tranche, et propose une version corrigée seulement si la question est fausse. */
const FORMATS = {
  vf: '"question":"…","vrai":true', ordre: '"question":"…","ordre":["première étape","deuxième étape"]',
  assoc: '"question":"…","paires":[["élément","sa réponse"]]', qcm: '"question":"…","bonnes":["…"],"fausses":["…"]'
};
async function examinerDoute(q, doute, fiche, { modele, signal }) {
  const fausses = q.type === 'qcm' || q.type === 'multi' ? '\nPropositions fausses : ' + q.options.filter(o => !q.bonnes.includes(o)).join(' ; ') : '';
  const message = `Le candidat pense qu'une question de son application contient une erreur. Vérifie, puis tranche.

<question>
Énoncé : ${q.q}
Réponse attendue${q.type === 'ordre' ? ' (dans cet ordre)' : ''} : ${bonneReponse(q)}${fausses}
Explication affichée : ${q.exp}
Source indiquée : ${q.src}
</question>
<fiche_du_candidat>
${fiche}
</fiche_du_candidat>
<doute_du_candidat>
${doute}
</doute_du_candidat>

Méthode :
- Fais une recherche web sur les sites officiels et appuie-toi sur le texte en vigueur, pas sur la fiche, qui peut contenir la même erreur.
- Le candidat peut se tromper : ne lui donne pas raison par politesse. Repère la confusion possible entre deux notions voisines et explique-la.
- Examine toute la question, pas seulement le point signalé : énoncé, réponse attendue, propositions fausses, explication.

Verdicts :
- "juste" : la question et sa réponse sont exactes. Pas de correction.
- "fausse" : un texte ou une source sûre montre une erreur, une information périmée, ou un énoncé qui admet une autre réponse. Donne la question corrigée.
- "incertain" : tu ne peux pas trancher avec une source sûre. Pas de correction ; dis où vérifier.

La question corrigée garde le même type et le même sujet, change le moins possible et reste exacte dans toutes ses parties.

Réponds uniquement avec un objet JSON entre <json> et </json>. "analyse" fait 120 mots au plus, tutoie le candidat, commence par la conclusion et cite le texte précis. "correction" vaut null sauf si le verdict est "fausse" :
{"verdict":"juste","analyse":"…","correction":{${FORMATS[q.type === 'multi' ? 'qcm' : q.type]},"explication":"…","source":"…","url":"https://… ou vide"}}`;
  const r = await demander(ROLE, message, { web: true, modele, signal });
  const m = /<json>([\s\S]*?)<\/json>/.exec(r.texte) || /(\{[\s\S]*\})/.exec(r.texte);
  let d; try { d = JSON.parse(m[1]); } catch { d = null; }
  if (!d || !['juste', 'fausse', 'incertain'].includes(d.verdict) || typeof d.analyse !== 'string' || !d.analyse.trim()) throw new Error('Réponse illisible. Relance l’analyse : la question n’a pas été modifiée.');
  return { verdict: d.verdict, analyse: d.analyse, correction: d.verdict === 'fausse' ? verifierCorrection(d.correction, q) : null, sources: r.sources, cout: r.cout };
}
