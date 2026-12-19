const STORAGE_KEY = "odette-caption-app-v3";

const els = {
  stats: document.getElementById("stats"),
  saveStatus: document.getElementById("save-status"),
  photo: document.getElementById("photo"),
  photoId: document.getElementById("photo-id"),
  counter: document.getElementById("counter"),
  prev: document.getElementById("prev"),
  next: document.getElementById("next"),
  date: document.getElementById("date"),
  caption: document.getElementById("caption"),
  saveNext: document.getElementById("save-next"),
  strip: document.getElementById("strip"),
};

/** @type {Record<string, {id:string, date:string, wo:string}>} */
let byId = {};
/** @type {string[]} */
let order = [];
/** @type {Record<string, string>} */
let captions = {};
/** @type {Record<string, string>} */
let dates = {};
let index = 0;
let saveTimer = 0;
let localApi = false;
let remoteReady = false;
let saving = false;
let saveAgain = false;
let updatedAt = "";
let drag = null;
let suppressClick = false;
let revealActiveThumb = true;

const REMOTE = {
  url: "https://script.google.com/macros/s/AKfycbxdfFtZxz5UX9g0PENTMM34uOyKqIEEWZFql7dTY3sUDPQ_f_p2VegoqBx_Z_QuFqYd/exec",
};

function remoteConfigured() {
  return REMOTE.url.startsWith("https://script.google.com/");
}

function loadLocal() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
  } catch {
    return null;
  }
}

function snapshot() {
  return {
    updated_at: updatedAt || new Date().toISOString(),
    order: [...order],
    dates: { ...dates },
    captions: { ...captions },
    index,
    photoId: order[index] || "",
  };
}

function saveLocal() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot()));
}

function flash(msg) {
  els.saveStatus.textContent = msg;
  clearTimeout(flash._t);
  flash._t = setTimeout(() => {
    els.saveStatus.textContent = "";
  }, 2200);
}

function current() {
  return byId[order[index]] || null;
}

function captionFor(photo) {
  if (Object.prototype.hasOwnProperty.call(captions, photo.id)) return String(captions[photo.id] || "");
  return photo.wo || "";
}

function dateFor(photo) {
  if (Object.prototype.hasOwnProperty.call(dates, photo.id)) return String(dates[photo.id] || "");
  return photo.date || "";
}

function filledCount() {
  return order.filter((id) => (captions[id] || "").trim()).length;
}

function renderStats() {
  els.stats.textContent = `${filledCount()} / ${order.length} légende${order.length > 1 ? "s" : ""}`;
}

function photoSrc(id) {
  return localApi ? `/photo/${id}?v=restaurated` : `photos/${id}.jpg?v=restaurated`;
}

function thumbSrc(id) {
  return localApi ? `/thumbs/${id}.jpg?v=restaurated` : `thumbs/${id}.jpg?v=restaurated`;
}

function captureFields() {
  const photo = current();
  if (!photo) return;
  captions[photo.id] = els.caption.value;
  dates[photo.id] = els.date.value;
}

function renderStrip() {
  if (drag?.active) return;
  const left = els.strip.scrollLeft;
  els.strip.replaceChildren();
  order.forEach((id, i) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "thumb";
    btn.dataset.index = String(i);
    btn.dataset.id = id;
    if (i === index) btn.classList.add("is-on");
    if ((captions[id] || "").trim()) btn.classList.add("is-done");
    const img = document.createElement("img");
    img.src = thumbSrc(id);
    img.alt = `Photo ${i + 1}`;
    img.draggable = false;
    const n = document.createElement("div");
    n.className = "n";
    n.textContent = `${i + 1}`;
    btn.append(img, n);
    btn.addEventListener("click", () => {
      if (suppressClick) return;
      revealActiveThumb = true;
      goTo(i);
    });
    btn.addEventListener("pointerdown", (event) => onThumbPointerDown(event, i));
    els.strip.append(btn);
  });
  els.strip.scrollLeft = left;
  if (!revealActiveThumb) return;
  const active = els.strip.querySelector(".thumb.is-on");
  if (!active) return;
  const stripBox = els.strip.getBoundingClientRect();
  const thumbBox = active.getBoundingClientRect();
  if (thumbBox.left < stripBox.left || thumbBox.right > stripBox.right) {
    active.scrollIntoView({ inline: "nearest", block: "nearest" });
  }
}

function render() {
  const photo = current();
  if (!photo) return;
  els.counter.textContent = `${index + 1} / ${order.length}`;
  els.photoId.textContent = `Photo ${photo.id}`;
  els.photo.src = photoSrc(photo.id);
  els.photo.alt = `Photo ${index + 1} de l’album`;
  els.date.value = dateFor(photo);
  els.caption.value = captionFor(photo);
  renderStats();
  renderStrip();
}

function loadJsonp(url) {
  return new Promise((resolve, reject) => {
    const callback = `odetteCaptionCb${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const script = document.createElement("script");
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("remote timeout"));
    }, 12000);
    function cleanup() {
      clearTimeout(timer);
      delete window[callback];
      script.remove();
    }
    window[callback] = (data) => {
      cleanup();
      resolve(data);
    };
    script.onerror = () => {
      cleanup();
      reject(new Error("remote load failed"));
    };
    const join = url.includes("?") ? "&" : "?";
    script.src = `${url}${join}callback=${callback}&t=${Date.now()}`;
    document.head.append(script);
  });
}

async function loadRemote() {
  if (!remoteConfigured()) return null;
  try {
    const data = await loadJsonp(REMOTE.url);
    if (!data || data.empty) return null;
    return data;
  } catch {
    return null;
  }
}

async function saveRemote(state) {
  if (!remoteConfigured()) return false;
  try {
    await fetch(REMOTE.url, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(state),
    });
    return true;
  } catch {
    return false;
  }
}

function applyState(state) {
  if (!state) return;
  if (Array.isArray(state.order) && state.order.length) {
    const next = state.order.map((id) => String(id).padStart(4, "0")).filter((id) => byId[id]);
    const missing = order.filter((id) => !next.includes(id));
    if (next.length) order = [...next, ...missing];
  }
  if (state.dates && typeof state.dates === "object") {
    for (const [id, value] of Object.entries(state.dates)) {
      dates[String(id).padStart(4, "0")] = String(value ?? "");
    }
  }
  if (state.captions && typeof state.captions === "object") {
    for (const [id, value] of Object.entries(state.captions)) {
      captions[String(id).padStart(4, "0")] = String(value ?? "");
    }
  }
  if (state.updated_at) updatedAt = String(state.updated_at);
}

async function persistNow() {
  captureFields();
  updatedAt = new Date().toISOString();
  saveLocal();
  if (saving) {
    saveAgain = true;
    return;
  }
  saving = true;
  flash("Enregistrement…");
  let remote = false;
  if (localApi) {
    try {
      const res = await fetch("/api/state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(snapshot()),
      });
      remote = res.ok;
    } catch {
      remote = false;
    }
  }
  const sheet = await saveRemote(snapshot());
  remoteReady = remoteReady || sheet;
  if (remote || sheet) flash("Enregistré.");
  else flash("Sauvé dans ce navigateur.");
  saving = false;
  renderStats();
  if (!drag?.active) renderStrip();
  if (saveAgain) {
    saveAgain = false;
    persistNow();
  }
}

function scheduleSave() {
  captureFields();
  saveLocal();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(persistNow, 280);
}

function goTo(nextIndex) {
  if (!order.length) return;
  captureFields();
  persistNow();
  index = (nextIndex + order.length) % order.length;
  saveLocal();
  revealActiveThumb = true;
  render();
  els.caption.focus();
}

function insertIndexFromPoint(x) {
  const thumbs = [...els.strip.querySelectorAll(".thumb")];
  for (let i = 0; i < thumbs.length; i += 1) {
    const box = thumbs[i].getBoundingClientRect();
    if (x < box.left + box.width / 2) return i;
  }
  return thumbs.length;
}

function markInsertGap(insertIndex) {
  let mark = els.strip.querySelector(".drop-mark");
  if (!mark) {
    mark = document.createElement("div");
    mark.className = "drop-mark";
    els.strip.append(mark);
  }
  const thumbs = [...els.strip.querySelectorAll(".thumb")];
  const stripBox = els.strip.getBoundingClientRect();
  let clientX = stripBox.left;
  if (!thumbs.length) {
    clientX = stripBox.left + 8;
  } else if (insertIndex <= 0) {
    clientX = thumbs[0].getBoundingClientRect().left - 4;
  } else if (insertIndex >= thumbs.length) {
    clientX = thumbs[thumbs.length - 1].getBoundingClientRect().right + 4;
  } else {
    const prev = thumbs[insertIndex - 1].getBoundingClientRect();
    const next = thumbs[insertIndex].getBoundingClientRect();
    clientX = (prev.right + next.left) / 2;
  }
  mark.style.left = `${clientX - stripBox.left + els.strip.scrollLeft}px`;
}

function movePhoto(fromIndex, insertIndex) {
  if (fromIndex < 0 || insertIndex < 0) return false;
  if (insertIndex === fromIndex || insertIndex === fromIndex + 1) return false;
  const currentId = order[index];
  const [moved] = order.splice(fromIndex, 1);
  const dest = insertIndex > fromIndex ? insertIndex - 1 : insertIndex;
  order.splice(dest, 0, moved);
  index = Math.max(0, order.indexOf(currentId));
  return true;
}

function autoScrollStrip(clientX) {
  const box = els.strip.getBoundingClientRect();
  if (clientX < box.left + 36) els.strip.scrollLeft -= 18;
  else if (clientX > box.right - 36) els.strip.scrollLeft += 18;
}

function clearDrag() {
  if (drag?.holdTimer) clearTimeout(drag.holdTimer);
  els.strip.classList.remove("is-reordering");
  els.strip.querySelector(".drop-mark")?.remove();
  els.strip.querySelectorAll(".thumb").forEach((thumb) => {
    thumb.classList.remove("is-dragging");
  });
  drag = null;
}

function activateDrag() {
  if (!drag || drag.active) return;
  drag.active = true;
  suppressClick = true;
  els.strip.classList.add("is-reordering");
  const thumb = els.strip.querySelector(`.thumb[data-index="${drag.fromIndex}"]`);
  thumb?.classList.add("is-dragging");
}

function onThumbPointerDown(event, fromIndex) {
  if (event.button != null && event.button !== 0) return;
  clearDrag();
  drag = {
    fromIndex,
    startX: event.clientX,
    startY: event.clientY,
    pointerId: event.pointerId,
    pointerType: event.pointerType,
    active: false,
    holdTimer: 0,
    insertIndex: fromIndex,
  };
  if (event.pointerType === "touch") {
    drag.holdTimer = setTimeout(() => {
      if (drag && !drag.active) activateDrag();
    }, 180);
  }
  event.currentTarget.setPointerCapture?.(event.pointerId);
}

function onPointerMove(event) {
  if (!drag || event.pointerId !== drag.pointerId) return;
  const dx = event.clientX - drag.startX;
  const dy = event.clientY - drag.startY;
  const dist = Math.hypot(dx, dy);
  if (!drag.active) {
    if (drag.pointerType === "touch") {
      if (dist > 10) {
        clearTimeout(drag.holdTimer);
        drag.holdTimer = 0;
      }
      return;
    }
    if (dist < 7) return;
    activateDrag();
  }
  event.preventDefault();
  autoScrollStrip(event.clientX);
  drag.insertIndex = insertIndexFromPoint(event.clientX);
  markInsertGap(drag.insertIndex);
}

function onPointerUp(event) {
  if (!drag || event.pointerId !== drag.pointerId) return;
  const wasActive = drag.active;
  const fromIndex = drag.fromIndex;
  const insertIndex = drag.insertIndex;
  clearDrag();
  if (!wasActive) return;
  if (movePhoto(fromIndex, insertIndex)) {
    persistNow();
    revealActiveThumb = false;
    render();
  } else {
    revealActiveThumb = false;
    renderStrip();
  }
  setTimeout(() => {
    suppressClick = false;
  }, 0);
}

els.prev.addEventListener("click", () => goTo(index - 1));
els.next.addEventListener("click", () => goTo(index + 1));
els.date.addEventListener("input", scheduleSave);
els.caption.addEventListener("input", scheduleSave);
els.date.addEventListener("blur", persistNow);
els.caption.addEventListener("blur", persistNow);
els.saveNext.addEventListener("click", () => goTo(index + 1));
window.addEventListener("pointermove", onPointerMove);
window.addEventListener("pointerup", onPointerUp);
window.addEventListener("pointercancel", onPointerUp);

document.addEventListener("keydown", (e) => {
  const tag = document.activeElement?.tagName;
  if (tag === "TEXTAREA" || tag === "INPUT") {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      goTo(index + 1);
    }
    return;
  }
  if (e.key === "ArrowLeft") goTo(index - 1);
  if (e.key === "ArrowRight") goTo(index + 1);
});

async function loadAlbum() {
  try {
    const [photosRes, albumRes] = await Promise.all([fetch("/api/photos"), fetch("/api/album")]);
    if (photosRes.ok && albumRes.ok) {
      localApi = true;
      const photos = await photosRes.json();
      const album = await albumRes.json();
      return { photos, album };
    }
  } catch {
    localApi = false;
  }
  const album = await (await fetch(`album.json?t=${Date.now()}`, { cache: "no-store" })).json();
  return { photos: album.photos || [], album };
}

const { photos, album } = await loadAlbum();
byId = Object.fromEntries(
  photos.map((p) => [
    p.id,
    {
      id: p.id,
      date: p.date || p.year || p.catalog?.wann || "",
      wo: p.wo || p.catalog?.wo || "",
    },
  ]),
);
order = (album.order || photos.map((p) => p.id)).map((id) => String(id).padStart(4, "0"));
captions = { ...(album.captions || {}) };
dates = { ...(album.dates || {}) };

const local = loadLocal();
if (localApi) {
  applyState(album);
} else {
  if (local) applyState(local);
  const remote = await loadRemote();
  if (remote) {
    applyState(remote);
    remoteReady = true;
  }
}
for (const id of order) {
  const photo = byId[id];
  if (!photo) continue;
  if (!(captions[id] || "").trim() && photo.wo) captions[id] = photo.wo;
  if (!(dates[id] || "").trim() && photo.date) dates[id] = photo.date;
}
if (!localApi && remoteConfigured() && !remoteReady) persistNow();
if (local?.photoId && order.includes(local.photoId)) index = order.indexOf(local.photoId);
else if (Number.isInteger(local?.index)) index = Math.max(0, Math.min(order.length - 1, local.index));

render();
