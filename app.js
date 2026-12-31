"use strict";
const KEY = "eetokoMap.prototype.v1";
const FILTERS = [
  { id: "all", label: "フル", test: () => true },
  { id: "place", label: "おすすめ場所", test: s => s.type === "place" },
  { id: "food", label: "おいしいもん", test: s => s.type === "food" },
  { id: "goshuin", label: "御朱印", test: s => s.goshuin }
];
const $ = id => document.getElementById(id);
const VIEW_ONLY = document.documentElement.dataset.mode === "view"; // 公開用の、見るだけのサイト
const fresh = () => ({ liked: {}, comments: {}, name: "" });
let store = load();
let area = null, filter = "all", current = null, owner = false;

function load() {
  try { return { ...fresh(), ...JSON.parse(localStorage.getItem(KEY)) }; }
  catch { return fresh(); }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* 保存できなくても表示は続ける */ }
}
function make(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
const likes = s => s.likes + (store.liked[s.id] ? 1 : 0);
const comments = s => store.comments[s.id] || s.comments;
const typeName = s => s.type === "food" ? "おいしいもん" : "おすすめ場所";

function chips(box, items, active, pick) {
  box.replaceChildren(...items.map(i => {
    const b = make("button", "chip", i.label);
    b.type = "button";
    b.dataset.id = i.id;
    b.setAttribute("aria-pressed", String(i.id === active));
    b.onclick = () => { pick(i.id); box.querySelector(`[data-id="${i.id}"]`).focus(); };
    return b;
  }));
}

const areaOf = id => AREAS.find(a => a.id === id);
const regionOf = id => REGIONS.find(r => r.areas.includes(id));
const prefOf = s => s.pref || areaOf(s.area).pref || SPOTS.filter(t => t.area === s.area && t.pref)
  .reduce((a, b) => Math.hypot(a.x - s.x, a.y - s.y) <= Math.hypot(b.x - s.x, b.y - s.y) ? a : b).pref;
function go(id) { location.hash = id || ""; }
function readHash() {
  const id = location.hash.slice(1);
  area = areaOf(id) ? id : null;
}

function pin(cls, x, y, label, icon, onclick) {
  const p = make("button", `pin ${cls}`);
  p.type = "button";
  p.style.left = x + "%";
  p.style.top = y + "%";
  p.append(make("span", "label", label), make("span", "head", icon));
  p.onclick = onclick;
  return p;
}
function grouped(list) {
  const w = $("map").clientWidth, h = $("map").clientHeight;
  const hit = (s, t) => {
    const dx = Math.abs(s.x - t.x) * w / 100, dy = Math.abs(s.y - t.y) * h / 100;
    return Math.hypot(dx, dy) < 42 || (!s.labelBelow === !t.labelBelow && dx < 90 && dy < 26);
  };
  const out = [];
  for (const s of list) {
    const near = out.filter(g => g.some(t => hit(s, t)));
    const g = [...near.flat(), s];
    near.forEach(n => out.splice(out.indexOf(n), 1));
    out.push(g);
  }
  return out;
}
function spotPins(a, shown) {
  const one = s => pin(s.type + (s.labelBelow ? " below" : ""), s.x, s.y, s.name, s.icon, () => openSpot(s));
  if (!a.zoom) return shown.map(one);
  return grouped(shown).map(g => {
    if (g.length === 1) return one(g[0]);
    const mid = k => g.reduce((n, s) => n + s[k], 0) / g.length;
    const type = g.every(s => s.type === "food") ? "food" : g.every(s => s.type === "place") ? "place" : "region";
    return pin(type, mid("x"), mid("y"), `${g.length}か所`, String(g.length), () => openGroup(g));
  });
}
const shownIn = () => SPOTS.filter(s => (!area || s.area === area) && FILTERS.find(v => v.id === filter).test(s));
function redrawPins() {
  if (!area || !areaOf(area).zoom || !$("map").firstChild) return;
  $("map").replaceChildren($("map").firstChild, ...spotPins(areaOf(area), shownIn()));
}
const suffix = n => ({ 北海道: "", 東京: "都", 大阪: "府", 京都: "府" })[n] ?? "県";
function goPref(name, list = SPOTS) {
  const s = AREAS.map(a => list.find(t => t.area === a.id && prefOf(t) === name)).find(Boolean);
  if (s) go(s.area);
  else $("hint").textContent = `${name}${suffix(name)}は、まだこれから。行ったら色が付きます`;
}
function japan() {
  const el = (tag, at) => {
    const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const k in at) e.setAttribute(k, at[k]);
    return e;
  };
  const been = new Set(SPOTS.map(prefOf));
  const svg = el("svg", { viewBox: `0 0 ${JAPAN.w} ${JAPAN.h}`, "aria-hidden": "true" });
  svg.append(el("path", { d: "M20 330H300L390 240V130", class: "inset" }));
  const order = [...PREFS].sort((a, b) => been.has(a.name) - been.has(b.name)); // 色付きの枠線を上に
  svg.append(...order.map(p => {
    const e = el("path", { d: p.d, class: been.has(p.name) ? "been" : "yet" });
    e.onclick = () => goPref(p.name);
    return e;
  }), ...PREFS.filter(p => been.has(p.name)).flatMap(p => {
    const [x, y] = p.at || p.c;
    const t = el("text", { x, y });
    t.textContent = p.name;
    return p.at ? [el("path", { d: `M${p.c}L${p.at}`, class: "lead" }), t] : [t];
  }));
  return svg;
}
function openGroup(g) {
  $("gList").replaceChildren(...g.map(s => card(s, false, () => { $("group").close(); openSpot(s); })));
  $("group").showModal();
}
function card(s, withArea, onclick) {
  const c = make("button", `card ${s.type}`);
  c.type = "button";
  const t = make("span", "txt");
  t.append(make("strong", "", s.name),
    make("small", "", (withArea ? areaOf(s.area).name + "・" : "") + typeName(s) + (s.goshuin ? "・御朱印あり" : "")));
  c.append(make("span", "ic", s.icon), t);
  if (!VIEW_ONLY) c.append(make("span", "num", `♥ ${likes(s)}　💬 ${comments(s).length}`));
  c.onclick = onclick;
  return c;
}

function render() {
  const a = area && areaOf(area), r = area && regionOf(area);
  const f = FILTERS.find(v => v.id === filter);
  const shown = shownIn();
  const ready = !a || a.ready;

  $("back").hidden = !a;
  $("place").textContent = a ? r.name : "日本地図";
  $("areas").hidden = !r || r.areas.length < 2;
  chips($("areas"), r ? r.areas.map(id => ({ id, label: areaOf(id).name + (areaOf(id).ready ? "" : "（準備中）") })) : [],
    area, id => { go(id); area = id; render(); });
  chips($("filters"), FILTERS, filter, id => { filter = id; render(); });
  $("areaBody").hidden = !ready;
  $("filters").hidden = !ready;
  $("soon").hidden = ready;
  if (!ready) {
    $("soon").textContent = `${a.name}の地図は準備中です。順番に足していきます。`;
    return;
  }

  const img = a ? make("img") : japan();
  if (a) { img.src = a.map; img.alt = `${a.name}のイラスト地図`; }
  const been = new Set(SPOTS.map(prefOf));
  $("count").hidden = $("prefs").hidden = !!a;
  $("count").textContent = `行った都道府県　${been.size} / ${PREFS.length}`;
  $("prefs").replaceChildren(...PREFS.filter(p => been.has(p.name)).map(p => {
    const list = shown.filter(s => prefOf(s) === p.name);
    const b = make("button", "chip", `${p.name}　${list.length}か所`);
    b.type = "button";
    b.disabled = !list.length;
    b.onclick = () => goPref(p.name, list);
    return b;
  }));
  $("map").className = a ? "map" : "map japan";
  $("map").style.aspectRatio = a ? a.ratio : `${JAPAN.w}/${JAPAN.h}`;
  $("hint").textContent = a ? "ピンを押すと、写真とひとことが出ます" : "色の付いた県を押すと、その県の地図に入ります";
  $("map").replaceChildren(img, ...(a ? spotPins(a, shown) : []));
  $("listTitle").textContent = `${a ? "" : "全国・"}${f.label}　${shown.length}か所`;
  $("empty").hidden = shown.length > 0;
  $("cards").replaceChildren(...shown.map(s => card(s, !a, () => openSpot(s))));
}

function openSpot(s) {
  current = s;
  $("sName").textContent = s.name;
  $("sNote").textContent = s.note;
  $("sNote").hidden = !s.note;
  for (const [id, text] of [["sVoice", s.voice], ["sHistory", s.history]]) {
    $(id).querySelector("p").textContent = text || "";
    $(id).hidden = !text;
  }
  $("sBadges").replaceChildren(make("span", s.type, typeName(s)),
    ...(s.goshuin ? [make("span", "goshuin", "御朱印あり")] : []));
  $("sPhotos").replaceChildren(...s.photos.map(p => {
    if (p.src) { // 投稿された本物の写真
      const img = make("img", "shot");
      img.src = p.src;
      img.alt = `${s.name}の写真`;
      return img;
    }
    const d = make("div", "photo");
    d.append(make("span", "", p.includes("御朱印") ? "📖" : s.icon), make("small", "", `仮：${p}`));
    return d;
  }));
  if (!VIEW_ONLY) {
    $("cName").value = store.name;
    $("cText").value = "";
    renderReactions();
  }
  $("sheet").showModal();
  $("sheet").scrollTop = 0;
}

function renderReactions() {
  const s = current, on = !!store.liked[s.id];
  $("likeBtn").textContent = `${on ? "♥ いいね済み" : "♡ いいね"}　${likes(s)}`;
  $("likeBtn").setAttribute("aria-pressed", String(on));
  const list = comments(s);
  $("cTitle").textContent = `コメント　${list.length}件`;
  $("cList").replaceChildren(...list.map((c, i) => {
    const li = make("li");
    li.append(make("strong", "", c.name || "ななしさん"), make("p", "", c.text));
    if (owner) {
      const d = make("button", "del", "削除");
      d.type = "button";
      d.onclick = () => {
        if (!d.dataset.sure) { d.dataset.sure = "1"; d.textContent = "本当に消す"; return; }
        store.comments[s.id] = list.filter((_, n) => n !== i);
        save(); renderReactions(); render();
      };
      li.append(d);
    }
    return li;
  }));
}

if (!VIEW_ONLY) {
  $("likeBtn").onclick = () => {
    if (store.liked[current.id]) delete store.liked[current.id];
    else store.liked[current.id] = true;
    save(); renderReactions(); render();
  };
  $("cForm").onsubmit = e => {
    e.preventDefault();
    const text = $("cText").value.trim();
    if (!text) { $("cText").value = ""; $("cText").reportValidity(); return; }
    store.name = $("cName").value.trim();
    store.comments[current.id] = [...comments(current), { name: store.name, text }];
    save();
    $("cText").value = "";
    renderReactions(); render();
  };
}
$("closeBtn").onclick = () => $("sheet").close();
$("sheet").onclick = e => { if (e.target === $("sheet")) $("sheet").close(); };
if (!VIEW_ONLY) {
  $("owner").checked = false;
  $("owner").onchange = e => { owner = e.target.checked; };
  $("reset").onclick = () => { store = fresh(); save(); render(); };
}

const zoom = makeZoom($("mapscroll"), $("map"), redrawPins);
addEventListener("resize", redrawPins);
$("gClose").onclick = () => $("group").close();
$("group").onclick = e => { if (e.target === $("group")) $("group").close(); };
$("back").onclick = () => go("");
function show() {
  if ($("sheet").open) $("sheet").close();
  if ($("group").open) $("group").close();
  readHash();
  render();
  const m = $("mapscroll");
  zoom.reset(area && areaOf(area).zoom);
  m.scrollTop = area ? (m.scrollHeight - m.clientHeight) * (areaOf(area).startY ?? 0) : 0;
  m.scrollLeft = area ? (m.scrollWidth - m.clientWidth) * (areaOf(area).start ?? 0) : 0;
  scrollTo(0, 0);
}
addEventListener("hashchange", show);
addEventListener("pageshow", e => { if (e.persisted) location.reload(); });
(VIEW_ONLY ? Promise.resolve([]) : Posts.all())
  .then(list => SPOTS.push(...list.map(p => Posts.toSpot(p))))
  .catch(() => { /* 投稿を読めなくても、地図は表示する */ })
  .then(show);
