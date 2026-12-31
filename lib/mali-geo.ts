/**
 * Données géographiques auto-hébergées de la carte du Mali.
 *
 * - Limites nationales et régions : geoBoundaries (gbOpen, MLI, CC BY 4.0),
 *   simplifiées localement pour un chargement rapide.
 * - Réseau routier national et rues de Bamako : OpenStreetMap (ODbL 1.0),
 *   extraits via l'API Overpass puis simplifiés et embarqués localement.
 * - Fleuves, villes et repères : données approximatives embarquées dans
 *   l'application (aucune tuile ni service de fond de carte externe).
 *
 * Les coordonnées des routes et rivières sont au format Leaflet
 * `[latitude, longitude]`. Les GeoJSON conservent l'ordre standard `[lon, lat]`.
 */
import type { FeatureCollection } from "geojson";

import maliBoundaries from "@/lib/data/mali-boundaries.json";
import maliRoadsData from "@/lib/data/mali-roads.json";

export const MALI_BOUNDARY = maliBoundaries.boundary as unknown as FeatureCollection;
export const MALI_REGIONS = maliBoundaries.regions as unknown as FeatureCollection;

export const MALI_CENTER: [number, number] = [17.2, -4.0];
export const MALI_ZOOM = 5;
/** Cadrage autorisé : Mali et pays voisins immédiats. */
export const MALI_MAX_BOUNDS: [[number, number], [number, number]] = [
  [7.5, -16.0],
  [28.0, 8.0],
];
export const MALI_FIT_BOUNDS: [[number, number], [number, number]] = [
  [10.0, -12.4],
  [25.1, 4.4],
];

export interface MaliCity {
  name: string;
  latitude: number;
  longitude: number;
  /** Les villes majeures affichent toujours leur nom. */
  major?: boolean;
  /** Capitale nationale (marqueur et libellé renforcés). */
  capital?: boolean;
  region?: string;
}

export const MALI_CITIES: MaliCity[] = [
  { name: "Bamako", latitude: 12.6392, longitude: -8.0029, major: true, capital: true, region: "Bamako" },
  { name: "Kayes", latitude: 14.4469, longitude: -11.4445, major: true, region: "Kayes" },
  { name: "Koulikoro", latitude: 12.8627, longitude: -7.5599, major: true, region: "Koulikoro" },
  { name: "Sikasso", latitude: 11.3176, longitude: -5.6667, major: true, region: "Sikasso" },
  { name: "Ségou", latitude: 13.4317, longitude: -6.2157, major: true, region: "Ségou" },
  { name: "Mopti", latitude: 14.4843, longitude: -4.1829, major: true, region: "Mopti" },
  { name: "Tombouctou", latitude: 16.7735, longitude: -3.0074, major: true, region: "Tombouctou" },
  { name: "Gao", latitude: 16.2717, longitude: -0.0447, major: true, region: "Gao" },
  { name: "Kidal", latitude: 18.4411, longitude: 1.4078, major: true, region: "Kidal" },

  { name: "Kati", latitude: 12.7441, longitude: -8.0726 },
  { name: "Kita", latitude: 13.0383, longitude: -9.4875 },
  { name: "Nioro du Sahel", latitude: 15.2306, longitude: -9.5928 },
  { name: "Yélimané", latitude: 15.1187, longitude: -10.5779 },
  { name: "Diéma", latitude: 14.5419, longitude: -9.1925 },
  { name: "Nara", latitude: 15.1687, longitude: -7.2894 },
  { name: "Banamba", latitude: 13.5477, longitude: -7.4481 },
  { name: "Kangaba", latitude: 11.9333, longitude: -8.4167 },
  { name: "Niono", latitude: 14.2517, longitude: -5.9817 },
  { name: "Macina", latitude: 13.9631, longitude: -5.3572 },
  { name: "San", latitude: 13.2978, longitude: -4.8986 },
  { name: "Djenné", latitude: 13.9061, longitude: -4.5547 },
  { name: "Bandiagara", latitude: 14.3501, longitude: -3.6104 },
  { name: "Bankass", latitude: 14.0781, longitude: -3.5197 },
  { name: "Koro", latitude: 14.0714, longitude: -3.0722 },
  { name: "Douentza", latitude: 15.0025, longitude: -3.0331 },
  { name: "Koutiala", latitude: 12.3917, longitude: -5.4644 },
  { name: "Bougouni", latitude: 11.4177, longitude: -7.4832 },
  { name: "Yanfolila", latitude: 11.1833, longitude: -8.15 },
  { name: "Kolondiéba", latitude: 11.0833, longitude: -6.9 },
  { name: "Kadiolo", latitude: 10.55, longitude: -5.7667 },
  { name: "Goundam", latitude: 16.4145, longitude: -3.6704 },
  { name: "Diré", latitude: 16.25, longitude: -3.4 },
  { name: "Niafunké", latitude: 15.9269, longitude: -3.9906 },
  { name: "Gourma-Rharous", latitude: 16.8714, longitude: -1.9231 },
  { name: "Bourem", latitude: 16.9644, longitude: -0.3514 },
  { name: "Ansongo", latitude: 15.6594, longitude: -0.5028 },
  { name: "Ménaka", latitude: 15.9182, longitude: -2.4017 },
  { name: "Aguelhok", latitude: 19.4656, longitude: 0.8608 },
  { name: "Tessalit", latitude: 20.2014, longitude: 1.0125 },
  { name: "Taoudénit", latitude: 22.6734, longitude: -3.9796 },
];

/** Classes de routes du fond de carte (données OpenStreetMap embarquées). */
export type MaliRoadClass =
  | "trunk"
  | "primary"
  | "secondary"
  | "tertiary"
  | "local";

export interface MaliRoad {
  /** Classe de la route. */
  c: MaliRoadClass;
  /** Points [latitude, longitude]. */
  p: [number, number][];
}

/** Réseau routier réel (routes nationales et rues de Bamako), OpenStreetMap ODbL. */
export const MALI_ROADS: MaliRoad[] = (
  maliRoadsData as unknown as { roads: MaliRoad[] }
).roads;

export interface MaliLine {
  name: string;
  coordinates: [number, number][];
}

/** Fleuves et principaux cours d'eau (tracés indicatifs). */
export const MALI_RIVERS: MaliLine[] = [
  {
    name: "Niger",
    coordinates: [
      [11.9, -8.65],
      [12.12, -8.44],
      [12.36, -8.2],
      [12.6392, -8.0029],
      [12.78, -7.76],
      [12.8627, -7.5599],
      [13.08, -7.08],
      [13.28, -6.62],
      [13.4317, -6.2157],
      [13.68, -5.74],
      [13.9631, -5.3572],
      [14.04, -4.92],
      [13.9061, -4.5547],
      [14.1, -4.3],
      [14.4843, -4.1829],
      [14.78, -4.02],
      [15.2, -3.82],
      [15.58, -3.88],
      [15.9269, -3.9906],
      [16.2, -3.64],
      [16.45, -3.3],
      [16.68, -3.02],
      [16.78, -2.58],
      [16.84, -2.08],
      [16.94, -1.46],
      [17.02, -0.86],
      [16.9644, -0.3514],
      [16.62, -0.1],
      [16.2717, -0.0447],
      [15.96, -0.24],
      [15.6594, -0.5028],
      [15.42, -0.74],
      [15.28, -1.14],
    ],
  },
  {
    name: "Bani",
    coordinates: [
      [12.36, -5.48],
      [12.72, -5.18],
      [13.05, -4.84],
      [13.42, -4.72],
      [13.74, -4.62],
      [13.9061, -4.5547],
      [14.12, -4.36],
    ],
  },
  {
    name: "Sénégal",
    coordinates: [
      [12.9, -11.25],
      [13.42, -11.06],
      [13.79, -10.8],
      [14.08, -11.12],
      [14.28, -11.36],
      [14.4469, -11.4445],
      [14.72, -11.56],
      [15.02, -11.72],
    ],
  },
];

export const MALI_NEIGHBORS: Array<{ name: string; latitude: number; longitude: number }> = [
  { name: "Mauritanie", latitude: 18.6, longitude: -10.9 },
  { name: "Algérie", latitude: 22.9, longitude: 2.4 },
  { name: "Niger", latitude: 14.9, longitude: 3.6 },
  { name: "Burkina Faso", latitude: 12.1, longitude: -1.7 },
  { name: "Côte d'Ivoire", latitude: 10.35, longitude: -5.5 },
  { name: "Guinée", latitude: 10.7, longitude: -10.4 },
  { name: "Sénégal", latitude: 15.55, longitude: -13.8 },
];

/** Lignes de repère (graticule) pour l'habillage moderne de la carte. */
export const MALI_GRATICULE: [number, number][][] = [
  ...[-12, -8, -4, 0, 4].map(
    (lon): [number, number][] => [
      [10.2, lon],
      [25.0, lon],
    ],
  ),
  ...[12, 16, 20, 24].map(
    (lat): [number, number][] => [
      [lat, -12.3],
      [lat, 4.3],
    ],
  ),
];

/** Emprises urbaines indicatives pour teinter les principales villes. */
export interface MaliUrbanArea {
  name: string;
  latitude: number;
  longitude: number;
  radiusM: number;
}

export const MALI_URBAN_AREAS: MaliUrbanArea[] = [
  { name: "Bamako", latitude: 12.649, longitude: -7.98, radiusM: 11000 },
  { name: "Kati", latitude: 12.7441, longitude: -8.0726, radiusM: 3500 },
  { name: "Koulikoro", latitude: 12.8627, longitude: -7.5599, radiusM: 3200 },
  { name: "Kayes", latitude: 14.4469, longitude: -11.4445, radiusM: 4200 },
  { name: "Sikasso", latitude: 11.3176, longitude: -5.6667, radiusM: 4500 },
  { name: "Ségou", latitude: 13.4317, longitude: -6.2157, radiusM: 4800 },
  { name: "Mopti", latitude: 14.4843, longitude: -4.1829, radiusM: 4000 },
  { name: "Tombouctou", latitude: 16.7735, longitude: -3.0074, radiusM: 3200 },
  { name: "Gao", latitude: 16.2717, longitude: -0.0447, radiusM: 3800 },
  { name: "Kidal", latitude: 18.4411, longitude: 1.4078, radiusM: 2200 },
];

/** Quartiers visibles à fort zoom (recherche et repérage à Bamako). */
export const MALI_NEIGHBORHOODS: Array<{
  name: string;
  latitude: number;
  longitude: number;
  /** Quartiers affichés dès le zoom ville intermédiaire. */
  major?: boolean;
}> = [
  { name: "Hamdallaye ACI 2000", latitude: 12.654, longitude: -8.03, major: true },
  { name: "Badalabougou", latitude: 12.6235, longitude: -7.993, major: true },
  { name: "Hippodrome", latitude: 12.6335, longitude: -8.017, major: true },
  { name: "Bamako Coura", latitude: 12.6398, longitude: -7.988, major: true },
  { name: "Lafiabougou", latitude: 12.662, longitude: -7.9875, major: true },
  { name: "Médine", latitude: 12.6468, longitude: -7.9865, major: true },
  { name: "Torokorobougou", latitude: 12.629, longitude: -7.975 },
  { name: "Kalaban Coro", latitude: 12.6, longitude: -7.96, major: true },
  { name: "Sabalibougou", latitude: 12.61, longitude: -8.02, major: true },
  { name: "Niamakoro", latitude: 12.61, longitude: -7.97, major: true },
  { name: "Koulouba", latitude: 12.65, longitude: -8.01 },
  { name: "Missira", latitude: 12.645, longitude: -8.01 },
  { name: "Quinzambougou", latitude: 12.645, longitude: -7.985 },
  { name: "Dar Salam", latitude: 12.66, longitude: -8.02 },
  { name: "Djicoroni Para", latitude: 12.62, longitude: -8.02 },
  { name: "Sotuba", latitude: 12.66, longitude: -7.95 },
  { name: "Sébenikoro", latitude: 12.63, longitude: -8.05 },
  { name: "Baco Djicoroni", latitude: 12.64, longitude: -8.06 },
  { name: "Banankabougou", latitude: 12.67, longitude: -7.97 },
  { name: "Niamana", latitude: 12.62, longitude: -8.05 },
];

/** Noms des principaux cours d'eau affichés à partir d'un zoom moyen. */
export const MALI_RIVER_LABELS: Array<{
  name: string;
  latitude: number;
  longitude: number;
}> = [
  { name: "Niger", latitude: 15.52, longitude: -3.86 },
  { name: "Bani", latitude: 13.65, longitude: -4.68 },
  { name: "Sénégal", latitude: 14.28, longitude: -11.36 },
];
