"use strict";
const FILTERS = [
  { id: "all", label: "フル", test: () => true },
  { id: "place", label: "おすすめ場所", test: s => s.type === "place" },
  { id: "food", label: "おいしいもん", test: s => s.type === "food" },
  { id: "goshuin", label: "御朱印", test: s => s.goshuin }
];
const PAGES = {
  oishii: { icon: "🍽️", name: "高槻・島本 おいしいもんマップ", unit: "軒", test: s => s.type === "food" && OISHII.areas.includes(s.area) },
  noodle: { icon: "🍜", name: "旅先で出会った麺類", unit: "軒", test: s => s.topic === "noodle" && !OISHII.areas.includes(s.area), filters: [], tap: true },
  castle: { icon: "🏯", name: "お城", unit: "城", test: s => s.topic === "castle", filters: [] },
  temple: { icon: "🙏", name: "お寺・神社と御朱印", unit: "か所", test: s => ["temple", "shrine"].includes(s.topic) || s.goshuin, filters: [
    { id: "all", label: "すべて", test: () => true },
    { id: "temple", label: "お寺", test: s => s.topic === "temple" },
    { id: "shrine", label: "神社", test: s => s.topic === "shrine" },
    { id: "goshuin", label: "御朱印", test: s => s.goshuin }
  ] },
  sake: { icon: "🍶", name: "うまい酒", unit: "本" }
};
const MORNING = "☀️朝ラーOK";
const listOf = id => id === "sake" ? SAKE : SPOTS.filter(PAGES[id].test);
const $ = id => document.getElementById(id);
let reacts = {};
let area = null, page = null, topicFilter = "all", sakePref = "", sakeKind = "", filter = "all", current = null;

function make(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
const react = s => reacts[s.id] || { likes: 0, mine: false, comments: 0 };
const typeName = s => s.type === "sake" ? s.kind : s.type === "food" ? "おいしいもん" : "おすすめ場所";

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
  page = Object.hasOwn(PAGES, id) ? id : null;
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
function grouped(list, box = $("map")) {
  const w = box.clientWidth, h = box.clientHeight;
  const hit = (s, t) => {
    const dx = Math.abs(s.x - t.x) * w / 100, dy = Math.abs(s.y - t.y) * h / 100;
    if (s.fixed && t.fixed) return false;
    const low = s.y > t.y ? s : t;
    if (low.fixed !== undefined && dy < 72 && dx < low.name.length * 6 + 32) return true;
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
function spotPins(a, shown, box) {
  const one = s => pin(s.type + (s.labelBelow ? " below" : ""), s.x, s.y, s.name, s.icon, () => openSpot(s));
  if (!a.zoom) return shown.map(one);
  return grouped(shown, box).map(g => {
    if (g.length === 1) return one(g[0]);
    const mid = k => g.reduce((n, s) => n + s[k], 0) / g.length;
    const type = g.every(s => s.type === "food") ? "food" : g.every(s => s.type === "place") ? "place" : "region";
    return pin(type + (g.every(s => s.labelBelow) ? " below" : ""), mid("x"), mid("y"), `${g.length}か所`, String(g.length), () => openGroup(g));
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
function japan(spots = SPOTS, pick = goPref, icon = "", tap = false) {
  const el = (tag, at) => {
    const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const k in at) e.setAttribute(k, at[k]);
    return e;
  };
  const been = new Set(spots.map(prefOf));
  const svg = el("svg", { viewBox: `0 0 ${JAPAN.w} ${JAPAN.h}`, "aria-hidden": "true" });
  svg.append(el("path", { d: "M20 330H300L390 240V130", class: "inset" }));
  const order = [...PREFS].sort((a, b) => been.has(a.name) - been.has(b.name)); // 色付きの枠線を上に
  svg.append(...order.map(p => {
    const e = el("path", { d: p.d, class: been.has(p.name) ? "been" : "yet" });
    if (!icon || been.has(p.name)) e.onclick = () => pick(p.name);
    return e;
  }), ...PREFS.filter(p => been.has(p.name)).flatMap(p => {
    const [x, y] = p.at || p.c;
    const t = el("text", { x, y });
    t.textContent = icon || p.name;
    const all = p.at ? [el("path", { d: `M${p.c}L${p.at}`, class: "lead" }), t] : [t];
    if (tap) { // 絵そのものも、指で押せる大きさにする
      const hit = el("circle", { cx: x, cy: y, r: 42, class: "hit" });
      hit.onclick = () => pick(p.name);
      all.push(hit);
    }
    return all;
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
    make("small", "", (withArea ? areaOf(s.area).name + "・" : "") + typeName(s) + (s.goshuin ? "・御朱印あり" : "") + (s.morning ? `・${MORNING}` : "")));
  c.append(make("span", "ic", s.icon), t);
  if (Store) c.append(make("span", "num", `♥ ${react(s).likes}　💬 ${react(s).comments}`));
  c.onclick = onclick;
  return c;
}
function bottle(s, text) {
  const b = make("button", "bottle");
  b.type = "button";
  const img = make("img");
  img.src = s.photos[0].src;
  img.alt = "";
  b.append(img, make("strong", "", s.name), make("small", "", text));
  if (Store) b.append(make("span", "num", `♥ ${react(s).likes}　💬 ${react(s).comments}`));
  b.onclick = () => openSpot(s);
  return b;
}
const KINDS = ["日本酒", "どぶろく", "焼酎・泡盛", "ウイスキー"];
const kindOf = s => /焼酎|泡盛/.test(s.kind) ? "焼酎・泡盛" : s.kind;
function renderSake() {
  const inPref = s => !sakePref || s.pref === sakePref, inKind = s => !sakeKind || kindOf(s) === sakeKind;
  const fill = (box, all, names, of, rest, now) => {
    const list = SAKE.filter(rest), count = n => list.filter(s => of(s) === n).length;
    box.replaceChildren(...["", ...names.filter(count)].map(n => {
      const o = make("option", "", n ? `${n}（${count(n)}本）` : `${all}（${list.length}本）`);
      o.value = n;
      return o;
    }));
    box.value = now;
  };
  const prefs = PREFS.map(p => p.name);
  fill($("byPref"), "全部の県", prefs, s => s.pref, inKind, sakePref);
  fill($("byKind"), "全部の種類", KINDS, kindOf, inPref, sakeKind);
  $("sakeAll").disabled = !sakePref && !sakeKind;
  const [names, of] = sakePref ? [KINDS, kindOf] : [prefs, s => s.pref];
  const shown = SAKE.filter(s => inPref(s) && inKind(s));
  $("bottles").replaceChildren(...names.flatMap(n => {
    const list = shown.filter(s => of(s) === n);
    if (!list.length) return [];
    const row = make("div", "bottles");
    row.append(...list.map(s => bottle(s, `${s.kind}・${s.maker}`)));
    return [make("h3", "shelf", `${n}　${list.length}本`), row];
  }));
}
$("byPref").onchange = e => { sakePref = e.target.value; renderSake(); };
$("byKind").onchange = e => { sakeKind = e.target.value; renderSake(); };
$("sakeAll").onclick = () => { sakePref = sakeKind = ""; renderSake(); $("byPref").focus(); };
function onOishii(s) {
  if (OISHII.at[s.id]) return OISHII.at[s.id];
  const [south, west, north, east] = areaOf(s.area).geo;
  const lat = north - (north - south) * s.y / 100, lng = west + (east - west) * s.x / 100;
  let best = null;
  const R = OISHII.rows;
  for (let r = 0; r < R.length - 1; r++) for (let c = 0; c < R[r].length - 1; c++) {
    const p = R[r][c], q = R[r][c + 1], t = R[r + 1][c], u = R[r + 1][c + 1];
    for (const [A, B, C] of [[p, q, t], [q, u, t]]) {
      const d = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]);
      const b = ((lat - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (lng - A[1])) / d;
      const e = ((B[0] - A[0]) * (lng - A[1]) - (lat - A[0]) * (B[1] - A[1])) / d;
      const w = [1 - b - e, b, e].map(v => Math.max(0, v)), sum = w[0] + w[1] + w[2];
      const mix = k => (w[0] * A[k] + w[1] * B[k] + w[2] * C[k]) / sum;
      const off = Math.hypot(mix(0) - lat, mix(1) - lng);
      if (!best || off < best.off) best = { off, at: [mix(2), mix(3)] };
    }
  }
  return [Math.min(86, Math.max(14, best.at[0])), Math.min(98, Math.max(17, best.at[1]))];
}
function renderOishii() {
  const list = listOf("oishii");
  const img = make("img");
  img.src = OISHII.map;
  img.alt = "高槻と島本のイラスト地図";
  $("oMap").style.aspectRatio = OISHII.ratio;
  const placed = list.map(s => { const [x, y] = onOishii(s); return { ...s, x, y, labelBelow: false, fixed: !!OISHII.at[s.id] }; });
  $("oMap").replaceChildren(img, ...spotPins({ zoom: true }, placed, $("oMap")));
  $("oCards").replaceChildren(...list.map(s => bottle(s, areaOf(s.area).name + (s.morning ? `・${MORNING}` : ""))));
}
const prefNo = s => PREFS.findIndex(p => p.name === prefOf(s));
function renderTopic(p) {
  const f = p.filters.find(v => v.id === topicFilter) || p.filters[0];
  const list = listOf(page).filter(s => !f || f.test(s)).sort((a, b) => prefNo(a) - prefNo(b));
  $("tMap").style.aspectRatio = `${JAPAN.w}/${JAPAN.h}`;
  $("tMap").replaceChildren(japan(list, name => {
    const here = list.filter(s => prefOf(s) === name);
    if (here.length > 1) openGroup(here); else openSpot(here[0]);
  }, p.icon, p.tap));
  $("tFilters").hidden = !f;
  chips($("tFilters"), p.filters, f?.id, id => { topicFilter = id; render(); });
  $("tEmpty").hidden = list.length > 0;
  const seals = f?.id === "goshuin";
  $("tAbout").hidden = !seals;
  const front = s => seals && s.seal ? { ...s, photos: [...s.photos].sort((p, q) => q.src.includes(s.seal) - p.src.includes(s.seal)) } : s;
  $("tCards").replaceChildren(...list.map(front).map(s => bottle(s, [
    prefOf(s), { temple: "お寺", shrine: "神社" }[s.topic], s.no100 && `日本100名城 ${s.no100}番`, s.goshuin && "📖御朱印", s.morning && MORNING
  ].filter(Boolean).join("・"))));
}

function render() {
  $("sake").hidden = page !== "sake";
  $("oishii").hidden = page !== "oishii";
  $("topic").hidden = !page || page === "sake" || page === "oishii";
  const top = !page && !area;
  $("toPages").hidden = $("about").hidden = $("lead").hidden = !top;
  $("where").hidden = top;
  $("hero").classList.toggle("top", top);
  if (top) $("prefs").before($("filters")); else $("areaBody").before($("filters"));
  $("toPages").replaceChildren(...Object.entries(PAGES).map(([id, p]) => {
    const b = make("button", ["oishii", "noodle"].includes(id) ? `tosake ${id}` : "tosake", `${p.icon} ${p.name}　${listOf(id).length}${p.unit}`);
    b.type = "button";
    b.onclick = () => go(id);
    return b;
  }));
  if (page) {
    const p = PAGES[page];
    $("back").hidden = false;
    $("place").textContent = `${p.icon} ${p.name}　${listOf(page).length}${p.unit}`;
    for (const id of ["count", "areas", "filters", "areaBody", "soon"]) $(id).hidden = true;
    if (page === "sake") renderSake();
    else if (page === "oishii") renderOishii();
    else renderTopic(p);
    return;
  }
  const a = area && areaOf(area), r = area && regionOf(area);
  const f = FILTERS.find(v => v.id === filter);
  const shown = shownIn();
  const ready = !a || a.ready;

  $("back").hidden = !a;
  $("place").textContent = a ? r.name : "";
  const tabs = r ? r.areas.filter(id => id === area || SPOTS.some(s => s.area === id)) : [];
  $("areas").hidden = tabs.length < 2;
  chips($("areas"), r ? tabs.map(id => ({ id, label: areaOf(id).name + (areaOf(id).ready ? "" : "（準備中）") })) : [],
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
  const sign = make("p", "sign", "色の付いた県を、押してみて");
  sign.ariaHidden = "true"; // 同じ案内が地図の下にもある
  $("map").replaceChildren(img, ...(a ? spotPins(a, shown) : [sign]));
  $("listTitle").textContent = `${a ? "" : "全国・"}${f.label}　${shown.length}か所`;
  $("empty").hidden = shown.length > 0;
  $("cards").replaceChildren(...shown.map(s => card(s, !a, () => openSpot(s))));
}
function linksOf(s) {
  const list = [];
  if (/^https:\/\//.test(s.link || "")) {
    list.push([/^https:\/\/(s\.)?tabelog\.com\//.test(s.link) ? "🍴 食べログで見る" : "🔗 お店のページを見る", s.link]);
  }
  if (s.area && s.q !== "") {
    const q = s.q || [s.name.replace(/（.*?）/g, ""), prefOf(s)].join(" ");
    list.push(["🗺️ Googleマップで開く", `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`]);
  }
  return list;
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
  $("sLinks").replaceChildren(...linksOf(s).map(([text, url]) => {
    const a = make("a", "", text);
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    return a;
  }));
  $("sBadges").replaceChildren(make("span", s.type, typeName(s)),
    ...(s.maker ? [make("span", "maker", s.maker)] : []),
    ...(s.no100 ? [make("span", "maker", `日本100名城 ${s.no100}番`)] : []),
    ...(s.goshuin ? [make("span", "goshuin", "御朱印あり")] : []),
    ...(s.morning ? [make("span", "morning", MORNING)] : []));
  $("sPhotos").replaceChildren(...s.photos.map((p, i) => {
    if (p.src) { // 投稿された本物の写真
      const img = make("img", "shot");
      img.src = p.src;
      img.alt = `${s.name}の写真`;
      const b = make("button", "big");
      b.type = "button";
      b.setAttribute("aria-label", `${s.name}の写真 ${i + 1}枚目を大きく見る`);
      b.append(img);
      b.onclick = () => openPhotos(s, i);
      return b;
    }
    const d = make("div", "photo");
    d.append(make("span", "", p.includes("御朱印") ? "📖" : s.icon), make("small", "", `仮：${p}`));
    return d;
  }));
  if (Store) {
    $("cName").value = Store.name();
    $("cText").value = "";
    sorryAt("");
    drawLike();
    $("cTitle").textContent = "コメント";
    $("cList").replaceChildren();
    loadComments();
  }
  $("sheet").showModal();
  $("sheet").scrollTop = 0;
}
function openPhotos(s, i) {
  $("vReel").replaceChildren(...s.photos.filter(p => p.src).map((p, n) => {
    const img = make("img");
    img.src = p.src;
    img.alt = `${s.name}の写真 ${n + 1}枚目`;
    return img;
  }));
  $("viewer").showModal();
  $("vReel").scrollTo({ left: i * $("vReel").clientWidth });
  photoAt();
}
const photoNow = () => Math.round($("vReel").scrollLeft / ($("vReel").clientWidth || 1));
function photoAt() {
  const n = $("vReel").children.length, i = photoNow();
  $("vNum").textContent = `${i + 1} / ${n}`;
  $("vNum").hidden = n < 2;
  $("vPrev").hidden = i < 1;
  $("vNext").hidden = i >= n - 1;
}
const turn = d => $("vReel").scrollTo({ left: (photoNow() + d) * $("vReel").clientWidth });

function sorryAt(text) {
  $("cMsg").textContent = text;
  $("cMsg").hidden = !text;
}
function drawLike() {
  const r = react(current);
  $("likeBtn").textContent = `${r.mine ? "♥ いいね済み" : "♡ いいね"}　${r.likes}`;
  $("likeBtn").setAttribute("aria-pressed", String(r.mine));
}
async function loadComments() {
  const s = current;
  let list;
  try { list = await Store.comments(s.id); }
  catch (e) { if (current === s) sorryAt(sorry(e)); return; }
  reacts[s.id] = { ...react(s), comments: list.length };
  render();
  if (current !== s) return;
  $("cTitle").textContent = `コメント　${list.length}件`;
  $("cList").replaceChildren(...list.map(c => {
    const li = make("li");
    li.append(make("strong", "", c.name || "ななしさん"), make("p", "", c.body));
    if (Store.signedIn()) { // 投稿する人にだけ出る。消せるかどうかは、データベースの側でも確かめている
      const d = make("button", "del", "削除");
      d.type = "button";
      d.onclick = async () => {
        if (!d.dataset.sure) { d.dataset.sure = "1"; d.textContent = "本当に消す"; return; }
        d.disabled = true;
        try { await Store.removeComment(c.id); }
        catch (e) { d.disabled = false; sorryAt(sorry(e)); return; }
        loadComments();
      };
      li.append(d);
    }
    return li;
  }));
}

if (Store) {
  $("likeBtn").onclick = async () => {
    const s = current, on = !react(s).mine;
    $("likeBtn").disabled = true;
    sorryAt("");
    try {
      const likes = await Store.like(s.id, on);
      reacts[s.id] = { ...react(s), likes, mine: on };
      render();
    } catch (e) { if (current === s) sorryAt(sorry(e)); }
    $("likeBtn").disabled = false;
    drawLike();
  };
  $("cForm").onsubmit = async e => {
    e.preventDefault();
    const s = current, name = $("cName").value.trim(), text = $("cText").value.trim();
    if (!text) { $("cText").value = ""; $("cText").reportValidity(); return; }
    Store.setName(name);
    sorryAt("");
    $("cSend").disabled = true;
    try {
      await Store.comment(s.id, name, text);
      if (current === s) { $("cText").value = ""; loadComments(); }
    } catch (e) { if (current === s) sorryAt(sorry(e)); }
    $("cSend").disabled = false;
  };
}
$("proto").hidden = !Store?.local;
$("toPost").hidden = !Store?.signedIn();
$("react").hidden = !Store;
$("closeBtn").onclick = () => $("sheet").close();
$("sheet").onclick = e => { if (e.target === $("sheet")) $("sheet").close(); };
const zoom = makeZoom($("mapscroll"), $("map"), redrawPins);
addEventListener("resize", () => page === "oishii" ? renderOishii() : redrawPins());
$("gClose").onclick = () => $("group").close();
$("group").onclick = e => { if (e.target === $("group")) $("group").close(); };
$("back").onclick = () => go("");
$("vReel").onscroll = photoAt;
$("vPrev").onclick = () => turn(-1);
$("vNext").onclick = () => turn(1);
$("vClose").onclick = () => $("viewer").close();
$("viewer").onclick = e => { if (e.target.tagName !== "BUTTON") $("viewer").close(); };
$("viewer").onkeydown = e => {
  const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (d) { e.preventDefault(); turn(d); }
};
function toPins() {
  const list = SPOTS.filter(s => s.area === area);
  if (!area || areaOf(area).start !== undefined) return;
  const mid = k => list.length ? list.reduce((n, s) => n + s[k], 0) / list.length / 100 : .5;
  zoom.center(mid("x"), mid("y"));
}
function show() {
  if ($("viewer").open) $("viewer").close();
  if ($("sheet").open) $("sheet").close();
  if ($("group").open) $("group").close();
  readHash();
  render();
  const m = $("mapscroll");
  zoom.reset(area && areaOf(area).zoom);
  if (area && areaOf(area).start === undefined) { toPins(); scrollTo(0, 0); return; }
  m.scrollTop = area ? (m.scrollHeight - m.clientHeight) * (areaOf(area).startY ?? 0) : 0;
  m.scrollLeft = area ? (m.scrollWidth - m.clientWidth) * (areaOf(area).start ?? 0) : 0;
  scrollTo(0, 0);
}
addEventListener("hashchange", show);
addEventListener("pageshow", e => { if (e.persisted) location.reload(); });
show();
if (Store) {
  Store.posts().then(list => { SPOTS.push(...list.filter(p => areaOf(p.area)).map(Store.toSpot)); render(); toPins(); }).catch(() => {});
  Store.reactions().then(r => { reacts = { ...r, ...reacts }; render(); }).catch(() => {});
}
