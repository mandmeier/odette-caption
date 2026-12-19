const STORAGE_KEY = "odette-caption-app-v2";

const els = {
  stats: document.getElementById("stats"),
  saveStatus: document.getElementById("save-status"),
  photo: document.getElementById("photo"),
  photoId: document.getElementById("photo-id"),
  counter: document.getElementById("counter"),
  prev: document.getElementById("prev"),
  next: document.getElementById("next"),
  year: document.getElementById("year"),
  caption: document.getElementById("caption"),
  saveNext: document.getElementById("save-next"),
  strip: document.getElementById("strip"),
};

/** @type {Record<string, {id:string, year:string, wo:string}>} */
let byId = {};
/** @type {string[]} */
let order = [];
/** @type {Record<string, string>} */
let captions = {};
let index = 0;
let saveTimer = 0;
let localApi = false;

const GOOGLE_FORM = {
  action:
    "https://docs.google.com/forms/d/e/1FAIpQLSeZx_M-hVVKPjiGH-dx4Zw0feFJeJwu4XSSY-AUH1FpxffKOg/formResponse",
  entries: {
    photo_id: "1589420135",
    annotator: "728280168",
    caption: "1967287718",
  },
};

function loadLocal() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
  } catch {
    return null;
  }
}

function saveLocal() {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ captions, index, photoId: order[index] || "" }),
  );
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
  const saved = captions[photo.id];
  if (saved != null && String(saved).trim()) return String(saved);
  return photo.wo || "";
}

function filledCount() {
  return order.filter((id) => (captions[id] || "").trim()).length;
}

function renderStats() {
  els.stats.textContent = `${filledCount()} / ${order.length} légende${order.length > 1 ? "s" : ""}`;
}

function photoSrc(id) {
  return localApi ? `/photo/${id}` : `photos/${id}.jpg`;
}

function thumbSrc(id) {
  return localApi ? `/thumbs/${id}.jpg?v=original` : `thumbs/${id}.jpg`;
}

function renderStrip() {
  els.strip.replaceChildren();
  order.forEach((id, i) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "thumb";
    if (i === index) btn.classList.add("is-on");
    if ((captions[id] || "").trim()) btn.classList.add("is-done");
    const img = document.createElement("img");
    img.src = thumbSrc(id);
    img.alt = `Photo ${i + 1}`;
    const n = document.createElement("div");
    n.className = "n";
    n.textContent = `${i + 1}`;
    btn.append(img, n);
    btn.addEventListener("click", () => goTo(i));
    els.strip.append(btn);
  });
  const active = els.strip.querySelector(".thumb.is-on");
  active?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
}

function render() {
  const photo = current();
  if (!photo) return;
  els.counter.textContent = `${index + 1} / ${order.length}`;
  els.photoId.textContent = `Photo ${photo.id}`;
  els.photo.src = photoSrc(photo.id);
  els.photo.alt = `Photo ${index + 1} de l’album`;
  els.year.textContent = (photo.year || "").trim() || "Inconnue";
  els.caption.value = captionFor(photo);
  renderStats();
  renderStrip();
}

async function submitToGoogleSheet(photoId, caption) {
  if (!GOOGLE_FORM.action.includes("/formResponse") || GOOGLE_FORM.action.includes("FORM_ID")) {
    return false;
  }
  const body = new URLSearchParams();
  body.set(`entry.${GOOGLE_FORM.entries.photo_id}`, photoId);
  body.set(`entry.${GOOGLE_FORM.entries.annotator}`, "Françoise");
  body.set(`entry.${GOOGLE_FORM.entries.caption}`, caption);
  try {
    await fetch(GOOGLE_FORM.action, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    return true;
  } catch {
    return false;
  }
}

async function persistCurrent() {
  const photo = current();
  if (!photo) return;
  captions[photo.id] = els.caption.value;
  saveLocal();
  let remote = false;
  if (localApi) {
    try {
      const res = await fetch("/api/caption", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: photo.id, caption: els.caption.value }),
      });
      remote = res.ok;
    } catch {
      remote = false;
    }
  }
  const caption = els.caption.value.trim();
  const sheet = caption ? await submitToGoogleSheet(photo.id, els.caption.value) : false;
  if (remote || sheet) flash("Enregistré.");
  else if (caption) flash("Sauvé dans ce navigateur.");
  else flash("");
  renderStats();
  renderStrip();
}

function scheduleSave() {
  const photo = current();
  if (photo) captions[photo.id] = els.caption.value;
  saveLocal();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(persistCurrent, 350);
}

function goTo(nextIndex) {
  if (!order.length) return;
  const photo = current();
  if (photo) captions[photo.id] = els.caption.value;
  persistCurrent();
  index = (nextIndex + order.length) % order.length;
  saveLocal();
  render();
  els.caption.focus();
}

els.prev.addEventListener("click", () => goTo(index - 1));
els.next.addEventListener("click", () => goTo(index + 1));
els.caption.addEventListener("input", scheduleSave);
els.saveNext.addEventListener("click", () => goTo(index + 1));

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
  const album = await (await fetch("album.json")).json();
  return { photos: album.photos || [], album };
}

const { photos, album } = await loadAlbum();
byId = Object.fromEntries(
  photos.map((p) => [
    p.id,
    {
      id: p.id,
      year: p.year || p.catalog?.wann || "",
      wo: p.wo || p.catalog?.wo || "",
    },
  ]),
);
order = (album.order || photos.map((p) => p.id)).map((id) => String(id).padStart(4, "0"));
captions = { ...(album.captions || {}) };
for (const id of order) {
  const photo = byId[id];
  if (photo && !(captions[id] || "").trim() && photo.wo) captions[id] = photo.wo;
}
const local = loadLocal();
if (local?.captions) {
  for (const [id, text] of Object.entries(local.captions)) {
    if (String(text || "").trim()) captions[id] = String(text);
  }
}
if (local?.photoId && order.includes(local.photoId)) index = order.indexOf(local.photoId);
else if (Number.isInteger(local?.index)) index = Math.max(0, Math.min(order.length - 1, local.index));
render();
