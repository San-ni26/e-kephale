#!/bin/bash

echo "🎨 Test de vérification CSS - e-Kephale"
echo "======================================"
echo ""

# Couleurs pour l'affichage
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

cd "$(dirname "$0")/.." || exit 1

# 1. Vérifier que le serveur tourne
echo "1️⃣  Vérification du serveur..."
if ! curl -s http://localhost:3000 > /dev/null 2>&1; then
  echo -e "${RED}❌ Serveur non accessible sur http://localhost:3000${NC}"
  echo "   Lancez d'abord: npm run dev"
  exit 1
fi
echo -e "${GREEN}✅ Serveur accessible${NC}"
echo ""

# 2. Vérifier que le HTML contient les classes Tailwind
echo "2️⃣  Vérification des classes Tailwind dans le HTML..."
HTML=$(curl -s http://localhost:3000/connexion)
if echo "$HTML" | grep -q 'class=".*bg-.*"'; then
  echo -e "${GREEN}✅ Classes Tailwind présentes (bg-*)${NC}"
else
  echo -e "${RED}❌ Classes Tailwind manquantes${NC}"
fi

if echo "$HTML" | grep -q 'class=".*flex.*"'; then
  echo -e "${GREEN}✅ Classes Tailwind présentes (flex)${NC}"
else
  echo -e "${RED}❌ Classes Tailwind manquantes${NC}"
fi
echo ""

# 3. Vérifier que le CSS est lié
echo "3️⃣  Vérification du lien vers le fichier CSS..."
CSS_LINK=$(echo "$HTML" | grep -o '<link[^>]*stylesheet[^>]*>' | head -1)
if [ -n "$CSS_LINK" ]; then
  echo -e "${GREEN}✅ Lien CSS trouvé :${NC}"
  echo "   $CSS_LINK"
  
  # Extraire l'URL du CSS
  CSS_URL=$(echo "$CSS_LINK" | grep -o 'href="[^"]*"' | cut -d'"' -f2)
  if [ -n "$CSS_URL" ]; then
    # Télécharger et vérifier le CSS
    CSS_CONTENT=$(curl -s "http://localhost:3000$CSS_URL" 2>/dev/null | head -200)
    if echo "$CSS_CONTENT" | grep -q '\-\-background'; then
      echo -e "${GREEN}✅ Variables CSS personnalisées présentes${NC}"
    else
      echo -e "${YELLOW}⚠️  Variables CSS personnalisées non trouvées${NC}"
    fi
    
    if echo "$CSS_CONTENT" | grep -q '\.bg-'; then
      echo -e "${GREEN}✅ Classes Tailwind compilées présentes${NC}"
    else
      echo -e "${YELLOW}⚠️  Classes Tailwind compilées non trouvées${NC}"
    fi
  fi
else
  echo -e "${RED}❌ Aucun lien CSS trouvé dans le HTML${NC}"
fi
echo ""

# 4. Vérifier le fichier globals.css source
echo "4️⃣  Vérification du fichier source app/globals.css..."
if [ -f "app/globals.css" ]; then
  echo -e "${GREEN}✅ Fichier app/globals.css existe${NC}"
  
  if grep -q '@import "tailwindcss"' app/globals.css; then
    echo -e "${GREEN}✅ Import Tailwind présent${NC}"
  else
    echo -e "${RED}❌ Import Tailwind manquant${NC}"
  fi
  
  if grep -q '\-\-background:' app/globals.css; then
    echo -e "${GREEN}✅ Variables CSS personnalisées présentes${NC}"
  else
    echo -e "${RED}❌ Variables CSS personnalisées manquantes${NC}"
  fi
else
  echo -e "${RED}❌ Fichier app/globals.css manquant${NC}"
fi
echo ""

# 5. Vérifier la configuration Next.js
echo "5️⃣  Vérification de next.config.ts..."
if [ -f "next.config.ts" ]; then
  echo -e "${GREEN}✅ Fichier next.config.ts existe${NC}"
  
  if grep -q 'turbopack' next.config.ts; then
    echo -e "${YELLOW}⚠️  Configuration turbopack détectée (vérifier si nécessaire)${NC}"
  else
    echo -e "${GREEN}✅ Pas de configuration turbopack (recommandé)${NC}"
  fi
else
  echo -e "${RED}❌ Fichier next.config.ts manquant${NC}"
fi
echo ""

# 6. Vérifier qu'il n'y a pas de config PostCSS/Tailwind
echo "6️⃣  Vérification des fichiers de config (doivent être absents)..."
HAS_ISSUE=false

if [ -f "postcss.config.mjs" ] || [ -f "postcss.config.js" ]; then
  echo -e "${RED}❌ postcss.config.* trouvé (devrait être supprimé)${NC}"
  HAS_ISSUE=true
fi

if [ -f "tailwind.config.ts" ] || [ -f "tailwind.config.js" ]; then
  echo -e "${RED}❌ tailwind.config.* trouvé (devrait être supprimé)${NC}"
  HAS_ISSUE=true
fi

if [ "$HAS_ISSUE" = false ]; then
  echo -e "${GREEN}✅ Pas de fichiers de config problématiques${NC}"
fi
echo ""

# Résumé
echo "======================================"
echo "📊 Résumé"
echo "======================================"
echo ""
echo "Si tous les tests sont ✅ mais que le CSS ne s'affiche pas :"
echo "1. Ouvrir DevTools (F12) dans le navigateur"
echo "2. Vérifier l'onglet Console pour des erreurs"
echo "3. Vérifier l'onglet Network que le CSS se charge (200 OK)"
echo "4. Faire un Hard Refresh : Cmd+Shift+R (Mac) ou Ctrl+Shift+R (Windows)"
echo "5. Désactiver le cache dans DevTools > Network > 'Disable cache'"
echo ""
echo "Pour plus de détails, voir : docs/CSS-TROUBLESHOOTING.md"
