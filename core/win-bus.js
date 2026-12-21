// Nieuwe Google Sheets-bus (WinBus) met lokale cache voor MijnWindowsOS.
const GOOGLE_WEBAPP_URL = "https://script.google.com/macros/s/AKfycbwfGFO9ddv8VQSD5DB1EmX3ScrjSzPXB_yKpnCPoBxgxfV1Th7DXSKV7_B1gCt473DQ/exec";
const POLL_MS = 4000;
const CACHE_PREFIX = "winbus_cache_v1:";

export const PATHS = {
  ritten: "proggies/vervoer/ritten",
  planning: "proggies/planning/afspraken",
  lijsten: "proggies/vervoer/lijsten",
  config: "proggies/instellingen/config",
  vocht: "proggies/vocht/logs",
  kladblok: "proggies/kladblok/tekst"
};

export const DEFAULT_LISTS = {
  adressen: ["Stadskanaal", "Emmen"],
  chauffeurs: ["Luuk", "Jenny"],
  bedrijven: ["Prive", "Comtax", "Bluecab"]
};

export const DEFAULT_CONFIG = {
  limitDay: 1000,
  limit48: 2000,
  dryWeight: 109
};

function normPath(path) {
  return String(path || "").replace(/^\/+|\/+$/g, "");
}

function cacheKey(path) {
  return CACHE_PREFIX + normPath(path);
}

function readCache(path) {
  try {
    const raw = localStorage.getItem(cacheKey(path));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeCache(path, val) {
  try {
    localStorage.setItem(cacheKey(path), JSON.stringify(val));
  } catch {}
}

async function postGas(payload) {
  const res = await fetch(GOOGLE_WEBAPP_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload)
  });
  if (!res.ok) throw new Error("HTTP " + res.status);
  return res.json();
}

export function subscribe(path, onData, onError) {
  const p = normPath(path);
  let active = true;
  let lastJson = "";

  const cached = readCache(p);
  if (cached !== null) {
    lastJson = JSON.stringify(cached);
    onData(cached, { val: () => cached, fromCache: true });
  }

  async function poll() {
    if (!active) return;
    try {
      const res = await fetch(`${GOOGLE_WEBAPP_URL}?path=${encodeURIComponent(p)}&_=${Date.now()}`);
      if (!res.ok) throw new Error("HTTP " + res.status);
      const val = await res.json();
      writeCache(p, val);
      const serialized = JSON.stringify(val);
      if (active && serialized !== lastJson) {
        lastJson = serialized;
        onData(val, { val: () => val, fromCache: false });
      }
    } catch (err) {
      if (active && onError) onError(err);
    }
  }

  poll();
  const timer = setInterval(poll, POLL_MS);
  return () => {
    active = false;
    clearInterval(timer);
  };
}

export async function setData(path, value) {
  const p = normPath(path);
  writeCache(p, value);
  return postGas({ action: "set", path: p, value });
}

export async function updateData(path, value) {
  const p = normPath(path);
  const current = readCache(p);
  const merged = Object.assign({}, (current && typeof current === "object") ? current : {}, value || {});
  writeCache(p, merged);
  return postGas({ action: "update", path: p, value });
}

export async function pushData(path, value) {
  const p = normPath(path);
  const res = await postGas({ action: "push", path: p, value });
  const current = readCache(p);
  const next = (current && typeof current === "object") ? { ...current } : {};
  if (res && res.key) {
    next[res.key] = value;
    writeCache(p, next);
  }
  return res.key;
}

export async function removeData(path) {
  const p = normPath(path);
  const parts = p.split("/");
  const key = parts.pop();
  const parent = parts.join("/");
  if (parent && key) {
    const parentVal = readCache(parent);
    if (parentVal && typeof parentVal === "object" && key in parentVal) {
      const next = { ...parentVal };
      delete next[key];
      writeCache(parent, next);
    }
  }
  return postGas({ action: "remove", path: p });
}

export const WinBus = {
  PATHS,
  DEFAULT_LISTS,
  DEFAULT_CONFIG,
  subscribe,
  setData,
  updateData,
  pushData,
  removeData
};

if (typeof window !== "undefined") window.WinBus = WinBus;
