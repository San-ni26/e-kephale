# Notifications Push Natives (PWA)

Ce document décrit le système de notifications push natives implémenté pour e-Kephale, permettant de recevoir des notifications sur le téléphone même quand l'application est fermée.

## Vue d'ensemble

Les notifications push natives utilisent la technologie Web Push API (standard W3C) pour envoyer des notifications aux appareils mobiles et ordinateurs. Elles fonctionnent via le Service Worker de la PWA (Progressive Web App).

### Avantages
- ✅ Notifications reçues même quand l'app est fermée
- ✅ Fonctionne sur Android, iOS (16.4+), Windows, macOS
- ✅ Aucune application native requise
- ✅ Respect de la vie privée (chiffrement de bout en bout)
- ✅ Gratuit (pas de service tiers comme Firebase)

## Architecture

### Service Worker (`public/service-worker.js`)
- Intercepte les notifications push du serveur
- Affiche les notifications natives
- Gère le clic sur les notifications (navigation)
- Cache optionnel pour le mode hors ligne

### Backend

#### Table `push_subscriptions`
Stocke les abonnements push des utilisateurs :
- `endpoint` : URL unique du service push du navigateur
- `p256dh` : Clé publique P-256 pour le chiffrement
- `auth` : Clé d'authentification partagée
- `userAgent` : Informations sur le navigateur

#### `lib/web-push.ts`
Module serveur pour envoyer les notifications :
- `configureWebPush()` : Configure les clés VAPID
- `sendPushNotification(userId, payload)` : Envoie à un utilisateur
- `sendPushNotificationToUsers(userIds, payload)` : Envoie à plusieurs

#### `lib/notifications.ts` (mis à jour)
Intègre automatiquement les push notifications :
- Toute notification créée envoie aussi une notification push
- Fonctionne avec les 8 types de notifications existants

### Frontend

#### `hooks/use-push-notifications.ts`
Hook React pour gérer les abonnements push :
- `isSupported` : Vérifie si le navigateur supporte les push
- `isSubscribed` : État de l'abonnement
- `subscribe()` : S'abonner aux notifications
- `unsubscribe()` : Se désabonner
- `requestPermission()` : Demander la permission

#### `components/notifications/push-notification-prompt.tsx`
- `<PushNotificationPrompt />` : Invite polie après 5 secondes
- `<PushNotificationToggle />` : Toggle pour les paramètres

### API Endpoints

**GET /api/push/vapid-public-key**
- Retourne la clé publique VAPID pour l'inscription
- Nécessaire côté client pour s'abonner

**POST /api/push/subscribe**
- Enregistre un nouvel abonnement push
- Body : `{ endpoint, keys: { p256dh, auth } }`
- Authentification requise

**POST /api/push/unsubscribe**
- Supprime un abonnement push
- Body : `{ endpoint }`
- Authentification requise

## Configuration

### 1. Générer les clés VAPID

Les clés VAPID (Voluntary Application Server Identification) permettent d'identifier votre serveur auprès des services push.

\`\`\`bash
npx web-push generate-vapid-keys
\`\`\`

### 2. Configurer les variables d'environnement

Ajouter au fichier `.env` :

\`\`\`env
VAPID_PUBLIC_KEY=BEfytjE1O878LFUqXor1-YyYyIf0vKEOodyVS0PTqwjqOyrm2fIelzQgje_Nlr8qEPjIHrOuR4R6HBgepwOCWwA
VAPID_PRIVATE_KEY=voRXGkVsWrs1KOsh6Vl1PBdXuJF-ZAtKha1Kyk14Iv4
VAPID_SUBJECT=mailto:admin@e-kephale.com
\`\`\`

⚠️ **IMPORTANT** : Ne jamais committer les clés VAPID. Elles doivent être différentes en production.

### 3. Appliquer la migration de base de données

\`\`\`bash
npm run db:migrate
\`\`\`

## Utilisation

### Activation automatique

L'utilisateur est invité à activer les notifications :
1. Après 5 secondes de navigation
2. Une seule fois (stocké dans localStorage)
3. Peut accepter ou refuser

### Activation manuelle

Dans la page des paramètres, ajouter :

\`\`\`tsx
import { PushNotificationToggle } from "@/components/notifications/push-notification-prompt";

function SettingsPage() {
  return (
    <div>
      <h2>Notifications</h2>
      <PushNotificationToggle />
    </div>
  );
}
\`\`\`

### Envoi de notifications

Les notifications push sont envoyées automatiquement via le système existant :

\`\`\`typescript
import { notifyNewMessage } from "@/lib/notifications";

// Ceci envoie automatiquement :
// 1. Une notification dans la base de données
// 2. Un signal SSE temps réel
// 3. Une notification push native
await notifyNewMessage({
  recipientId: "user-123",
  senderName: "Jean",
  conversationId: "conv-456",
  preview: "Bonjour !",
});
\`\`\`

### Envoi manuel de notifications push

Pour des cas particuliers :

\`\`\`typescript
import { sendPushNotification } from "@/lib/web-push";

await sendPushNotification("user-123", {
  title: "Promotion spéciale",
  message: "20% de réduction aujourd'hui !",
  type: "CUSTOM",
  data: {
    url: "/promotions",
  },
  image: "/promo-banner.jpg",
  requireInteraction: true,
});
\`\`\`

## Compatibilité des navigateurs

| Navigateur | Support | Notes |
|------------|---------|-------|
| Chrome Android | ✅ | Support complet |
| Samsung Internet | ✅ | Support complet |
| Firefox Android | ✅ | Support complet |
| Safari iOS 16.4+ | ✅ | Nécessite "Add to Home Screen" |
| Edge Desktop | ✅ | Support complet |
| Chrome Desktop | ✅ | Support complet |
| Firefox Desktop | ✅ | Support complet |
| Safari Desktop | ✅ macOS Ventura+ | Nécessite permission |

## Installation de la PWA

### Android
1. Ouvrir e-Kephale dans Chrome/Samsung Internet
2. Appuyer sur le menu (⋮)
3. Sélectionner "Installer l'application" ou "Ajouter à l'écran d'accueil"

### iOS
1. Ouvrir e-Kephale dans Safari
2. Appuyer sur le bouton de partage (□↑)
3. Sélectionner "Sur l'écran d'accueil"

⚠️ **iOS** : Les notifications push ne fonctionnent que si l'app est installée via "Sur l'écran d'accueil".

## Débogage

### Vérifier l'état du Service Worker

Console navigateur :
\`\`\`javascript
navigator.serviceWorker.getRegistration().then(reg => {
  console.log("Service Worker:", reg?.active?.state);
});
\`\`\`

### Vérifier l'abonnement push

\`\`\`javascript
navigator.serviceWorker.ready.then(reg => {
  reg.pushManager.getSubscription().then(sub => {
    console.log("Push subscription:", sub);
  });
});
\`\`\`

### Tester une notification

Dans la console serveur (développement) :
\`\`\`typescript
import { sendPushNotification } from "@/lib/web-push";

await sendPushNotification("your-user-id", {
  title: "Test",
  message: "Ceci est un test",
});
\`\`\`

### Logs

Le service worker log dans la console :
- `[SW] Installation` : Service worker installé
- `[SW] Activation` : Service worker activé
- `[SW] Push reçu` : Notification push reçue
- `[SW] Notification cliquée` : Utilisateur a cliqué

### Erreurs courantes

#### "Push subscription failed: No active Service Worker"
- Solution : Recharger la page et attendre l'installation du SW

#### "Permission denied"
- L'utilisateur a refusé la permission
- Solution : Réinitialiser dans les paramètres du navigateur

#### "410 Gone" lors de l'envoi
- L'abonnement n'est plus valide (app désinstallée, cache effacé)
- Solution : Automatiquement supprimé de la base de données

#### Notifications ne s'affichent pas
- Vérifier que le service worker est actif
- Vérifier les permissions dans les paramètres du système
- iOS : Vérifier que l'app est installée sur l'écran d'accueil

## Sécurité et vie privée

### Chiffrement de bout en bout
- Les notifications sont chiffrées avec les clés P-256 du client
- Le serveur push (Google, Apple, etc.) ne peut pas lire le contenu
- Seul le service worker du client peut déchiffrer

### Révocation
- L'utilisateur peut se désabonner à tout moment
- La suppression du compte supprime tous les abonnements (CASCADE)
- Les abonnements invalides sont automatiquement nettoyés

### Respect du RGPD
- Consentement explicite avant l'abonnement
- Désabonnement facile
- Données minimales stockées (endpoint, clés, user agent)
- Pas de tracking des interactions

## Performance

### Quotas navigateur
- Chrome : ~10 000 notifications/jour par origine
- Safari : Pas de limite connue
- Firefox : Pas de limite connue

### Latence
- Notification envoyée : < 100ms
- Réception client : 1-10 secondes (selon le réseau)
- Affichage : Immédiat

### Nettoyage automatique
- Les abonnements expirés (410, 404) sont supprimés automatiquement
- Pas de limite de durée d'abonnement

## Production

### Liste de vérification

- [ ] Générer de nouvelles clés VAPID pour la production
- [ ] Configurer VAPID_SUBJECT avec une vraie adresse email
- [ ] Vérifier que le Service Worker est accessible à `/service-worker.js`
- [ ] Tester sur Android et iOS
- [ ] Configurer un système de monitoring des échecs d'envoi
- [ ] Documenter le processus d'opt-in pour les utilisateurs

### Monitoring

Surveiller dans les logs :
- Taux de réussite des envois push
- Erreurs 410/404 (abonnements expirés)
- Nombre d'abonnements actifs par utilisateur

## Ressources

- [Web Push API (MDN)](https://developer.mozilla.org/en-US/docs/Web/API/Push_API)
- [Service Worker API](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API)
- [web-push library](https://github.com/web-push-libs/web-push)
- [VAPID specification](https://datatracker.ietf.org/doc/html/rfc8292)
