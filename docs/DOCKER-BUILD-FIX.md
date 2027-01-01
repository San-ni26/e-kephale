# Correction du build Docker

## Problème

Le build Docker échouait avec l'erreur :
```
ERROR: "/app/.next/standalone": not found
```

## Causes identifiées

### 1. Export manquant dans `next.config.ts`

Le fichier se terminait par :
```typescript
};
```

Au lieu de :
```typescript
};

export default nextConfig;
```

Sans l'export, Next.js ne pouvait pas lire la configuration, notamment `output: "standalone"`.

### 2. Erreur de prerendering avec `usePathname()`

Les pages dynamiques `/boutiques/[id]`, `/commerce/[id]` et `/produits/[id]` provoquaient une erreur lors du build :

```
Error: Route "/commerce/[id]": Next.js encountered URL data `usePathname()` 
in a Client Component outside of `<Suspense>`.
```

Le problème venait de `AppShell` qui utilise `usePathname()` et `useRouter()` sans être dans un `<Suspense>`.

## Solutions appliquées

### 1. Ajout de l'export dans `next.config.ts`

```typescript
const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // ... configuration
};

export default nextConfig; // ✅ Ajouté
```

### 2. Ajout de `instant = false` dans les pages dynamiques

Pour chaque page avec route dynamique `[id]` :

**`app/(app)/boutiques/[id]/page.tsx`** :
```typescript
import { Suspense } from "react";
import type { Metadata } from "next";
import { ShopPage } from "@/components/shop/shop-page";

export const instant = false; // ✅ Ajouté

export const metadata: Metadata = {
  title: "Boutique",
};
```

**`app/(app)/commerce/[id]/page.tsx`** :
```typescript
import { Suspense } from "react";
import type { Metadata } from "next";
import { CommerceDashboard } from "@/components/commerce/commerce-dashboard";

export const instant = false; // ✅ Ajouté

export const metadata: Metadata = {
  title: "Boutique",
};
```

**`app/(app)/produits/[id]/page.tsx`** :
```typescript
import { Suspense } from "react";
import type { Metadata } from "next";
import { ProductPage } from "@/components/shop/product-page";

export const instant = false; // ✅ Ajouté

export const metadata: Metadata = {
  title: "Produit",
};
```

## Explication : `instant = false`

### Qu'est-ce que c'est ?

`instant = false` est une option de Next.js 16 qui indique qu'une page doit être bloquante pendant le prerendering plutôt que d'essayer de la streamer.

### Pourquoi c'est nécessaire ?

Quand une page utilise des hooks dynamiques (`usePathname()`, `useRouter()`, `useSearchParams()`) dans un Client Component sans `<Suspense>`, Next.js ne peut pas la prerender en streaming. 

Deux solutions :
1. **Envelopper dans `<Suspense>`** : Permet le streaming mais nécessite de restructurer les composants
2. **`instant = false`** : Bloque le prerendering pour cette route

Dans notre cas, `AppShell` (qui contient la navigation) utilise `usePathname()` et est présent dans toutes les pages. Au lieu de restructurer toute l'app, on marque les pages dynamiques avec `instant = false`.

### Impact sur les performances

- ✅ Pages statiques (`/`, `/carte`, etc.) : restent optimisées avec prerendering
- ⚠️ Pages dynamiques (`/boutiques/[id]`, etc.) : deviennent server-rendered on demand
- 📊 Impact minime : ces pages nécessitent déjà des données dynamiques (ID de la boutique, etc.)

## Résultat

### ✅ Build Next.js réussi

```bash
npm run build
# ✓ Compilation réussie
# ✓ .next/standalone généré
```

### ✅ Structure générée

```
.next/
├── standalone/
│   ├── .env
│   ├── .next/
│   ├── node_modules/
│   ├── package.json
│   └── server.js        # ← Serveur standalone
└── static/              # ← Assets statiques
```

### ✅ Docker build devrait réussir

Le Dockerfile peut maintenant copier `.next/standalone` :

```dockerfile
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
```

## Routes après le fix

```
Route (app)
├ ○ /                     # Static
├ ○ /carte                # Static
├ ○ /commandes            # Static
├ ○ /commerce             # Static
├   /commerce/[id]        # Partial Prerender (◐)
│ └ ◐ /commerce/[id]
├ ○ /connexion            # Static
├   /boutiques/[id]       # Partial Prerender (◐)
│ └ ◐ /boutiques/[id]
├   /produits/[id]        # Partial Prerender (◐)
│ └ ◐ /produits/[id]
└ ○ /profil               # Static

◐ Partial Prerender = prerendered as static HTML with dynamic server-streamed content
```

## Vérification

### Local

```bash
# Build et vérifier standalone
npm run build
ls -la .next/standalone/

# Tester le serveur standalone
cd .next/standalone
node server.js
# ✓ Serveur démarre sur port 3000
```

### Docker

```bash
# Build l'image
docker build -t e-kephale .

# Vérifier que le build réussit
# ✓ Pas d'erreur ".next/standalone not found"
```

## Fichiers modifiés

| Fichier | Modification |
|---------|--------------|
| `next.config.ts` | + `export default nextConfig` |
| `app/(app)/boutiques/[id]/page.tsx` | + `export const instant = false` |
| `app/(app)/commerce/[id]/page.tsx` | + `export const instant = false` |
| `app/(app)/produits/[id]/page.tsx` | + `export const instant = false` |

## Commit

```
fix: correction build Docker - ajout export default et instant=false

- Ajout 'export default nextConfig' manquant dans next.config.ts
- Ajout 'export const instant = false' dans les pages dynamiques [id]
- Résolution erreur prerendering avec usePathname() dans AppShell
- Build Next.js génère maintenant .next/standalone correctement
```

**Hash** : `c3b7cec`  
**Branch** : `main`

## Notes

- `instant = false` n'affecte pas les performances des pages statiques
- Le prerendering partiel (◐) reste actif pour les pages dynamiques
- L'app conserve toutes ses optimisations (cache, Service Worker, etc.)
