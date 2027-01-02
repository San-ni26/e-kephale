# 10 — Fonctionnalités de l'application

e-Kephale est une application de découverte et de commerce local : un **fil de reels**, une **carte des commerces** (tuiles OpenStreetMap en attendant le fond Mali auto-hébergé), un **panier**, des **commandes livrées** avec suivi en direct, des espaces **commercial** et **livreur**, une **messagerie** et des **paramètres**, accessibles après authentification.

## 1. Navigation et expérience

Tous les écrans (application et authentification) sont enveloppés dans un bloc principal plein écran (`.app-screen` / `.app-shell`, épinglé sur tout le viewport sans débordement) qui prend le fond du thème pour ne jamais laisser apparaître de bande noire en haut ou en bas. En PWA iOS, la barre d'état est opaque (`apple-mobile-web-app-status-bar-style: default`) pour éviter les bandes noires d'iOS 26/27, et sa couleur est synchronisée avec l'écran courant via `theme-color` (blanc/noir selon le thème, noir sur le reel, fond de la carte sur `/carte`). Sur mobile/tablette, une barre de navigation flottante en bas d'écran (pilule translucide avec flou, style WhatsApp actuel, marge de `0.5rem` + `env(safe-area-inset-bottom)`) donne accès à cinq entrées et se superpose au contenu. L'**accueil** et la **carte** occupent ainsi tout l'écran, du bord supérieur au bord inférieur, avec leurs contrôles qui respectent `env(safe-area-inset-top)` et laissent la place à la barre en bas. Les **autres écrans** réservent `env(safe-area-inset-top)` pour que leur contenu commence sous les informations du téléphone (heure, batterie, réseau). Leur contenu défile jusque derrière la pilule et réserve, grâce à `.app-page-bottom`, une marge basse de `5.5rem` + `env(safe-area-inset-bottom)` (ramenée à `1.5rem` sur ordinateur) afin que le dernier élément reste accessible sans laisser de bande vide sous la navigation. Dans une **discussion ouverte sur mobile**, la navigation flottante est masquée pour que le bloc de saisie occupe le bas de l'écran sans que la barre ne remonte avec le clavier ; la navigation reste visible sur ordinateur. Les toasts et la demande d'activation des notifications sont eux aussi décalés au-dessus de la pilule.

| Onglet | Route | Contenu |
| --- | --- | --- |
| **Accueil** | `/` | Fil vertical de reels publiés plein écran (snap scroll, lecture automatique avec son, likes, commentaires, partage, publication, bouton « Passer la commande ») |
| **Carte** | `/carte` | Carte interactive des commerces (tuiles OpenStreetMap temporaires, fond Mali local conservé), recherche, filtres par catégorie, fiche commerce, discussion et itinéraire |
| **Panier** | `/panier` | Panier local (localStorage), quantités, adresse et position de livraison, récapitulatif des frais, passage de commande — avec badge du nombre d'articles |
| **Messages** | `/messages` | Liste des discussions et fil de conversation en temps réel (SSE + repli polling), envoi de messages |
| **Profil** | `/profil` | Profil façon réseau social : photo de profil, bio, abonnés / abonnements / j'aime, vidéos publiées, onglet Boutique (vidéos avec produit associé), vidéos aimées, accès aux paramètres |
| **Paramètres** | `/parametres` | Accessible depuis l'engrenage du profil : édition du profil, section Activité (compte commercial / compte livreur), mot de passe, thème, installation PWA, déconnexion |

Autres routes de l'espace connecté : `/commandes` (suivi client), `/commerce` et `/commerce/[id]` (espace commercial), `/livraison` (espace livreur), `/boutiques/[id]` (vitrine et catalogue d'une boutique), `/produits/[id]` (fiche produit et achat), `/parametres` (réglages du compte).

- Sur ordinateur (≥ 1024 px), la barre basse devient un dock flottant centré et les pages utilisent toute la largeur disponible (panneau latéral du fil, liste + fil côte à côte dans la messagerie, carte + liste des commerces).
- Le **Shell applicatif** (`components/app-shell.tsx`) réutilise la session mise en cache dans l'onglet (`lib/auth-cache.ts`) pour un affichage immédiat, revalide `/api/auth/me` silencieusement avec `If-None-Match` (`304` sans corps si la session n'a pas changé), redirige vers `/connexion` si la session est absente ou expirée, et fournit le contexte `useAuth()`. Une erreur réseau conserve la dernière session connue.
- **Navigation sans rechargement** : après le premier chargement, tous les écrans (accueil, carte, profil, commandes, panier, commerce, boutique, produit, livraison, messages, commentaires, activité) s'appuient sur le cache client en mémoire `lib/client-cache.ts` et le hook `hooks/use-cached-query.ts` (stale-while-revalidate + ETag). Au retour dans un écran, la dernière donnée connue s'affiche immédiatement sans spinner ; la revalidation est silencieuse (`304 Not Modified` si rien n'a changé) et les mutations locales mettent le cache à jour.
- **Vidéo à la sortie de l'accueil** : quitter `/` (onglet, bouton retour, navigation) met immédiatement en pause toutes les vidéos (`ReelSlide` nettoie ses effets et `AppShell` met en pause les `<video>` restantes quand le chemin n'est plus `/`).
- **Clavier mobile** : `interactive-widget=resizes-content` redimensionne la mise en page quand le clavier virtuel s'ouvre (saisie dans la messagerie) afin que la barre de navigation et le champ de saisie ne se chevauchent pas ; `overscroll-behavior: none` évite les rebonds qui découvrent le fond sous la barre de navigation.
- `proxy.ts` ajoute une première barrière : sans cookie `ekephale_session`, toute route applicative (`/`, `/carte`, `/panier`, `/commandes`, `/commerce`, `/livraison`, `/boutiques`, `/produits`, `/messages`, `/profil`, `/parametres`) redirige vers `/connexion`. La session est ensuite toujours validée côté serveur (base de données + hachage) sur chaque route API.
- Le matcher du proxy exclut `/api/reels/upload` et `/api/conversations/[id]/media` (le proxy bufferise les corps de requête à 10 Mo par défaut, ce qui tronquerait les vidéos jusqu'à 30 Mo), les fichiers statiques, `/icons/`, `/reels/` et `/sw.js`.
- Les pages de connexion (`/connexion`) et d'inscription (`/inscription`) sont publiques et basculent automatiquement vers `/` si une session valide existe déjà.

## 2. Authentification : e-mail **ou** numéro de téléphone + mot de passe

> **Règle métier importante**
>
> - **À l'inscription**, l'utilisateur renseigne **obligatoirement** son nom, son adresse e-mail, son **numéro de téléphone** et un mot de passe (confirmé).
> - **À la connexion**, l'utilisateur peut saisir **soit son adresse e-mail, soit son numéro de téléphone**, accompagné de son mot de passe. Un seul champ « E-mail ou numéro de téléphone » est proposé.

Mise en œuvre :

- **Validation** (`lib/validation.ts`, partagée client/serveur via Zod) :
  - `phoneSchema` : normalisation (suppression des espaces, points, tirets et parenthèses, conservation du `+`), puis format international `+[1-9]\d{7,14}` (8 à 15 chiffres, indicatif pays inclus). L'indicatif du **Mali est `+223`** (ex. `+223 70 00 00 01`). La valeur normalisée est stockée en base (`users.phone` unique).
  - `emailSchema` : e-mail valide, minuscules, longueur max 254.
  - `passwordSchema` : 8 caractères minimum, au moins une lettre et un chiffre.
- **Détection de l'identifiant** (`isEmailIdentifier`) : la présence d'un `@` classe l'identifiant comme e-mail, sinon comme téléphone (normalisé). Le champ `users.phone` étant `NOT NULL` et unique, les deux identifiants sont toujours résolus.
- **Sécurité** (`lib/auth.ts`, `app/api/auth/*`) :
  - mots de passe hachés avec **bcrypt (12 rounds)** ;
  - sessions opaques stockées **hachées SHA-256** en base, cookie `ekephale_session` `HttpOnly`, `Secure` en production, `SameSite=Lax`, 30 jours ;
  - rate limiting Redis sur la connexion (par IP et par identifiant) et l'inscription ;
  - comparaison bcrypt factice si le compte n'existe pas (anti-énumération par timing) ;
  - journal d'audit (`lib/audit.ts`) pour inscription, connexion, échecs, déconnexion, changement de mot de passe ;
  - le changement de mot de passe révoque toutes les **autres** sessions.

### Routes API d'authentification et de compte

| Méthode | Route | Rôle |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Crée le compte (nom, e-mail, téléphone, mot de passe, confirmation) et ouvre une session |
| `POST` | `/api/auth/login` | Connexion par `identifier` (e-mail **ou** téléphone) + `password` |
| `POST` | `/api/auth/logout` | Révoque la session courante et efface le cookie |
| `GET` | `/api/auth/me` | Retourne l'utilisateur connecté (`401` sinon) |
| `PATCH` | `/api/account` | Met à jour nom, e-mail, téléphone et bio (contrôle d'unicité) |
| `POST` / `DELETE` | `/api/account/avatar` | Envoie ou retire la photo de profil (JPEG/PNG/WebP, 5 Mo max, S3 privé) |
| `GET` | `/api/users/[id]/avatar` | Sert la photo de profil privée (authentification requise) |
| `POST` | `/api/account/password` | Change le mot de passe (vérifie l'actuel, révoque les autres sessions) |

Le numéro de téléphone n'est pas encore vérifié par code OTP (`User.phoneVerified` est prévu dans le schéma) et l'e-mail n'est pas vérifié par lien : la vérification d'adresse est un point d'évolution.

## 3. Fil de reels (`/`)

- **API** :
  - `GET /api/reels` : reels publiés triés par date décroissante, avec auteur, compteurs de likes/commentaires, `liked` pour l'utilisateur courant ; réponse avec `ETag` et `304 Not Modified` quand le fil n'a pas changé (`Cache-Control: private, no-cache`).
  - `POST /api/reels/[id]/like` : bascule le like (idempotent par contrainte unique `(reelId, userId)`).
  - `GET` / `POST /api/reels/[id]/comments` : liste et ajout de commentaires (500 caractères max).
  - `POST /api/reels/upload` : upload `multipart/form-data` (`video`, `caption`, `location`, `productId` optionnel), 30 Mo max, types `video/mp4`, `video/quicktime`, `video/webm`, vérification des **magic bytes** côté serveur, stockage dans le bucket privé S3/MinIO sous `reels/<userId>/<uuid>.<ext>`, création de l'enregistrement `Reel` et audit. Le produit associé doit appartenir à une boutique de l'utilisateur ; il est renvoyé dans `GET /api/reels`.
  - `GET /api/reels/[id]/video` : streaming du fichier privé depuis S3 avec support des requêtes **Range** (`206 Partial Content`), authentification requise, cache navigateur long (`private, max-age=604800, immutable`). Les reels de démonstration pointent directement vers des fichiers statiques `public/reels/sample-*.mp4` (`storageKey` nul).
- **Interface** (`components/feed/`) :
  - conteneur vertical `snap-y snap-mandatory`, plein écran et collé au bord supérieur (la vidéo passe derrière la barre d'état, les contrôles respectent `env(safe-area-inset-top)`), `IntersectionObserver` pour déterminer le reel visible et piloter lecture/pause ;
  - **lecture automatique avec son** : tentative `play()` non muette dès qu'un reel devient actif ; si le navigateur bloque l'autoplay sonore, repli immédiat en muet avec bouton flottant « Activer le son » (et activation au premier toucher) ; préférence de son mémorisée (`localStorage`), pause automatique quand l'onglet passe en arrière-plan ;
  - **économie de données** : seuls le reel actif (`preload="auto"`) et ses voisins immédiats (`preload="metadata"`) reçoivent une `src` ; les autres slides sont déchargées (`src` retirée, `load()`) et les vidéos ne sont pas toutes préchargées ; la lecture s'arrête dès que l'on quitte la page d'accueil ou que l'onglet passe en arrière-plan ;
  - pause au clic, double-tap pour liker, like optimiste, partage via `navigator.share` ou copie du lien, panneau de commentaires en `Sheet` (bas d'écran) ;
  - **cache client (stale-while-revalidate)** : le fil est conservé en mémoire (clé par utilisateur, 45 s) et revalidé avec `If-None-Match` (`304` sans corps si inchangé), sans écran de chargement au retour dans l'accueil ;
  - dialogue « Publier un reel » : aperçu local, contrôle de type/taille, choix optionnel d'un produit lié (parmi `GET /api/commerce/products`, mis en cache 30 s), envoi `FormData`, insertion immédiate en tête du fil ;
  - vidéo liée à un produit : carte « Passer la commande » (nom, boutique, prix) sous la légende qui ouvre `/produits/[id]` ; le panneau desktop affiche le même bouton ;
  - panneau latéral desktop : reel en cours, compteurs, navigation rapide dans le fil.
- Les vidéos d'exemple livrées dans `public/reels/` sont générées localement (ffmpeg, format vertical 540×960, H.264 + faststart, sans audio) et servies par l'application.

## 4. Carte du Mali et des commerces (`/carte`)

- **Librairies** : `leaflet` + `react-leaflet` (chargement dynamique `ssr: false`), CSS Leaflet importé dans le composant client.
- **Fond de carte actuel (temporaire)** : tuiles **OpenStreetMap** (`https://tile.openstreetmap.org/{z}/{x}/{y}.png`, autorisées dans la CSP `img-src`, attribution « © OpenStreetMap contributors ») via `TileLayer` dans `components/map/mali-map.tsx`, en attendant la finalisation du fond Mali auto-hébergé. En thème sombre, un léger filtre assombrit les tuiles.
- **Fond Mali auto-hébergé conservé pour la reprise** (`lib/data/mali-boundaries.json`, `lib/data/mali-roads.json`, `lib/data/mali-streets.json`, `lib/mali-geo.ts`, `components/map/mali-roads-layer.tsx`) :
  - frontière nationale et 9 régions **geoBoundaries** (gbOpen, MLI, CC BY 4.0) ;
  - réseau routier réel **OpenStreetMap** (ODbL 1.0, extrait via Overpass puis simplifié) : axes nationaux classés et rues locales de Bamako (chargées à la demande à partir du zoom 10,2 à l'approche de la ville), rendu canvas avec liseré/chaussée, épaisseurs progressives et paliers de zoom ;
  - villes, emprises urbaines, quartiers de Bamako, fleuves Niger/Bani/Sénégal nommés, pays voisins et graticule ;
  - **compatibilité React Activity** : `components/map/activity-map-container.tsx` remplace `MapContainer` de react-leaflet. Avec `cacheComponents`, Next.js masque les routes visitées au lieu de les démonter ; la carte conserve son instance tant que son conteneur est dans le DOM et la détruit seulement à l'éviction de la route (évite `Map container is being reused` et les erreurs `appendChild`/`_targets` au retour sur une page).
- **Navigation dans la carte (toutes les cartes)** : molette, pincement tactile, double-clic et clavier, boutons **+ / −** avec animation fluide, bouton **Recentrer** (recadre sur la zone utile : itinéraire, boutiques, commerce sélectionné, ou le Mali entier) et bouton **Ma position** (géolocalisation, point bleu). Le recadrage automatique ne s'effectue qu'au premier affichage ou au changement d'étape : les mises à jour GPS et le déplacement du livreur ne volent plus le zoom ni le panoramique de l'utilisateur.
- **Géolocalisation** : bouton « Autour de moi » (`navigator.geolocation`), autorisé par `Permissions-Policy: geolocation=(self)` ; un point bleu pulsant marque la position de l'utilisateur et la carte s'y recentre. En cas de refus, un message toast l'indique.
- **Fonctionnalités** : recherche plein texte (nom, catégorie, adresse, description), filtres par catégorie, marqueurs `divIcon` avec initiales du commerce, recentrage sur le commerce sélectionné, liste latérale sur desktop, fiche en surimpression basse sur mobile.
- **Fiche commerce** : catégorie, note, description, adresse, bouton **Boutique** (ouvre `/boutiques/[id]` : catalogue et commande), bouton **Discuter** (crée ou rouvre la conversation via `POST /api/conversations { businessId }` puis navigue vers `/messages?c=<id>`), bouton **Itinéraire** (Google Maps Directions) et bouton d'appel `tel:`.
- `GET /api/businesses` retourne les commerces actifs et un indicateur `canChat` (faux pour le commerce dont l'utilisateur est propriétaire), avec `ETag` / `304`.
- **Cache et retour instantané** : la liste des commerces est mise en cache par utilisateur (`businesses:<id>`, fraîcheur 120 s) ; au retour sur `/carte`, la carte et les marqueurs réapparaissent immédiatement sans spinner ni rechargement, puis la liste est revalidée silencieusement. L'instance Leaflet survit grâce à `ActivityMapContainer` et les visuels des fiches sont chargés en différé.
- Jeu de démonstration : 8 commerces répartis dans les quartiers de Bamako (ACI 2000, Badalabougou, Hippodrome, Bamako Coura, Lafiabougou, Médine, Torokorobougou).

## 5. Messagerie (`/messages`)

- **Modèle** : `Conversation` (optionnellement liée à un `Business`), `ConversationParticipant` (avec `lastReadAt` pour le compteur de non-lus), `Message` (`kind` : `TEXT`, `IMAGE`, `VIDEO`, `AUDIO` ; `content`, `mediaKey` S3 privée, `mimeType`, `mediaSize`).
- **Routes API** :
  - `GET /api/conversations` : boîte de réception de l'utilisateur, triée par dernière activité, avec dernier message (type inclus), autre participant (nom et numéro de téléphone), commerce (incluant son téléphone), nombre de non-lus et indicateur `isBusinessOwner` (vrai quand l'utilisateur est le propriétaire de la boutique de la conversation), ainsi que `hasBusiness` (vrai si le compte possède au moins une boutique) ;
  - `POST /api/conversations` : crée ou réouvre une conversation entre l'utilisateur et un commerce (`businessId`, refus si c'est son propre commerce ou si le commerce n'a pas de propriétaire) ou avec un compte utilisateur (`userId`, refus pour soi-même) ; une conversation personnelle existante sans boutique est réutilisée ;
  - `GET /api/users/search?q=<numéro>` : recherche un compte utilisateur actif par son numéro de téléphone (au moins 7 chiffres, indicatif et séparateurs acceptés, rate limit 30/min, 10 résultats max, compte courant exclu) ;
  - `GET` / `POST /api/conversations/[id]/messages` : fil (200 derniers messages) et envoi texte (2000 caractères max, rate limit 60/min/utilisateur, mise à jour de `updatedAt` et `lastReadAt`) ;
  - `POST /api/conversations/[id]/media` : envoi d'une pièce jointe (`multipart/form-data`, champ `file`) par un participant, rate limit 60/10 min, validation par **magic bytes** : photos JPEG/PNG/WebP (5 Mo max), vidéos MP4/MOV/WebM (30 Mo max), notes vocales WebM/OGG/MP4/MP3/WAV (10 Mo max) ; stockage S3 privé `messages/<conversationId>/<userId>/<uuid>.<ext>`, création `Message` + `Upload` + audit, publication SSE `messages` ;
  - `GET /api/messages/[messageId]/media` : lecture authentifiée de la pièce jointe (participant à la conversation uniquement), support des requêtes HTTP `Range` pour la lecture/seek audio et vidéo ;
  - `POST /api/conversations/[id]/read` : marque la discussion comme lue.
- **Interface** (`components/messages/messages-page.tsx`) :
  - **séparation personnel / boutique** : les comptes propriétaires d'au moins une boutique (`hasBusiness` renvoyé par `GET /api/conversations`) voient deux onglets « Personnel » et « Boutique » qui filtrent les discussions selon `isBusinessOwner` (compteurs de non-lus par onglet) ; les autres comptes ne voient que leurs discussions personnelles, sans onglet Boutique ; côté boutique, le titre d'une conversation est le **nom du client** (`other.name`) et non celui de la boutique, avec le nom de la boutique en contexte et le badge « Client » dans le fil ; côté client, le titre reste le nom du commerce ;
  - mobile : la liste et le fil se remplacent (bouton retour), l'identifiant de conversation est reflété dans l'URL (`?c=<id>`) via `history.replaceState` (évite le besoin de `useSearchParams`/Suspense) ;
  - desktop : liste à gauche, fil à droite, état vide « Sélectionnez une discussion » ;
  - recherche : dans la barre de recherche des discussions, un commerce ou un client est trouvé par son **nom** et par son téléphone, et un contact personnel par son **numéro de téléphone** (numéro de l'autre participant inclus dans la boîte de réception) ; dans le dialogue « Nouvelle discussion », les commerces se recherchent par nom, catégorie, adresse ou téléphone, tandis que les comptes utilisateurs se recherchent par **numéro de téléphone** (au moins 7 chiffres, avec ou sans indicatif, espaces ou séparateurs : `70 00 00 04` trouve `+22370000004`, via `GET /api/users/search`) et un clic démarre une discussion personnelle (`POST /api/conversations { userId }`) ;
  - temps réel : l'envoi d'un message (texte ou média) ou la création d'une discussion publie un signal SSE sur le canal personnel des participants (`rt:user:<id>`) ; la boîte de réception et le fil ouvert se rechargent silencieusement (réponses ignorées si l'utilisateur a changé de conversation) ;
  - repli : polling de la boîte de réception toutes les 30 s et du fil ouvert toutes les 15 s si le flux SSE est indisponible ;
  - cache : la boîte de réception (`conversations:<userId>`, 15 s) et chaque fil (`conversation:<id>`, 5 s) sont mis en cache ; au retour dans la messagerie, les discussions et le fil ouvert s'affichent immédiatement, les événements SSE/polling et l'envoi de messages mettent à jour le cache sans écran de chargement. Le dialogue « Nouvelle discussion » partage la liste des commerces en cache et les pièces jointes sont servies avec un cache navigateur immuable ;
  - envoi : `Entrée` envoie, `Maj + Entrée` insère un retour à la ligne ; bouton trombone pour joindre une photo ou une vidéo (validation taille côté client + serveur) ; bouton micro pour enregistrer une note vocale (2 min max, `MediaRecorder`, envoi automatique à l'arrêt, annulation possible, barre d'enregistrement avec minuteur et onde animée) ; les bulles affichent le texte, l'image ou la vidéo directement dans la discussion (lecture vidéo inline, clic sur la photo ou bouton d'agrandissement pour ouvrir une **visionneuse intégrée** par-dessus le fil, avec navigation précédent/suivant et fermeture sans quitter `/messages`), ou un **lecteur vocal style Snapchat** (bouton lecture/pause circulaire, onde de forme interactive pour se déplacer dans l'audio, temps écoulé / durée totale, navigation clavier) ;
  - aperçu de la boîte de réception : « Photo », « Vidéo » ou « Message vocal » pour les pièces jointes ;
  - dialogue « Nouvelle discussion » : liste des commerces contactables (nom, catégorie, adresse et téléphone affichés) et des comptes utilisateurs trouvés par numéro de téléphone (nom et numéro affichés), avec recherche serveur différée (250 ms) et cache par numéro.

## 6. Profil (`/profil`)

- **En-tête** : bannière, photo de profil (upload/retrait via `POST` / `DELETE /api/account/avatar`, stockée dans S3 privé sous `avatars/<userId>/<uuid>.<ext>` et servie par `GET /api/users/[id]/avatar`), nom, pseudo, bio et date d'inscription.
- **Statistiques** : abonnés, abonnements et j'aime (total des likes reçus sur les vidéos publiées), cliquables pour ouvrir la liste des abonnés / abonnements avec bouton Suivre / Abonné (`POST /api/users/[id]/follow`).
- **Onglets** :
  - **Vidéos** : grille 3 colonnes des vidéos publiées par l'utilisateur, lecteur en dialogue au clic ;
  - **Boutique** : commerces détenus par l'utilisateur et vidéos où un produit est associé (badge produit, bouton « Commander » vers la fiche produit) ;
  - **J'aime** : vidéos aimées par l'utilisateur dans le fil.
- **Actions** : bouton « Publier » (dialogue existant, produit de la boutique sélectionnable) et bouton « Paramètres » (engrenage) vers `/parametres`.
- **API** : `GET /api/profile` retourne l'utilisateur, les compteurs, les vidéos (publiées, boutique, aimées), les boutiques et les listes d'abonnés / abonnements, avec `ETag` / `304 Not Modified` (`Cache-Control: private, no-cache`).
- **Cache et économie de données** : le profil est conservé en mémoire côté client (clé par utilisateur, fraîcheur 60 s) et s'affiche immédiatement au retour dans la page sans écran de chargement ; la revalidation silencieuse utilise `If-None-Match` et ne télécharge aucun corps si rien n'a changé. Les mises à jour locales (avatar, abonnement, publication, paramètres) mettent le cache à jour ou l'invalident. Les tuiles vidéo de la grille ne chargent leur métadonnée qu'à l'approche du viewport (`IntersectionObserver`).

## 7. Paramètres (`/parametres`)

- **Profil** : nom, e-mail, téléphone (mêmes règles de validation que l'inscription) via `PATCH /api/account` ; le contexte d'authentification est mis à jour immédiatement.
- **Activité** (`components/settings/activity-section.tsx`) :
  - **Compte commercial** : dialogue de création (nom, type, description, adresse, ville, téléphone, position géolocalisée ou coordonnées, facturation de livraison automatique ou manuelle) via `POST /api/commerce/businesses` ; la liste des commerces existants mène vers `/commerce/[id]`.
  - **Compte livreur** : formulaire d'activation (`POST /api/delivery/profile`) en mode **indépendant** (sans boutique) ou par **matricule** à 5 caractères fourni par une boutique ; une fois actif, un bouton ouvre `/livraison`.
  - Raccourcis vers le panier et les commandes.
- **Mot de passe** : mot de passe actuel + nouveau + confirmation via `POST /api/account/password` ; les autres sessions sont révoquées.
- **Apparence** : choix Clair / Sombre / Système (`next-themes`), thème noir & blanc par défaut.
- **Application** : détection du mode standalone (`display-mode: standalone` / `navigator.standalone`) et bouton d'installation si l'événement `beforeinstallprompt` est disponible ; sinon instructions du navigateur.
- **Activité en cache** : la section Activité partage les caches `commerce:list:<id>` et `delivery:profile:<id>` (fraîcheur 60 s) ; créer un commerce ou activer le profil livreur met le cache à jour immédiatement.
- **Session** : rappel des identifiants et bouton « Se déconnecter » (`POST /api/auth/logout`).

## 8. Panier et commandes client (`/panier`, `/commandes`, `/produits/[id]`)

- **Panier local** (`lib/cart-store.ts`, clé `localStorage` `ekephale_cart_v1`) partagé via `useSyncExternalStore` : page produit, page panier et badge de la barre de navigation. Une commande regroupe les produits d'**une seule boutique** ; l'ajout d'un produit d'une autre boutique remplace le panier avec un message explicite. Quantités bornées à 99.
- **Fiche produit** (`/produits/[id]`, `GET /api/products/[id]`) : galerie des visuels du produit (image principale + miniatures cliquables), description, prix, mode de facturation de la livraison, sélecteur de quantité, boutons **Passer la commande** (ajoute au panier puis ouvre `/panier`) et **Ajouter au panier** ; un propriétaire voit un lien vers son espace commercial. Le produit est mis en cache (`product:<id>`, 60 s) et revalidé silencieusement en SSE avec `ETag` / `304`.
- **Panier** (`/panier`) : quantités, sous-total, géolocalisation (`navigator.geolocation`), distance boutique ↔ client (Haversine), estimation des frais en mode automatique (`frais de base + prix/km`, arrondi au multiple de 25 FCFA) ou mention « à définir » en mode manuel ; formulaire d'adresse, ville, téléphone, note ; envoi `POST /api/orders` (validation stricte côté serveur : produits disponibles, même boutique, boutique ouverte, pas sa propre boutique, prix/distance/frais recalculés). Le panier réutilise les caches `business:<id>` et `orders:<userId>` (aucun rechargement de la boutique ni des commandes actives au retour).
- **Mes commandes** (`/commandes`) : liste des commandes du client mise à jour en **temps réel via SSE** (`GET /api/realtime`, Redis Pub/Sub) avec polling de repli toutes les **15 s**, bannière + toast + vibration dès qu'un livreur est **arrivé** (`ARRIVED`), annulation possible avant la prise en charge/livraison (`PENDING`/`ACCEPTED`), bouton **« J'ai reçu — clôturer l'achat »** quand le livreur a confirmé la livraison (`DELIVERED` → `COMPLETED`). Pour chaque commande active (`ACCEPTED`, `AT_BUSINESS`, `IN_TRANSIT`, `ARRIVED`), une carte affiche l'itinéraire routier réel et le marqueur animé du livreur en direct. Les commandes sont conservées en cache (`orders:<userId>`, 10 s) : retour instantané, SSE/polling et actions (`mutate`) sans spinner ; la carte d'itinéraire se charge à la demande.
- **Cycle de vie** (`POST /api/orders/[id]/status`) : `PENDING` → `ACCEPTED` (livreur) → **`AT_BUSINESS`** (« À la boutique », arrivée signalée par le livreur) → `IN_TRANSIT` (remise du colis validée par la **boutique propriétaire**) → `ARRIVED` → `DELIVERED` → `COMPLETED` (client). `release` remet une commande `ACCEPTED`/`AT_BUSINESS` en `PENDING` ; `cancel` passe une commande `PENDING`/`ACCEPTED` en `CANCELLED`. Mise à jour conditionnelle (`updateMany` sur statut attendu, livreur assigné et absence de livreur à la prise) pour éviter les doubles prises.
- **Suivi de position** : le livreur partage sa position toutes les **5 s** pendant `ACCEPTED`, `AT_BUSINESS`, `IN_TRANSIT` et `ARRIVED` via `PATCH /api/orders/[id]/location` (coordonnées validées par Zod, livreur assigné uniquement). Chaque mise à jour publie un signal SSE ciblé (client, commerce propriétaire) ; le client et la boutique la reçoivent dans la vue commande et la voient se déplacer en direct sur la carte.

## 9. Espace commercial (`/commerce`, `/commerce/[id]`, `/boutiques/[id]`)

- **Routes API** :
  - `GET` / `POST /api/commerce/businesses` : commerces de l'utilisateur (compteurs produits/livreurs/commandes) et création d'un commerce (catégories proposées par `BUSINESS_CATEGORIES`, facturation `AUTOMATIC`/`MANUAL`, frais de base et prix/km) ;
  - `GET` / `PATCH /api/commerce/businesses/[id]` : tableau de bord complet (boutique, produits, livreurs, 100 dernières commandes) et mise à jour de la boutique/du mode de facturation/de l'ouverture ;
  - `GET /api/commerce/products` : tous les produits des boutiques de l'utilisateur (utilisé pour lier un reel) ;
  - `POST /api/commerce/businesses/[id]/products`, `GET`/`PATCH`/`DELETE /api/products/[id]` : catalogue produits (prix FCFA, catégorie, disponibilité, suppression sans casser l'historique grâce aux instantanés `OrderItem`) ;
  - `POST /api/products/[id]/images`, `GET`/`DELETE /api/products/[id]/images/[index]` : visuels produit (JPEG/PNG/WebP, 5 Mo max, 4 max, bucket S3 privé servi via l'API authentifiée, URLs versionnées `imageUrls`) ;
  - `POST`/`DELETE /api/commerce/businesses/[id]/images/[kind]` (`kind` = `profile` ou `cover`) et `GET /api/businesses/[id]/images/[kind]` : **photo de profil et bannière de la boutique** (propriétaire uniquement pour l'envoi/le retrait, JPEG/PNG/WebP, 5 Mo max, contrôle des magic bytes, bucket S3 privé `businesses/<businessId>/<kind>/<uuid>.<ext>`, URL versionnées `profileImageUrl` et `coverImageUrl` exposées par `GET /api/businesses/[id]`, `GET /api/businesses`, `GET /api/commerce/businesses` et `GET`/`PATCH /api/commerce/businesses/[id]`, diffusion SSE `business` sur `rt:catalog`) ;
  - `POST /api/commerce/businesses/[id]/deliverers`, `DELETE /api/commerce/deliverers/[id]` : ajout d'un livreur avec **matricule unique de 5 caractères** généré automatiquement (`lib/commerce-codes.ts`), liaison automatique si le téléphone correspond déjà à un compte e-Kephale actif (création/activation du `DeliveryProfile`), copie du matricule et retrait du livreur ;
  - `GET /api/businesses/[id]` : vitrine publique d'une boutique avec catalogue, indicateur propriétaire et `canChat`.
- **Tableau de bord** (`/commerce/[id]`) : mis à jour en **temps réel via SSE** (commandes, compteurs et positions du livreur) avec polling de repli toutes les **30 s**, onglets Commandes, Produits (ajout, édition, disponibilité, suppression, **gestion des images** : sélection multiple avec aperçu local, retrait des visuels existants, 4 images max, première image = visuel principal, miniature sur les cartes produit), Livreurs (ajout, matricule copiable, état « Compte lié / À relier », retrait), Boutique (édition complète, position, facturation, ouverture/fermeture). Une commande au statut **`AT_BUSINESS`** affiche l'alerte « remise de colis à confirmer » et le bouton **« Colis remis au livreur »** (`pickup`, réservé à la boutique propriétaire) ; les commandes actives affichent la carte de suivi en direct et l'itinéraire réel. La boutique peut annuler une commande `PENDING`/`ACCEPTED`. Le tableau de bord (`commerce:business:<id>`, 30 s), la liste des commerces (`commerce:list:<userId>`, 60 s), la vitrine (`business:<id>`, 60 s) et la fiche produit (`product:<id>`, 60 s) sont mis en cache : retour immédiat sans chargement, SSE et mutations locales mettant le cache à jour.
- **Vitrine** (`/boutiques/[id]`) et **fiche produit** (`/produits/[id]`) : en-tête éditorial façon page sociale en noir et blanc avec **bannière de page** (`coverImageUrl`) et **photo de profil carrée** (`profileImageUrl`), badges catégorie/note/ouverture, adresse, mode de livraison, catalogue de produits en cartes arrondies avec visuel principal et accès à la fiche produit, discussion avec la boutique. Le propriétaire peut ajouter, changer ou retirer la bannière et la photo de profil directement depuis la vitrine (boutons superposés sur la bannière et l'avatar, validation 5 Mo / JPEG-PNG-WebP, mise à jour immédiate). La vitrine et la fiche produit se rafraîchissent en **temps réel via SSE** dès qu'une boutique, ses visuels ou un produit changent (canal `rt:catalog`). La photo de profil est aussi reprise sur les fiches commerces de la carte lorsqu'elle existe.

## 10. Espace livreur, itinéraire routier et suivi en direct (`/livraison`)

- **Profil livreur** (`GET`/`POST /api/delivery/profile`) : `DeliveryProfile` avec véhicule optionnel ; rattachements `Deliverer` (boutiques + matricules). Un livreur **rattaché à des boutiques** ne voit que leurs commandes ; un livreur **indépendant** (sans boutique associée) voit toutes les commandes `PENDING` de la plateforme. Le profil et les commandes (`delivery:profile:<id>`, `delivery:orders:<id>`) sont mis en cache : au retour dans `/livraison`, l'espace s'affiche immédiatement puis se revalide silencieusement (SSE/polling, `mutate` après acceptation ou livraison).
- **Commandes livreur** (`GET /api/delivery/orders`) : `available` (commandes en attente qu'il peut prendre, hors commandes personnelles) et `mine` (assignées, en cours et historique), mises à jour en **temps réel via SSE** (canal livreurs + canal utilisateur) avec polling de repli toutes les **15 s**.
- **Commandes disponibles compactes** : géolocalisation active en continu pour trier les commandes par **distance réelle entre le livreur et la boutique** (la plus proche d'abord), regroupement par boutique avec en-tête compact (initiales, adresse, distance, nombre de commandes), lignes condensées (référence, heure, résumé des articles, adresse client, total, distance boutique ↔ client). Un clic sur une commande (ou une boutique sur la carte) ouvre une **fiche détaillée** complète (articles, totaux, adresse, note, carte) avec le formulaire d'acceptation (montant de livraison en mode `MANUAL`).
- **Carte des boutiques environnantes** (`components/delivery/nearby-shops-map.tsx`) : fond Mali auto-hébergé avec rues, marqueurs des boutiques (initiales), point bleu de la position du livreur, distance et nombre de commandes en infobulle, zoom/déplacement libres et boutons récentrer/ma position.
- **Itinéraire routier réel** (`components/delivery/delivery-map.tsx`, `use-road-route.ts`, `GET /api/routing/route`) :
  - proxy serveur authentifié et limité (`120 req/min/utilisateur`) vers **OSRM public** (`OSRM_BASE_URL`, `OSRM_TIMEOUT_MS`) au format `/route/v1/driving/{lon},{lat};{lon},{lat}?overview=full&geometries=geojson` ;
  - **cache Redis** par paire de coordonnées (1 h pour un tracé OSRM, 60 s pour un repli) et **repli en ligne directe** (distance Haversine, durée estimée à 30 km/h) si OSRM est indisponible ;
  - l'étape est choisie selon le statut : **livreur → boutique** pour `ACCEPTED`/`AT_BUSINESS`, puis **boutique → client** pour `IN_TRANSIT`/`ARRIVED`/`DELIVERED` ; badge distance/durée et mention « trajet direct » en cas de repli ;
  - marqueurs boutique (B), client (C) et livreur animé en douceur entre deux positions (Leaflet impératif via `requestAnimationFrame`), cadrage initial automatique (sans réinitialiser la vue à chaque position), boutons zoom/recentrer/ma position et badge de chargement ;
  - **cache client des itinéraires** (`use-road-route.ts`) : les tracés sont mémorisés par couple de points (fraîcheur 5 min, 32 entrées max) ; le point de départ est quantifié à ~55 m pour éviter un appel à chaque relevé GPS et le tracé de la même destination reste affiché pendant le calcul silencieux du suivant (aucun badge de chargement au retour dans l'écran).
- **Déroulé** : accepter → partage automatique de position (`watchPosition` + `PATCH .../location` toutes les 5 s) → « Je suis arrivé à la boutique » (`at_business`) → attente de la validation « Colis remis au livreur » par la boutique (`pickup` → `IN_TRANSIT`) → « Arrivé chez le client » (`arrive`, alerte in-app côté client) → lancement du composeur `tel:<client>` et bouton d'appel → « Confirmer la livraison » (`deliver`) → le client clôture l'achat. Le livreur peut **relâcher** une commande `ACCEPTED` ou `AT_BUSINESS` avant la remise du colis ; le client ou la boutique peut **annuler** avant la prise en charge ou la livraison.

## 11. PWA et thème

- `app/manifest.ts` : description e-Kephale, catégories `social`/`shopping`/`lifestyle`, icônes 192/512/maskable et **raccourcis** Accueil, Carte, Panier, Messages, Profil.
- `public/sw.js` : version `v4` (purge des anciens caches), stratégie inchangée — jamais de cache pour `/api/`, `/_next/data/`, `/auth/` (données sensibles) ; network-first pour les navigations avec repli `offline.html` ; cache-first pour `/_next/static/`, `/icons/` et les vidéos d'exemple `/reels/`.
- **Robustesse réseau** : les visuels privés versionnés (`?v=`) et les vidéos de reels sont servis avec un cache navigateur long (`private, max-age=31536000, immutable` pour les images, 7 jours pour les vidéos) ; les images non versionnées restent en cache court (300 s). Le flux SSE se ferme quand l'onglet passe en arrière-plan et espace ses tentatives (60 s) quand Redis est indisponible.
- Enregistrement du service worker en production uniquement (`components/pwa-register.tsx`).
- `app/globals.css` : utilitaires `no-scrollbar`, safe-area, animation double-tap cœur, point de géolocalisation, thème clair/sombre du fond Mali (`--mali-*`), styles d'itinéraire et animation du marqueur livreur.

## 12. Données de démonstration (développement uniquement)

Le script `prisma/seed.ts` est **idempotent** (upserts à identifiants fixes) et crée 4 utilisateurs (avec bio), des abonnements entre comptes, 9 commerces à Bamako (dont la Boutique Kephale du compte démo), 11 produits, 6 reels avec likes/commentaires (tous reliés à des produits), 3 conversations avec messages, un profil livreur pour Léa (matricules `LK7P2` chez Café des Wouri et `P4N13` chez Panier Kephale), un livreur non relié (Moussa, `M7K2T`) et 2 commandes de démonstration :
- `EK-SEED01` — Café des Wouri, facturation automatique, 2 lignes (Brunch complet + 2 cafés) ;
- `EK-SEED02` — Panier Kephale, facturation manuelle, 1 ligne (Panier de fruits frais).

| Compte | E-mail | Téléphone | Mot de passe |
| --- | --- | --- | --- |
| Compte principal (Boutique Kephale) | `demo@ekephale.app` | `+22370000001` | `Demo1234!` |
| Awa (Café des Wouri, Panier Kephale, Fleurs de l'Est) | `awa@ekephale.app` | `+22370000002` | `Demo1234!` |
| Kevin (Atelier Nkolo, Tech Bonanjo, Librairie Harmattan) | `kevin@ekephale.app` | `+22370000003` | `Demo1234!` |
| Léa (Beauté Mboa, Boulangerie Sawa) | `lea@ekephale.app` | `+22370000004` | `Demo1234!` |

```bash
# Sur l'hôte (base accessible via DATABASE_URL)
npm run db:seed

# Avec Docker (profil tools, après les migrations)
docker compose --profile tools run --rm seed
```

> Ces identifiants sont documentés ici et ne sont **jamais affichés dans l'interface**. Le script réinitialise le mot de passe des comptes seedés à chaque exécution : ne l'utilisez jamais sur une base de production.

## 13. Modèle de données ajouté

| Modèle | Champs clés |
| --- | --- |
| `User` | `phone` (unique, obligatoire), `phoneVerified`, `email` (unique), `bio`, `profileImageKey` (photo de profil S3) — en plus des champs existants |
| `Follow` | clé composite `(followerId, followingId)`, `createdAt` — abonnements entre utilisateurs |
| `Reel` | `userId`, `caption`, `location`, `productId` (optionnel), `videoUrl` ou `storageKey`, `mimeType`, `createdAt` |
| `ReelLike` | clé composite `(reelId, userId)` |
| `ReelComment` | `reelId`, `userId`, `content`, `createdAt` |
| `Business` | `name`, `category`, `description`, `address`, `city`, `phone`, `latitude`, `longitude`, `rating`, `ownerId`, `isActive`, `deliveryBilling`, `deliveryBaseFee`, `deliveryFeePerKm` |
| `Conversation` | `businessId` (optionnel), `createdAt`, `updatedAt` |
| `ConversationParticipant` | clé composite `(conversationId, userId)`, `lastReadAt` |
| `Message` | `conversationId`, `senderId`, `kind` (`TEXT`/`IMAGE`/`VIDEO`/`AUDIO`), `content`, `mediaKey`, `mimeType`, `mediaSize`, `createdAt` |
| `Product` | `businessId`, `name`, `description`, `category`, `price` (FCFA), `isAvailable`, `imageKeys` (clés S3 des visuels, 4 max) |
| `DeliveryProfile` | `userId` (unique), `vehicle`, `isActive` |
| `Deliverer` | `businessId`, `userId` (optionnel), `name`, `phone`, `matricule` (unique, 5 caractères) |
| `DeliveryOrder` | `reference` (unique `EK-XXXXXX`), `customerId`, `businessId`, `delivererId` (User), `status`, `deliveryBilling`, `subtotal`, `deliveryFee`, `total`, adresse/ville/téléphone/note, `deliveryLatitude`/`deliveryLongitude`, `distanceKm`, position livreur, horodatages (`acceptedAt`, `atBusinessAt`, `inTransitAt`, `arrivedAt`, `deliveredAt`, `completedAt`, `cancelledAt`) |
| `OrderItem` | `orderId`, `productId` (optionnel), `name`, `unitPrice`, `quantity` (instantané au moment de la commande) |

Enums ajoutés : `DeliveryBilling { AUTOMATIC, MANUAL }`, `OrderStatus { PENDING, ACCEPTED, AT_BUSINESS, IN_TRANSIT, ARRIVED, DELIVERED, COMPLETED, CANCELLED }`, `MessageKind { TEXT, IMAGE, VIDEO, AUDIO }`.

Migrations : `prisma/migrations/0001_reels_businesses_messaging/`, `prisma/migrations/0002_commerce_livraison/`, `prisma/migrations/0003_order_at_business/` (statut `AT_BUSINESS` + `atBusinessAt`), `prisma/migrations/0004_product_images/` (`Product.imageKeys`), `prisma/migrations/0005_message_media/` (pièces jointes de messagerie) `, `prisma/migrations/0006_business_images/` (`Business.profileImageKey`, `Business.coverImageKey`) et `prisma/migrations/0007_profile_follows/` (`User.bio`, `User.profileImageKey`, table `user_follows`).

## 14. Fichiers clés

```
app/(app)/layout.tsx            Shell applicatif protégé (AppShell)
app/(app)/page.tsx              Fil de reels
app/(app)/carte/page.tsx        Carte des commerces
app/(app)/panier/page.tsx       Panier et passage de commande
app/(app)/commandes/page.tsx    Suivi des commandes client
app/(app)/commerce/             Liste et tableau de bord des commerces
app/(app)/livraison/page.tsx    Espace livreur + itinéraire
app/(app)/boutiques/[id]/       Vitrine et catalogue d'une boutique
app/(app)/produits/[id]/        Fiche produit et achat
app/(app)/messages/page.tsx     Messagerie
app/(app)/profil/page.tsx       Profil (avatar, stats, vidéos, boutique)
app/(app)/parametres/page.tsx   Paramètres + Activité
app/connexion/page.tsx          Connexion (e-mail ou téléphone)
app/inscription/page.tsx        Inscription (e-mail + téléphone obligatoires)
components/app-shell.tsx        Auth contexte + navigation basse + badge panier
components/auth/                AuthShell, LoginForm, RegisterForm
components/feed/                Feed, ReelSlide, CommentsSheet, PublishDialog
components/map/                 MapPage, MaliMap (carte + contrôles), ActivityMapContainer, MaliRoadsLayer (conservé), BusinessMap, BusinessCard
components/cart/                Panier
components/orders/              OrderCard, OrdersPage (suivi live + itinéraire)
components/commerce/            Espace commercial (liste, tableau de bord, formulaire)
components/delivery/            Espace livreur, formulaire d'inscription, DeliveryMap, NearbyShopsMap, useRoadRoute
components/shop/                Vitrine boutique et fiche produit
components/messages/            MessagesPage, dialogue nouvelle discussion
components/profile/             ProfilePage (profil façon réseau social)
components/settings/            SettingsPage, ActivitySection
lib/types.ts, lib/format.ts     Types partagés et formatage
lib/mali-geo.ts                 Frontière, régions, villes, routes classées, quartiers, fleuves et bornes du Mali
lib/data/mali-boundaries.json   Géométries geoBoundaries (MLI, CC BY 4.0)
lib/data/mali-roads.json        Axes routiers nationaux OpenStreetMap (ODbL 1.0)
lib/data/mali-streets.json      Rues locales de Bamako OpenStreetMap (ODbL 1.0), chargées à la demande
lib/routing.ts                  Appels OSRM, cache Redis, repli ligne directe, formatage
lib/api-cache.ts                jsonWithEtag (ETag/304) + imageCacheControl
lib/client-cache.ts             Cache client en mémoire (SWR + ETag, revalidateCache)
lib/auth-cache.ts               Session utilisateur en cache (checkAuth, writeCachedAuthUser)
hooks/use-cached-query.ts       Hook de requête JSON en cache (revalidate/refresh/mutate)
lib/geo.ts                      Haversine, frais automatiques, formatage FCFA/km
lib/cart-store.ts               Panier localStorage (useSyncExternalStore)
lib/order-status.ts             Libellés, tons et statuts actifs des commandes
lib/order-view.ts               Sérialisation des commandes et contexte livreur
lib/commerce-codes.ts           Références de commande et matricules uniques
lib/validation.ts               Schémas Zod partagés
proxy.ts                        Redirection cookie + préfixes protégés + exclusions matcher
next.config.ts                  CSP (tuiles tile.openstreetmap.org uniquement), Permissions-Policy géolocalisation
```

## 15. Limites connues et évolutions

- **Temps réel** : commandes, espace livreur, messagerie, tableau de bord boutique, vitrine et fiche produit utilisent **SSE + Redis Pub/Sub** (signaux d'invalidation ciblés, polling de repli 15–30 s). Les événements catalogue (produits, boutiques, livreurs) passent par les canaux commerce/utilisateur ou `rt:catalog` (produits et boutiques). Les connexions SSE ouvertes doivent être dimensionnées côté proxy/load balancer pour un très fort trafic (voir [`11-production.md`](./11-production.md)).
- **Alerte d'arrivée** : in-app (toast, bannière, vibration) et lancement du composeur `tel:` côté livreur ; pas de passerelle SMS ni de notifications push serveur.
- **Itinéraire** : routage réel via le proxy serveur `GET /api/routing/route` vers OSRM public (cache Redis 1 h, repli en ligne directe si OSRM indisponible) ; le tracé est mis en cache côté client par couple de points et recalculé silencieusement lorsque le livreur s'éloigne d'environ 55 m (dernier tracé conservé pendant le calcul).
- **Cache client** : le cache SWR/ETag vit en mémoire d'onglet (réinitialisé au rechargement complet, jamais stocké par le service worker pour les API) ; les mutations locales invalident l'ETag pour garantir la fraîcheur au prochain retour.
- **Upload vidéo** : pas de transcodage ni de génération de miniature ; formats MP4/MOV/WebM uniquement, 30 Mo max ; le streaming passe par `/api/reels/[id]/video` (le proxy n'est pas sollicité grâce à l'exclusion du matcher).
- **Paiement** : aucun paiement en ligne ; les montants (produits + livraison) sont affichés en FCFA et réglés hors application.
- **Pas de vérification OTP** du téléphone ni de vérification d'e-mail (champs `phoneVerified`/`emailVerified` prêts).
- **Modération** : aucun outil de signalement/suppression de contenu pour l'instant.
- **Carte** : tuiles OpenStreetMap publiques utilisées temporairement (soumises à la politique d'usage de la fondation OSM ; une clé/instance dédiée ou le fond local sera nécessaire pour une production à fort trafic). Le fond Mali auto-hébergé (geoBoundaries CC BY 4.0 + routes/rues OSM embarquées, rues locales limitées à Bamako) est conservé dans `lib/data/` pour la reprise. L'itinéraire routier précis provient d'OSRM ; pour la production, héberger une instance OSRM dédiée et ajuster `OSRM_BASE_URL`.
