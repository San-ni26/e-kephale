#!/usr/bin/env node

/**
 * Génère des clés VAPID pour les notifications push Web.
 * 
 * Usage:
 *   node scripts/generate-vapid-keys.js
 */

const webpush = require('web-push');

console.log('🔑 Génération des clés VAPID...\n');

const vapidKeys = webpush.generateVAPIDKeys();

console.log('✅ Clés VAPID générées avec succès !\n');
console.log('Ajoutez ces lignes à votre fichier .env :\n');
console.log('# Web Push Notifications (VAPID)');
console.log(`VAPID_PUBLIC_KEY=${vapidKeys.publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${vapidKeys.privateKey}`);
console.log(`VAPID_SUBJECT=mailto:votre-email@example.com`);
console.log('\n⚠️  IMPORTANT: Ne commitez JAMAIS ces clés dans Git !');
console.log('⚠️  Gardez VAPID_PRIVATE_KEY secrète.\n');
