# Résolution de l'erreur "Module factory is not available"

## 🔴 Erreur rencontrée

```
Module [project]/node_modules/lucide-react/dist/esm/icons/settings.mjs 
was instantiated because it was required from module 
[project]/components/profile/profile-page.tsx, 
but the module factory is not available.
```

## 🔍 Cause

Cette erreur est causée par un **cache Turbopack/Next.js corrompu** ou obsolète. Cela se produit généralement lorsque :

1. Des dépendances sont mises à jour
2. Des imports sont modifiés
3. Le serveur de développement crashe pendant la compilation
4. Des fichiers sont modifiés pendant que Turbopack compile
5. Il y a un conflit entre le cache navigateur et le cache serveur

### Pourquoi cette erreur apparaît

Next.js 16 utilise **Turbopack** par défaut en développement. Turbopack maintient un cache de modules pour accélérer le rechargement à chaud (HMR). Parfois, ce cache peut devenir désynchronisé avec l'état réel des fichiers, causant des erreurs "module factory not available".

## ✅ Solution appliquée

### 1. Arrêter le serveur de développement

```bash
pkill -f "next dev"
```

ou `Ctrl+C` dans le terminal où le serveur tourne.

### 2. Supprimer le cache Next.js

```bash
rm -rf .next
```

Ce dossier contient :
- Le cache de compilation Turbopack
- Les modules bundlés
- Les routes générées
- Les métadonnées de build

### 3. Redémarrer le serveur

```bash
npm run dev
```

Next.js va :
- Reconstruire complètement le cache
- Recompiler tous les modules
- Relancer Turbopack proprement

## 🔧 Solutions alternatives

### Si le problème persiste après avoir vidé `.next`

#### 1. Vider le cache du navigateur

**Chrome/Edge** :
1. Ouvrir DevTools (F12)
2. Cliquer droit sur le bouton Actualiser
3. Sélectionner "Vider le cache et actualiser de force"

**Safari** :
1. Développement → Vider les caches
2. Ou Cmd+Option+E

**Firefox** :
1. Ctrl+Shift+Delete
2. Cocher "Cache" et vider

#### 2. Désinscrire le Service Worker

Dans la console navigateur :
```javascript
navigator.serviceWorker.getRegistrations().then(registrations => {
  registrations.forEach(registration => registration.unregister());
});
```

Puis recharger la page.

#### 3. Vider les caches npm

```bash
npm cache clean --force
```

#### 4. Supprimer et réinstaller les dépendances

```bash
rm -rf node_modules package-lock.json
npm install
```

#### 5. Vider tous les caches système (macOS)

```bash
rm -rf .next
rm -rf node_modules/.cache
rm -rf ~/Library/Caches/Turbopack
```

## 🛠️ Commande unique de dépannage

```bash
# Script complet pour réinitialiser l'environnement
pkill -f "next dev" 2>/dev/null
rm -rf .next
rm -rf node_modules/.cache
npm run dev
```

## 📋 Prévention

### Bonnes pratiques pour éviter cette erreur

1. **Arrêter proprement le serveur** : Utiliser `Ctrl+C` au lieu de fermer brutalement le terminal

2. **Ne pas modifier package.json pendant que le serveur tourne** : Arrêter le serveur, faire les changements, réinstaller, puis redémarrer

3. **Vider `.next` après changement de version Next.js** :
   ```bash
   npm install next@latest
   rm -rf .next
   npm run dev
   ```

4. **Utiliser `.gitignore` correctement** :
   ```gitignore
   .next/
   node_modules/
   .turbo/
   ```

5. **Redémarrer le serveur après des conflits git** : Si vous mergez ou pullez des changements qui affectent les dépendances

## 🔬 Diagnostic de l'erreur spécifique

Dans notre cas :

```typescript
// components/profile/profile-page.tsx ligne 11
import {
  ArrowRight,
  CalendarDays,
  Camera,
  Film,
  Heart,
  Loader2,
  MapPin,
  MessageCircle,
  Play,
  Plus,
  RefreshCw,
  ShoppingBag,
  Store,
  Trash2,
  UserPlus,
} from "lucide-react";
```

**Le problème** : L'erreur mentionne `Settings` mais cette icône n'est **pas importée** dans le fichier. Cela indique que :

1. Le cache contenait une version obsolète du fichier où `Settings` était importé
2. Turbopack essayait de charger un module qui n'existe plus dans le code actuel
3. La désynchronisation entre le cache et les fichiers réels causait l'erreur

**La solution** : Vider `.next` force Next.js à analyser le fichier actuel (sans `Settings`) et à reconstruire le graphe de dépendances correct.

## ⚡ Vérification post-résolution

Après avoir redémarré le serveur :

```bash
# Vérifier que le serveur tourne
curl http://localhost:3000

# Vérifier les logs pour erreurs
# (dans le terminal où npm run dev tourne)
```

Si aucune erreur n'apparaît dans la console et que la page charge, le problème est résolu.

## 🚨 Si l'erreur revient fréquemment

### Causes possibles

1. **Version instable de Next.js** : Vérifier si une version stable est disponible
   ```bash
   npm info next versions --json | grep -v "canary\|rc\|beta"
   ```

2. **Conflit de dépendances** : Vérifier les peer dependencies
   ```bash
   npm list lucide-react
   ```

3. **Extension VSCode** : Désactiver temporairement les extensions Next.js/React pendant le dev

4. **Filesystem lent** : Sur certains systèmes (Docker, WSL), le filesystem watch peut être lent. Essayer :
   ```bash
   WATCHPACK_POLLING=true npm run dev
   ```

5. **Mémoire insuffisante** : Turbopack peut manquer de mémoire
   ```bash
   NODE_OPTIONS="--max-old-space-size=4096" npm run dev
   ```

## 📚 Ressources

- [Next.js Turbopack Documentation](https://nextjs.org/docs/architecture/turbopack)
- [Next.js Cache Management](https://nextjs.org/docs/app/building-your-application/caching)
- [Lucide React Icons](https://lucide.dev/guide/packages/lucide-react)

---

**Status** : ✅ RÉSOLU
**Solution** : Cache vidé, serveur redémarré
**Date** : $(date)
