const { addonBuilder, serveHTTP } = require("stremio-addon-sdk");

const CINEMETA = "https://v3-cinemeta.strem.io";
const PAGE_SIZE = 100;
const MAX_PAGES = 40;
const TIME_BUDGET_MS = 12000;
const CACHE_MS = 6 * 60 * 60 * 1000;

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

async function getFiltered(type, genre, year) {
  const key = `${type}|${genre || "*"}|${year}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.time < CACHE_MS) return hit.metas;

  const started = Date.now();
  const seen = new Set();
  const all = [];
  let skip = 0;
  for (let page = 0; page < MAX_PAGES; page++) {
    if (Date.now() - started > TIME_BUDGET_MS) break;
    const url = skip === 0
      ? `${CINEMETA}/catalog/${type}/year/genre=${year}.json`
      : `${CINEMETA}/catalog/${type}/year/genre=${year}&skip=${skip}.json`;
    let data = null;
    try { data = await fetchJson(url); } catch (e) { break; }
    if (!data || !data.metas || data.metas.length === 0) break;
    let added = 0;
    for (const m of data.metas) {
      if (!seen.has(m.id)) { seen.add(m.id); all.push(m); added++; }
    }
    if (added === 0) break;
    skip += data.metas.length;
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
