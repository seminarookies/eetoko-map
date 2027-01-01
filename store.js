"use strict";
const Store = (() => {
  const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const write = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* 保存できなくても続ける */ } };
  const toSpot = p => ({
    ...p,
    icon: { castle: "🏯", temple: "🙏", shrine: "⛩️", noodle: "🍜" }[p.topic] || (p.type === "food" ? "🍽️" : "📍"),
    labelBelow: p.y < 22 // 地図の上端では、名前をピンの下に出す
  });
  const common = { toSpot, name: () => read("eetoko.name") || "", setName: n => write("eetoko.name", n) };
  function remote({ url, key }) {
    const BUCKET = "eetoko-photos", SESSION = "eetoko.session";
    let session = read(SESSION), renewing = null, device = read("eetoko.device");
    if (!device) { device = crypto.randomUUID(); write("eetoko.device", device); }
    const fail = (kind, status) => Object.assign(new Error(kind), { kind, status });
    const keep = s => { session = s; write(SESSION, s); };

    async function send(path, { method = "GET", body, headers = {}, type = "application/json", token } = {}) {
      let r;
      try {
        r = await fetch(url + path, {
          method, signal: AbortSignal.timeout(method === "GET" ? 15000 : 40000),
          headers: { apikey: key, ...(body ? { "Content-Type": type } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
          body: body && type === "application/json" ? JSON.stringify(body) : body
        });
      } catch { throw fail("offline"); }
      const data = await r.json().catch(() => null);
      if (!r.ok) throw fail(data?.message === "busy" ? "busy" : r.status === 401 || r.status === 403 ? "auth" : "server", r.status);
      return data;
    }
    const toSession = d => ({ access: d.access_token, refresh: d.refresh_token, until: Date.now() + d.expires_in * 1000 });
    async function token() {
      if (!session) throw fail("auth");
      if (session.until - Date.now() < 60000) {
        renewing ??= send("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: { refresh_token: session.refresh } })
          .then(d => keep(toSession(d)))
          .catch(e => { if (e.kind !== "offline" && e.status < 500) { keep(null); throw fail("auth"); } throw e; })
          .finally(() => { renewing = null; });
        await renewing;
      }
      return session.access;
    }
    const asOwner = async (path, o = {}) => send(path, { ...o, token: await token() });
    const rpc = (fn, body) => send(`/rest/v1/rpc/${fn}`, { method: "POST", body });
    const photoUrl = p => `${url}/storage/v1/object/public/${BUCKET}/${p}`;
    const removeFiles = paths => paths.length && asOwner(`/storage/v1/object/${BUCKET}`, { method: "DELETE", body: { prefixes: paths } });
    const mustDelete = async path => {
      const gone = await asOwner(path, { method: "DELETE", headers: { Prefer: "return=representation" } });
      if (!gone?.length) throw fail("auth");
    };

    return {
      ...common, local: false,
      async posts() {
        const list = await send("/rest/v1/eetoko_posts?select=*&order=created_at.desc");
        return list.map(p => ({ ...p, x: +p.x, y: +p.y, photos: p.photos.map(path => ({ path, src: photoUrl(path) })) }));
      },
      async reactions() {
        const list = await rpc("eetoko_reactions", { p_device: device });
        return Object.fromEntries(list.map(r => [r.spot_id, { likes: r.likes, mine: r.mine, comments: r.comments }]));
      },
      like: (spot, on) => rpc("eetoko_like", { p_spot: spot, p_device: device, p_on: on }),
      comments: spot => send(`/rest/v1/eetoko_comments?select=id,name,body&spot_id=eq.${encodeURIComponent(spot)}&order=id.asc`),
      recent: () => send("/rest/v1/eetoko_comments?select=id,spot_id,name,body&order=id.desc&limit=20"),
      comment: (spot, name, text) => rpc("eetoko_comment", { p_spot: spot, p_device: device, p_name: name, p_body: text }),
      removeComment: id => mustDelete(`/rest/v1/eetoko_comments?id=eq.${id}&select=id`),
      signedIn: () => !!session,
      async login(email, password) {
        const s = toSession(await send("/auth/v1/token?grant_type=password", { method: "POST", body: { email, password } })
          .catch(e => { throw e.status === 400 ? fail("login") : e; }));
        if (!await send("/rest/v1/rpc/eetoko_is_owner", { method: "POST", body: {}, token: s.access })) throw fail("notowner");
        keep(s);
      },
      async logout() {
        const t = session?.access;
        keep(null);
        if (t) await send("/auth/v1/logout?scope=local", { method: "POST", token: t }).catch(() => {});
      },
      async save(post, old) {
        const { id } = post, added = [], paths = [];
        try {
          for (const p of post.photos) {
            if (p.path) { paths.push(p.path); continue; }
            const path = `${id}/${crypto.randomUUID()}.jpg`;
            await asOwner(`/storage/v1/object/${BUCKET}/${path}`, { method: "POST", body: p.blob, type: "image/jpeg", headers: { "cache-control": "max-age=31536000" } });
            added.push(path);
            paths.push(path);
          }
          const { area, type, topic, goshuin, name, note, history, link, x, y } = post;
          await asOwner("/rest/v1/eetoko_posts?on_conflict=id", {
            method: "POST", headers: { Prefer: "resolution=merge-duplicates" },
            body: { id, area, type, goshuin, name, note, history, x, y, photos: paths, ...(link || old?.link ? { link } : {}), ...(topic || old?.topic ? { topic } : {}) }
          });
        } catch (e) {
          if (e.kind !== "offline") await Promise.resolve(removeFiles(added)).catch(() => {});
          throw e;
        }
        const unused = (old?.photos || []).map(p => p.path).filter(p => !paths.includes(p));
        await Promise.resolve(removeFiles(unused)).catch(() => {});
      },
      async remove(post) {
        await mustDelete(`/rest/v1/eetoko_posts?id=eq.${post.id}&select=id`);
        await Promise.resolve(removeFiles(post.photos.map(p => p.path))).catch(() => {});
      }
    };
  }
  function local() {
    const KEY = "eetokoMap.prototype.v1";
    const state = () => ({ liked: {}, comments: {}, ...read(KEY) });
    const db = (mode, work) => new Promise((ok, ng) => {
      const open = indexedDB.open("eetokoMap.prototype", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("posts", { keyPath: "id" });
      open.onerror = () => ng(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction("posts", mode), req = work(tx.objectStore("posts"));
        tx.oncomplete = () => { open.result.close(); ok(req.result); };
        tx.onabort = tx.onerror = () => { open.result.close(); ng(tx.error); };
      };
    });
    const list = (s, spot) => (s.comments[spot] || []).map((c, i) => ({ id: `${spot}|${i}`, spot_id: spot, name: c.name, body: c.text }));
    return {
      ...common, local: true,
      posts: async () => (await db("readonly", s => s.getAll())).sort((a, b) => b.createdAt - a.createdAt)
        .map(p => ({ ...p, photos: p.photos.map(src => ({ src })) })),
      async reactions() {
        const s = state(), out = {};
        for (const id of new Set([...Object.keys(s.liked), ...Object.keys(s.comments)])) {
          out[id] = { likes: s.liked[id] ? 1 : 0, mine: !!s.liked[id], comments: (s.comments[id] || []).length };
        }
        return out;
      },
      async like(spot, on) {
        const s = state();
        if (on) s.liked[spot] = true; else delete s.liked[spot];
        write(KEY, s);
        return on ? 1 : 0;
      },
      comments: async spot => list(state(), spot),
      recent: async () => { const s = state(); return Object.keys(s.comments).flatMap(k => list(s, k)).slice(0, 20); },
      async comment(spot, name, text) {
        const s = state();
        (s.comments[spot] ??= []).push({ name, text });
        write(KEY, s);
      },
      async removeComment(id) {
        const s = state(), [spot, i] = id.split("|");
        s.comments[spot].splice(+i, 1);
        write(KEY, s);
      },
      signedIn: () => true,
      login: async () => {},
      logout: async () => {},
      save: (post, old) => db("readwrite", s => s.put({
        ...post, createdAt: old?.createdAt || Date.now(), photos: post.photos.map(p => p.src)
      })),
      remove: post => db("readwrite", s => s.delete(post.id))
    };
  }

  if (CONFIG.url) return remote(CONFIG);
  return ["localhost", "127.0.0.1"].includes(location.hostname) ? local() : null;
})();
const sorry = e => ({
  offline: "つながりませんでした。電波のよい所で、もう一度お試しください。",
  busy: "短い時間にたくさん届いています。1分ほど待って、もう一度お試しください。",
  auth: "ログインが切れています。もう一度ログインしてください。",
  login: "メールアドレスかパスワードが違うようです。",
  notowner: "このアカウントでは投稿できません。"
})[e?.kind] || "うまくいきませんでした。少し待って、もう一度お試しください。";
