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

function erreurApi(statut, d) {
  const m = (d && d.error && d.error.message) || '';
  if (statut === 401) return new Error('Clé API refusée. Vérifie-la dans les réglages.');
  if (/credit|billing/i.test(m)) return new Error('Crédit API épuisé. Recharge ton compte sur la console Claude.');
  if (statut === 429) return new Error('Trop de demandes à la suite. Réessaie dans une minute.');
  if (statut >= 500) return new Error('L’API est surchargée. Réessaie dans un instant.');
  return new Error('Demande refusée par l’API : ' + (m || statut));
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
    if (!r.ok) throw erreurApi(r.status, d);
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
Dans une question ou une proposition de réponse, désigne un texte par son nom et son année, et n'interroge jamais sur le jour ou le mois de son adoption. La date complète a sa place dans la source.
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

/* Après une question libre : des questions de révision tirées de l'échange. Sans recherche web, la réponse déjà donnée sert de source.
   Le tableau peut revenir vide, si l'échange ne contient rien à retenir. */
async function questionsAssociees({ q, cat, question, reponse, sources, connues, modele }) {
  const message = `Pendant une révision, le candidat a répondu à une question de son application, puis t'a posé la sienne. Écris les questions à choix multiple qui l'aideront à retenir ce qu'il vient d'apprendre.

<question_de_depart>
${q.q}
Bonne réponse : ${bonneReponse(q)}
</question_de_depart>
<question_du_candidat>
${question}
</question_du_candidat>
<ta_reponse>
${reponse}
</ta_reponse>
<sources_consultees>
${sources.map(([u, t]) => t + ' : ' + u).join('\n') || 'aucune'}
</sources_consultees>
<questions_deja_posees>
${connues.join('\n')}
</questions_deja_posees>

Règles :
- 3 questions au plus, sur ce que le candidat a demandé, pas sur la question de départ. Une au moins est une mise en situation courte, si le sujet s'y prête.
- N'interroge que sur des points établis dans ta réponse et dont tu es certain. Écarte ce que ta réponse présente comme incertain ou à vérifier. S'il ne reste rien à retenir, réponds par un tableau vide.
- Chaque question se comprend seule, sans allusion à l'échange. Ne répète aucune question déjà posée, même reformulée.
- 1 à 3 bonnes réponses et 2 à 4 mauvaises, plausibles, de longueur voisine et clairement fausses pour un spécialiste.
- L'explication (2 à 4 phrases) dit pourquoi la bonne réponse est juste et replace la règle dans son contexte.
- source : le texte ou l'article précis. url : une adresse des sources consultées, ou vide.

Réponds uniquement avec un tableau JSON entre <json> et </json> :
[{"question":"…","bonnes":["…"],"fausses":["…"],"explication":"…","source":"…","url":"","niveau":1}]`;
  const r = await demander(ROLE, message, { modele });
  const permises = new Set(sources.map(([u]) => u));
  return { questions: verifierQuestions(r.texte, cat).slice(0, 3).map(x => permises.has(x.url) ? x : Object.assign(x, { url: '' })), cout: r.cout };
}

/* Doute sur une question : Claude tranche, et propose une version corrigée seulement si la question est fausse. */
const FORMATS = {
  vf: '"question":"…","vrai":true', ordre: '"question":"…","ordre":["première étape","deuxième étape"]',
  assoc: '"question":"…","paires":[["élément","sa réponse"]]', qcm: '"question":"…","bonnes":["…"],"fausses":["…"]'
};
async function examinerDoute(q, doute, fiche, { modele, signal }) {
  const fausses = q.type === 'qcm' || q.type === 'multi' ? '\nPropositions fausses : ' + q.options.filter(o => !q.bonnes.includes(o)).join(' ; ') : q.groupes ? '\nChoix proposés : ' + Object.entries(q.groupes).map(([g, o]) => g + ' : ' + o.join(' ; ')).join('. ') + '\nSi tu corriges, garde exactement les mêmes rubriques comme premiers éléments des paires.' : '';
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

/* ---------- Situations d'analyse ----------
   Réponses longues : elles arrivent au fil de l'eau, dans un format JSON imposé à l'API. */
async function demanderFlux(message, { schema, modele, effort, suivi }) {
  const cle = lireCle(); if (!cle) throw new Error('Ajoute ta clé API dans les réglages.');
  const coupure = 'Connexion interrompue avant la fin. Garde l’app ouverte pendant la préparation, puis relance.';
  let r;
  try {
    r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': cle, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({ model: modele, max_tokens: 48000, stream: true, system: ROLE, messages: [{ role: 'user', content: message }], output_config: { effort, format: { type: 'json_schema', schema } } })
    });
  } catch { throw new Error('Pas de connexion à l’API. Les situations déjà préparées restent disponibles.'); }
  if (!r.ok) throw erreurApi(r.status, await r.json().catch(() => ({})));
  const lecteur = r.body.getReader(), dec = new TextDecoder();
  let tampon = '', texte = '', fin = '', entree = 0, sortie = 0, complet = false;
  const traiter = ligne => {
    if (!ligne.startsWith('data:')) return;
    let e; try { e = JSON.parse(ligne.slice(5)); } catch { return; }
    if (e.type === 'message_start') { const u = e.message.usage || {}; entree = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0); }
    else if (e.type === 'content_block_start' && e.content_block.type === 'text') texte = e.content_block.text || '';
    else if (e.type === 'content_block_delta' && e.delta.type === 'text_delta') { texte += e.delta.text; if (suivi) suivi(texte); }
    else if (e.type === 'message_delta') { fin = (e.delta && e.delta.stop_reason) || fin; if (e.usage && e.usage.output_tokens) sortie = e.usage.output_tokens; }
    else if (e.type === 'message_stop') complet = true;
    else if (e.type === 'error') throw erreurApi(e.error && e.error.type === 'rate_limit_error' ? 429 : 500, e);
  };
  for (;;) {
    let m; try { m = await lecteur.read(); } catch { throw new Error(coupure); }
    tampon += m.done ? dec.decode() + '\n' : dec.decode(m.value, { stream: true });
    const lignes = tampon.split(/\r?\n/); tampon = lignes.pop();
    lignes.forEach(traiter);
    if (m.done) break;
  }
  if (!complet) throw new Error(coupure);
  if (fin === 'refusal') throw new Error('Claude n’a pas répondu à cette demande. Change le thème ou la précision.');
  if (fin === 'max_tokens') throw new Error('Réponse trop longue, coupée avant la fin. Relance avec un dossier court.');
  const [, pe, ps] = MODELES[modele]; let json = null;
  if (fin === 'end_turn') try { json = JSON.parse(texte); } catch { }
  if (!json) throw new Error('Réponse illisible. Relance la préparation.');
  return { json, cout: entree / 1e6 * pe + sortie / 1e6 * ps };
}

const objet = p => ({ type: 'object', properties: p, required: Object.keys(p), additionalProperties: false });
const suite = items => ({ type: 'array', items }), TXT = { type: 'string' };
const SCHEMA_DOSSIER = objet({ titre: TXT, etablissement: TXT, commande: TXT, problematiques: suite(TXT), documents: suite(objet({ titre: TXT, nature: TXT, contenu: TXT })) });
const QUESTION_SIT = objet({ question: TXT, options: suite(objet({ texte: TXT, juste: { type: 'boolean' }, pourquoi: TXT })), explication: TXT });
const SCHEMA_ANALYSE = objet({
  constats: suite(QUESTION_SIT), enjeux: suite(QUESTION_SIT), leviers: suite(QUESTION_SIT), freins: suite(QUESTION_SIT), actions: suite(QUESTION_SIT), synthese: TXT,
  plan: suite(objet({ action: TXT, constat: TXT, pilote: TXT, acteurs: TXT, calendrier: TXT, moyens: TXT, indicateur: TXT }))
});

async function genererDossier({ type, theme, precision, long, fiches, dejaVus, modele, suivi }) {
  const n = long ? 6 : 4, mots = long ? '450 à 700' : '300 à 450';
  const r = await demanderFlux(`Construis un dossier d'entraînement à la note de synthèse du concours : une situation d'établissement entièrement simulée, assez complexe pour demander une vraie analyse.

Établissement : ${type}
Thème dominant : ${theme}
${precision ? 'Demande du candidat : ' + precision + '\n' : ''}Nombre de documents : ${n}, de ${mots} mots chacun (tableaux non compris).

<fiches_de_reference>
${fiches}
</fiches_de_reference>
${dejaVus.length ? `
<situations_deja_proposees_a_ne_pas_reprendre>
${dejaVus.join('\n')}
</situations_deja_proposees_a_ne_pas_reprendre>
` : ''}
Contenu attendu :
- "titre" : court, sans donner la conclusion. "etablissement" : deux phrases de présentation neutre.
- "commande" : la lettre de cadrage du recteur ou du DASEN, ou la consigne du sujet. Elle dit la fonction du candidat (principal, proviseur ou adjoint), le destinataire de la note, ce qui est demandé, dont deux pistes d'action.
- "problematiques" : une à trois, sous forme de questions ouvertes, sans la réponse.
- "documents" : denses, réalistes, de natures différentes. Toujours au moins : un tableau d'indicateurs façon Archipel sur quatre ans, avec comparaison au département, à l'académie et à la France (effectifs, IPS, résultats aux examens constatés et attendus, orientation, personnels, et d'autres utiles au thème) ; un extrait de rapport d'évaluation externe ou d'inspection ; un document interne (compte rendu d'instance, bilan de vie scolaire, courriel) ; une voix extérieure ou discordante (parents, élèves, collectivité, association, presse locale). Avec six documents, ajoute un document sur les moyens (DHG, budget, Pacte, fonds sociaux) et un rappel du cadre national.

Ce qui rend l'analyse exigeante :
- Les chiffres sont cohérents d'un document à l'autre et se recoupent. Vérifie les totaux et les pourcentages avant de répondre.
- Au moins un chiffre trompeur si on le lit seul (rupture de série, petit effectif, moyenne qui masque un écart, comparaison inadaptée), une contradiction entre deux sources, et un signal faible jamais souligné.
- Des ressources existantes mais mal employées, des freins humains et matériels, plusieurs partenaires, des procédures en cours avec leurs délais.
- Les documents n'annoncent pas l'analyse : pas de « on constate que le vrai problème est ». Le candidat doit la faire.
- Emploie les sigles comme dans la vraie vie, sans les développer.

Prudence :
- Établissement, commune, personnes et chiffres sont fictifs. Les chiffres « France » sont eux aussi simulés, mais plausibles.
- Pour le cadre national, ne cite que des textes et des règles dont tu es sûr, en les paraphrasant ; aucun extrait inventé présenté comme une citation officielle, aucun propos prêté à une personne réelle.

Mise en forme de "contenu" : paragraphes séparés par une ligne vide, listes avec « - », **gras** rare, tableaux en lignes « | a | b | » avec une première ligne d'en-têtes. Pas de titre Markdown ni de HTML.`,
  { schema: SCHEMA_DOSSIER, modele, effort: 'medium', suivi });
  const d = verifierDossier(r.json); if (!d) throw new Error('Dossier incomplet. Relance la préparation.');
  return { dossier: d, cout: r.cout };
}

const texteDossier = s => `${s.titre}\n${s.etab}\n\nCommande :\n${s.commande}\n\nProblématiques :\n- ${s.problematiques.join('\n- ')}\n\n` + s.docs.map((d, i) => `Document ${i + 1} : ${d.titre} (${d.nature})\n${d.contenu}`).join('\n\n---\n\n');

async function genererAnalyse(s, { modele, fiches }) {
  const r = await demanderFlux(`Le candidat vient de lire ce dossier simulé. Écris les questions qui vérifient la qualité de son analyse, puis ta propre analyse modèle.

<dossier>
${texteDossier(s)}
</dossier>
<fiches_de_reference>
${fiches}
</fiches_de_reference>

Étapes et nombre de questions : constats (2), enjeux (2), leviers (2), freins (2), actions (4).
- constats : ce que les documents établissent, chiffres recoupés à l'appui. Pièges : chiffre lu seul, cause affirmée sans preuve, document surinterprété.
- enjeux : les dimensions éducative, sociale et institutionnelle, reliées à cet établissement. Un constat, un moyen ou une action n'est pas un enjeu.
- leviers : ressources et appuis réellement présents dans le dossier ou mobilisables. freins : obstacles réels, humains, matériels, organisationnels.
- actions : quelles propositions retenir ? qui pilote et avec quelles instances et quels partenaires ? dans quel calendrier ? comment évaluer ? Mets le candidat à la place du chef d'établissement.

Chaque question a 5 ou 6 options, dont 2 ou 3 justes ; pour les actions, une question peut n'en avoir qu'une. L'énoncé ne dit pas combien.
Les options fausses sont tentantes et de longueur voisine des justes. Pour les actions, varie les défauts : hors compétence du chef d'établissement, contraire à une règle, instance ou acteur mal choisi, trop générale, sans rapport avec le constat, sans évaluation, coûteuse alors qu'une ressource existe déjà.
Une option juste l'est au vu du dossier, sans discussion raisonnable. Si deux lectures se défendent, reformule.
"pourquoi" : une ou deux phrases qui justifient, avec le document et le chiffre (« doc. 2 »). "explication" : deux ou trois phrases sur la démarche à retenir pour la copie.
"synthese" : ton analyse en 180 à 250 mots, comme dans une bonne copie : problématique, constats croisés, enjeux, tension principale.
"plan" : deux ou trois actions prioritaires, complètes et réalistes, avec un indicateur chiffré et une échéance.
N'invente aucun fait absent du dossier, sauf une règle générale dont tu es sûr. N'utilise pas de lettre ni de numéro pour désigner les options : leur ordre sera mélangé.`,
  { schema: SCHEMA_ANALYSE, modele, effort: 'high' });
  const a = verifierAnalyse(r.json); if (!a) throw new Error('Questions incomplètes. Relance la préparation.');
  return { analyse: a, cout: r.cout };
}
