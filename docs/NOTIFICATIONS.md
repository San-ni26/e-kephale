# Système de Notifications Push

Ce document décrit le système de notifications push implémenté pour e-Kephale.

## Vue d'ensemble

Le système de notifications push permet aux utilisateurs de recevoir des alertes en temps réel pour :
- 📨 **Nouveaux messages** : Quand quelqu'un envoie un message
- 📦 **Nouvelles commandes** : Quand un client passe une commande (pour les commerçants)
- 🔄 **Changements de statut de commande** : Quand une commande change d'état
- 🚚 **Assignation de livraison** : Quand une livraison est assignée (pour les livreurs)
- 📍 **Arrivée du livreur** : Quand le livreur arrive à destination
- 👤 **Nouveaux abonnés** : Quand quelqu'un s'abonne à votre profil
- ❤️ **Likes sur reels** : Quand quelqu'un aime votre reel
- 💬 **Commentaires sur reels** : Quand quelqu'un commente votre reel

## Architecture

### Base de données

Une nouvelle table `notifications` a été ajoutée au schéma Prisma avec les champs suivants :
- `id` : Identifiant unique
- `userId` : Utilisateur destinataire
- `type` : Type de notification (enum `NotificationType`)
- `title` : Titre de la notification
- `message` : Message descriptif
- `data` : Métadonnées JSON (IDs de ressources liées)
- `isRead` : Statut de lecture
- `readAt` : Date/heure de lecture
- `createdAt` : Date/heure de création

### Backend

#### `lib/notifications.ts`
Contient toutes les fonctions de création et gestion des notifications :
- `createNotification()` : Crée une notification et publie un signal temps réel
- `notifyNewMessage()` : Notification pour nouveau message
- `notifyNewOrder()` : Notification pour nouvelle commande
- `notifyOrderStatus()` : Notification pour changement de statut
- `notifyDeliveryAssigned()` : Notification pour assignation de livraison
- `notifyDeliveryArrived()` : Notification pour arrivée du livreur
- `notifyNewFollower()` : Notification pour nouvel abonné
- `notifyReelLike()` : Notification pour like
- `notifyReelComment()` : Notification pour commentaire
- `markNotificationAsRead()` : Marquer une notification comme lue
- `markAllNotificationsAsRead()` : Marquer toutes les notifications comme lues
- `getUnreadNotificationCount()` : Obtenir le nombre de notifications non lues

#### Endpoints API

**GET /api/notifications**
- Récupère la liste des notifications de l'utilisateur connecté
- Paramètres : `limit` (nombre de notifications), `cursor` (pagination)
- Retourne : `{ notifications, unreadCount, nextCursor }`

**POST /api/notifications**
- Action : `mark_all_read` pour marquer toutes les notifications comme lues
- Retourne : `{ success: true }`

**POST /api/notifications/[id]/read**
- Marque une notification spécifique comme lue
- Retourne : `{ success: true }`

#### Intégration avec les événements

Les notifications sont automatiquement créées lors de :
- **Messages** (`app/api/conversations/[id]/messages/route.ts`) : Envoi d'un nouveau message
- **Commandes** (`app/api/orders/route.ts`) : Création d'une nouvelle commande
- **Statuts de commande** (`app/api/orders/[id]/status/route.ts`) : Changement de statut

### Frontend

#### `components/notifications/notification-bell.tsx`
Composant de cloche de notification avec badge de compteur.
- Affiche le nombre de notifications non lues
- S'intègre avec le flux temps réel SSE
- Affiche un toast quand une nouvelle notification arrive

#### `components/notifications/notification-list.tsx`
Liste déroulante des notifications.
- Affiche les 20 dernières notifications
- Navigation automatique vers la ressource concernée au clic
- Marquage automatique comme lu au clic
- Bouton pour tout marquer comme lu

#### `hooks/use-realtime.ts`
Hook amélioré avec `useRealtimeEvent()` qui retourne les événements temps réel.
- Utilisé par le composant de notification pour réagir aux nouveaux événements
- Compatible avec le système SSE existant

### Interface utilisateur

La cloche de notification apparaît dans l'en-tête de l'application pour toutes les pages non-immersives (toutes sauf l'accueil et la carte).

Badge de compteur :
- Affiche le nombre de notifications non lues (jusqu'à 99+)
- Couleur rouge vif pour attirer l'attention
- Disparaît quand toutes les notifications sont lues

Liste des notifications :
- Icône spécifique par type de notification
- Indicateur visuel pour les notifications non lues (point bleu)
- Horodatage relatif ("Il y a 5 min", "Il y a 2 h")
- Aperçu du message tronqué si trop long
- Fond légèrement teinté pour les non lues

## Utilisation

### Créer une notification personnalisée

\`\`\`typescript
import { createNotification } from "@/lib/notifications";

await createNotification({
  userId: "user-id",
  type: "NEW_MESSAGE", // ou autre type
  title: "Titre de la notification",
  message: "Description détaillée",
  data: {
    // Métadonnées optionnelles
    conversationId: "conv-123",
  },
});
\`\`\`

### Utiliser les fonctions spécialisées

\`\`\`typescript
import { notifyNewMessage } from "@/lib/notifications";

await notifyNewMessage({
  recipientId: "user-id",
  senderName: "Jean Dupont",
  conversationId: "conv-123",
  preview: "Bonjour, comment allez-vous ?",
});
\`\`\`

### Afficher le composant de notification

\`\`\`tsx
import { NotificationBell } from "@/components/notifications/notification-bell";

function Header() {
  return (
    <header>
      <NotificationBell />
    </header>
  );
}
\`\`\`

## Tests

Les tests d'intégration se trouvent dans `tests/notifications-integration.test.ts`.

Pour exécuter les tests :
\`\`\`bash
npm test tests/notifications-integration.test.ts
\`\`\`

## Migration

La migration de base de données a été créée dans `prisma/migrations/add_notifications/`.

Pour appliquer la migration :
\`\`\`bash
npm run db:migrate
\`\`\`

Pour générer le client Prisma :
\`\`\`bash
npm run db:generate
\`\`\`

## Système temps réel

Les notifications s'intègrent avec le système SSE (Server-Sent Events) existant :
- Quand une notification est créée, un signal "notification" est publié sur le canal utilisateur
- Le frontend reçoit ce signal et recharge le compteur de notifications
- Un toast s'affiche pour informer l'utilisateur

Canal : `rt:user:<userId>`
Signal : `notification`

## Performance

### Indexation
La table `notifications` est indexée sur :
- `(userId, createdAt DESC)` : Pour récupérer rapidement les notifications d'un utilisateur
- `(userId, isRead)` : Pour compter les notifications non lues

### Pagination
L'endpoint GET utilise un curseur basé sur `createdAt` pour paginer efficacement.

### Temps réel
Le système utilise Redis (via le système SSE existant) pour la distribution en temps réel des signaux de notification, évitant le polling.

## Extensibilité

Pour ajouter un nouveau type de notification :

1. Ajouter le type dans le schéma Prisma (`enum NotificationType`)
2. Créer une fonction spécialisée dans `lib/notifications.ts`
3. Ajouter l'icône dans `components/notifications/notification-list.tsx` (`NOTIFICATION_ICONS`)
4. Ajouter la logique de navigation dans `handleNotificationClick()`
5. Intégrer l'appel à la fonction dans l'endpoint API approprié
6. Créer et appliquer la migration

## Bonnes pratiques

- ✅ Toujours utiliser les fonctions spécialisées plutôt que `createNotification()` directement
- ✅ Inclure les métadonnées nécessaires dans le champ `data` pour la navigation
- ✅ Utiliser des messages clairs et concis
- ✅ Gérer les erreurs de notification sans bloquer l'opération principale
- ✅ Ne pas envoyer de notifications à l'utilisateur pour ses propres actions
- ⚠️ Éviter d'envoyer trop de notifications pour ne pas spammer l'utilisateur
- ⚠️ Respecter les préférences de notification de l'utilisateur (à implémenter ultérieurement)

## Améliorations futures

- [ ] Préférences de notification par type
- [ ] Notifications par email pour les utilisateurs inactifs
- [ ] Notifications push natives (PWA)
- [ ] Groupement de notifications similaires
- [ ] Suppression de notifications
- [ ] Archivage automatique des anciennes notifications
- [ ] Badge sur l'icône de l'application (PWA)
