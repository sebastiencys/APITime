export interface CityEntry {
  slug: string;
  name: string;
  country: string;
  region: 'Europe' | 'Amériques' | 'Asie' | 'Afrique' | 'Océanie' | 'Moyen-Orient';
  timezone: string;
  lat: number;
  lon: number;
  aliases?: string[];
}

export const WORLD_CITIES: CityEntry[] = [
  { slug: 'paris', name: 'Paris', country: 'France', region: 'Europe', timezone: 'Europe/Paris', lat: 48.8566, lon: 2.3522, aliases: ['fr', 'france', 'cet', 'cest'] },
  { slug: 'lyon', name: 'Lyon', country: 'France', region: 'Europe', timezone: 'Europe/Paris', lat: 45.7640, lon: 4.8357 },
  { slug: 'marseille', name: 'Marseille', country: 'France', region: 'Europe', timezone: 'Europe/Paris', lat: 43.2965, lon: 5.3698 },
  { slug: 'london', name: 'Londres', country: 'Royaume-Uni', region: 'Europe', timezone: 'Europe/London', lat: 51.5072, lon: -0.1276, aliases: ['london', 'uk', 'gmt', 'bst'] },
  { slug: 'brussels', name: 'Bruxelles', country: 'Belgique', region: 'Europe', timezone: 'Europe/Brussels', lat: 50.8503, lon: 4.3517, aliases: ['brussels'] },
  { slug: 'geneva', name: 'Genève', country: 'Suisse', region: 'Europe', timezone: 'Europe/Zurich', lat: 46.2044, lon: 6.1432, aliases: ['geneva', 'zurich', 'suisse'] },
  { slug: 'berlin', name: 'Berlin', country: 'Allemagne', region: 'Europe', timezone: 'Europe/Berlin', lat: 52.5200, lon: 13.4050, aliases: ['munich', 'francfort'] },
  { slug: 'madrid', name: 'Madrid', country: 'Espagne', region: 'Europe', timezone: 'Europe/Madrid', lat: 40.4168, lon: -3.7038, aliases: ['barcelone', 'barcelona'] },
  { slug: 'rome', name: 'Rome', country: 'Italie', region: 'Europe', timezone: 'Europe/Rome', lat: 41.9028, lon: 12.4964, aliases: ['milan'] },
  { slug: 'lisbon', name: 'Lisbonne', country: 'Portugal', region: 'Europe', timezone: 'Europe/Lisbon', lat: 38.7223, lon: -9.1393, aliases: ['lisbon'] },
  { slug: 'amsterdam', name: 'Amsterdam', country: 'Pays-Bas', region: 'Europe', timezone: 'Europe/Amsterdam', lat: 52.3676, lon: 4.9041 },
  { slug: 'stockholm', name: 'Stockholm', country: 'Suède', region: 'Europe', timezone: 'Europe/Stockholm', lat: 59.3293, lon: 18.0686 },
  { slug: 'athens', name: 'Athènes', country: 'Grèce', region: 'Europe', timezone: 'Europe/Athens', lat: 37.9838, lon: 23.7275, aliases: ['athens'] },
  { slug: 'istanbul', name: 'Istanbul', country: 'Turquie', region: 'Europe', timezone: 'Europe/Istanbul', lat: 41.0082, lon: 28.9784 },
  { slug: 'moscow', name: 'Moscou', country: 'Russie', region: 'Europe', timezone: 'Europe/Moscow', lat: 55.7558, lon: 37.6173, aliases: ['moscow'] },
  { slug: 'reykjavik', name: 'Reykjavik', country: 'Islande', region: 'Europe', timezone: 'Atlantic/Reykjavik', lat: 64.1466, lon: -21.9426 },

  { slug: 'new-york', name: 'New York', country: 'États-Unis', region: 'Amériques', timezone: 'America/New_York', lat: 40.7128, lon: -74.0060, aliases: ['nyc', 'est', 'edt', 'boston', 'miami'] },
  { slug: 'montreal', name: 'Montréal', country: 'Canada', region: 'Amériques', timezone: 'America/Toronto', lat: 45.5017, lon: -73.5673, aliases: ['montreal', 'toronto', 'quebec', 'ottawa'] },
  { slug: 'chicago', name: 'Chicago', country: 'États-Unis', region: 'Amériques', timezone: 'America/Chicago', lat: 41.8781, lon: -87.6298, aliases: ['cst', 'cdt', 'dallas', 'houston'] },
  { slug: 'denver', name: 'Denver', country: 'États-Unis', region: 'Amériques', timezone: 'America/Denver', lat: 39.7392, lon: -104.9903, aliases: ['mst', 'mdt'] },
  { slug: 'los-angeles', name: 'Los Angeles', country: 'États-Unis', region: 'Amériques', timezone: 'America/Los_Angeles', lat: 34.0522, lon: -118.2437, aliases: ['la', 'pst', 'pdt', 'san francisco', 'seattle'] },
  { slug: 'vancouver', name: 'Vancouver', country: 'Canada', region: 'Amériques', timezone: 'America/Vancouver', lat: 49.2827, lon: -123.1207 },
  { slug: 'mexico-city', name: 'Mexico', country: 'Mexique', region: 'Amériques', timezone: 'America/Mexico_City', lat: 19.4326, lon: -99.1332 },
  { slug: 'bogota', name: 'Bogota', country: 'Colombie', region: 'Amériques', timezone: 'America/Bogota', lat: 4.7110, lon: -74.0721 },
  { slug: 'lima', name: 'Lima', country: 'Pérou', region: 'Amériques', timezone: 'America/Lima', lat: -12.0464, lon: -77.0428 },
  { slug: 'sao-paulo', name: 'São Paulo', country: 'Brésil', region: 'Amériques', timezone: 'America/Sao_Paulo', lat: -23.5505, lon: -46.6333, aliases: ['sao paulo', 'rio', 'brt'] },
  { slug: 'buenos-aires', name: 'Buenos Aires', country: 'Argentine', region: 'Amériques', timezone: 'America/Argentina/Buenos_Aires', lat: -34.6037, lon: -58.3816 },
  { slug: 'santiago', name: 'Santiago', country: 'Chili', region: 'Amériques', timezone: 'America/Santiago', lat: -33.4489, lon: -70.6693 },

  { slug: 'tokyo', name: 'Tokyo', country: 'Japon', region: 'Asie', timezone: 'Asia/Tokyo', lat: 35.6762, lon: 139.6503, aliases: ['jst', 'osaka', 'kyoto', 'japon'] },
  { slug: 'seoul', name: 'Séoul', country: 'Corée du Sud', region: 'Asie', timezone: 'Asia/Seoul', lat: 37.5665, lon: 126.9780, aliases: ['seoul', 'kst'] },
  { slug: 'shanghai', name: 'Shanghai', country: 'Chine', region: 'Asie', timezone: 'Asia/Shanghai', lat: 31.2304, lon: 121.4737, aliases: ['pekin', 'beijing', 'chine'] },
  { slug: 'hong-kong', name: 'Hong Kong', country: 'Chine', region: 'Asie', timezone: 'Asia/Hong_Kong', lat: 22.3193, lon: 114.1694, aliases: ['hk'] },
  { slug: 'taipei', name: 'Taipei', country: 'Taïwan', region: 'Asie', timezone: 'Asia/Taipei', lat: 25.0330, lon: 121.5654 },
  { slug: 'singapore', name: 'Singapour', country: 'Singapour', region: 'Asie', timezone: 'Asia/Singapore', lat: 1.3521, lon: 103.8198, aliases: ['singapore', 'sgt'] },
  { slug: 'bangkok', name: 'Bangkok', country: 'Thaïlande', region: 'Asie', timezone: 'Asia/Bangkok', lat: 13.7563, lon: 100.5018 },
  { slug: 'jakarta', name: 'Jakarta', country: 'Indonésie', region: 'Asie', timezone: 'Asia/Jakarta', lat: -6.2088, lon: 106.8456 },
  { slug: 'mumbai', name: 'Mumbai', country: 'Inde', region: 'Asie', timezone: 'Asia/Kolkata', lat: 19.0760, lon: 72.8777, aliases: ['delhi', 'bangalore', 'ist', 'kolkata'] },
  { slug: 'kathmandu', name: 'Katmandou', country: 'Népal', region: 'Asie', timezone: 'Asia/Kathmandu', lat: 27.7172, lon: 85.3240 },

  { slug: 'dubai', name: 'Dubaï', country: 'Émirats arabes unis', region: 'Moyen-Orient', timezone: 'Asia/Dubai', lat: 25.2048, lon: 55.2708, aliases: ['dubai', 'abu dhabi'] },
  { slug: 'riyadh', name: 'Riyad', country: 'Arabie saoudite', region: 'Moyen-Orient', timezone: 'Asia/Riyadh', lat: 24.7136, lon: 46.6753 },
  { slug: 'tel-aviv', name: 'Tel Aviv', country: 'Israël', region: 'Moyen-Orient', timezone: 'Asia/Jerusalem', lat: 32.0853, lon: 34.7818 },
  { slug: 'tehran', name: 'Téhéran', country: 'Iran', region: 'Moyen-Orient', timezone: 'Asia/Tehran', lat: 35.6892, lon: 51.3890 },

  { slug: 'casablanca', name: 'Casablanca', country: 'Maroc', region: 'Afrique', timezone: 'Africa/Casablanca', lat: 33.5731, lon: -7.5898, aliases: ['rabat', 'maroc'] },
  { slug: 'algiers', name: 'Alger', country: 'Algérie', region: 'Afrique', timezone: 'Africa/Algiers', lat: 36.7538, lon: 3.0588, aliases: ['algiers'] },
  { slug: 'tunis', name: 'Tunis', country: 'Tunisie', region: 'Afrique', timezone: 'Africa/Tunis', lat: 36.8065, lon: 10.1815 },
  { slug: 'dakar', name: 'Dakar', country: 'Sénégal', region: 'Afrique', timezone: 'Africa/Dakar', lat: 14.7167, lon: -17.4677 },
  { slug: 'abidjan', name: 'Abidjan', country: 'Côte d’Ivoire', region: 'Afrique', timezone: 'Africa/Abidjan', lat: 5.3599, lon: -4.0082 },
  { slug: 'cairo', name: 'Le Caire', country: 'Égypte', region: 'Afrique', timezone: 'Africa/Cairo', lat: 30.0444, lon: 31.2357, aliases: ['cairo'] },
  { slug: 'lagos', name: 'Lagos', country: 'Nigeria', region: 'Afrique', timezone: 'Africa/Lagos', lat: 6.5244, lon: 3.3792 },
  { slug: 'nairobi', name: 'Nairobi', country: 'Kenya', region: 'Afrique', timezone: 'Africa/Nairobi', lat: -1.2921, lon: 36.8219 },
  { slug: 'johannesburg', name: 'Johannesburg', country: 'Afrique du Sud', region: 'Afrique', timezone: 'Africa/Johannesburg', lat: -26.2041, lon: 28.0473 },

  { slug: 'sydney', name: 'Sydney', country: 'Australie', region: 'Océanie', timezone: 'Australia/Sydney', lat: -33.8688, lon: 151.2093, aliases: ['melbourne', 'aest', 'aedt'] },
  { slug: 'perth', name: 'Perth', country: 'Australie', region: 'Océanie', timezone: 'Australia/Perth', lat: -31.9505, lon: 115.8605 },
  { slug: 'auckland', name: 'Auckland', country: 'Nouvelle-Zélande', region: 'Océanie', timezone: 'Pacific/Auckland', lat: -36.8509, lon: 174.7645, aliases: ['nzst', 'wellington'] },
  { slug: 'noumea', name: 'Nouméa', country: 'Nouvelle-Calédonie', region: 'Océanie', timezone: 'Pacific/Noumea', lat: -22.2758, lon: 166.4580 },
  { slug: 'papeete', name: 'Papeete', country: 'Polynésie française', region: 'Océanie', timezone: 'Pacific/Tahiti', lat: -17.5516, lon: -149.5585, aliases: ['tahiti'] },
  { slug: 'honolulu', name: 'Honolulu', country: 'États-Unis', region: 'Océanie', timezone: 'Pacific/Honolulu', lat: 21.3069, lon: -157.8583, aliases: ['hawaii', 'hst'] },
  { slug: 'utc', name: 'UTC (Temps Universel Coordonné)', country: 'Référence mondiale', region: 'Europe', timezone: 'UTC', lat: 51.4779, lon: 0.0, aliases: ['gmt', 'zulu', 'universal'] },
];

export const DEFAULT_PINNED_SLUGS = [
  'paris',
  'new-york',
  'sao-paulo',
  'cairo',
  'tokyo',
  'sydney',
];
