"use strict";
const Where = (() => {
  const PREFS = "北海道 青森 岩手 宮城 秋田 山形 福島 茨城 栃木 群馬 埼玉 千葉 東京 神奈川 新潟 富山 石川 福井 山梨 長野 岐阜 静岡 愛知 三重 滋賀 京都 大阪 兵庫 奈良 和歌山 鳥取 島根 岡山 広島 山口 徳島 香川 愛媛 高知 福岡 佐賀 長崎 熊本 大分 宮崎 鹿児島 沖縄".split(" ");
  const get = async (url, options = {}) => {
    const r = await fetch(url, { signal: AbortSignal.timeout(12000), ...options });
    if (!r.ok) throw new Error("http");
    return r.json();
  };
  async function fromPhoto(file) {
    const b = await file.arrayBuffer(), u = new Uint8Array(b), v = new DataView(b);
    for (let i = 0; i < u.length - 14; i++) {
      if (u[i] !== 69 || u[i + 1] !== 120 || u[i + 2] !== 105 || u[i + 3] !== 102 || u[i + 4] || u[i + 5]) continue;
      try { const p = gps(v, i + 6); if (p) return p; } catch { /* 壊れた情報は飛ばす */ }
    }
    return null;
  }
  function gps(v, base) {
    const le = v.getUint16(base) === 0x4949;
    if (!le && v.getUint16(base) !== 0x4d4d) return null;
    const u16 = o => v.getUint16(base + o, le), u32 = o => v.getUint32(base + o, le);
    const entries = o => new Map(Array.from({ length: u16(o) }, (_, i) => [u16(o + 2 + i * 12), o + 2 + i * 12]));
    const at = entries(u32(4)).get(0x8825);
    if (at === undefined) return null;
    const g = entries(u32(at + 8));
    if (![1, 2, 3, 4].every(t => g.has(t))) return null;
    const degree = (ref, val, minus) => {
      const o = u32(g.get(val) + 8), part = i => u32(o + i * 8) / (u32(o + i * 8 + 4) || 1);
      const d = part(0) + part(1) / 60 + part(2) / 3600;
      return String.fromCharCode(v.getUint8(base + g.get(ref) + 8)) === minus ? -d : d;
    };
    const lat = degree(1, 2, "S"), lon = degree(3, 4, "W");
    return lat || lon ? { lat, lon } : null;
  }

  const here = () => new Promise((ok, ng) => {
    if (!navigator.geolocation) { ng({ code: 2 }); return; }
    navigator.geolocation.getCurrentPosition(p => ok({ lat: p.coords.latitude, lon: p.coords.longitude }), ng,
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  });
  async function search(text) {
    const q = text.normalize("NFKC").trim(), key = s => s.normalize("NFKC").replace(/\s/g, "");
    const jobs = await Promise.allSettled([
      get(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=jp&accept-language=ja&q=${encodeURIComponent(q)}`, { referrerPolicy: "origin" }),
      get(`https://msearch.gsi.go.jp/address-search/AddressSearch?q=${encodeURIComponent(q)}`)
    ]);
    if (jobs.every(j => j.status === "rejected")) throw new Error("offline");
    const [names, places] = jobs.map(j => j.status === "fulfilled" && Array.isArray(j.value) ? j.value : []);
    const address = /[都道府県市区町村].*\d|[都道府県].*[市区町村]/.test(q);
    const a = names.map(p => ({
      lat: +p.lat, lon: +p.lon, name: p.name || q,
      detail: p.display_name.split(", ").filter(t => !/^[\d-]+$/.test(t) && t !== "日本" && t !== p.name).reverse().slice(0, 3).join(" ")
    }));
    const b = places.filter(p => address || key(p.properties.title).includes(key(q)))
      .map(p => ({ lat: p.geometry.coordinates[1], lon: p.geometry.coordinates[0], name: p.properties.title, detail: "" }))
      .filter(p => p.lat > 20 && p.lon > 120);
    return (address ? [...b.slice(0, 3), ...a] : [...a, ...b]).slice(0, 6);
  }
  async function toMap({ lat, lon }) {
    const r = (await get(`https://mreversegeocoder.gsi.go.jp/reverse-geocoder/LonLatToAddress?lat=${lat}&lon=${lon}`)).results;
    const pref = PREFS[parseInt(r?.muniCd, 10) / 1000 - 1 | 0];
    if (!pref || !r) return { pref: null };
    const size = a => (a.geo[2] - a.geo[0]) * (a.geo[3] - a.geo[1]);
    const inside = a => a.geo && lat > a.geo[0] && lat < a.geo[2] && lon > a.geo[1] && lon < a.geo[3];
    const a = AREAS.filter(a => a.ready && a.pref === pref && inside(a)).sort((p, q) => size(p) - size(q))[0];
    const island = r.muniCd === "15224" && "sado";
    const drawn = AREAS.find(a => a.fit && a.id === (island || (["徳島", "香川"].includes(pref) && "shikoku")));
    const town = r.lv01Nm && r.lv01Nm !== "−" ? r.lv01Nm : "";
    if (drawn) {
      const [la, lo, x0, x1, x2, y0, y1, y2] = drawn.fit, p = lat - la, q = lon - lo;
      return { pref, town, area: drawn, rough: true, x: x0 + x1 * p + x2 * q, y: y0 + y1 * p + y2 * q };
    }
    if (!a) return { pref, town, has: AREAS.some(a => a.pref === pref) };
    const [s, w, n, e] = a.geo;
    return { pref, town, area: a, x: (lon - w) / (e - w) * 100, y: (n - lat) / (n - s) * 100 };
  }
  return { fromPhoto, here, search, toMap };
})();
