# Notifications Push - Guide de configuration

Ce document explique comment fonctionnent les notifications push dans e-Kephale et comment les configurer.

## Vue d'ensemble

Les notifications push permettent d'envoyer des alertes aux utilisateurs même quand l'application est fermée. Elles utilisent :

1. **Web Push API** - API standard du navigateur
2. **Service Worker** - Script exécuté en arrière-plan
3. **VAPID** - Authentification serveur pour les push

## Architecture

```
[Serveur]
    ↓
  VAPID Keys
    ↓
[web-push library]
    ↓
[Push Service] (Google FCM, Apple APNs, etc.)
    ↓
[Service Worker] (dans le navigateur)
    ↓
[Notification native]
```

## Configuration

### 1. Générer les clés VAPID

```bash
node scripts/generate-vapid-keys.js
```

Cela génère :
- `VAPID_PUBLIC_KEY` - Clé publique (envoyée au navigateur)
- `VAPID_PRIVATE_KEY` - Clé privée (garde secrète sur le serveur)

### 2. Configurer les variables d'environnement

Dans votre `.env` :

```bash
VAPID_PUBLIC_KEY=BNxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
VAPID_PRIVATE_KEY=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
VAPID_SUBJECT=mailto:votre-email@example.com
```

> ⚠️ **Ne commitez JAMAIS ces clés dans Git !**

### 3. Vérifier l'initialisation

Le service est initialisé automatiquement dans `app/layout.tsx` via `initializeServices()`.

Vérifiez les logs au démarrage :
```
[WebPush] Configuré avec succès
[Init] Services initialized
```

## Utilisation

### Côté client - Abonnement

Le composant `<PushNotificationPrompt />` gère automatiquement :

1. Vérification du support navigateur
2. Demande de permission utilisateur
3. Enregistrement du Service Worker
4. Abonnement aux notifications
5. Sauvegarde de l'abonnement en base de données

```tsx
// Dans app-shell.tsx
<PushNotificationPrompt />
```

Le prompt apparaît automatiquement 5 secondes après le chargement si :
- Le navigateur supporte les notifications
- L'utilisateur n'est pas déjà abonné
- L'utilisateur n'a pas déjà refusé le prompt

### Côté serveur - Envoi

```typescript
import { sendPushNotification } from '@/lib/web-push';

// Envoyer à un utilisateur
await sendPushNotification(userId, {
  title: 'Nouvelle commande',
  message: 'Votre commande #1234 a été confirmée',
  type: 'NEW_ORDER',
  data: { orderId: '1234' },
  icon: '/icons/order.png',
});

// Envoyer à plusieurs utilisateurs
await sendPushNotificationToUsers([userId1, userId2], {
  title: 'Promotion',
  message: 'Profitez de -20% sur tout le site !',
  type: 'PROMOTION',
});
```

### Types de notifications

Le service worker gère différents types avec navigation automatique :

| Type | Navigation |
|------|-----------|
| `NEW_MESSAGE` | `/messages?conversation={id}` |
| `NEW_ORDER` | `/commandes?order={id}` |
| `ORDER_STATUS` | `/commandes?order={id}` |
| `DELIVERY_ASSIGNED` | `/commandes?order={id}` |
| `DELIVERY_ARRIVED` | `/commandes?order={id}` |
| `NEW_FOLLOWER` | `/profil?user={id}` |
| `REEL_LIKE` | `/?reel={id}` |
| `REEL_COMMENT` | `/?reel={id}` |

## Exemple d'intégration

### Nouvelle commande

```typescript
// Dans votre route API de création de commande
import { sendPushNotification } from '@/lib/web-push';

// Après la création de la commande
await sendPushNotification(order.vendorId, {
  title: 'Nouvelle commande',
  message: `${order.customerName} a passé une commande de ${order.total}€`,
  type: 'NEW_ORDER',
  data: {
    type: 'NEW_ORDER',
    orderId: order.id,
  },
  requireInteraction: true, // Force l'utilisateur à interagir
});
```

### Nouveau message

```typescript
// Dans votre route API de messages
await sendPushNotification(recipientId, {
  title: senderName,
  message: messageText,
  type: 'NEW_MESSAGE',
  data: {
    type: 'NEW_MESSAGE',
    conversationId: conversation.id,
    senderId: sender.id,
  },
  icon: senderAvatar,
});
```

### Mise à jour de statut

```typescript
// Mise à jour du statut de livraison
await sendPushNotification(order.customerId, {
  title: 'Livraison en cours',
  message: 'Votre livreur est en route !',
  type: 'DELIVERY_ASSIGNED',
  data: {
    type: 'DELIVERY_ASSIGNED',
    orderId: order.id,
    deliveryId: delivery.id,
  },
  image: deliveryTrackingMapUrl,
});
```

## Service Worker

Le fichier `/public/service-worker.js` gère :

1. **Réception des push** - Affichage des notifications natives
2. **Clics sur notifications** - Navigation vers la bonne page
3. **Cache hors ligne** - Amélioration des performances
4. **Mise à jour automatique** - Gestion des versions

### Debug du Service Worker

Dans Chrome DevTools :
1. Ouvrir DevTools (F12)
2. Aller dans **Application** → **Service Workers**
3. Vérifier que le SW est **activated and running**
4. Cliquer sur "Update" pour forcer une mise à jour

### Test manuel des notifications

Dans la console du Service Worker :

```javascript
// Simuler une notification push
self.registration.showNotification('Test', {
  body: 'Ceci est un test',
  icon: '/icons/icon-192x192.png',
  tag: 'test',
});
```

## Compatibilité navigateurs

| Navigateur | Desktop | Mobile | Notes |
|-----------|---------|--------|-------|
| Chrome | ✅ | ✅ | Support complet |
| Firefox | ✅ | ✅ | Support complet |
| Safari | ✅ | ⚠️ | iOS 16.4+ uniquement, nécessite PWA installée |
| Edge | ✅ | ✅ | Support complet |
| Opera | ✅ | ✅ | Support complet |

### Limitations iOS

Sur iOS/Safari :
1. L'app doit être ajoutée à l'écran d'accueil (PWA)
2. iOS 16.4 minimum requis
3. Les notifications ne fonctionnent que quand l'app est installée

## Sécurité

### Clés VAPID

- **Ne commitez jamais** `VAPID_PRIVATE_KEY` dans Git
- Utilisez des variables d'environnement
- Régénérez les clés en cas de compromission

### Abonnements

Les abonnements contiennent :
- `endpoint` - URL unique par navigateur
- `p256dh` - Clé publique de chiffrement
- `auth` - Secret d'authentification

Ces données sont stockées dans `PushSubscription` en base de données et liées à l'utilisateur.

### Désabonnement automatique

Le service supprime automatiquement les abonnements invalides :
- HTTP 410 (Gone) - Abonnement expiré
- HTTP 404 (Not Found) - Endpoint invalide

## Dépannage

### "Les notifications ne sont pas supportées"

- Vérifiez que vous êtes en HTTPS (requis sauf localhost)
- Vérifiez que le navigateur supporte Push API
- Sur iOS, l'app doit être installée comme PWA

### "Clés VAPID non configurées"

- Vérifiez que les variables d'environnement sont définies
- Vérifiez qu'il n'y a pas d'espaces dans les clés
- Redémarrez le serveur après modification

### Les notifications n'arrivent pas

1. Vérifiez dans DevTools → Application → Service Workers
2. Vérifiez les logs serveur pour les erreurs d'envoi
3. Testez avec un navigateur différent
4. Vérifiez que l'abonnement est en base de données :
   ```sql
   SELECT * FROM "PushSubscription" WHERE "userId" = 'xxx';
   ```

### L'alerte ne disparaît pas après activation

- Videz le localStorage : `localStorage.clear()`
- Désabonnez et réabonnez
- Vérifiez la console pour les erreurs
- Vérifiez que `/api/push/subscribe` retourne 200

### Service Worker ne se met pas à jour

- Fermez tous les onglets de l'app
- Rouvrez l'app
- Ou forcez l'update dans DevTools → Service Workers → Update

## Monitoring

### Logs serveur

```typescript
// Les logs importants à surveiller
[WebPush] Configuré avec succès
[WebPush] Échec d'envoi à https://...
[Push] Erreur abonnement: ...
```

### Métriques

Suivez ces métriques en production :
- Nombre d'abonnements actifs
- Taux de succès d'envoi
- Taux de clics sur notifications
- Taux de désabonnement

### Exemple de monitoring

```typescript
// Dans votre code de notification
const result = await sendPushNotification(userId, payload);
console.log(`Push notification: ${result.sent} sent, ${result.failed} failed`);

// Stocker dans une base de données de métriques
await metrics.record('push.sent', result.sent);
await metrics.record('push.failed', result.failed);
```

## Ressources

- [Web Push API - MDN](https://developer.mozilla.org/en-US/docs/Web/API/Push_API)
- [Service Worker API - MDN](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API)
- [web-push library](https://github.com/web-push-libs/web-push)
- [VAPID Specification](https://datatracker.ietf.org/doc/html/rfc8292)
