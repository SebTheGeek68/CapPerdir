# CapPerdir

Révision des connaissances pour l'écrit du concours interne de personnel de direction, le mercredi 13 janvier 2027.

- `data/q*.txt` : les questions. `data/sigles.txt` : le glossaire, interrogé en QCM. `data/sigles-plus.txt` : sigles expliqués par une bulle, sans question. `data/lois.txt` : date, nom et contenu des lois, interrogés dans les trois sens (seule l'année est demandée). `data/structures.txt` : organigramme et relais par domaine de la fiche sur les structures. `data/fiches.txt` : les fiches.
- `moteur.js` : répétition espacée, niveaux, programme. `claude.js` : appels à l'API. `app.js` : interface.
- Site statique : aucune compilation, aucun serveur, aucun compte.

## Ajouter une question

Un bloc par question, séparé par une ligne vide :

    @budget 2 | Code de l'éducation R421-60
    ? L'énoncé
    + Une bonne réponse
    - Une mauvaise réponse
    > L'explication

Plusieurs `+` : plusieurs bonnes réponses. `V` ou `F` seul : vrai ou faux. `1.`, `2.` : étapes à ordonner. `~ A => B` : associations.
Le chiffre après le domaine est le niveau : 1 bases, 2 maîtrise, 3 expert.
Modifier l'énoncé d'une question remet son suivi à zéro.

## Clé API

Elle est saisie dans l'app, reste dans le navigateur et part uniquement vers `api.anthropic.com`. Elle n'est ni dans ce dépôt, ni sur Vercel, ni dans les sauvegardes exportées.

## Situations

`situations.js` : dossiers simulés pour la note de synthèse. Claude écrit les documents, puis les questions pendant la lecture. `data/situation-exemple.json` : un dossier prêt, sans clé. Les dossiers sont gardés sur l'appareil et dans la sauvegarde.

## Questions créées après un échange

Quand le candidat pose une question libre à Claude depuis une correction, l'app demande ensuite jusqu'à trois questions sur ce point (`questionsAssociees`). Elles rejoignent la banque de l'appareil, pas ce dépôt. Désactivable dans les réglages.

## Doute sur une question

Le bouton « Doute ? » fait vérifier la question par Claude, avec recherche sur les sites officiels. Si elle est fausse, la correction est gardée sur l'appareil (et dans la sauvegarde), pas dans ce dépôt. Elle cesse de s'appliquer si la question change dans `data/`.
