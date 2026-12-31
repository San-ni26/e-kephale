# 03 — shadcn/ui et thème

## Configuration en place

- **Style** : `new-york`
- **Couleur de base** : `neutral`
- **Variables CSS** : activées (`cssVariables: true`) en OKLCH
- **RSC** : activé
- **Tailwind CSS v4** : `@import "tailwindcss"` + `@import "tw-animate-css"` dans `app/globals.css`
- **Alias** : `@/components`, `@/components/ui`, `@/lib`, `@/hooks`, `@/lib/utils`
- **Icônes** : `lucide-react`
- **Primitives** : package unifié `radix-ui`

Le fichier de configuration est `components.json` :

```json
{
  "$schema": "https://ui.shadcn.com/schema.json",
  "style": "new-york",
  "rsc": true,
  "tsx": true,
  "tailwind": {
    "config": "",
    "css": "app/globals.css",
    "baseColor": "neutral",
    "cssVariables": true,
    "prefix": ""
  },
  "iconLibrary": "lucide",
  "aliases": {
    "components": "@/components",
    "utils": "@/lib/utils",
    "ui": "@/components/ui",
    "lib": "@/lib",
    "hooks": "@/hooks"
  },
  "registries": {}
}
```

## Composants installés

`accordion`, `alert`, `alert-dialog`, `avatar`, `badge`, `breadcrumb`, `button`, `card`, `checkbox`, `command`, `dialog`, `dropdown-menu`, `form`, `input`, `label`, `navigation-menu`, `popover`, `progress`, `scroll-area`, `select`, `separator`, `sheet`, `sidebar`, `skeleton`, `slider`, `sonner`, `switch`, `table`, `tabs`, `textarea`, `tooltip`.

Ils se trouvent dans `components/ui/`. Le hook `use-mobile` est dans `hooks/`.

## Ajouter un composant

```bash
npx shadcn@latest add <nom-du-composant>
```

Exemple :

```bash
npx shadcn@latest add calendar
```

Puis importez-le :

```tsx
import { Button } from "@/components/ui/button";
```

> **Remarque** : la CLI shadcn 4.x peut générer des imports `from "cn"`. Dans ce projet, les imports ont été normalisés vers `from "@/lib/utils"`. Vérifiez ce point après chaque ajout de composant.

## Utilitaire `cn`

`lib/utils.ts` :

```ts
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
```

## Thème noir & blanc (volontairement neutre)

Le thème est **provisoirement monochrome** : les jetons de couleur sont neutres (OKLCH avec chroma = 0). Tous les composants utilisent des jetons sémantiques (`bg-background`, `text-foreground`, `bg-primary`, `border-border`, etc.).

### Où modifier les couleurs plus tard ?

Tout se passe dans `app/globals.css` :

- `:root` → thème clair
- `.dark` → thème sombre
- `@theme inline` → exposition des jetons à Tailwind

Exemple : remplacer `--primary` par votre couleur de marque dans `:root` et `.dark`. Aucun composant n'a besoin d'être modifié.

Le mode sombre est géré par `next-themes` (`components/theme-provider.tsx`) avec l'attribut `class` sur `<html>`. Le basculeur est `components/theme-toggle.tsx`.

## Tailwind CSS v4

Ce projet n'utilise **pas** de fichier `tailwind.config.*`. La configuration passe par :

- `app/globals.css` (`@theme inline`, `@custom-variant dark`)
- `next.config.ts` → règle Turbopack `*.css` avec `@tailwindcss/turbopack`

```ts
turbopack: {
  rules: {
    "*.css": {
      loaders: ["@tailwindcss/turbopack"],
      as: "*.css",
    },
  },
}
```

## Accessibilité

- Les composants Radix fournissent les rôles ARIA et la navigation clavier.
- `TooltipProvider` enveloppe l'application dans `app/layout.tsx`.
- Les toasts utilisent `sonner` (`<Toaster />` dans le layout).
