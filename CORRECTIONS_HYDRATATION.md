# Corrections d'hydratation Next.js 16

## Problème résolu

Erreur d'hydratation : "Hydration failed because the server rendered HTML didn't match the client"

## Cause

Next.js 16 a des règles plus strictes pour le pré-rendu des composants clients qui utilisent des hooks dynamiques comme `usePathname()`. Le composant `AppShell` utilise `usePathname()` pour :
- Déterminer la route active dans la navigation
- Décider si l'en-tête doit être affiché (mode immersive)
- Arrêter les vidéos quand on quitte l'accueil

## Solutions appliquées

### 1. Retrait du Suspense inapproprié

Le `Suspense` ne fonctionne pas correctement avec `usePathname()` car ce hook ne suspend pas - il bloque juste le prerendering.

**Avant** :
```tsx
return (
  <AuthContext.Provider value={value}>
    <Suspense fallback={<AuthLoading />}>
      <AppShellContent user={user} loading={loading}>
        {children}
      </AppShellContent>
    </Suspense>
  </AuthContext.Provider>
);
```

**Après** :
```tsx
return (
  <AuthContext.Provider value={value}>
    <div className="...">
      {/* Contenu direct sans Suspense */}
    </div>
  </AuthContext.Provider>
);
```

### 2. Désactivation de la navigation instantanée

Ajouté `export const instant = false` dans toutes les pages qui utilisent AppShell :

#### Pages mises à jour :

1. **`app/(app)/page.tsx`** - Page d'accueil
2. **`app/(app)/boutiques/[id]/page.tsx`** - Pages boutiques
3. **`app/(app)/commerce/[id]/page.tsx`** - Pages commerces
4. **`app/(app)/produits/[id]/page.tsx`** - Pages produits

```tsx
export const metadata: Metadata = {
  title: "...",
};

// Shell authentifié côté client : le segment est volontairement absent du rendu SSR.
export const instant = false;

export default function Page() {
  return <Component />;
}
```

### 3. Navigation fixe maintenue

Les corrections CSS pour fixer la navigation en bas d'écran sont conservées :

```tsx
<main className="relative min-h-0 flex-1 overflow-hidden pb-[calc(3.5rem+env(safe-area-inset-bottom))] lg:pb-0">
  {/* Contenu */}
</main>

<nav className="fixed bottom-0 left-0 right-0 z-50 shrink-0 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] lg:static lg:border-t-0 lg:bg-transparent lg:pb-4 lg:pt-1">
  {/* Navigation */}
</nav>
```

## Comportement final

### Mobile
- Navigation **fixe** en bas de l'écran
- Contenu scroll avec padding pour éviter la navigation
- Safe area iOS respectée

### Desktop
- Navigation **statique** dans le flux
- Pas de position fixe
- Dock flottant avec bordure

## Résultat du build

✅ Build réussi sans erreurs  
✅ Pas d'erreurs d'hydratation  
✅ Navigation fixe fonctionnelle  
✅ Toutes les pages sont en mode "Partial Prerender" (◐)

## Mode de rendu

Les pages avec `instant = false` utilisent le mode **Partial Prerender** :
- Le shell statique est pré-rendu
- Le contenu dynamique est streamé
- Pas de blocage complet du prerendering
- Meilleure performance qu'un rendu 100% dynamique

## Impact sur les performances

- **Première visite** : Temps de chargement optimal (HTML pré-rendu)
- **Navigation** : Transitions fluides avec Next.js App Router
- **SEO** : Contenu statique indexable
- **Hydratation** : Pas d'erreurs, transitions douces

## Notes importantes

### Pourquoi `instant = false` ?

L'option `instant = false` indique à Next.js que la page ne peut pas être optimisée pour la navigation instantanée car elle dépend de hooks dynamiques (`usePathname()`). Cela permet :

1. De ne pas bloquer le build
2. D'éviter les erreurs d'hydratation
3. De garder un bon niveau de performance
4. De maintenir le comportement d'authentification côté client

### Alternative non retenue : Suspense

Nous avons d'abord essayé d'envelopper le composant dans `Suspense`, mais cela a causé des problèmes d'hydratation car :
- Le serveur rendait le `<Suspense>`
- Le client éliminait le `Suspense` lors de l'hydratation
- React détectait une incompatibilité

### Alternative non retenue : Code splitting

Nous aurions pu déplacer `usePathname()` dans un composant séparé chargé dynamiquement, mais cela aurait complexifié le code sans bénéfice réel car :
- AppShell est déjà un composant client
- La navigation est critique pour l'UX
- Le lazy loading aurait ajouté de la latence

## Fichiers modifiés

1. `components/app-shell.tsx` - Structure du composant
2. `app/(app)/page.tsx` - Export instant = false
3. `app/(app)/boutiques/[id]/page.tsx` - Export instant = false
4. `app/(app)/commerce/[id]/page.tsx` - Export instant = false
5. `app/(app)/produits/[id]/page.tsx` - Export instant = false

## Tests effectués

- ✅ `npm run build` - Succès
- ✅ Aucune erreur d'hydratation
- ✅ Navigation fixe en mobile
- ✅ Navigation statique en desktop
- ✅ Safe area iOS respectée
- ✅ TypeScript check OK

## Ressources

- [Next.js 16 - Instant Navigation](https://nextjs.org/docs/messages/instant-unrendered-segment)
- [React Hydration Mismatch](https://react.dev/link/hydration-mismatch)
- [Next.js App Router](https://nextjs.org/docs/app)
