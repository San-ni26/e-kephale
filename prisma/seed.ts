/**
 * e-Kephale — jeu de données de démonstration (développement uniquement).
 *
 *   npm run db:seed
 *   ou via Docker : docker compose --profile tools run --rm seed
 *
 * Comptes créés (mot de passe commun : Demo1234!) :
 *   demo@ekephale.app  / +223 70 00 00 01  (compte principal)
 *   awa@ekephale.app   / +223 70 00 00 02
 *   kevin@ekephale.app / +223 70 00 00 03
 *   lea@ekephale.app   / +223 70 00 00 04
 *
 * Le script est idempotent : il peut être relancé sans dupliquer les données.
 * Ne jamais l'exécuter sur une base de production : il est refusé lorsque
 * NODE_ENV=production, sauf ALLOW_PRODUCTION_SEED=true explicite.
 */
import fs from "node:fs";
import path from "node:path";

import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../lib/generated/prisma/client";

// En exécution locale (hors Docker), charge .env si DATABASE_URL n'est pas déjà défini.
if (!process.env.DATABASE_URL) {
  for (const candidate of [".env.local", ".env"]) {
    const file = path.resolve(process.cwd(), candidate);
    if (fs.existsSync(file)) {
      process.loadEnvFile(file);
      break;
    }
  }
}

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL est requis pour exécuter le seed.");
}

// Le seed crée des comptes de démonstration avec un mot de passe connu :
// il ne doit jamais tourner sur une base de production par accident.
if (
  process.env.NODE_ENV === "production" &&
  process.env.ALLOW_PRODUCTION_SEED !== "true"
) {
  throw new Error(
    "Seed de démonstration interdit en production. Définissez ALLOW_PRODUCTION_SEED=true pour passer outre explicitement.",
  );
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

const DEMO_PASSWORD = "Demo1234!";

function minutesAgo(minutes: number): Date {
  return new Date(Date.now() - minutes * 60 * 1000);
}

function hoursAgo(hours: number): Date {
  return new Date(Date.now() - hours * 60 * 60 * 1000);
}

async function seedUsers(passwordHash: string) {
  const definitions = [
    {
      id: "seed_user_demo",
      name: "Jean Mballa",
      email: "demo@ekephale.app",
      phone: "+22370000001",
      bio: "Passionné par les bonnes adresses de Bamako et la découverte des commerces locaux.",
    },
    {
      id: "seed_user_awa",
      name: "Awa Ndiaye",
      email: "awa@ekephale.app",
      phone: "+22370000002",
      bio: "Gérante de commerces à Bamako — café, paniers frais et fleurs.",
    },
    {
      id: "seed_user_kevin",
      name: "Kevin Fotso",
      email: "kevin@ekephale.app",
      phone: "+22370000003",
      bio: "Mode, tech et artisanat : trois univers à découvrir sur e-Kephale.",
    },
    {
      id: "seed_user_lea",
      name: "Léa Tchoumi",
      email: "lea@ekephale.app",
      phone: "+22370000004",
      bio: "Beauté, boulangerie et livraisons express dans Bamako.",
    },
  ];

  const byKey: Record<string, { id: string }> = {};
  for (const user of definitions) {
    const saved = await prisma.user.upsert({
      where: { email: user.email },
      update: {
        name: user.name,
        phone: user.phone,
        bio: user.bio,
        passwordHash,
        emailVerified: new Date(),
        phoneVerified: new Date(),
        isActive: true,
      },
      create: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        bio: user.bio,
        passwordHash,
        emailVerified: new Date(),
        phoneVerified: new Date(),
      },
      select: { id: true },
    });
    byKey[user.email] = saved;
  }
  return {
    demo: byKey["demo@ekephale.app"]!.id,
    awa: byKey["awa@ekephale.app"]!.id,
    kevin: byKey["kevin@ekephale.app"]!.id,
    lea: byKey["lea@ekephale.app"]!.id,
  };
}

async function seedBusinesses(users: {
  demo: string;
  awa: string;
  kevin: string;
  lea: string;
}) {
  const businesses = [
    {
      id: "seed_biz_cafe_wouri",
      name: "Café des Wouri",
      category: "Restauration",
      description:
        "Brunch, café de spécialité et pâtisseries maison au cœur de l'ACI 2000.",
      address: "Rue 234, Hamdallaye ACI 2000",
      city: "Bamako",
      phone: "+22369900101",
      latitude: 12.6485,
      longitude: -8.023,
      rating: 4.8,
      ownerId: users.awa,
    },
    {
      id: "seed_biz_atelier_nkolo",
      name: "Atelier Nkolo",
      category: "Mode",
      description: "Créations locales, prêt-à-porter et retouches sur mesure.",
      address: "Rue 112, Badalabougou",
      city: "Bamako",
      phone: "+22369900102",
      latitude: 12.6235,
      longitude: -7.993,
      rating: 4.9,
      ownerId: users.kevin,
    },
    {
      id: "seed_biz_beaute_mboa",
      name: "Beauté Mboa",
      category: "Beauté",
      description: "Soins du visage, rituels naturels et conseils beauté.",
      address: "Avenue de l'Hippodrome, Hippodrome",
      city: "Bamako",
      phone: "+22369900103",
      latitude: 12.6335,
      longitude: -8.017,
      rating: 4.7,
      ownerId: users.lea,
    },
    {
      id: "seed_biz_tech_bonanjo",
      name: "Tech Bonanjo",
      category: "Tech",
      description: "Réparation, accessoires et accompagnement numérique.",
      address: "Rue 45, Bamako Coura",
      city: "Bamako",
      phone: "+22369900104",
      latitude: 12.6398,
      longitude: -7.988,
      rating: 4.6,
      ownerId: users.kevin,
    },
    {
      id: "seed_biz_boulangerie_sawa",
      name: "Boulangerie Sawa",
      category: "Restauration",
      description: "Pains artisanaux, viennoiseries et snacks du matin.",
      address: "Rue 68, Lafiabougou",
      city: "Bamako",
      phone: "+22369900105",
      latitude: 12.662,
      longitude: -7.9875,
      rating: 4.5,
      ownerId: users.lea,
    },
    {
      id: "seed_biz_panier_kephale",
      name: "Le Panier Kephale",
      category: "Alimentation",
      description: "Fruits, légumes frais et produits du terroir.",
      address: "Marché de Médine, Médine",
      city: "Bamako",
      phone: "+22369900106",
      latitude: 12.6468,
      longitude: -7.9865,
      rating: 4.8,
      ownerId: users.awa,
    },
    {
      id: "seed_biz_librairie_harmattan",
      name: "Librairie Harmattan",
      category: "Services",
      description: "Livres, papeterie et espace de travail calme.",
      address: "Rue 312, Bamako Coura",
      city: "Bamako",
      phone: "+22369900107",
      latitude: 12.636,
      longitude: -8.0025,
      rating: 4.4,
      ownerId: users.kevin,
    },
    {
      id: "seed_biz_demo_shop",
      name: "Boutique Kephale",
      category: "Mode",
      description:
        "Boutique officielle du compte démo : accessoires et créations e-Kephale.",
      address: "Rue 210, Niaréla",
      city: "Bamako",
      phone: "+22369900109",
      latitude: 12.641,
      longitude: -8.006,
      rating: 4.6,
      ownerId: users.demo,
    },
    {
      id: "seed_biz_fleurs_est",
      name: "Fleurs de l'Est",
      category: "Services",
      description: "Bouquets, plantes d'intérieur et décoration florale.",
      address: "Rue 500, Torokorobougou",
      city: "Bamako",
      phone: "+22369900108",
      latitude: 12.629,
      longitude: -7.975,
      rating: 4.6,
      ownerId: users.awa,
    },
  ];

  for (const business of businesses) {
    const deliveryBilling =
      business.id === "seed_biz_panier_kephale"
        ? ("MANUAL" as const)
        : ("AUTOMATIC" as const);
    await prisma.business.upsert({
      where: { id: business.id },
      update: {
        ...business,
        isActive: true,
        deliveryBilling,
        deliveryBaseFee: 500,
        deliveryFeePerKm: 200,
      },
      create: {
        ...business,
        isActive: true,
        deliveryBilling,
        deliveryBaseFee: 500,
        deliveryFeePerKm: 200,
      },
    });
  }
}

async function seedReels(users: {
  demo: string;
  awa: string;
  kevin: string;
  lea: string;
}) {
  const reels = [
    {
      id: "seed_reel_1",
      userId: users.awa,
      caption:
        "Nouveau brunch de saison au Café des Wouri ☕️ — du sucré, du salé et du bon café.",
      location: "ACI 2000, Bamako",
      videoUrl: "/reels/sample-1.mp4",
      createdAt: hoursAgo(2),
    },
    {
      id: "seed_reel_2",
      userId: users.kevin,
      caption:
        "La nouvelle collection de l'Atelier Nkolo vient de sortir ✂️ — fait main, à Bamako.",
      location: "Badalabougou, Bamako",
      videoUrl: "/reels/sample-2.mp4",
      createdAt: hoursAgo(5),
    },
    {
      id: "seed_reel_3",
      userId: users.lea,
      caption:
        "Rituel éclat du week-end chez Beauté Mboa ✨ — réservez votre créneau depuis la carte.",
      location: "Hippodrome, Bamako",
      videoUrl: "/reels/sample-3.mp4",
      createdAt: hoursAgo(8),
    },
    {
      id: "seed_reel_4",
      userId: users.kevin,
      caption:
        "Un écran cassé ? L'équipe de Tech Bonanjo s'en occupe en 48h.",
      location: "Bamako Coura, Bamako",
      videoUrl: "/reels/sample-4.mp4",
      createdAt: hoursAgo(12),
    },
    {
      id: "seed_reel_5",
      userId: users.lea,
      caption:
        "Chaque matin, le pain sort du four à 6h chez Boulangerie Sawa 🥖",
      location: "Lafiabougou, Bamako",
      videoUrl: "/reels/sample-5.mp4",
      createdAt: hoursAgo(16),
    },
    {
      id: "seed_reel_6",
      userId: users.demo,
      caption:
        "Toutes les bonnes adresses de Bamako sont réunies sur la carte e-Kephale 📍",
      location: "Bamako",
      videoUrl: "/reels/sample-6.mp4",
      createdAt: hoursAgo(24),
    },
  ];

  for (const reel of reels) {
    await prisma.reel.upsert({
      where: { id: reel.id },
      update: {
        userId: reel.userId,
        caption: reel.caption,
        location: reel.location,
        videoUrl: reel.videoUrl,
        storageKey: null,
        posterKey: null,
        mimeType: "video/mp4",
        createdAt: reel.createdAt,
      },
      create: {
        id: reel.id,
        userId: reel.userId,
        caption: reel.caption,
        location: reel.location,
        videoUrl: reel.videoUrl,
        posterKey: null,
        mimeType: "video/mp4",
        createdAt: reel.createdAt,
      },
    });
  }

  const likes: Array<[string, string]> = [
    ["seed_reel_1", users.demo],
    ["seed_reel_1", users.kevin],
    ["seed_reel_1", users.lea],
    ["seed_reel_2", users.demo],
    ["seed_reel_2", users.awa],
    ["seed_reel_2", users.lea],
    ["seed_reel_3", users.demo],
    ["seed_reel_3", users.kevin],
    ["seed_reel_4", users.awa],
    ["seed_reel_5", users.demo],
    ["seed_reel_5", users.kevin],
    ["seed_reel_6", users.awa],
    ["seed_reel_6", users.kevin],
    ["seed_reel_6", users.lea],
  ];
  await prisma.reelLike.createMany({
    data: likes.map(([reelId, userId]) => ({ reelId, userId })),
    skipDuplicates: true,
  });

  const comments = [
    {
      id: "seed_cmt_1",
      reelId: "seed_reel_1",
      userId: users.kevin,
      content: "Hâte de tester le brunch !",
      createdAt: minutesAgo(90),
    },
    {
      id: "seed_cmt_2",
      reelId: "seed_reel_1",
      userId: users.demo,
      content: "Ça a l'air délicieux 😍",
      createdAt: minutesAgo(60),
    },
    {
      id: "seed_cmt_3",
      reelId: "seed_reel_2",
      userId: users.lea,
      content: "La veste est magnifique.",
      createdAt: minutesAgo(240),
    },
    {
      id: "seed_cmt_4",
      reelId: "seed_reel_3",
      userId: users.awa,
      content: "J'adore ce rituel.",
      createdAt: minutesAgo(360),
    },
  ];
  for (const comment of comments) {
    await prisma.reelComment.upsert({
      where: { id: comment.id },
      update: { content: comment.content },
      create: comment,
    });
  }
}

async function seedFollows(users: {
  demo: string;
  awa: string;
  kevin: string;
  lea: string;
}) {
  const pairs: Array<[string, string]> = [
    [users.awa, users.demo],
    [users.kevin, users.demo],
    [users.lea, users.demo],
    [users.demo, users.awa],
    [users.demo, users.kevin],
    [users.kevin, users.awa],
    [users.lea, users.awa],
  ];
  await prisma.follow.createMany({
    data: pairs.map(([followerId, followingId]) => ({
      followerId,
      followingId,
    })),
    skipDuplicates: true,
  });
}

async function seedConversations(users: {
  demo: string;
  awa: string;
  kevin: string;
  lea: string;
}) {
  const conversations = [
    {
      id: "seed_conv_cafe",
      businessId: "seed_biz_cafe_wouri",
      participants: [
        { userId: users.demo, lastReadAt: minutesAgo(31) },
        { userId: users.awa, lastReadAt: minutesAgo(25) },
      ],
      updatedAt: minutesAgo(30),
      messages: [
        {
          id: "seed_msg_1",
          senderId: users.awa,
          content: "Bonjour Jean 👋 Bienvenue au Café des Wouri !",
          createdAt: minutesAgo(40),
        },
        {
          id: "seed_msg_2",
          senderId: users.demo,
          content: "Bonjour Awa ! Est-ce que vous êtes ouverts demain matin ?",
          createdAt: minutesAgo(35),
        },
        {
          id: "seed_msg_3",
          senderId: users.awa,
          content: "Oui, de 7h à 15h. On vous garde une table ?",
          createdAt: minutesAgo(30),
        },
      ],
    },
    {
      id: "seed_conv_kevin",
      businessId: null as string | null,
      participants: [
        { userId: users.demo, lastReadAt: minutesAgo(100) },
        { userId: users.kevin, lastReadAt: minutesAgo(100) },
      ],
      updatedAt: minutesAgo(105),
      messages: [
        {
          id: "seed_msg_4",
          senderId: users.kevin,
          content:
            "Salut Jean, tu as pu jeter un œil à la nouvelle collection ?",
          createdAt: minutesAgo(120),
        },
        {
          id: "seed_msg_5",
          senderId: users.demo,
          content: "Oui ! L'atelier Nkolo fait vraiment du beau travail.",
          createdAt: minutesAgo(110),
        },
        {
          id: "seed_msg_6",
          senderId: users.kevin,
          content: "Merci ! Passe quand tu veux.",
          createdAt: minutesAgo(105),
        },
      ],
    },
    {
      id: "seed_conv_beaute",
      businessId: "seed_biz_beaute_mboa",
      participants: [
        { userId: users.demo, lastReadAt: hoursAgo(3) },
        { userId: users.lea, lastReadAt: minutesAgo(10) },
      ],
      updatedAt: minutesAgo(15),
      messages: [
        {
          id: "seed_msg_7",
          senderId: users.lea,
          content:
            "Bonjour ! Votre rendez-vous de samedi est confirmé à 10h30 chez Beauté Mboa.",
          createdAt: minutesAgo(15),
        },
      ],
    },
  ];

  for (const conversation of conversations) {
    await prisma.conversation.upsert({
      where: { id: conversation.id },
      update: {
        businessId: conversation.businessId,
        updatedAt: conversation.updatedAt,
      },
      create: {
        id: conversation.id,
        businessId: conversation.businessId,
        updatedAt: conversation.updatedAt,
      },
    });

    for (const participant of conversation.participants) {
      await prisma.conversationParticipant.upsert({
        where: {
          conversationId_userId: {
            conversationId: conversation.id,
            userId: participant.userId,
          },
        },
        update: { lastReadAt: participant.lastReadAt },
        create: {
          conversationId: conversation.id,
          userId: participant.userId,
          lastReadAt: participant.lastReadAt,
        },
      });
    }

    for (const message of conversation.messages) {
      await prisma.message.upsert({
        where: { id: message.id },
        update: {
          content: message.content,
          senderId: message.senderId,
          createdAt: message.createdAt,
        },
        create: {
          id: message.id,
          conversationId: conversation.id,
          senderId: message.senderId,
          content: message.content,
          createdAt: message.createdAt,
        },
      });
    }
  }
}

function emailDistanceKm(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

async function seedCommerce(users: {
  demo: string;
  awa: string;
  kevin: string;
  lea: string;
}) {
  const products = [
    {
      id: "seed_prod_cafe_brunch",
      businessId: "seed_biz_cafe_wouri",
      name: "Brunch complet",
      description:
        "Formule salée et sucrée : œufs, viennoiseries, fruits frais et boisson chaude au choix.",
      category: "Restauration",
      price: 7500,
    },
    {
      id: "seed_prod_cafe_cafe",
      businessId: "seed_biz_cafe_wouri",
      name: "Café de spécialité",
      description: "Café filtre ou espresso préparé avec des grains torréfiés localement.",
      category: "Boissons",
      price: 1500,
    },
    {
      id: "seed_prod_cafe_patisserie",
      businessId: "seed_biz_cafe_wouri",
      name: "Pâtisserie du jour",
      description: "La douceur maison du jour, à découvrir en vitrine.",
      category: "Pâtisserie",
      price: 2000,
    },
    {
      id: "seed_prod_atelier_veste",
      businessId: "seed_biz_atelier_nkolo",
      name: "Veste tissée main",
      description: "Pièce unique en pagne tissé, coupe ajustée et finitions sur mesure.",
      category: "Mode",
      price: 25000,
    },
    {
      id: "seed_prod_tech_ecran",
      businessId: "seed_biz_tech_bonanjo",
      name: "Réparation écran smartphone",
      description: "Remplacement d'écran sous 48h avec pièces de qualité.",
      category: "Services",
      price: 15000,
    },
    {
      id: "seed_prod_beaute_soin",
      businessId: "seed_biz_beaute_mboa",
      name: "Soin éclat visage",
      description: "Rituel naturel nettoyage, gommage et masque hydratant.",
      category: "Beauté",
      price: 12000,
    },
    {
      id: "seed_prod_boulangerie_pain",
      businessId: "seed_biz_boulangerie_sawa",
      name: "Pain artisanal",
      description: "Pain au levain cuit chaque matin, croûte dorée et mie moelleuse.",
      category: "Boulangerie",
      price: 500,
    },
    {
      id: "seed_prod_boulangerie_croissant",
      businessId: "seed_biz_boulangerie_sawa",
      name: "Croissant pur beurre",
      description: "Viennoiserie feuilletée préparée sur place.",
      category: "Boulangerie",
      price: 300,
    },
    {
      id: "seed_prod_panier_fruits",
      businessId: "seed_biz_panier_kephale",
      name: "Panier de fruits frais",
      description: "Un assortiment de fruits de saison sélectionnés au marché de Médine.",
      category: "Alimentation",
      price: 5000,
    },
    {
      id: "seed_prod_demo_tshirt",
      businessId: "seed_biz_demo_shop",
      name: "T-shirt e-Kephale",
      description: "T-shirt coton aux couleurs d'e-Kephale, disponible en plusieurs tailles.",
      category: "Mode",
      price: 8000,
    },
    {
      id: "seed_prod_panier_legumes",
      businessId: "seed_biz_panier_kephale",
      name: "Panier de légumes du terroir",
      description: "Légumes frais du jour, idéal pour les repas de la semaine.",
      category: "Alimentation",
      price: 4500,
    },
  ];

  for (const product of products) {
    await prisma.product.upsert({
      where: { id: product.id },
      update: { ...product, isAvailable: true },
      create: { ...product, isAvailable: true },
    });
  }

  // Léa est livreuse pour deux boutiques d'Awa.
  await prisma.deliveryProfile.upsert({
    where: { userId: users.lea },
    update: { isActive: true, vehicle: "Scooter" },
    create: { userId: users.lea, vehicle: "Scooter" },
  });

  const deliverers = [
    {
      id: "seed_deliverer_lea_cafe",
      businessId: "seed_biz_cafe_wouri",
      userId: users.lea,
      name: "Léa Tchoumi",
      phone: "+22370000004",
      matricule: "LK7P2",
    },
    {
      id: "seed_deliverer_lea_panier",
      businessId: "seed_biz_panier_kephale",
      userId: users.lea,
      name: "Léa Tchoumi",
      phone: "+22370000004",
      matricule: "P4N13",
    },
    {
      id: "seed_deliverer_unlinked_cafe",
      businessId: "seed_biz_cafe_wouri",
      userId: null,
      name: "Moussa Traoré",
      phone: "+22370000009",
      matricule: "M7K2T",
    },
  ];

  for (const deliverer of deliverers) {
    await prisma.deliverer.upsert({
      where: { id: deliverer.id },
      update: deliverer,
      create: deliverer,
    });
  }

  // Reels de démonstration reliés à des produits (bouton « Passer la commande »).
  const reelProducts: Array<[string, string]> = [
    ["seed_reel_1", "seed_prod_cafe_brunch"],
    ["seed_reel_2", "seed_prod_atelier_veste"],
    ["seed_reel_3", "seed_prod_beaute_soin"],
    ["seed_reel_4", "seed_prod_tech_ecran"],
    ["seed_reel_5", "seed_prod_boulangerie_pain"],
    ["seed_reel_6", "seed_prod_demo_tshirt"],
  ];
  for (const [reelId, productId] of reelProducts) {
    await prisma.reel.update({
      where: { id: reelId },
      data: { productId },
    });
  }

  const cafe = {
    latitude: 12.6485,
    longitude: -8.023,
  };
  const cafeDelivery = { latitude: 12.654, longitude: -8.0105 };
  const cafeDistance = emailDistanceKm(cafe, cafeDelivery);
  const cafeFee =
    Math.round((500 + 200 * cafeDistance) / 25) * 25;

  const panier = { latitude: 12.6468, longitude: -7.9865 };
  const panierDelivery = { latitude: 12.642, longitude: -8.0125 };
  const panierDistance = emailDistanceKm(panier, panierDelivery);

  const orders = [
    {
      id: "seed_order_cafe",
      reference: "EK-SEED01",
      customerId: users.demo,
      businessId: "seed_biz_cafe_wouri",
      deliveryBilling: "AUTOMATIC" as const,
      subtotal: 10500,
      deliveryFee: cafeFee,
      total: 10500 + cafeFee,
      deliveryAddress: "Rue 234, Hamdallaye ACI 2000",
      deliveryCity: "Bamako",
      deliveryPhone: "+22370000001",
      deliveryNote: "Appeler à l'arrivée, portail noir.",
      deliveryLatitude: cafeDelivery.latitude,
      deliveryLongitude: cafeDelivery.longitude,
      distanceKm: cafeDistance,
      createdAt: minutesAgo(12),
      items: [
        {
          id: "seed_order_item_1",
          productId: "seed_prod_cafe_brunch",
          name: "Brunch complet",
          unitPrice: 7500,
          quantity: 1,
        },
        {
          id: "seed_order_item_2",
          productId: "seed_prod_cafe_cafe",
          name: "Café de spécialité",
          unitPrice: 1500,
          quantity: 2,
        },
      ],
    },
    {
      id: "seed_order_panier",
      reference: "EK-SEED02",
      customerId: users.demo,
      businessId: "seed_biz_panier_kephale",
      deliveryBilling: "MANUAL" as const,
      subtotal: 5000,
      deliveryFee: null,
      total: 5000,
      deliveryAddress: "Avenue de l'Indépendance, Niaréla",
      deliveryCity: "Bamako",
      deliveryPhone: "+22370000001",
      deliveryNote: "Devant la pharmacie.",
      deliveryLatitude: panierDelivery.latitude,
      deliveryLongitude: panierDelivery.longitude,
      distanceKm: panierDistance,
      createdAt: minutesAgo(6),
      items: [
        {
          id: "seed_order_item_3",
          productId: "seed_prod_panier_fruits",
          name: "Panier de fruits frais",
          unitPrice: 5000,
          quantity: 1,
        },
      ],
    },
  ];

  for (const order of orders) {
    const { items, ...orderData } = order;
    await prisma.deliveryOrder.upsert({
      where: { id: order.id },
      update: {
        ...orderData,
        status: "PENDING",
        delivererId: null,
        acceptedAt: null,
        atBusinessAt: null,
        inTransitAt: null,
        arrivedAt: null,
        deliveredAt: null,
        completedAt: null,
        cancelledAt: null,
        cancelReason: null,
      },
      create: {
        ...orderData,
        status: "PENDING",
      },
    });
    await prisma.orderItem.deleteMany({ where: { orderId: order.id } });
    await prisma.orderItem.createMany({
      data: items.map((item) => ({ ...item, orderId: order.id })),
    });
  }
}

async function main() {
  console.log("→ Seed e-Kephale : démarrage…");
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);
  const users = await seedUsers(passwordHash);
  await seedBusinesses(users);
  await seedReels(users);
  await seedFollows(users);
  await seedConversations(users);
  await seedCommerce(users);
  console.log("✓ Seed terminé.");
  console.log("  Compte démo : demo@ekephale.app ou +22370000001 / Demo1234!");
  console.log(
    "  Livreuse démo : lea@ekephale.app (+22370000004) — matricules LK7P2 et P4N13.",
  );
}

main()
  .catch((error) => {
    console.error("✗ Seed échoué :", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
