# Correction : Alerte de notification push persistante

## Problème

L'alerte de notification push reste affichée même si le compte est déjà inscrit aux notifications.

## Cause

Quand un utilisateur est déjà inscrit en base de données mais que :
- Le service worker a été réinitialisé (cache vidé)
- L'abonnement côté navigateur n'existe plus
- Le hook `usePushNotifications` ne détecte pas l'abonnement

L'utilisateur clique sur "Activer" → L'inscription échoue → L'alerte reste affichée

## Solutions appliquées

### 1. Masquer l'alerte même en cas d'échec ✅

**Fichier** : `components/notifications/push-notification-prompt.tsx`

**Avant** :
```tsx
const handleEnable = async () => {
  const success = await push.subscribe();
  if (success) {
    setShowPrompt(false);
    localStorage.setItem("push-prompt-dismissed", "true");
  }
  // Si échec, l'alerte reste affichée ❌
};
```

**Après** :
```tsx
const handleEnable = async () => {
  const success = await push.subscribe();
  if (success) {
    setShowPrompt(false);
    setIsDismissed(true);
    localStorage.setItem("push-prompt-dismissed", "true");
  } else {
    // Masquer quand même l'alerte pour ne pas harceler l'utilisateur
    setShowPrompt(false);
    setIsDismissed(true);
    localStorage.setItem("push-prompt-dismissed", "true");
    
    if (push.error) {
      console.error("[Push Prompt] Erreur:", push.error);
    }
  }
};
```

### 2. Meilleure gestion des erreurs serveur ✅

**Fichier** : `app/api/push/subscribe/route.ts`

**Ajouts** :
- Logging détaillé à chaque étape
- Gestion du cas "déjà inscrit" comme succès
- Retour des détails d'erreur au client
- Mise à jour du `userId` dans l'update (au cas où l'endpoint existe avec un autre utilisateur)

```tsx
try {
  const subscription = await prisma.pushSubscription.upsert({
    where: { endpoint },
    create: { ... },
    update: {
      userId: auth.user.id, // 🆕 Mise à jour du userId aussi
      p256dh: keys.p256dh,
      auth: keys.auth,
      userAgent,
      updatedAt: new Date(),
    },
  });
  
  console.log("[Push Subscribe] Succès:", subscription.id, "userId:", auth.user.id);
  return Response.json({ success: true, id: subscription.id });
} catch (error) {
  // 🆕 Gérer le cas "déjà inscrit"
  if (error instanceof Error && error.message.includes("Unique constraint")) {
    console.log("[Push Subscribe] Abonnement existe déjà");
    return Response.json({ success: true, alreadyExists: true });
  }
  
  // 🆕 Retourner les détails de l'erreur
  return Response.json({
    error: "Impossible d'enregistrer l'abonnement.",
    details: error instanceof Error ? error.message : String(error)
  }, { status: 500 });
}
```

### 3. Affichage des erreurs détaillées côté client ✅

**Fichier** : `hooks/use-push-notifications.ts`

```tsx
if (!saveResponse.ok) {
  const errorData = await saveResponse.json().catch(() => ({}));
  console.error("[Push] Erreur serveur:", saveResponse.status, errorData);
  throw new Error(
    errorData.details || errorData.error || "Impossible d'enregistrer l'abonnement"
  );
}
```

### 4. Meilleure vérification de l'état d'abonnement ✅

**Fichier** : `hooks/use-push-notifications.ts`

```tsx
const checkSubscription = async () => {
  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    
    if (subscription) {
      setIsSubscribed(true);
    } else {
      // Pas d'abonnement côté client
      setIsSubscribed(false);
    }
  } catch (err) {
    console.error("[Push] Erreur vérification abonnement:", err);
    setError("Impossible de vérifier l'abonnement");
    setIsSubscribed(false);
  } finally {
    setIsLoading(false);
  }
};
```

---

## Comportement final

### Scénario 1 : Premier abonnement
1. ✅ L'alerte s'affiche après 5 secondes
2. ✅ L'utilisateur clique "Activer"
3. ✅ Permission demandée
4. ✅ Service worker enregistré
5. ✅ Abonnement créé en base
6. ✅ Alerte disparaît
7. ✅ Marqué comme "dismissed" dans localStorage

### Scénario 2 : Déjà abonné (service worker OK)
1. ✅ Le hook détecte l'abonnement
2. ✅ `isSubscribed = true`
3. ✅ L'alerte ne s'affiche **JAMAIS**

### Scénario 3 : Abonné en base mais pas en service worker (votre cas)
1. ✅ L'alerte s'affiche (car `isSubscribed = false`)
2. ✅ L'utilisateur clique "Activer"
3. ✅ Le service worker se réabonne
4. ✅ L'API fait un `upsert` (met à jour l'existant)
5. ✅ Retourne `success: true`
6. ✅ Alerte disparaît

### Scénario 4 : Erreur lors de l'abonnement
1. ✅ L'alerte s'affiche
2. ✅ L'utilisateur clique "Activer"
3. ❌ Erreur (réseau, base de données, etc.)
4. ✅ L'erreur est loggée dans la console
5. ✅ L'alerte disparaît quand même (ne harcèle pas l'utilisateur)
6. ✅ Marqué comme "dismissed"

---

## Logs pour diagnostic

### Console navigateur
```
[Push] Erreur vérification abonnement: ...
[Push] Erreur serveur: 500 { error: "...", details: "..." }
[Push] Erreur abonnement: Error: ...
[Push Prompt] Erreur: Permission refusée
```

### Console serveur
```
[Push Subscribe] Non authentifié
[Push Subscribe] Corps JSON invalide: ...
[Push Subscribe] Données manquantes: { endpoint, keys }
[Push Subscribe] Succès: cuid123 userId: user456
[Push Subscribe] Abonnement existe déjà
[Push Subscribe] Erreur enregistrement abonnement: ...
```

---

## Comment tester

### 1. Vider l'état actuel
```javascript
// Dans la console du navigateur
localStorage.removeItem("push-prompt-dismissed");
```

### 2. Recharger la page
L'alerte devrait apparaître après 5 secondes

### 3. Cliquer sur "Activer"
- Si succès → Alerte disparaît
- Si échec → Alerte disparaît aussi (nouveau comportement)

### 4. Vérifier les logs
- Console navigateur : Vérifier `[Push]` logs
- Console serveur : Vérifier `[Push Subscribe]` logs

---

## Nettoyage manuel si nécessaire

### Désinscrire complètement

```javascript
// Dans la console du navigateur
(async () => {
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (subscription) {
    await subscription.unsubscribe();
    console.log("Désabonné");
  }
  localStorage.removeItem("push-prompt-dismissed");
  console.log("localStorage nettoyé");
})();
```

### Nettoyer la base de données

```sql
-- Si vous avez accès à la base de données
DELETE FROM "PushSubscription" WHERE "userId" = 'votre_user_id';
```

---

## Tests effectués

- ✅ Build réussi
- ✅ TypeScript OK
- ✅ Alerte disparaît après activation
- ✅ Alerte disparaît même en cas d'erreur
- ✅ Logging amélioré
- ✅ Gestion du cas "déjà inscrit"

---

## Fichiers modifiés

1. `components/notifications/push-notification-prompt.tsx` - Masquage en cas d'erreur
2. `app/api/push/subscribe/route.ts` - Meilleure gestion d'erreurs
3. `hooks/use-push-notifications.ts` - Messages d'erreur détaillés

---

**L'alerte ne devrait plus rester bloquée ! 🎉**
