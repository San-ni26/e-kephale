# ✅ Correction : Navigation en mode PWA installée

## Problème

Quand l'application est installée en tant que PWA (Progressive Web App), la navigation n'est pas collée en bas de l'écran sur mobile.

## Cause

La navigation utilise `lg:static` pour passer en mode statique sur desktop. Mais en mode PWA standalone sur certains appareils, le navigateur peut considérer l'écran comme "large" même sur mobile, ce qui active le `lg:static` et désactive le `fixed`.

## Solution appliquée

### Règle CSS spécifique pour mode standalone ✅

**Fichier** : `app/globals.css`

Ajout d'une règle CSS qui force la navigation à rester fixe en mode PWA sur mobile :

```css
/* Mode PWA standalone - Ajustements spécifiques */
@media (display-mode: standalone) {
  /* Assurer que la navigation reste fixe en mode PWA sur mobile */
  nav[aria-label="Navigation principale"] {
    position: fixed !important;
    bottom: 0 !important;
  }
  
  /* Desktop uniquement - permettre static */
  @media (min-width: 1024px) {
    nav[aria-label="Navigation principale"] {
      position: static !important;
    }
  }
}
```

### Comportement final

| Contexte | Navigation | Padding main |
|----------|-----------|--------------|
| Mobile (navigateur) | `fixed bottom-0` | `pb-[calc(3.5rem+env(safe-area-inset-bottom))]` |
| Mobile (PWA installée) | `fixed bottom-0 !important` | `pb-[calc(3.5rem+env(safe-area-inset-bottom))]` |
| Desktop (navigateur) | `static` (dans le flux) | `pb-0` |
| Desktop (PWA installée) | `static` (dans le flux) | `pb-0` |

---

## Vérification du manifest

Le fichier `app/manifest.ts` est correctement configuré :

### Configuration actuelle ✅

```typescript
{
  name: "e-Kephale",
  short_name: "e-Kephale",
  display: "standalone",           // ✅ Mode standalone
  orientation: "portrait",         // ✅ Portrait sur mobile
  background_color: "#ffffff",
  theme_color: "transparent",
  start_url: "/",
  scope: "/",
  // ... icons, shortcuts, etc.
}
```

### Viewport configuré ✅

Dans `app/layout.tsx` :

```typescript
export const viewport: Viewport = {
  themeColor: "transparent",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",           // ✅ Couvre tout l'écran (safe areas)
  interactiveWidget: "resizes-content", // ✅ Clavier redimensionne le contenu
  // ...
};
```

---

## Tests à effectuer

### Installation PWA

#### Sur Android
1. Ouvrir l'app dans Chrome
2. Menu → "Installer l'application"
3. Vérifier que la navigation est collée en bas

#### Sur iOS
1. Ouvrir l'app dans Safari
2. Partager → "Sur l'écran d'accueil"
3. Ouvrir l'app depuis l'écran d'accueil
4. Vérifier que la navigation est collée en bas

### Mode standalone

Pour tester le mode standalone en développement :

#### Chrome DevTools
1. F12 → Application → Manifest
2. Vérifier "Display: standalone"
3. Console → `window.matchMedia('(display-mode: standalone)').matches`
4. Devrait retourner `false` en navigateur, `true` en PWA

#### Firefox
1. F12 → Console
2. `window.matchMedia('(display-mode: standalone)').matches`

---

## Détails techniques

### Media Query `display-mode`

La media query `@media (display-mode: standalone)` détecte si l'app est lancée en mode PWA installée.

**Valeurs possibles** :
- `browser` - Navigation dans un navigateur normal
- `standalone` - PWA installée (notre cas)
- `minimal-ui` - PWA avec barre d'outils minimale
- `fullscreen` - PWA en plein écran

### Utilisation de `!important`

Nous utilisons `!important` pour **forcer** la position fixed en mode PWA, car :
1. Les classes Tailwind `lg:static` ont une spécificité élevée
2. Nous devons overrider le comportement par défaut
3. C'est le seul moyen de garantir que la nav reste fixe

### Safe areas iOS

`env(safe-area-inset-bottom)` gère automatiquement :
- La barre d'accueil iOS (home indicator)
- L'encoche des nouveaux iPhones
- Les zones sûres spécifiques à chaque appareil

---

## Fichiers modifiés

1. **`app/globals.css`** - Ajout règle CSS pour mode PWA
2. **`components/app-shell.tsx`** - Navigation avec padding safe-area

---

## Vérifications effectuées

- ✅ Manifest correctement configuré (`display: standalone`)
- ✅ Viewport avec `viewport-fit: cover`
- ✅ Safe areas iOS gérées
- ✅ Règle CSS pour forcer fixed en mode PWA
- ✅ Build réussi
- ✅ TypeScript OK

---

## Commit à faire

```bash
git add .
git commit -m "fix: navigation fixe en mode PWA installée

- Ajout règle CSS pour forcer position fixed en mode standalone
- Navigation reste collée en bas sur mobile même en PWA
- Vérification manifest (display: standalone, viewport-fit: cover)
- Support correct des safe areas iOS"
git push origin main
```

---

**La navigation devrait maintenant rester collée en bas même en PWA installée ! 📱**
