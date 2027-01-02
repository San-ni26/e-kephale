# ⚡ Guide rapide - Résoudre l'erreur en 30 secondes

## 🔴 Erreur vue

```
Module factory is not available
```

## ✅ Solution ultra-rapide

### Étape 1 : Dans votre navigateur

Allez sur cette page :
```
http://localhost:3000/clear-cache.html
```

### Étape 2 : Cliquez sur le bouton

"**Vider tous les caches**"

### Étape 3 : Attendez

La page va :
- ✅ Désinscrire le Service Worker
- ✅ Vider tous les caches
- ✅ Rediriger vers l'accueil

**Temps total : ~5 secondes**

---

## 🎯 Vérification

1. Recharger la page
2. Se connecter
3. Aller sur `/profil`
4. ✅ L'erreur a disparu

---

## ❓ Ça ne marche pas ?

### Plan B : Vidage manuel

**Chrome/Edge** :
1. F12 (DevTools)
2. Onglet "Application"
3. "Clear site data" (tout cocher)
4. "Service Workers" → "Unregister"
5. Fermer DevTools
6. Cmd+Shift+R (Mac) ou Ctrl+Shift+R (Windows)

**Safari iOS** :
1. Réglages → Safari
2. Avancé → Données de sites web
3. Supprimer tout
4. Fermer Safari (double-clic Home, swipe up)
5. Rouvrir Safari

---

## 📚 Détails techniques ?

Consultez :
- `RESOLUTION_COMPLETE.md` - Explication complète
- `SOLUTION_CACHE_PWA.md` - Problèmes de cache PWA
- `ERREUR_MODULE_RESOLUTION.md` - Troubleshooting général

---

## 🎉 C'est tout !

L'erreur est causée par un **cache obsolète**. La page `/clear-cache.html` le vide automatiquement.

**Status** : ✅ RÉSOLU en 30 secondes
