# Guide Rapide : Notifications Push

## ✅ Ce qui a été implémenté

### 1. Notifications dans l'application
- Cloche de notification avec badge de compteur
- Liste déroulante des notifications
- Notifications temps réel via SSE
- 8 types de notifications (messages, commandes, likes, etc.)

### 2. Notifications push natives  
- Service Worker pour PWA
- Notifications reçues même quand l'app est fermée
- Fonctionne sur Android, iOS 16.4+, et ordinateurs
- Chiffrement de bout en bout

## 🚀 Installation (Production)

### Étape 1 : Générer les clés VAPID

\`\`\`bash
npx web-push generate-vapid-keys
\`\`\`

Cela génère deux clés. Exemple de sortie :
\`\`\`
Public Key: BEfytjE1O878LFUqXor1-YyYyIf0vKEOodyVS0PTqwjqOyrm2fIelzQgje_Nlr8qEPjIHrOuR4R6HBgepwOCWwA
Private Key: voRXGkVsWrs1KOsh6Vl1PBdXuJF-ZAtKha1Kyk14Iv4
\`\`\`

### Étape 2 : Configurer les variables d'environnement

Ajouter dans votre fichier `.env` de production :

\`\`\`env
VAPID_PUBLIC_KEY=<votre_clé_publique>
VAPID_PRIVATE_KEY=<votre_clé_privée>
VAPID_SUBJECT=mailto:contact@votre-domaine.com
\`\`\`

⚠️ **Ne jamais committer ces clés !**

### Étape 3 : Appliquer les migrations

\`\`\`bash
npm run db:migrate
\`\`\`

Cela crée les tables :
- `notifications` : Notifications dans l'app
- `push_subscriptions` : Abonnements push des utilisateurs

### Étape 4 : Déployer

\`\`\`bash
npm run build
npm start
\`\`\`

Le Service Worker sera automatiquement enregistré au chargement de l'app.

## 📱 Test sur mobile

### Android (Chrome/Samsung Internet)

1. Ouvrir l'app dans le navigateur
2. Menu (⋮) → "Installer l'application"
3. Accepter les notifications quand demandé
4. Fermer l'app complètement
5. Faire une action qui déclenche une notification (ex: recevoir un message)
6. ✅ La notification apparaît même si l'app est fermée !

### iOS (Safari 16.4+)

1. Ouvrir l'app dans Safari
2. Bouton de partage (□↑) → "Sur l'écran d'accueil"
3. Accepter les notifications quand demandé
4. Fermer Safari complètement
5. Faire une action qui déclenche une notification
6. ✅ La notification apparaît !

⚠️ **iOS** : Les notifications push ne fonctionnent QUE si l'app est installée via "Sur l'écran d'accueil".

## 🧪 Test en développement

### 1. Démarrer l'app

\`\`\`bash
npm run dev
\`\`\`

### 2. Ouvrir dans le navigateur

http://localhost:3000

### 3. Accepter les notifications

Après ~5 secondes, un popup apparaît pour activer les notifications.
Cliquer sur "Activer".

### 4. Vérifier dans la console

Console navigateur → Application → Service Workers
- Vous devriez voir `/service-worker.js` actif

### 5. Tester l'envoi

Depuis un autre navigateur/téléphone :
- Se connecter avec un autre compte
- Envoyer un message au premier utilisateur
- ✅ Le premier utilisateur reçoit une notification push !

## 🔧 Débogage

### Vérifier si le Service Worker est actif

Console navigateur (F12) :
\`\`\`javascript
navigator.serviceWorker.getRegistration()
  .then(reg => console.log("SW:", reg?.active?.state));
// Devrait afficher : SW: activated
\`\`\`

### Vérifier l'abonnement push

\`\`\`javascript
navigator.serviceWorker.ready
  .then(reg => reg.pushManager.getSubscription())
  .then(sub => console.log("Push:", sub ? "✅ Abonné" : "❌ Pas abonné"));
\`\`\`

### Réinitialiser les permissions

Si les notifications ne fonctionnent pas :
1. Ouvrir les paramètres du navigateur
2. Chercher "e-kephale" ou "localhost"
3. Réinitialiser les permissions
4. Recharger la page
5. Accepter à nouveau les notifications

### Logs serveur

Le serveur log les envois de notifications :
\`\`\`
[WebPush] Configuré avec succès
[Notifications] Push notification sent to user-123
\`\`\`

En cas d'erreur :
\`\`\`
[WebPush] Échec d'envoi à https://...
\`\`\`

## 📊 Fonctionnalités

### Types de notifications push

Toutes les notifications déclenchent automatiquement un push :

| Type | Déclenché quand | Navigation |
|------|----------------|------------|
| 📨 NEW_MESSAGE | Nouveau message reçu | → /messages |
| 📦 NEW_ORDER | Nouvelle commande (commerçant) | → /commandes |
| 🔄 ORDER_STATUS | Statut de commande change | → /commandes |
| 🚚 DELIVERY_ASSIGNED | Livraison assignée (livreur) | → /commandes |
| 📍 DELIVERY_ARRIVED | Livreur arrivé | → /commandes |
| 👤 NEW_FOLLOWER | Nouvel abonné | → /profil |
| ❤️ REEL_LIKE | Like sur un reel | → / |
| 💬 REEL_COMMENT | Commentaire sur un reel | → / |

### Navigation intelligente

Cliquer sur une notification :
- Ouvre l'app si elle est installée
- Focus l'app si elle est déjà ouverte
- Navigue vers la ressource concernée

### Multi-appareil

Un utilisateur peut :
- S'abonner depuis plusieurs appareils
- Recevoir les notifications sur tous ses appareils
- Se désabonner appareil par appareil

## ⚙️ Paramètres utilisateur

Ajouter dans la page de paramètres :

\`\`\`tsx
import { PushNotificationToggle } from "@/components/notifications/push-notification-prompt";

<section>
  <h2>Notifications</h2>
  <PushNotificationToggle />
</section>
\`\`\`

L'utilisateur peut :
- Voir l'état de ses notifications push
- Activer/désactiver facilement
- Voir si son navigateur supporte les push

## 🔐 Sécurité

### Protection des données

- ✅ Chiffrement de bout en bout (VAPID + P-256)
- ✅ Les serveurs push (Google, Apple) ne peuvent pas lire le contenu
- ✅ Seul le service worker du client peut déchiffrer
- ✅ Authentification requise pour s'abonner
- ✅ Vérification d'autorisation avant chaque envoi

### Vie privée

- Consentement explicite (popup) avant l'abonnement
- Désabonnement facile à tout moment
- Suppression automatique à la suppression du compte
- Aucun tracking des interactions
- Données minimales stockées

## 📈 Limites

### Quotas navigateur

- Chrome : ~10 000 notifications/jour
- Safari : Pas de limite connue
- Firefox : Pas de limite connue

### Latence

- Envoi depuis le serveur : < 100ms
- Réception sur l'appareil : 1-10 secondes
- Affichage : Immédiat

### Compatibilité

| Plateforme | Support | Notes |
|------------|---------|-------|
| Android | ✅ Tous navigateurs | Support complet |
| iOS 16.4+ | ✅ Safari uniquement | Nécessite "Add to Home Screen" |
| Windows | ✅ Chrome, Edge, Firefox | Support complet |
| macOS | ✅ Safari, Chrome, Firefox | Safari nécessite Ventura+ |
| Linux | ✅ Chrome, Firefox | Support complet |

## 🆘 Support

### Questions fréquentes

**Q : Les notifications ne s'affichent pas sur iOS**
R : Vérifiez que l'app est installée via "Sur l'écran d'accueil" dans Safari. Les notifications ne fonctionnent pas dans le navigateur Safari normal.

**Q : Puis-je tester sans HTTPS ?**
R : En développement, localhost fonctionne sans HTTPS. En production, HTTPS est **obligatoire**.

**Q : Combien d'appareils par utilisateur ?**
R : Illimité. Chaque appareil a son propre abonnement.

**Q : Que se passe-t-il si un appareil refuse les notifications ?**
R : L'utilisateur continue de recevoir les notifications dans l'app (cloche) et sur ses autres appareils.

**Q : Les notifications push coûtent-elles de l'argent ?**
R : Non ! C'est une technologie web standard gratuite.

### Documentation complète

- [NOTIFICATIONS.md](./NOTIFICATIONS.md) - Système de notifications dans l'app
- [PUSH-NOTIFICATIONS.md](./PUSH-NOTIFICATIONS.md) - Documentation technique complète
- [README.md](../README.md) - Documentation générale du projet

## ✨ C'est tout !

Vos utilisateurs peuvent maintenant recevoir des notifications push natives. Les notifications fonctionnent automatiquement pour tous les événements de l'application sans code supplémentaire.
