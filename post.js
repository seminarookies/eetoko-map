"use strict";
const $ = id => document.getElementById(id);
const MAX_PHOTOS = 10, MAX_SIDE = 1280;
const ready = AREAS.filter(a => a.ready);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
let photos = [], pos = null, editing = null, busy = false, mine = [], draft = crypto.randomUUID();

function make(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function button(cls, text, onclick) {
  const b = make("button", cls, text);
  b.type = "button";
  b.onclick = onclick;
  return b;
}
function error(text, id = "pError") {
  $(id).textContent = text || "";
  $(id).hidden = !text;
}
const type = () => document.querySelector("[name=type]:checked")?.value;
async function shrink(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bmp.width * k));
  c.height = Math.max(1, Math.round(bmp.height * k));
  const g = c.getContext("2d");
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const blob = await new Promise(ok => c.toBlob(ok, "image/jpeg", 0.8));
  if (!blob) throw new Error("shrink");
  return { blob, src: c.toDataURL("image/jpeg", 0.8) };
}

function setBusy(on) {
  busy = on;
  $("pSend").disabled = on;
  $("pFiles").disabled = on;
}

$("pFiles").onchange = async e => {
  const files = [...e.target.files];
  e.target.value = "";
  if (!files.length || busy) return;
  error("", "phMsg");
  setBusy(true);
  const room = MAX_PHOTOS - photos.length, bad = [];
  let taken = null;
  for (const f of files.slice(0, room)) {
    try { photos.push(await shrink(f)); } catch { bad.push(f.name); continue; }
    if (!pos && !taken) taken = await Where.fromPhoto(f).catch(() => null);
  }
  setBusy(false);
  drawThumbs();
  const msg = [];
  if (bad.length) msg.push(`読み込めない写真がありました：${bad.join("、")}。JPEGかPNGの写真でお試しください。`);
  if (files.length > room) msg.push(`写真は${MAX_PHOTOS}枚までなので、入りきらない分は外しました。`);
  error(msg.join(" "), "phMsg");
  if (taken && !pos) locate(async () => taken, "写真の撮影場所から、");
};

function drawThumbs() {
  $("pThumbs").replaceChildren(...photos.map(({ src }, i) => {
    const d = make("div", "thumb"), img = make("img");
    img.src = src;
    img.alt = `選んだ写真 ${i + 1}枚目`;
    const x = button("", "×", () => { photos.splice(i, 1); drawThumbs(); });
    x.setAttribute("aria-label", `${i + 1}枚目を外す`);
    d.append(img, x);
    return d;
  }));
}
const zoom = makeZoom($("pScroll"), $("pMap"));
const ORDER = [...Where.PREFS, undefined];
$("pArea").append(...[...ready].sort((a, b) => ORDER.indexOf(a.pref) - ORDER.indexOf(b.pref)).map(a => { const o = make("option", "", a.name); o.value = a.id; return o; }));
$("pArea").value = ready[0].id;
const areaNow = () => ready.find(a => a.id === $("pArea").value);

function drawMap(scroll) {
  const a = areaNow(), img = make("img");
  img.src = a.map;
  img.alt = `${a.name}のイラスト地図`;
  img.draggable = false;
  const dots = [...SPOTS, ...mine].filter(s => s.area === a.id && s.id !== editing?.id).map(s => {
    const d = make("span", "dot");
    d.style.left = s.x + "%";
    d.style.top = s.y + "%";
    return d;
  });
  $("pMap").style.aspectRatio = a.ratio;
  $("pMap").replaceChildren(img, ...dots);
  if (pos) {
    const s = Store.toSpot({ type: type(), y: pos.y });
    const p = make("span", `pin ${s.type === "food" ? "food" : "place"}${s.labelBelow ? " below" : ""}`);
    p.style.left = pos.x + "%";
    p.style.top = pos.y + "%";
    p.append(make("span", "label", $("pName").value.trim() || "ここ"), make("span", "head", s.icon));
    $("pMap").append(p);
  }
  if (scroll) {
    const m = $("pScroll");
    zoom.reset(a.zoom);
    if (pos) zoom.center(pos.x / 100, pos.y / 100);
    else {
      m.scrollLeft = (m.scrollWidth - m.clientWidth) * (a.start ?? .5);
      m.scrollTop = (m.scrollHeight - m.clientHeight) * (a.startY ?? (a.start === undefined ? .5 : 0));
    }
  }
}
function place(x, y) {
  const a = areaNow(), [w, h] = a.ratio.split("/"), side = a.zoom ? 3 : 5;
  const top = a.zoom ? Math.min(14, 5700 / (780 * h / w)) : 14;
  pos = { x: +clamp(x, side, 100 - side).toFixed(1), y: +clamp(y, top, 98).toFixed(1) };
  drawMap();
}
$("pMap").onclick = e => {
  const r = $("pMap").getBoundingClientRect();
  place((e.clientX - r.left) / r.width * 100, (e.clientY - r.top) / r.height * 100);
};
$("pMap").onkeydown = e => {
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!d) return;
  e.preventDefault();
  const p = pos || { x: 50, y: 50 };
  place(p.x + d[0], p.y + d[1]);
};
$("pArea").onchange = () => { pos = null; seek++; wSay(); drawMap(true); };
let seek = 0;
function wSay(text) {
  $("wMsg").textContent = text || "";
  $("wMsg").hidden = !text;
}
async function locate(find, from) {
  const turn = ++seek;
  $("wList").replaceChildren();
  wSay("場所を調べています…");
  let r;
  try { r = await Where.toMap(await find()); }
  catch (e) {
    if (turn === seek) wSay(e?.code === 1 ? "今いる場所を使う許可がありません。スマホの設定で、このブラウザの位置情報を許可してください。名前や住所でもさがせます。"
      : e?.code ? "今いる場所が分かりませんでした。名前や住所でさがしてください。"
      : "つながりませんでした。もう一度お試しください。地図を押しても、ピンを立てられます。");
    return;
  }
  if (turn !== seek) return;
  if (!r.area) {
    wSay(!r.pref ? "日本の地図の外のようです。" : r.has ? `${r.pref}の${r.town}あたりですが、今ある${r.pref}の地図の外です。` : `${r.pref}の地図は、まだありません。`);
    return;
  }
  $("pArea").value = r.area.id;
  place(r.x, r.y);
  drawMap(true);
  wSay(`${from}${r.area.name}の地図${r.town ? `の「${r.town}」あたり` : ""}にピンを立てました。${r.rough ? "この地図は絵なので、だいたいの位置です。" : ""}ずれていたら、下の地図を押して直せます。`);
}
$("wHere").onclick = () => locate(Where.here, "今いる場所から、");
async function findPlace() {
  const text = $("wText").value.trim();
  if (!text) { $("wText").focus(); return; }
  const turn = ++seek;
  $("wList").replaceChildren();
  $("wFind").disabled = true;
  wSay("さがしています…");
  let list = null;
  try { list = await Where.search(text); } catch { /* 下で知らせる */ }
  $("wFind").disabled = false;
  if (turn !== seek) return;
  wSay(!list ? "つながりませんでした。もう一度お試しください。" : list.length ? "合っているものを押してください。" : "見つかりませんでした。住所でさがすと、見つかりやすくなります。");
  $("wList").replaceChildren(...(list || []).map(p => {
    const b = button("cand", "", () => locate(async () => p, ""));
    b.append(make("strong", "", p.name), make("small", "", p.detail));
    return b;
  }));
}
$("wFind").onclick = findPlace;
$("wText").onkeydown = e => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); findPlace(); } };
$("pName").oninput = () => { if (pos) drawMap(); };
document.querySelectorAll("[name=type]").forEach(r => { r.onchange = () => { if (pos) drawMap(); }; });

function clearForm() {
  const area = $("pArea").value;
  $("pForm").reset();
  $("pArea").value = area;
  photos = [];
  pos = null;
  editing = null;
  topicSet = false;
  draft = crypto.randomUUID();
  $("formTitle").textContent = "新しい投稿";
  $("pSend").textContent = "投稿する";
  $("pCancel").hidden = true;
  seek++;
  wSay();
  $("wList").replaceChildren();
  error();
  error("", "phMsg");
  drawThumbs();
  drawMap(true);
}
let topicSet = false;
$("pTopic").onchange = () => { topicSet = true; };
function guessTopic() {
  if (topicSet) return;
  const n = $("pName").value.trim();
  $("pTopic").value = /城跡?$/.test(n) ? "castle" : /(寺|不動尊|観音)$/.test(n) ? "temple"
    : /(神社|神宮|大社|天満宮|八幡宮|東照宮)$/.test(n) ? "shrine"
    : type() !== "place" && /ラーメン|らーめん|らぁめん|らぁ麺|うどん|そば|蕎麦|麺|そうめん|ちゃんぽん/.test(n) ? "noodle" : "";
}
$("pName").addEventListener("input", guessTopic);
document.querySelectorAll("[name=type]").forEach(r => r.addEventListener("change", guessTopic));

$("pForm").onsubmit = async e => {
  e.preventDefault();
  if (busy) return;
  const name = $("pName").value.trim();
  const missing = [
    !photos.length && "写真", !name && "名前", !type() && "種類", !pos && "場所"
  ].filter(Boolean);
  if (missing.length) { error(`まだ入っていません：${missing.join("、")}`); return; }
  const raw = $("pLink").value.trim(), link = raw.match(/https:\/\/[^\s"<>]+/)?.[0] || "";
  if (raw && (!link || link.length > 300)) { error("お店のページは、https:// で始まるURLを貼りつけてください"); return; }
  error();
  setBusy(true);
  const isEdit = !!editing;
  const post = {
    id: editing?.id || draft,
    area: $("pArea").value, type: type(), topic: $("pTopic").value, goshuin: $("pGoshuin").checked,
    name, note: $("pNote").value.trim(), history: $("pHistory").value.trim(), link, photos: [...photos], ...pos
  };
  const label = $("pSend").textContent;
  $("pSend").textContent = "送っています…";
  try {
    await Store.save(post, editing);
  } catch (e) {
    setBusy(false);
    $("pSend").textContent = label;
    error(`${sorry(e)}入力した内容は残っています。`);
    if (e.kind === "auth") askLogin(e);
    return;
  }
  setBusy(false);
  await loadMine().catch(() => {});
  clearForm();
  const a = make("a", "", "地図で見る");
  a.href = `index.html#${post.area}`;
  $("done").replaceChildren(`「${post.name}」を${isEdit ? "修正" : "投稿"}しました。`, a);
  $("done").hidden = false;
  scrollTo(0, 0);
};
$("pCancel").onclick = clearForm;

function edit(p) {
  clearForm();
  $("done").hidden = true;
  editing = p;
  photos = [...p.photos];
  pos = { x: p.x, y: p.y };
  $("pName").value = p.name;
  $("pNote").value = p.note;
  $("pHistory").value = p.history || "";
  $("pLink").value = p.link || "";
  $("pTopic").value = p.topic || "";
  topicSet = true;
  $("pGoshuin").checked = p.goshuin;
  $("pArea").value = p.area;
  document.querySelector(`[name=type][value=${p.type}]`).checked = true;
  $("formTitle").textContent = `「${p.name}」を修正`;
  $("pSend").textContent = "修正を保存する";
  $("pCancel").hidden = false;
  drawThumbs();
  drawMap(true);
  $("pForm").scrollIntoView();
}

async function loadMine() {
  mine = (await Store.posts()).filter(p => AREAS.some(a => a.id === p.area));
  $("mineTitle").textContent = `投稿したもの　${mine.length}か所`;
  $("mineEmpty").hidden = mine.length > 0;
  $("mine").replaceChildren(...mine.map(p => {
    const c = make("div", `card ${p.type}`), img = make("img"), t = make("span", "txt"), act = make("span", "act");
    img.src = p.photos[0].src;
    img.alt = "";
    t.append(make("strong", "", p.name),
      make("small", "", `${AREAS.find(a => a.id === p.area).name}・${p.type === "food" ? "おいしいもん" : "おすすめ場所"}${p.goshuin ? "・御朱印あり" : ""}`));
    const del = button("del", "削除", async () => {
      if (!del.dataset.sure) { del.dataset.sure = "1"; del.textContent = "本当に消す"; return; }
      try { await Store.remove(p); } catch (e) { say(sorry(e)); if (e.kind === "auth") askLogin(e); return; }
      const wasEditing = editing?.id === p.id;
      await loadMine().catch(() => {});
      if (wasEditing) clearForm(); else drawMap();
      say(`「${p.name}」を削除しました。`);
    });
    act.append(button("fix", "修正", () => edit(p)), del);
    c.append(img, t, act);
    return c;
  }));
}

function say(text) {
  $("done").textContent = text;
  $("done").hidden = false;
  scrollTo(0, 0);
}
async function loadNews() {
  const list = await Store.recent();
  const nameOf = id => [...SPOTS, ...SAKE, ...mine].find(s => s.id === id)?.name || "";
  $("newsEmpty").hidden = list.length > 0;
  $("news").replaceChildren(...list.map(c => {
    const li = make("li");
    const del = button("del", "削除", async () => {
      if (!del.dataset.sure) { del.dataset.sure = "1"; del.textContent = "本当に消す"; return; }
      try { await Store.removeComment(c.id); await loadNews(); }
      catch (e) { say(sorry(e)); if (e.kind === "auth") askLogin(e); }
    });
    li.append(make("small", "", nameOf(c.spot_id)), make("strong", "", c.name || "ななしさん"), make("p", "", c.body), del);
    return li;
  }));
}
function askLogin(e) {
  $("login").hidden = false;
  error(e ? sorry(e) : "", "lError");
  if (e) $("login").scrollIntoView();
}
$("login").onsubmit = async e => {
  e.preventDefault();
  error("", "lError");
  $("lSend").disabled = true;
  try {
    await Store.login($("lMail").value.trim(), $("lPass").value);
    $("lPass").value = "";
    $("login").hidden = true;
    if ($("desk").hidden) await start(); else { error(); say("ログインしました。続きから送れます。"); }
  } catch (err) { error(sorry(err), "lError"); }
  $("lSend").disabled = false;
};
$("logout").onclick = async () => { await Store.logout(); location.reload(); };

async function start() {
  $("desk").hidden = false;
  drawMap(true);
  try { await loadMine(); await loadNews(); drawMap(); }
  catch (e) { say(Store.local ? "このブラウザでは投稿を保存できません。プライベートモードの場合は、通常の画面でお試しください。" : sorry(e)); }
}
$("proto").hidden = !Store.local;
$("logout").hidden = Store.local;
if (Store.signedIn()) start(); else askLogin();
