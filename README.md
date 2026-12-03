# Portail de gestion des présences

## Prérequis

- Node.js 18 ou plus récent
- PostgreSQL

## Initialisation locale

Dans `backend`, copiez `.env.example` vers `.env`, puis renseignez les paramètres PostgreSQL et une valeur aléatoire longue pour `JWT_SECRET`. Créez la base indiquée par `DB_NAME`, puis exécutez :

```powershell
npm.cmd install
npm.cmd run db:schema
npm.cmd run db:seed
npm.cmd test
npm.cmd start
```

Le schéma et les données de démonstration peuvent être réappliqués sans supprimer les enregistrements existants.

Dans un second terminal, depuis `frontend` :

```powershell
npm.cmd install
npm.cmd run dev
```

L’interface est disponible à `http://127.0.0.1:5173` et l’API à `http://127.0.0.1:3000/api`.

## Comptes de démonstration

| Rôle | E-mail | Mot de passe |
| --- | --- | --- |
| Administration | awa.diallo@universite.test | Admin123! |
| Enseignant | claire.martin@universite.test | Prof123! |
| Étudiant | lina.petit@universite.test | Etudiant123! |

Changez les identifiants de démonstration et le secret JWT avant tout déploiement.

## Accès et rôles

Aucune inscription publique d’administrateur n’est proposée. Les étudiants peuvent créer un compte avec leur matricule officiel et une classe existante; leur identité QR est créée automatiquement et leur carte présente un QR signé renouvelé toutes les 30 secondes. Les enseignants peuvent s’inscrire, mais leur compte reste inaccessible jusqu’à validation par un administrateur depuis **Utilisateurs**. Le compte administrateur de démonstration est créé par les données initiales et son mot de passe peut être changé dans **Mon profil**. Les routes API vérifient le JWT, l’état actif, la validation et le rôle enregistré en base à chaque requête; les pages et liens de navigation sont également limités au rôle connecté.

À la connexion, l’espace choisi sert uniquement à vérifier que le compte correspond au rôle enregistré par le serveur; il ne confère aucun privilège. **Se souvenir de moi** conserve la session dans le stockage local; décoché, la session reste limitée à l’onglet courant.

## Pointage par QR code

La page **Ma carte** affiche un QR signé par HMAC qui change toutes les 30 secondes et contient le numéro étudiant, son horodatage et sa signature. Le serveur vérifie la signature et refuse les codes âgés de plus de 35 secondes. `QR_TOKEN_SECRET` peut définir une clé dédiée; à défaut, le secret JWT est utilisé. Depuis la feuille d’appel, l’enseignant choisit **Scanner les cartes** et autorise l’accès à la caméra; la saisie manuelle du numéro ou un lecteur USB reste disponible en secours. L’API vérifie que l’étudiant appartient au groupe de la séance, enregistre séparément les pointages de début et de fin, et marque l’arrivée en retard après 15 minutes.

Les fenêtres de pointage se règlent lors de la programmation de la séance dans **Administration → Pédagogie → Séances**. Les durées sont configurées en minutes : ouverture du début avant l’horaire, fermeture du début avant la fin de séance, ouverture de fin avant la fin et fermeture après l’horaire prévu. Par défaut, elles sont respectivement de 10, 30 (ou la durée disponible), 15 et 10 minutes. Une séance doit durer au moins 30 minutes et les fenêtres ne peuvent pas se chevaucher. Un pointage de fin réalisé avant l’heure prévue entraîne le statut **Départ anticipé**; une arrivée tardive reste distinguée si la sortie a lieu à l’heure ou après. Les étudiants non scannés restent modifiables dans la feuille d’appel avant sa validation. En production, la caméra nécessite une connexion HTTPS.

Routes principales : `POST /api/seances/:id/scanner` pour les pointages enseignant, `GET /api/etudiants/moi/qr-token` pour obtenir le code étudiant et `GET /api/etudiants/moi/presence-recente` pour le retour de présence sur la carte. La réponse de `GET /api/seances/:id/etudiants` comprend les fenêtres ouvertes, les horaires effectifs et les heures de pointage. La route administrateur `GET /api/statistiques/matrice?cours_id=:id` fournit les six derniers appels validés pour la matrice étudiant × séance.

## Gestion pédagogique

L’administration gère les groupes/promotions, les cours et les séances depuis **Pédagogie**. Les routes `GET/POST /api/groupes`, `GET/POST /api/cours` et `GET/POST /api/seances` sont protégées par rôle; seuls les administrateurs peuvent créer les ressources pédagogiques. Les enseignants consultent leurs cours et leurs feuilles d’appel.

## Profil et bilans

Chaque utilisateur connecté peut consulter son profil et modifier son mot de passe depuis **Mon profil**. `PATCH /api/auth/mot-de-passe` vérifie le mot de passe actuel avant de hacher et enregistrer le nouveau.

Le tableau de bord admin distingue présences, retards, départs anticipés, absences justifiées et injustifiées; les absences acceptées ne pénalisent pas le taux d’assiduité. La matrice permet de filtrer par cours et par statut. Les feuilles d’appel et le tableau de bord proposent l’export CSV (UTF-8 avec BOM) et l’impression du rapport, avec possibilité de l’enregistrer en PDF depuis le navigateur.

L’accueil étudiant affiche les compteurs issus des appels validés, le taux d’assiduité et les cinq séances récentes. `GET /api/etudiants/moi/assiduite` ne retourne que les données de l’étudiant connecté; les absences justifiées et acceptées sont exclues du calcul du taux. Le QR rotatif est accessible depuis le bouton **Afficher ma carte QR**.

## Justificatifs d’absence

Un étudiant peut déposer un justificatif uniquement pour une présence marquée absente et qui n’a pas déjà de dossier. `POST /api/presences/:id/justificatif` accepte un formulaire multipart avec `motif` et `fichier` (PDF, JPG ou PNG; 5 Mo maximum). Le fichier est conservé dans `backend/uploads/`; son type et sa signature sont vérifiés avant l’enregistrement.

`GET /api/etudiants/moi/absences` renvoie les absences et retards de l’étudiant connecté, avec les détails éventuels du justificatif. L’administration peut consulter les dossiers via `GET /api/justificatifs?statut=en_examen|accepte|refuse` (ou sans filtre pour tous les dossiers), puis statuer avec `PATCH /api/justificatifs/:id` et `{ "statut": "accepte" | "refuse", "commentaire": "..." }`. Un commentaire est obligatoire en cas de refus; les pièces jointes sont prévisualisables ou téléchargeables depuis le tiroir d’examen.

## Vérifications

`npm.cmd test` dans `backend` exécute les tests SQL et les tests API d’intégration sur la base configurée dans `.env`. Les tests ajoutent puis retirent leurs propres données; ils ne réinitialisent pas la base. `npm.cmd run build` dans `frontend` vérifie la compilation de production de l’interface.
