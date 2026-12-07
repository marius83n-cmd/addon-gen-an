const { addonBuilder, serveHTTP } = require("stremio-addon-sdk");

const CINEMETA = "https://v3-cinemeta.strem.io";
const PAGE_SIZE = 100;     // cat intoarce Cinemeta pe pagina
const MAX_PAGES = 8;       // maxim 800 titluri scanate per an
const CACHE_MS = 6 * 60 * 60 * 1000; // 6 ore

const GENRES = [
  "Action", "Adventure", "Animation", "Biography", "Comedy", "Crime",
  "Documentary", "Drama", "Family", "Fantasy", "History", "Horror",
  "Music", "Mystery", "Romance", "Sci-Fi", "Sport", "Thriller", "War", "Western"
];

const thisYear = new Date().getFullYear();
const YEARS = Array.from({ length: thisYear - 1950 + 1 }, (_, i) => String(thisYear - i));

const manifest = {
  id: "community.gen.an.catalog",
  version: "1.0.0",
  name: "Gen si An",
  description: "Filme si seriale filtrate dupa gen si an.",
  resources: ["catalog"],
  types: ["movie", "series"],
  idPrefixes: ["tt"],
  catalogs: [
    {
      type: "movie",
      id: "genre-year-movie",
      name: "Filme dupa gen si an",
      extra: [
        { name: "genre", options: GENRES, isRequired: false },
        { name: "year", options: YEARS, isRequired: false },
        { name: "skip", isRequired: false }
      ]
    },
    {
      type: "series",
      id: "genre-year-series",
      name: "Seriale dupa gen si an",
      extra: [
        { name: "genre", options: GENRES, isRequired: false },
        { name: "year", options: YEARS, isRequired: false },
        { name: "skip", isRequired: false }
      ]
    }
  ]
};

const builder = new addonBuilder(manifest);
const cache = new Map();

async function fetchJson(url) {
  const res = await fetch(url, { headers: { "User-Agent": "gen-an-addon" } });
  if (!res.ok) return null;
  return res.json();
}

function hasGenre(meta, genre) {
  const list = meta.genres || meta.genre || [];
  return list.some((g) => String(g).toLowerCase() === genre.toLowerCase());
}

// Scaneaza catalogul pe an din Cinemeta si pastreaza doar genul cerut.
async function getFiltered(type, genre, year) {
  const key = `${type}|${genre || "*"}|${year}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.time < CACHE_MS) return hit.metas;

  const all = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const skip = page * PAGE_SIZE;
    const url = skip === 0
      ? `${CINEMETA}/catalog/${type}/year/genre=${year}.json`
      : `${CINEMETA}/catalog/${type}/year/genre=${year}&skip=${skip}.json`;
    const data = await fetchJson(url);
    if (!data || !data.metas || data.metas.length === 0) break;
    all.push(...data.metas);
    if (data.metas.length < PAGE_SIZE) break;
  }

  const metas = genre ? all.filter((m) => hasGenre(m, genre)) : all;
  cache.set(key, { time: Date.now(), metas });
  return metas;
}

builder.defineCatalogHandler(async ({ type, extra }) => {
  try {
    const genre = extra && extra.genre;
    const year = (extra && extra.year) || String(thisYear);
    const skip = parseInt((extra && extra.skip) || "0", 10) || 0;
    const metas = await getFiltered(type, genre, year);
    return { metas: metas.slice(skip, skip + PAGE_SIZE) };
  } catch (e) {
    console.error(e);
    return { metas: [] };
  }
});

const port = process.env.PORT || 7000;
serveHTTP(builder.getInterface(), { port });
console.log(`Addon pornit pe portul ${port}`);
