# Guide de déploiement sur Render

Ce guide explique comment déployer e-Kephale sur Render avec Redis et les notifications push.

## Prérequis

1. Un compte Render (https://render.com)
2. Un dépôt Git avec votre code
3. Les clés VAPID générées (voir ci-dessous)

## 1. Génération des clés VAPID

Les clés VAPID sont nécessaires pour les notifications push Web. Générez-les en local :

```bash
node scripts/generate-vapid-keys.js
```

Conservez les clés générées, vous en aurez besoin pour la configuration sur Render.

## 2. Création du service Redis sur Render

1. Connectez-vous à Render
2. Cliquez sur "New +" → "Redis"
3. Configurez :
   - **Name**: `e-kephale-redis` (ou votre choix)
   - **Region**: Choisissez la même région que votre app
   - **Plan**: Free ou Starter (selon vos besoins)
4. Cliquez sur "Create Redis"
5. Une fois créé, notez l'**Internal Redis URL** (format: `redis://red-xxxx:6379`)

## 3. Configuration de l'application sur Render

### Créer le Web Service

1. Cliquez sur "New +" → "Web Service"
2. Connectez votre dépôt Git
3. Configurez :
   - **Name**: `e-kephale`
   - **Region**: Même région que Redis
   - **Branch**: `main` (ou votre branche principale)
   - **Runtime**: `Node`
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm start`
   - **Plan**: Starter ou supérieur

### Variables d'environnement

Ajoutez ces variables dans l'onglet "Environment" :

#### Base de données PostgreSQL
```bash
DATABASE_URL=postgresql://user:password@host:5432/database
```
> Si vous n'avez pas encore de base de données, créez un service PostgreSQL sur Render d'abord.

#### Redis (notifications et cache)
```bash
# Option 1 : URL interne Render (recommandé)
REDIS_URL=redis://red-dcrgngom7kps739825h0:6379
REDIS_TLS=false

# Option 2 : URL externe avec TLS
REDIS_URL=rediss://red-dcrgngom7kps739825h0:6379
REDIS_PASSWORD=votre_mot_de_passe_redis
REDIS_TLS=true
```

#### Application
```bash
NODE_ENV=production
APP_NAME=e-Kephale
APP_URL=https://votre-app.onrender.com
APP_DOMAIN=votre-app.onrender.com
```

#### Next.js Public
```bash
NEXT_PUBLIC_APP_NAME=e-Kephale
NEXT_PUBLIC_APP_URL=https://votre-app.onrender.com
NEXT_PUBLIC_S3_ENDPOINT=https://votre-s3.onrender.com
```

#### Notifications Push (VAPID)
```bash
VAPID_PUBLIC_KEY=BNxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
VAPID_PRIVATE_KEY=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
VAPID_SUBJECT=mailto:votre-email@example.com
```
> Utilisez les clés générées à l'étape 1

#### S3 / MinIO (stockage de fichiers)
```bash
S3_ENDPOINT=https://votre-s3-endpoint.com
S3_REGION=us-east-1
S3_BUCKET=e-kephale
S3_ACCESS_KEY_ID=votre_access_key
S3_SECRET_ACCESS_KEY=votre_secret_key
S3_FORCE_PATH_STYLE=true
```

#### Sessions
```bash
SESSION_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```
> Générez avec : `openssl rand -base64 32`

#### OSRM (routage)
```bash
OSRM_BASE_URL=https://router.project-osrm.org
OSRM_TIMEOUT_MS=5000
```

## 4. Déploiement

1. Cliquez sur "Create Web Service"
2. Render va automatiquement :
   - Cloner votre dépôt
   - Installer les dépendances
   - Lancer le build
   - Démarrer l'application

## 5. Configuration DNS (optionnel)

Si vous utilisez un domaine personnalisé :

1. Dans Render, allez dans Settings → Custom Domains
2. Ajoutez votre domaine
3. Configurez les enregistrements DNS comme indiqué
4. Mettez à jour `APP_URL` et `NEXT_PUBLIC_APP_URL` avec votre domaine

## 6. Test des notifications push

### Vérifier que VAPID est configuré

1. Ouvrez votre app déployée
2. Ouvrez la console développeur (F12)
3. Allez dans l'onglet Network
4. Naviguez sur l'app, vous devriez voir une requête à `/api/push/vapid-public-key`
5. Vérifiez qu'elle retourne `{publicKey: "BN..."}`

### Tester l'abonnement

1. Attendez 5 secondes après le chargement de l'app
2. Une alerte devrait apparaître en bas : "Activer les notifications"
3. Cliquez sur "Activer"
4. Autorisez les notifications dans votre navigateur
5. L'alerte devrait disparaître

### Envoyer une notification test

Vous pouvez envoyer une notification test depuis votre code serveur :

```typescript
import { sendPushNotification } from '@/lib/web-push';

await sendPushNotification(userId, {
  title: 'Test',
  message: 'Ceci est un test de notification push !',
  type: 'TEST',
});
```

## 7. Vérification de Redis

### Via l'interface Render

1. Allez dans votre service Redis
2. Cliquez sur "Shell" ou "Metrics"
3. Vérifiez que Redis est actif

### Via votre app

Accédez à `/api/health` (si vous avez cette route) pour vérifier la connexion Redis.

## Dépannage

### Redis : "Connection timeout"

- Vérifiez que vous utilisez l'URL **interne** Redis (commence par `redis://red-`)
- Vérifiez que Redis et votre app sont dans la **même région**
- Pour les URL internes Render, utilisez `REDIS_TLS=false`

### Redis : "Authentication failed"

- Si vous utilisez une URL externe, ajoutez `REDIS_PASSWORD`
- Vérifiez que le mot de passe est correct

### Notifications push : "Clés VAPID non configurées"

- Vérifiez que `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` et `VAPID_SUBJECT` sont définis
- Vérifiez qu'il n'y a pas d'espaces ou de retours à la ligne dans les clés
- Regénérez les clés si nécessaire

### Notifications push : "Permission refusée"

- L'utilisateur doit autoriser les notifications dans son navigateur
- Sur iOS, les notifications PWA nécessitent que l'app soit "ajoutée à l'écran d'accueil"
- Certains navigateurs bloquent les notifications sur HTTP (utilisez HTTPS)

### L'alerte de notification ne disparaît pas

- Vérifiez la console développeur pour voir les erreurs
- Vérifiez que `/api/push/subscribe` retourne un succès (200)
- Videz le cache du navigateur et localStorage
- Vérifiez que le service worker est bien enregistré (DevTools → Application → Service Workers)

## Support

Pour plus d'aide :
- Documentation Render : https://render.com/docs
- Web Push API : https://developer.mozilla.org/en-US/docs/Web/API/Push_API
- Service Workers : https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API
