(function () {
  const STORAGE_KEY = "dianzi-pet-v1";
  const DB_NAME = "dianzi-pet";
  const MAX_PHOTO_EDGE = 1280;
  const MAX_VIDEO_BYTES = 80 * 1024 * 1024;

  const ACTIONS = {
    idle: { loop: true, duration: 0, mood: 0, food: 0, fx: null },
    eat: { loop: false, duration: 2600, mood: 6, food: 18, fx: "food" },
    play: { loop: false, duration: 2400, mood: 14, food: -6, fx: "ball" },
    sleep: { loop: true, duration: 0, mood: 8, food: -2, fx: "zzz" },
    jump: { loop: false, duration: 1450, mood: 8, food: -4, fx: "pop" },
    greet: { loop: false, duration: 2600, mood: 10, food: 0, fx: "hearts" },
  };

  const HATS = {
    beret: `<svg viewBox="0 0 200 120" aria-hidden="true"><ellipse cx="100" cy="92" rx="70" ry="16" fill="#c44766"/><path d="M40 78 Q30 30 100 28 Q175 30 162 78 Q140 96 100 92 Q60 96 40 78" fill="#d45374"/><circle cx="150" cy="56" r="11" fill="#e48aa0"/></svg>`,
    straw: `<svg viewBox="0 0 200 120" aria-hidden="true"><ellipse cx="100" cy="80" rx="92" ry="18" fill="#e6c27a"/><path d="M62 76 Q70 28 100 24 Q132 28 140 76 Z" fill="#f0d59a"/><rect x="66" y="64" width="70" height="10" rx="4" fill="#d07a45"/><ellipse cx="100" cy="78" rx="40" ry="9" fill="#efd7a4"/></svg>`,
    crown: `<svg viewBox="0 0 200 110" aria-hidden="true"><path d="M20 90 L35 38 L70 68 L100 22 L130 68 L165 38 L180 90 Z" fill="#f2c14e" stroke="#d89a1d" stroke-width="4" stroke-linejoin="round"/><circle cx="35" cy="36" r="6" fill="#e36b4f"/><circle cx="100" cy="20" r="6" fill="#6ea48a"/><circle cx="165" cy="36" r="6" fill="#7eb0d8"/><rect x="20" y="84" width="160" height="14" rx="4" fill="#e2b02e"/></svg>`,
    ears: `<svg viewBox="0 0 200 120" aria-hidden="true"><path d="M48 100 L30 28 L92 78 Z" fill="#3c2a22"/><path d="M58 96 L46 42 L86 78 Z" fill="#f2a3b5"/><path d="M152 100 L170 28 L108 78 Z" fill="#3c2a22"/><path d="M142 96 L154 42 L114 78 Z" fill="#f2a3b5"/><path d="M48 96 Q100 114 152 96" stroke="#3c2a22" stroke-width="8" fill="none" stroke-linecap="round"/></svg>`,
    santa: `<svg viewBox="0 0 200 140" aria-hidden="true"><path d="M48 108 Q58 48 118 40 Q156 36 170 62 Q140 50 122 74 Q92 46 48 108" fill="#d64545"/><circle cx="172" cy="54" r="14" fill="#fff"/><ellipse cx="100" cy="112" rx="64" ry="16" fill="#fff"/></svg>`,
    cap: `<svg viewBox="0 0 200 120" aria-hidden="true"><path d="M36 78 Q40 36 108 32 Q150 34 156 70 Q120 86 36 78" fill="#355f9a"/><path d="M118 72 Q180 58 196 82 Q150 78 116 88 Z" fill="#2a4e82"/><rect x="46" y="66" width="90" height="12" rx="4" fill="#e36b4f"/></svg>`,
  };

  const GLASSES = {
    round: `<svg viewBox="0 0 200 70" aria-hidden="true"><circle cx="55" cy="35" r="24" stroke="#3c2a22" stroke-width="6" fill="rgba(255,255,255,.2)"/><circle cx="145" cy="35" r="24" stroke="#3c2a22" stroke-width="6" fill="rgba(255,255,255,.2)"/><path d="M79 35 H121" stroke="#3c2a22" stroke-width="6" stroke-linecap="round"/><path d="M31 32 H14 M169 32 H186" stroke="#3c2a22" stroke-width="6" stroke-linecap="round"/></svg>`,
    sun: `<svg viewBox="0 0 200 70" aria-hidden="true"><rect x="22" y="16" width="62" height="38" rx="12" fill="#243044"/><rect x="116" y="16" width="62" height="38" rx="12" fill="#243044"/><path d="M84 35 H116" stroke="#243044" stroke-width="6"/><path d="M22 30 H8 M178 30 H192" stroke="#243044" stroke-width="6" stroke-linecap="round"/></svg>`,
    heart: `<svg viewBox="0 0 200 80" aria-hidden="true"><path d="M50 34 C50 20 30 18 30 34 C30 46 50 56 50 66 C50 56 70 46 70 34 C70 18 50 20 50 34 Z" fill="rgba(244,138,180,.45)" stroke="#e36b8a" stroke-width="4"/><path d="M150 34 C150 20 130 18 130 34 C130 46 150 56 150 66 C150 56 170 46 170 34 C170 18 150 20 150 34 Z" fill="rgba(244,138,180,.45)" stroke="#e36b8a" stroke-width="4"/><path d="M70 36 H130" stroke="#e36b8a" stroke-width="5" stroke-linecap="round"/></svg>`,
    star: `<svg viewBox="0 0 200 80" aria-hidden="true"><polygon points="48,8 56,30 80,30 60,44 68,66 48,52 28,66 36,44 16,30 40,30" fill="rgba(255,220,80,.4)" stroke="#e2b02e" stroke-width="4" stroke-linejoin="round"/><polygon points="150,8 158,30 182,30 162,44 170,66 150,52 130,66 138,44 118,30 142,30" fill="rgba(255,220,80,.4)" stroke="#e2b02e" stroke-width="4" stroke-linejoin="round"/><path d="M80 36 H118" stroke="#e2b02e" stroke-width="5" stroke-linecap="round"/></svg>`,
  };

  const SCARVES = {
    red: `<svg viewBox="0 0 200 96" aria-hidden="true"><path d="M28 30 Q100 8 172 30 Q152 48 100 40 Q48 48 28 30" fill="#d64545"/><path d="M72 42 C66 68 58 74 66 90" stroke="#d64545" stroke-width="14" fill="none" stroke-linecap="round"/><path d="M128 42 C140 68 150 74 140 90" stroke="#d64545" stroke-width="14" fill="none" stroke-linecap="round"/><path d="M58 84 l8 10 l-14 1 Z" fill="#f6d7a8"/><path d="M134 84 l10 10 l-2 6 Z" fill="#f6d7a8"/></svg>`,
    plaid: `<svg viewBox="0 0 200 96" aria-hidden="true"><path d="M28 30 Q100 8 172 30 Q152 48 100 40 Q48 48 28 30" fill="#355f9a"/><path d="M72 42 C66 68 58 74 66 90" stroke="#355f9a" stroke-width="14" fill="none" stroke-linecap="round"/><path d="M128 42 C140 68 150 74 140 90" stroke="#355f9a" stroke-width="14" fill="none" stroke-linecap="round"/><path d="M36 26 H164 M48 40 H156" stroke="#f2c14e" stroke-width="3"/><path d="M78 18 V46 M100 14 V48 M124 18 V46" stroke="#f2c14e" stroke-width="3"/><path d="M64 52 V88 M132 52 V88" stroke="#e36b4f" stroke-width="3"/></svg>`,
    bow: `<svg viewBox="0 0 200 78" aria-hidden="true"><path d="M100 40 C82 14 28 16 34 42 C28 68 82 66 100 44 C118 66 172 68 166 42 C172 16 118 14 100 40 Z" fill="#f48ab4"/><circle cx="100" cy="42" r="10" fill="#e36b8a"/><path d="M94 50 L78 74 L92 68 Z" fill="#f48ab4"/><path d="M106 50 L122 74 L108 68 Z" fill="#f48ab4"/></svg>`,
  };

  const CLOTHES = {
    stripe: `<svg viewBox="0 0 200 150" preserveAspectRatio="none" aria-hidden="true"><path d="M0 36 C48 72 72 24 100 38 C128 24 152 72 200 36 L200 150 L0 150 Z" fill="#f7fbff"/><path d="M0 62 H200 V78 H0 Z" fill="#7eb0d8"/><path d="M0 94 H200 V110 H0 Z" fill="#7eb0d8"/><path d="M0 126 H200 V142 H0 Z" fill="#7eb0d8"/></svg>`,
    vest: `<svg viewBox="0 0 200 150" preserveAspectRatio="none" aria-hidden="true"><path d="M0 40 C36 78 62 34 86 56 L74 150 L0 150 Z" fill="#f2c14b"/><path d="M200 40 C164 78 138 34 114 56 L126 150 L200 150 Z" fill="#f2c14b"/><circle cx="78" cy="78" r="4" fill="#d89a1d"/><circle cx="122" cy="78" r="4" fill="#d89a1d"/></svg>`,
    dress: `<svg viewBox="0 0 200 150" preserveAspectRatio="none" aria-hidden="true"><path d="M58 8 C78 36 122 36 142 8 L168 52 L200 150 L0 150 L32 52 Z" fill="#f4a4c4"/><path d="M70 20 H130" stroke="#fff" stroke-width="6" stroke-linecap="round"/></svg>`,
    hoodie: `<svg viewBox="0 0 200 150" preserveAspectRatio="none" aria-hidden="true"><path d="M8 58 Q28 8 70 30 Q100 6 130 30 Q172 8 192 58 L200 150 L0 150 Z" fill="#6e8fd6"/><path d="M70 28 Q100 8 130 28 Q112 48 100 44 Q88 48 70 28" fill="#5d7cc4"/><rect x="72" y="88" width="56" height="32" rx="10" fill="#5d7cc4"/></svg>`,
  };

  const GROUPS = [
    {
      key: "hat",
      title: "帽子",
      options: [
        { id: "none", label: "无" },
        { id: "beret", label: "贝雷帽" },
        { id: "straw", label: "草帽" },
        { id: "crown", label: "皇冠" },
        { id: "ears", label: "猫耳" },
        { id: "santa", label: "圣诞帽" },
        { id: "cap", label: "鸭舌帽" },
      ],
    },
    {
      key: "glasses",
      title: "眼镜",
      options: [
        { id: "none", label: "无" },
        { id: "round", label: "圆框" },
        { id: "sun", label: "墨镜" },
        { id: "heart", label: "爱心" },
        { id: "star", label: "星星" },
      ],
    },
    {
      key: "scarf",
      title: "围巾",
      options: [
        { id: "none", label: "无" },
        { id: "red", label: "红围巾" },
        { id: "plaid", label: "格纹" },
        { id: "bow", label: "蝴蝶结" },
      ],
    },
    {
      key: "clothes",
      title: "衣服",
      options: [
        { id: "none", label: "无" },
        { id: "stripe", label: "条纹衫" },
        { id: "vest", label: "背心" },
        { id: "dress", label: "裙子" },
        { id: "hoodie", label: "帽衫" },
      ],
    },
    {
      key: "scene",
      title: "场景",
      options: [
        { id: "room", label: "小屋", swatch: "linear-gradient(#f8dcc0,#e7b889)" },
        { id: "grass", label: "草地", swatch: "linear-gradient(#c5ecf8,#7dbe6a)" },
        { id: "sea", label: "海边", swatch: "linear-gradient(#b7e4f6,#f0d7a8)" },
        { id: "night", label: "星空", swatch: "linear-gradient(#3d4d78,#1b2036)" },
        { id: "sakura", label: "樱花", swatch: "linear-gradient(#ffd0e2,#c7e0b4)" },
      ],
    },
  ];

  const LOOK_LABEL = { photo: "照片", video: "视频", frame: "定格" };
  const SVG_BANK = { hat: HATS, glasses: GLASSES, scarf: SCARVES, clothes: CLOTHES };

  const $ = (id) => document.getElementById(id);
  const els = {
    stage: $("stage"),
    pet: $("pet"),
    portrait: $("portrait"),
    img: $("petImage"),
    video: $("petVideo"),
    rig: $("placeholder"),
    hatOnPhoto: $("hatOnPhoto"),
    glassesOnPhoto: $("glassesOnPhoto"),
    scarfOnPhoto: $("scarfOnPhoto"),
    clothesOnPhoto: $("clothesOnPhoto"),
    emptyActions: $("emptyActions"),
    hatSlot: $("hatSlot"),
    glassesSlot: $("glassesSlot"),
    scarfSlot: $("scarfSlot"),
    clothesSlot: $("clothesSlot"),
    fxSlot: $("fxSlot"),
    bubble: $("bubble"),
    nameTag: $("nameTag"),
    moodMeter: $("moodMeter"),
    moodFill: $("moodFill"),
    foodMeter: $("foodMeter"),
    foodFill: $("foodFill"),
    segment: $("segment"),
    openLook: $("openLook"),
    lookModal: $("lookModal"),
    closeLook: $("closeLook"),
    photoInput: $("photoInput"),
    videoInput: $("videoInput"),
    pickPhoto: $("pickPhoto"),
    pickVideo: $("pickVideo"),
    emptyPhoto: $("emptyPhoto"),
    emptyVideo: $("emptyVideo"),
    lookChoices: $("lookChoices"),
    captureFrame: $("captureFrame"),
    removePhoto: $("removePhoto"),
    removeVideo: $("removeVideo"),
    removeFrame: $("removeFrame"),
    mediaStatus: $("mediaStatus"),
    openOutfit: $("openOutfit"),
    closeOutfit: $("closeOutfit"),
    outfitSheet: $("outfitSheet"),
    outfitGroups: $("outfitGroups"),
    clearOutfit: $("clearOutfit"),
    backdrop: $("backdrop"),
    lookBadge: $("lookBadge"),
    tapHint: $("tapHint"),
  };

  const state = {
    name: "团团",
    look: "photo",
    outfit: { hat: "none", glasses: "none", scarf: "none", clothes: "none", scene: "room" },
    mood: 68,
    fullness: 62,
    action: "idle",
    lastVisit: Date.now(),
  };

  const urls = { photo: null, video: null, frame: null };
  let missedYou = false;
  let actionTimer = 0;
  let bubbleTimer = 0;
  let dbPromise = null;

  function clamp(n) {
    return Math.max(0, Math.min(100, Math.round(n)));
  }

  function idb() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains("media")) {
            req.result.createObjectStore("media");
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => {
          dbPromise = null;
          reject(req.error);
        };
      });
    }
    return dbPromise;
  }

  function idbPut(key, value) {
    return idb().then(
      (db) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction("media", "readwrite");
          tx.objectStore("media").put(value, key);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        })
    );
  }

  function idbGet(key) {
    return idb().then(
      (db) =>
        new Promise((resolve, reject) => {
          const req = db.transaction("media", "readonly").objectStore("media").get(key);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => reject(req.error);
        })
    );
  }

  function idbDel(key) {
    return idb().then(
      (db) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction("media", "readwrite");
          tx.objectStore("media").delete(key);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        })
    );
  }

  function knownOption(groupKey, id) {
    const group = GROUPS.find((g) => g.key === groupKey);
    return group.options.some((o) => o.id === id);
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (typeof saved.name === "string" && saved.name.trim()) {
          state.name = saved.name.trim().slice(0, 8);
        }
        if (saved.look === "photo" || saved.look === "video" || saved.look === "frame") {
          state.look = saved.look;
        }
        if (saved.outfit && typeof saved.outfit === "object") {
          for (const key of Object.keys(state.outfit)) {
            if (knownOption(key, saved.outfit[key])) state.outfit[key] = saved.outfit[key];
          }
        }
        if (Number.isFinite(saved.mood)) state.mood = clamp(saved.mood);
        if (Number.isFinite(saved.fullness)) state.fullness = clamp(saved.fullness);
        if (Number.isFinite(saved.lastVisit)) state.lastVisit = saved.lastVisit;
      }
    } catch (err) {
      /* keep defaults */
    }
    const hours = (Date.now() - state.lastVisit) / 36e5;
    if (hours > 0.2) {
      state.fullness = clamp(state.fullness - hours * 6);
      state.mood = clamp(state.mood - hours * 3);
    }
    if (hours >= 1) missedYou = true;
    state.lastVisit = Date.now();
    saveState();
  }

  function saveState() {
    state.lastVisit = Date.now();
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          name: state.name,
          look: state.look,
          outfit: state.outfit,
          mood: state.mood,
          fullness: state.fullness,
          lastVisit: state.lastVisit,
        })
      );
    } catch (err) {
      /* private mode or full storage */
    }
    document.title = `${state.name} · 电子宠物`;
    if (!els.nameTag.querySelector("input")) els.nameTag.textContent = state.name;
    els.portrait.setAttribute("aria-label", `${state.name}的形象`);
  }

  function renderMeters() {
    els.moodFill.style.width = `${state.mood}%`;
    els.foodFill.style.width = `${state.fullness}%`;
    els.moodMeter.setAttribute("aria-valuenow", String(state.mood));
    els.foodMeter.setAttribute("aria-valuenow", String(state.fullness));
  }

  function showBubble(text, ms) {
    els.bubble.textContent = text || "";
    els.bubble.hidden = !text;
    clearTimeout(bubbleTimer);
    if (text && ms > 0) {
      bubbleTimer = setTimeout(() => {
        els.bubble.hidden = true;
      }, ms);
    }
  }

  function clearFx() {
    els.fxSlot.replaceChildren();
  }

  function spawnFx(kind) {
    clearFx();
    if (!kind) return;
    if (kind === "food") {
      ["🍚", "🥕", "🐟", "🍎"].forEach((emo, i) => {
        const node = document.createElement("span");
        node.className = "particle food";
        node.textContent = emo;
        node.style.left = `${12 + i * 20}%`;
        node.style.animationDelay = `${i * 0.16}s`;
        els.fxSlot.appendChild(node);
      });
    } else if (kind === "ball") {
      const ball = document.createElement("span");
      ball.className = "ball";
      els.fxSlot.appendChild(ball);
    } else if (kind === "zzz") {
      ["z", "z", "Z"].forEach((ch, i) => {
        const node = document.createElement("span");
        node.className = "particle zzz";
        node.textContent = ch;
        node.style.fontSize = `${16 + i * 6}px`;
        node.style.right = `${8 + i * 7}%`;
        node.style.animationDelay = `${i * 0.45}s`;
        els.fxSlot.appendChild(node);
      });
    } else if (kind === "hearts") {
      ["💛", "💗", "✨"].forEach((emo, i) => {
        const node = document.createElement("span");
        node.className = "particle heart";
        node.textContent = emo;
        node.style.left = `${28 + i * 18}%`;
        node.style.top = `${10 + i * 6}%`;
        node.style.animationDelay = `${i * 0.15}s`;
        els.fxSlot.appendChild(node);
      });
    } else if (kind === "pop") {
      ["✦", "✧", "✦"].forEach((emo, i) => {
        const node = document.createElement("span");
        node.className = "particle pop";
        node.textContent = emo;
        node.style.left = `${20 + i * 24}%`;
        node.style.top = "8%";
        node.style.animationDelay = `${i * 0.08}s`;
        els.fxSlot.appendChild(node);
      });
    }
  }

  function lineFor(id) {
    if (id === "eat") return state.fullness > 90 ? "已经很饱啦" : "好好吃！";
    if (id === "play") return state.fullness < 18 ? "玩一会儿就想吃饭" : "再来一次！";
    if (id === "sleep") return "晚安…";
    if (id === "jump") return "嘿！";
    if (id === "greet") return `你好呀，我是${state.name}`;
    return "我在这儿";
  }

  function doAction(id, opts) {
    const spec = ACTIONS[id];
    if (!spec) return;
    const quiet = opts && opts.quiet;
    clearTimeout(actionTimer);
    state.action = id;
    els.pet.dataset.action = "";
    void els.pet.offsetWidth;
    els.pet.dataset.action = id;
    els.stage.classList.toggle("is-sleeping", id === "sleep");
    document.querySelectorAll(".actions button").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.action === id));
    });
    if (quiet) {
      showBubble("", 0);
      els.bubble.hidden = true;
      clearFx();
      return;
    }
    if (id !== "idle") {
      const line = lineFor(id);
      state.mood = clamp(state.mood + spec.mood);
      state.fullness = clamp(state.fullness + spec.food);
      renderMeters();
      saveState();
      showBubble(line, spec.loop ? 2600 : spec.duration);
      spawnFx(spec.fx);
      if (navigator.vibrate) navigator.vibrate(12);
    } else {
      showBubble("我在这儿", 1200);
      clearFx();
    }
    if (!spec.loop) {
      actionTimer = setTimeout(() => doAction("idle", { quiet: true }), spec.duration);
    }
  }

  function svgFor(slot, id) {
    if (!id || id === "none") return "";
    const bank = SVG_BANK[slot];
    return (bank && bank[id]) || "";
  }

  function applyOutfit() {
    els.stage.dataset.scene = state.outfit.scene;
    const hat = svgFor("hat", state.outfit.hat);
    const glasses = svgFor("glasses", state.outfit.glasses);
    const scarf = svgFor("scarf", state.outfit.scarf);
    const clothes = svgFor("clothes", state.outfit.clothes);
    els.hatSlot.dataset.hat = state.outfit.hat;
    els.hatOnPhoto.dataset.hat = state.outfit.hat;
    els.scarfSlot.dataset.scarf = state.outfit.scarf;
    els.scarfOnPhoto.dataset.scarf = state.outfit.scarf;
    els.hatSlot.innerHTML = hat;
    els.hatOnPhoto.innerHTML = hat;
    els.glassesSlot.innerHTML = glasses;
    els.glassesOnPhoto.innerHTML = glasses;
    els.scarfSlot.innerHTML = scarf;
    els.scarfOnPhoto.innerHTML = scarf;
    els.clothesSlot.innerHTML = clothes;
    els.clothesOnPhoto.innerHTML = clothes;
    document.querySelectorAll("#outfitGroups .chip").forEach((chip) => {
      const selected = state.outfit[chip.dataset.slot] === chip.dataset.option;
      chip.setAttribute("aria-pressed", String(selected));
    });
  }

  function renderOutfit() {
    const frag = document.createDocumentFragment();
    GROUPS.forEach((group) => {
      const title = document.createElement("div");
      title.className = "group-title";
      title.textContent = group.title;
      const row = document.createElement("div");
      row.className = "chip-row";
      row.setAttribute("role", "group");
      row.setAttribute("aria-label", group.title);
      group.options.forEach((opt) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "chip";
        btn.dataset.slot = group.key;
        btn.dataset.option = opt.id;
        btn.setAttribute("aria-pressed", "false");
        btn.setAttribute("aria-label", `${group.title} ${opt.label}`);
        const preview = document.createElement("span");
        preview.className = "preview";
        if (opt.swatch) {
          const swatch = document.createElement("span");
          swatch.className = "swatch";
          swatch.style.background = opt.swatch;
          preview.appendChild(swatch);
        } else if (opt.id === "none") {
          preview.classList.add("none-mark");
          preview.textContent = "—";
        } else {
          preview.innerHTML = svgFor(group.key, opt.id);
        }
        const label = document.createElement("span");
        label.className = "chip-label";
        label.textContent = opt.label;
        btn.append(preview, label);
        row.appendChild(btn);
      });
      frag.append(title, row);
    });
    els.outfitGroups.replaceChildren(frag);
    applyOutfit();
  }

  function availableLooks() {
    const list = [];
    if (urls.photo) list.push("photo");
    if (urls.video) list.push("video");
    if (urls.frame) list.push("frame");
    return list;
  }

  function fillSegment(container, modal) {
    const available = availableLooks();
    const ids = ["photo", "video", "frame"].filter((id) => available.includes(id));
    container.replaceChildren();
    container.hidden = modal ? ids.length === 0 : ids.length < 2;
    if (container.hidden) return;
    ids.forEach((id) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.look = id;
      btn.textContent = LOOK_LABEL[id];
      btn.setAttribute("aria-pressed", String(state.look === id));
      container.appendChild(btn);
    });
  }

  function renderLookControls() {
    fillSegment(els.segment, false);
    fillSegment(els.lookChoices, true);
    const available = availableLooks();
    const bits = [];
    bits.push(urls.photo ? "已有照片" : "还没有照片");
    bits.push(urls.video ? "已有视频" : "还没有视频");
    bits.push(urls.frame ? "已有定格" : "还没有定格");
    els.mediaStatus.textContent = bits.join(" · ");
    els.captureFrame.disabled = !urls.video;
    els.removePhoto.disabled = !urls.photo;
    els.removeVideo.disabled = !urls.video;
    els.removeFrame.disabled = !urls.frame;
    if (!available.length) els.lookChoices.hidden = true;
  }

  function applyLook() {
    const available = availableLooks();
    if (!available.includes(state.look)) state.look = available[0] || "photo";
    const look = available.includes(state.look) ? state.look : null;
    const showStill = look === "photo" || look === "frame";
    const media = available.length > 0;
    els.rig.hidden = media;
    els.pet.dataset.mode = media ? "media" : "rig";
    els.portrait.hidden = !media;
    els.emptyActions.hidden = media;
    els.img.hidden = !showStill;
    els.video.hidden = look !== "video";
    els.tapHint.hidden = true;
    if (showStill) {
      const url = look === "frame" ? urls.frame : urls.photo;
      if (url && els.img.getAttribute("src") !== url) els.img.src = url;
      els.video.pause();
    } else if (look === "video" && urls.video) {
      if (els.video.getAttribute("src") !== urls.video) els.video.src = urls.video;
      const play = els.video.play();
      if (play && play.catch) {
        play.catch(() => {
          els.tapHint.hidden = false;
        });
      }
    } else {
      els.img.removeAttribute("src");
      els.video.pause();
    }
    if (look === "video") {
      els.lookBadge.hidden = false;
      els.lookBadge.textContent = "视频";
    } else if (look === "frame") {
      els.lookBadge.hidden = false;
      els.lookBadge.textContent = "定格";
    } else {
      els.lookBadge.hidden = true;
    }
    els.portrait.dataset.look = look || "empty";
    renderLookControls();
  }

  function setUrl(kind, blob) {
    if (urls[kind]) URL.revokeObjectURL(urls[kind]);
    urls[kind] = blob ? URL.createObjectURL(blob) : null;
  }

  async function preparePhoto(file) {
    if (file.type === "image/gif") return file;
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_PHOTO_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    if (bitmap.close) bitmap.close();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (!blob) throw new Error("encode");
    return blob;
  }

  async function handlePhoto(file) {
    if (!file || !isImage(file)) {
      showBubble("请换一张照片", 1800);
      return;
    }
    showBubble("正在放进框里…", 4000);
    try {
      const blob = await preparePhoto(file);
      await idbPut("photo", blob);
      setUrl("photo", blob);
      state.look = "photo";
      saveState();
      applyLook();
      showBubble("照片形象好了", 1600);
      closeLook();
    } catch (err) {
      showBubble("这张照片读不了，换 jpg 或 png", 2200);
    }
  }

  async function handleVideo(file) {
    if (!file || !isVideo(file)) {
      showBubble("请换一段视频", 1800);
      return;
    }
    if (file.size > MAX_VIDEO_BYTES) {
      showBubble("视频太大了，换一段短一点的", 2200);
      return;
    }
    showBubble("正在安放视频…", 4000);
    try {
      await idbPut("video", file);
      setUrl("video", file);
      state.look = "video";
      saveState();
      applyLook();
      showBubble("视频在循环播了", 1600);
      closeLook();
    } catch (err) {
      showBubble("这段视频存不下", 2000);
    }
  }

  function isImage(file) {
    return file.type.startsWith("image/") || /\.(png|jpe?g|gif|webp|bmp|heic|heif)$/i.test(file.name);
  }

  function isVideo(file) {
    return file.type.startsWith("video/") || /\.(mp4|webm|mov|m4v|ogg|ogv)$/i.test(file.name);
  }

  async function captureFrame() {
    const video = els.video;
    if (!urls.video) {
      showBubble("先上传一段视频", 1600);
      return;
    }
    if (video.getAttribute("src") !== urls.video) video.src = urls.video;
    const wasHidden = video.hidden;
    if (wasHidden) {
      video.hidden = false;
      video.style.position = "fixed";
      video.style.left = "-200vw";
      video.style.width = "320px";
      video.style.height = "180px";
    }
    if (video.readyState < 2) {
      try {
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error("timeout")), 5000);
          const done = () => {
            clearTimeout(timer);
            resolve();
          };
          video.addEventListener("loadeddata", done, { once: true });
          if (video.readyState >= 2) done();
          else video.load();
        });
      } catch (err) {
        restoreVideoPeek(video, wasHidden);
        showBubble("视频还没准备好", 1600);
        return;
      }
    }
    if (!video.videoWidth) {
      try {
        await video.play();
      } catch (err) {
        /* a paused frame is enough when the decoder has one */
      }
    }
    if (!video.videoWidth) {
      restoreVideoPeek(video, wasHidden);
      showBubble("视频还没准备好", 1600);
      return;
    }
    let blob = null;
    try {
      const scale = Math.min(1, MAX_PHOTO_EDGE / video.videoWidth);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
      blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    } catch (err) {
      blob = null;
    } finally {
      restoreVideoPeek(video, wasHidden);
    }
    if (!blob) {
      showBubble("这一帧没有截下来", 1600);
      return;
    }
    await idbPut("frame", blob);
    setUrl("frame", blob);
    state.look = "frame";
    saveState();
    applyLook();
    showBubble("定格好了", 1500);
    closeLook();
  }

  function restoreVideoPeek(video, wasHidden) {
    video.style.position = "";
    video.style.left = "";
    video.style.width = "";
    video.style.height = "";
    if (wasHidden) video.hidden = true;
  }

  async function removeMedia(kind) {
    try {
      await idbDel(kind);
    } catch (err) {
      /* still drop it from the session */
    }
    setUrl(kind, null);
    if (kind === "video") {
      els.video.removeAttribute("src");
      els.video.load();
    }
    if (kind === "photo" || kind === "frame") {
      if ((kind === "photo" && state.look === "photo") || (kind === "frame" && state.look === "frame")) {
        els.img.removeAttribute("src");
      }
    }
    const available = availableLooks();
    if (!available.includes(state.look)) state.look = available[0] || "photo";
    saveState();
    applyLook();
    showBubble("拿掉了", 1200);
  }

  function chooseLook(id) {
    if (!availableLooks().includes(id)) return;
    state.look = id;
    saveState();
    applyLook();
  }

  function openLook() {
    renderLookControls();
    els.lookModal.hidden = false;
  }

  function closeLook() {
    els.lookModal.hidden = true;
  }

  const desktopQuery = window.matchMedia("(min-width: 980px)");

  function setOutfitOpen(open) {
    const desktop = desktopQuery.matches;
    document.body.classList.toggle("outfit-open", open && !desktop);
    els.openOutfit.setAttribute("aria-expanded", String(open || desktop));
    els.outfitSheet.inert = desktop ? false : !open;
    els.backdrop.hidden = desktop || !open;
  }

  function bindFileInput(input, handler) {
    input.addEventListener("change", () => {
      const file = input.files && input.files[0];
      input.value = "";
      if (file) handler(file);
    });
  }

  function wire() {
    document.querySelectorAll(".actions button").forEach((btn) => {
      btn.addEventListener("click", () => doAction(btn.dataset.action));
    });

    els.outfitGroups.addEventListener("click", (event) => {
      const chip = event.target.closest(".chip");
      if (!chip) return;
      state.outfit[chip.dataset.slot] = chip.dataset.option;
      saveState();
      applyOutfit();
      els.pet.classList.add("just-dressed");
      setTimeout(() => els.pet.classList.remove("just-dressed"), 380);
    });

    els.clearOutfit.addEventListener("click", () => {
      state.outfit.hat = "none";
      state.outfit.glasses = "none";
      state.outfit.scarf = "none";
      state.outfit.clothes = "none";
      saveState();
      applyOutfit();
      showBubble("打扮清干净了", 1400);
    });

    els.openOutfit.addEventListener("click", () => setOutfitOpen(true));
    els.closeOutfit.addEventListener("click", () => setOutfitOpen(false));
    els.backdrop.addEventListener("click", () => setOutfitOpen(false));

    els.openLook.addEventListener("click", openLook);
    els.closeLook.addEventListener("click", closeLook);
    els.lookModal.addEventListener("click", (event) => {
      if (event.target === els.lookModal) closeLook();
    });

    els.pickPhoto.addEventListener("click", () => els.photoInput.click());
    els.pickVideo.addEventListener("click", () => els.videoInput.click());
    els.emptyPhoto.addEventListener("click", () => els.photoInput.click());
    els.emptyVideo.addEventListener("click", () => els.videoInput.click());
    bindFileInput(els.photoInput, handlePhoto);
    bindFileInput(els.videoInput, handleVideo);
    els.captureFrame.addEventListener("click", () => {
      captureFrame().catch(() => showBubble("这一帧没有截下来", 1600));
    });
    els.removePhoto.addEventListener("click", () => removeMedia("photo"));
    els.removeVideo.addEventListener("click", () => removeMedia("video"));
    els.removeFrame.addEventListener("click", () => removeMedia("frame"));

    els.segment.addEventListener("click", (event) => {
      const btn = event.target.closest("[data-look]");
      if (btn) chooseLook(btn.dataset.look);
    });
    els.lookChoices.addEventListener("click", (event) => {
      const btn = event.target.closest("[data-look]");
      if (btn) chooseLook(btn.dataset.look);
    });

    els.portrait.addEventListener("click", () => {
      if (state.look === "video" && urls.video) {
        els.video.play().then(() => {
          els.tapHint.hidden = true;
        }).catch(() => {
          els.tapHint.hidden = false;
        });
        return;
      }
      if (state.action === "idle" || state.action === "sleep") doAction("greet");
    });

    els.video.addEventListener("playing", () => {
      els.tapHint.hidden = true;
    });
    els.video.addEventListener("error", () => {
      if (state.look === "video") showBubble("这段视频播不了", 2000);
    });

    els.nameTag.addEventListener("click", () => {
      if (els.nameTag.querySelector("input")) return;
      const input = document.createElement("input");
      input.value = state.name;
      input.maxLength = 8;
      input.setAttribute("aria-label", "宠物名字");
      input.autocomplete = "off";
      input.enterKeyHint = "done";
      els.nameTag.textContent = "";
      els.nameTag.appendChild(input);
      input.focus();
      input.select();
      let done = false;
      const commit = () => {
        if (done) return;
        done = true;
        const next = input.value.trim().slice(0, 8) || "团团";
        state.name = next;
        if (input.parentNode) input.remove();
        saveState();
      };
      input.addEventListener("blur", commit);
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") input.blur();
        if (event.key === "Escape") {
          input.value = state.name;
          input.blur();
        }
        event.stopPropagation();
      });
    });

    els.stage.addEventListener("dragover", (event) => {
      event.preventDefault();
      els.stage.classList.add("dropping");
    });
    els.stage.addEventListener("dragleave", () => els.stage.classList.remove("dropping"));
    els.stage.addEventListener("drop", (event) => {
      event.preventDefault();
      els.stage.classList.remove("dropping");
      const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (!file) return;
      if (isVideo(file)) handleVideo(file);
      else if (isImage(file)) handlePhoto(file);
      else showBubble("请丢一张照片或一段视频", 1800);
    });

    document.addEventListener("keydown", (event) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      const map = { 1: "idle", 2: "eat", 3: "play", 4: "sleep", 5: "jump", 6: "greet" };
      if (map[event.key]) {
        event.preventDefault();
        doAction(map[event.key]);
      }
      if (event.key === "Escape") {
        closeLook();
        setOutfitOpen(false);
      }
    });

    desktopQuery.addEventListener("change", () => setOutfitOpen(document.body.classList.contains("outfit-open")));

    window.addEventListener("pagehide", saveState);
  }

  async function restoreMedia() {
    const [photo, video, frame] = await Promise.all([
      idbGet("photo").catch(() => null),
      idbGet("video").catch(() => null),
      idbGet("frame").catch(() => null),
    ]);
    if (photo) setUrl("photo", photo);
    if (video) setUrl("video", video);
    if (frame) setUrl("frame", frame);
    applyLook();
    if (missedYou && availableLooks().length) showBubble("你回来啦", 2000);
  }

  loadState();
  renderMeters();
  renderOutfit();
  applyLook();
  wire();
  setOutfitOpen(false);
  els.nameTag.textContent = state.name;
  restoreMedia().catch(() => showBubble("上次的形象没读出来", 2000));
})();
