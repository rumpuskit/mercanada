import * as THREE from "three";
import { MapControls2 } from "./controls.js";
import catalog from "../../data/catalog.json";
import * as sim from "./sim.js";
import { World, playgroundItems } from "./world/layout.js";
import { buildTerrain, buildWater } from "./world/terrain.js";
import { buildGrounds, buildRoads } from "./world/roads.js";
import { buildCity, buildSites } from "./world/city.js";
import { buildClouds, buildTrees, driftClouds, fadeTrees } from "./world/nature.js";
import { buildLabels, scaleLabels } from "./world/labels.js";
import { People } from "./world/people.js";
import { createSky } from "./world/sky.js";
import { Dollhouse } from "./world/interior.js";
import { createLampLight } from "./world/lighting.js";
import * as P from "./world/palette.js";
import { createUI } from "./ui.js";
import { createMapUI } from "./mapui.js";
import { NameTags } from "./world/nametags.js";
import { Traffic, Vehicles, buildSignals, buildStops } from "./world/traffic.js";
import { buildHarbor } from "./world/harbor.js";
import { buildBeach } from "./world/beach.js";
import { buildFields } from "./world/fields.js";
import { svg } from "./icons.js";
import { buildBayram, flagTexture } from "./world/bayram.js";
import { anmaOf, anmaPhase, buildAnma } from "./world/anma.js";
import { buildOlay } from "./world/olay.js";
import { Stories } from "./world/story.js";
import { Ambience } from "./sound.js";
import { startOnline } from "./online.js";
import { Follower } from "./follow.js";
import { VERI_URL, ZEPLIN_REKLAM } from "./config.js";
import { Zeplin } from "./world/zeplin.js";
import { api } from "./api.js";
import { buildFlowers, curtain, dateKey, setPrefs, setVotes, weekKey } from "./tercih.js";
import { buildHidden } from "./world/sakli.js";
import { createMenu } from "./menu.js";
import { createTour } from "./tur.js";
import { createBen } from "./ben.js";
import { createAnket } from "./anket.js";
import { gazete } from "./gazete.js";
import "./style.css";

sim.setCatalog(catalog);

const params = new URLSearchParams(location.search);
const nowUnix = () => Date.now() / 1000;

// --- yükleme ekranı: gerçek aşamalarla ilerleyen çubuk ve ipuçları; ada hazır olunca "Adaya gir" ---
const loadFill = document.getElementById("load-fill"), loadStep = document.getElementById("load-step"), loadPct = document.getElementById("load-pct");
function progress(f, text) {
  loadFill.style.width = `${Math.round(f * 100)}%`;
  loadPct.textContent = `%${Math.round(f * 100)}`;
  loadFill.parentElement.setAttribute("aria-valuenow", String(Math.round(f * 100)));
  if (text) loadStep.textContent = text;
}
// Ağır kurulum adımları arasında tarayıcıya bir kare çizdirir (çubuk ilerlesin).
const paint = () => new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 0)));
const TIPS = [
  "TikTok'ta takip eden herkes bir sonraki taşınmada adaya yerleşir: taşınma 3 saatte bir (00:00, 03:00 … 21:00).",
  "Aşağıdaki aramaya @kullanıcıadını yaz, evini ve gününü gör.",
  "Bir sakine dokun: kamera onu izler. \"Gözünden bak\" ile arkasından yürü.",
  "Videolarımıza \"meslek: balıkçı\" yaz, sonraki taşınmada balıkçı ol.",
  "Her yeni sakinle adada yeni bir yer açılıyor: kahvehane, fırın, okul, liman…",
  "Adada saat Türkiye saatiyle akar: gece ışıklar yanar, sabah vapur kalkar.",
];
{
  const tip = document.getElementById("load-tip");
  let n = Math.floor(Math.random() * TIPS.length);
  const show = () => {
    tip.style.opacity = 0;
    setTimeout(() => { tip.innerHTML = svg("ampul"); tip.append(TIPS[n++ % TIPS.length]); tip.style.opacity = 1; }, 300);
  };
  show();
  const timer = setInterval(show, 4200);
  document.getElementById("enter").addEventListener("click", () => clearInterval(timer), { once: true });
}
progress(0.06, "Sakin listesi alınıyor…");

// Sakinler: TikTok takipçileri. Asıl liste sunucudaki veritabanındadır; her aktarımdan sonra Cloudflare'e
// yollanır, site oradan okur. ?nufus=N örnek sakinlerle N kişilik ada kurar (video ve testler için),
// ?bekleyen=N iskelede N bekleyen gösterir.
const today = sim.dayOf(nowUnix());
const sample = Number(params.get("nufus"));
const { residents, waiting, listError, peak = 0, secim = null } = sample > 0 ? sampleTown(Math.min(60000, sample)) : await loadResidents();
// Doğrulanmış sakinlerin tercihleri ve anket sonuçları (Worker): evler, evcil adları, günün olayı ve sinema
// filmi bunlara göre. Alınamazsa ada varsayılanlarla kurulur (bekletmez: en çok 4 sn).
const prefsData = {};
const oylarim = {}; // açılıştaki anket durumu (bu cihaz oy verdi mi): sekmedeki "yeni" noktası için
if (!(sample > 0)) {
  const within = (p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error("zaman aşımı")), 4000))]);
  const [t, a] = await Promise.allSettled([within(api.tercihler()), within(api.anket([`tema:${dateKey(today)}`, `tema:${dateKey(today + 1)}`, `film:${weekKey(today)}`])), within(api.ping())]);
  if (t.status === "fulfilled") Object.assign(prefsData, t.value.tercih ?? {});
  if (a.status === "fulfilled") { setVotes(a.value); Object.assign(oylarim, a.value); }
}
setPrefs(prefsData, residents);
progress(0.16, "Ada kuruluyor…");
await paint();
// Ada, en büyük sıra numarasına kadar kurulur: ayrılanların boş kalan evleri de durur (yeni gelen yerleşir).
const population = residents.reduce((m, r) => Math.max(m, r.slot + 1), 0);
// Gelişim düzeyi: adanın ulaştığı en yüksek nüfus (ayrılanlar yüzünden açılmış yer kapanmaz). Neyin açık
// olduğu (iş yerleri, yollar, parklar) buna göre; ?gelisim=N adayı o düzeyde gösterir (deneme ve video).
const level = Number(params.get("gelisim")) || Math.max(population, peak);
sim.setTown(level);

function sampleTown(n) {
  const residents = Array.from({ length: n }, (_, i) => {
    const handle = `sakin_${String(i).padStart(4, "0")}`;
    return { handle, seed: sim.seedOf(handle), slot: i, arrived_day: today - Math.floor(90 * (1 - i / n)) };
  });
  return { residents, waiting: Number(params.get("bekleyen")) || 0 };
}

async function loadResidents() {
  const parse = (data) => ({
    residents: data.sakinler.map(([handle, seed, slot, arrived_day, overrides]) => ({
      handle: handle ?? `gizli.komsu.${slot}`, seed, slot, arrived_day, ...(overrides ? { overrides } : {}), ...(handle ? {} : { hidden: true }),
    })),
    waiting: Number(params.get("bekleyen")) || data.bekleyen || 0,
    peak: data.zirve ?? 0,
    secim: data.secim ?? null, // belediye başkanlığı seçimi (sunucu: secim.py)
  });
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 6000);
    const res = await fetch(VERI_URL, { signal: ctl.signal, cache: "no-cache" });
    clearTimeout(timer);
    if (!res.ok) throw new Error("HTTP " + res.status);
    const text = await res.text();
    const out = parse(JSON.parse(text));
    try { localStorage.setItem("sakinler", text); } catch {}
    return out;
  } catch (e) {
    // Liste alınamadıysa son görülen liste (varsa); yoksa boş ada ve uyarı.
    console.warn("sakin listesi alınamadı", e);
    try {
      const cached = localStorage.getItem("sakinler");
      if (cached) return { ...parse(JSON.parse(cached)), listError: "stale" };
    } catch {}
    return { residents: [], waiting: 0, listError: "none" };
  }
}

// --- sahne ---
const canvas = document.getElementById("scene");
const mobile = Math.min(innerWidth, innerHeight) < 700;
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
} catch (e) {
  document.getElementById("loading").textContent = "Tarayıcın 3B çizimi desteklemiyor (WebGL).";
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 2 : 1.75));
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.5, 20000);
// Derinlik hassasiyeti: yakın ve uzak düzlem kamera uzaklığıyla birlikte ayarlanır; üst üste yakın
// yüzeyler (yol, kaldırım, çizgi) uzaktan bakınca titremesin.
function fitDepth(dist) {
  const near = THREE.MathUtils.clamp(dist * 0.02, 0.2, 25);
  const far = Math.max(8000, dist * 30);
  if (Math.abs(camera.near - near) / near > 0.1 || camera.far !== far) {
    camera.near = near;
    camera.far = far;
    camera.updateProjectionMatrix();
  }
}
const controls = new MapControls2(camera, canvas);
// Kaydırınca uçuş da takip de biter; yakınlaştırıp döndürmek takibi bozmaz (hedef aracın üstünde kalır).
controls.onUserMove = (kind) => { flight = null; if (follower) follower.zoomTo = null; if (kind === "pan") follower?.stop(); };

const T0 = performance.now();
const world = new World(population);
const T1 = performance.now();
progress(0.3, "Yollar döşeniyor…");
await paint();
const roads = buildRoads(world);
const T2 = performance.now();
progress(0.42, "Kıyılar ve tepeler şekilleniyor…");
await paint();
const terrain = buildTerrain(world);
const T3 = performance.now();
const grounds = buildGrounds(world);
const water = buildWater(world);
const harbor = buildHarbor(world);
const beach = buildBeach(world);
const fields = buildFields(world);
scene.add(water, terrain, roads, grounds, harbor, beach, fields);
const T6 = performance.now();
progress(0.54, "Trafik ışıkları kuruluyor…");
await paint();
const traffic = new Traffic(world);
const T7 = performance.now();
scene.add(buildStops(traffic, world));
const signals = buildSignals(traffic, world);
scene.add(signals);
progress(0.62, "Evler ve dükkânlar yapılıyor…");
await paint();
const city = buildCity(world);
const T4 = performance.now();
progress(0.76, "Ağaçlar dikiliyor…");
await paint();
const trees = buildTrees(world);
const T5 = performance.now();
const lampLight = createLampLight(world, world.lampSpots,
  [terrain.material, ...roads.userData.groundMaterials, ...grounds.userData.groundMaterials, ...(harbor.userData.groundMaterials ?? [])],
  { wallMaterials: city.wallMaterials });
scene.add(city.group, trees, buildSites(world));
// Pencere çiçekleri (tercih.js): seçen dairelerin pencerelerinde; tercih değişince yeniden kurulur.
let flowers = buildFlowers(city.windowInfo);
scene.add(flowers);
function refreshFlowers() {
  scene.remove(flowers);
  flowers.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
  flowers = buildFlowers(city.windowInfo);
  scene.add(flowers);
}
// Günün saklı nesnesi.
const hidden = buildHidden(world);
scene.add(hidden.group);
const bayram = buildBayram(world);
scene.add(bayram.group, bayram.mast);
// 10 Kasım: anma köşesi, pankartlar, posterler (anma.js; yalnız o gün görünür).
const anma = buildAnma(world, { flagTexture: flagTexture() });
scene.add(anma.group);
const clouds = buildClouds(world);
const labels = buildLabels(world);
scene.add(clouds, labels);
const vehicles = new Vehicles(Math.ceil(population * 0.4) + 80);
scene.add(vehicles.group);
progress(0.86, residents.length ? "Sakinler evlerine yerleşiyor…" : "Ada ilk sakinini bekliyor…");
await paint();
const people = new People(world, residents, traffic);
people.waiting = waiting;
people.secim = secim; // 10 Kasım töreninde çelengi başkan taşır (seçim bittiyse)
const stories = new Stories(people);
people.stories = stories;
const T8 = performance.now();
if (params.has("denetle")) console.info(`süreler: dünya ${Math.round(T1 - T0)} yollar ${Math.round(T2 - T1)} arazi ${Math.round(T3 - T2)} şehir ${Math.round(T4 - T3)} ağaçlar ${Math.round(T5 - T4)} trafik ${Math.round(T7 - T6)} insanlar ${Math.round(T8 - T7)}`);
scene.add(people.group);
const dollhouse = new Dollhouse(world, city, people, scene);
people.dollhouse = dollhouse;
const sky = createSky(scene);
sky.sun.shadow.mapSize.set(2048, 2048);
// Mercan Zeplini: gelişim tablosundaki adımında açılır (?zeplin her düzeyde gösterir; ?zeplin_reklam=adres
// reklam görselini dener, ör. reklamverene önizleme).
const zeplin = sim.isOpen("zeplin") || params.has("zeplin")
  ? new Zeplin(world, { reklam: params.get("zeplin_reklam") || ZEPLIN_REKLAM.gorsel, mobile })
  : null;
if (zeplin) scene.add(zeplin.group);

// Ortam sesleri: varsayılan açık; tarayıcılar sesi ancak bir dokunuşla başlatır, o dokunuş "Adaya gir".
// Kapatan kişinin tercihi bu cihazda hatırlanır.
const ambience = new Ambience();
// Günün olayı (olay.js, 16 Kasım): yangın, kaza, fırtına, sis, yunuslar.
// yuzey: kar düşen yüzeyler (olay-kar.js: zemin, yollar, çatılar, ağaçlar; yalnız kar günü gölgelendiriciye eklenir).
const olay = buildOlay({ world, scene, sky, params, traffic, zeplin, yuzey: { terrain, roads, grounds, harbor, beach, fields, city: city.group, trees } });
people.olay = olay; // setDay: olaya göre seyirci/görevli planı (olay.planla)
// Olay yerine uçuş: olayın en iyi göründüğü yandan (api.yon), orta yükseklikten.
// "Olaya git" (17 Kasım QC): telefonda kaza bir evin çatısının arkasında kalıyordu. Olayın en iyi bakış yönünden başlayıp
// sağa/sola açılarak binaya çarpmayan ilk yön seçilir (bina kutuları, ışın atmadan). Fırtına ve siste geniş görünüm.
function acikYon(x, y, z, a0, D, egim) {
  let en = null;
  for (const da of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, Math.PI]) {
    const a = a0 + da, d = new THREE.Vector3(Math.sin(a), egim, Math.cos(a)).normalize();
    // Hedeften ve kadrajın alt yarısına düşen yer noktalarından (hedefin 10/20 m kamera tarafı) kameraya giden çizgiler.
    let engel = 0;
    const h = Math.hypot(d.x, d.z) || 1;
    for (const [ox, oz, t0] of [[0, 0, 0.12], [(d.x / h) * 10, (d.z / h) * 10, 0.05], [(d.x / h) * 20, (d.z / h) * 20, 0.05]])
    for (let t = t0; t <= 1; t += 0.04) {
      const cx = x + d.x * D, cy = y + d.y * D, cz = z + d.z * D, bx = x + ox, bz = z + oz;
      const px = bx + (cx - bx) * t, py = y + (cy - y) * t, pz = bz + (cz - bz) * t;
      for (const b of world.buildings) {
        if (b === olay.api.bina) continue; // yanan binanın kendisi engel değil
        const r = Math.max(b.w, b.d) * 0.72;
        if (Math.abs(px - b.x) > r || Math.abs(pz - b.z) > r) continue;
        const c = Math.cos(-(b.rot ?? 0)), s = Math.sin(-(b.rot ?? 0)), lx = (px - b.x) * c - (pz - b.z) * s, lz = (px - b.x) * s + (pz - b.z) * c;
        if (Math.abs(lx) < b.w / 2 + 0.5 && Math.abs(lz) < b.d / 2 + 0.5 && py < (b.floors ?? 1) * 3.2 + 4) { engel++; break; }
      }
    }
    if (!engel) return d;
    if (!en || engel < en[0]) en = [engel, d];
  }
  return en[1];
}
olay.api.git = () => {
  // Hareketli olayda (modül gitCanli: balon, geyik, kuş) o anki hedefe. Havadaki hedefte kamera hedefin üstünde durur ve
  // bakış çizgisi hedefin içinden yere iner: uçuştan sonra bakılan nokta zemine çekildiği için (aşağıda) yerdeki noktaya
  // bakılır, hedef yine kadrajın ortasında kalır.
  const c = olay.api.gitCanli ? olay.api.hedef?.() : null;
  if (c) {
    const gy = Math.max(0, world.height(c[0], c[2])), D = olay.api.gitD ?? 60;
    // Eğim, bakış çizgisi yere hedefin en çok 1,5 katı ötede değecek kadar (yoksa yer noktası adanın dışına düşüp kırpılıyor).
    const d = acikYon(c[0], c[1], c[2], olay.api.yon, D, Math.max(olay.api.gitEgim ?? 0.5, (c[1] - gy) / (1.5 * D)));
    const cam = new THREE.Vector3(c[0], c[1], c[2]).addScaledVector(d, D);
    if (c[1] - gy > 6 && cam.y > c[1] + 1) {
      const G = cam.clone().lerp(new THREE.Vector3(c[0], c[1], c[2]), (cam.y - gy) / (cam.y - c[1]));
      return flyTo(G.x, gy, G.z, cam.distanceTo(G), cam.clone().sub(G), 1.6);
    }
    return flyTo(c[0], c[1], c[2], D, d, 1.6);
  }
  const [x, z] = olay.api.odak, a = olay.api.yon, hava = olay.api.plan?.tur === "firtina" || olay.api.plan?.tur === "sis";
  const y = Math.max(0, world.height(x, z)) + (olay.api.odakY ?? 1);
  if (hava) return flyTo(x, y, z, 300, new THREE.Vector3(Math.sin(a), 0.55, Math.cos(a)), 1.8);
  // Olay modülü uzaklık/eğim verebilir (zeplin: büyük gövde, yandan uzaktan; olay-moduller.js gitD/gitEgim).
  const D = olay.api.gitD ?? (olay.api.kiyi ? 90 : 52);
  flyTo(x, y, z, D, acikYon(x, y, z, a, D, olay.api.gitEgim ?? (olay.api.kiyi ? 0.85 : 1.05)), 1.6);
};
const soundBtn = document.getElementById("sound");
const pref = { get: () => { try { return localStorage.getItem("ses") !== "kapali"; } catch { return true; } },
  set: (on) => { try { localStorage.setItem("ses", on ? "acik" : "kapali"); } catch {} } };
let soundWanted = pref.get();
soundBtn.innerHTML = svg(soundWanted ? "sesAcik" : "sesKapali");
soundBtn.addEventListener("click", () => {
  soundWanted = !ambience.enabled;
  if (soundWanted) ambience.start(); else ambience.stop();
  soundBtn.innerHTML = svg(soundWanted ? "sesAcik" : "sesKapali");
  pref.set(soundWanted);
});
const limanZ = world.coastPoint(0, 60, 0, 1)[1];
function soundEnv(dist, light, minute) {
  const t = controls.target;
  // Yakındaki insanlar ve araçlar ağırlıkla sayılır: odaktaki kişi tam, 12 m ötedeki yarım (araçta 25 m).
  let near = 0;
  const P = people.positions;
  for (let i = 0; i < residents.length; i++) {
    if (!people.visible[i]) continue;
    const dx = P[i * 3] - t.x, dz = P[i * 3 + 2] - t.z, d2 = dx * dx + dz * dz;
    if (d2 < 60 * 60) near += 1 / (1 + d2 / 144);
  }
  let traffic = 0;
  for (const v of trafficRef.active.values()) {
    if (v.parked) continue;
    const q = v.route.position(v.s), d2 = (q.x - t.x) ** 2 + (q.z - t.z) ** 2;
    if (d2 < 100 * 100) traffic += 1 / (1 + d2 / 625);
  }
  const cell = world.cellByKey.get(`${Math.round(t.x / 560)},${Math.round(t.z / 270)}`);
  const inPark = world.parks.some((q) => t.x > q.x0 - 20 && t.x < q.x1 + 20 && t.z > q.z0 - 20 && t.z < q.z1 + 20) || world.plazas.some((q) => q.kind === "park" && t.x > q.x0 && t.x < q.x1 && t.z > q.z0 && t.z < q.z1);
  return {
    dist, minute, day: light, people: near, traffic,
    coast: Math.max(0, world.margin(t.x, t.z) - world.sdf(t.x, t.z)),
    fountain: Math.hypot(t.x, t.z),
    harbor: Math.hypot(t.x, t.z - limanZ),
    nature: inPark || !cell || cell.type === "tepe" || cell.type === "kir" ? 1 : 0.35,
    match: people.ball ? Math.hypot(t.x - world.pitch.cx, t.z - world.pitch.cz) : null,
  };
}

// Maç topu.
const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 1), new THREE.MeshStandardMaterial({ color: "#f4f4f4", roughness: 0.6, flatShading: true }));
ball.castShadow = true;
scene.add(ball);

// Seçili sakin işareti.
const marker = new THREE.Group();
const pin = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.75, 12).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: "#e0607a", toneMapped: false }));
const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.75, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#e0607a", transparent: true, opacity: 0.8, toneMapped: false, depthTest: false }));
marker.add(pin, ring);
marker.visible = false;
scene.add(marker);

// Başlangıç görünümü adanın o anki büyüklüğüne göre: küçük adada yerleşik yere (meydan, evler, açılmış yerler)
// yakın ve ortalı, şehir büyüdükçe uzak (en çok merkez ve ilk mahalleler). Sabit uzak açı ilk günlerde adayı
// boş bir orman gibi gösteriyordu.
const home = new THREE.Vector3(0, 0, -60);
const aspectBoost = innerWidth < innerHeight ? 1.9 : 1;
let homeDist = 480;
{
  // Adada baştan duran altyapı (vapur iskelesi binası, fener bekçisinin evi, liman) yerleşimden sayılmaz.
  const built = world.buildings.filter((b) => !["liman", "kulube", "ambar", "tersane"].includes(b.kind) && Math.hypot(b.x, b.z) < 700);
  if (built.length) {
    const pts = [[0, 0], ...built.map((b) => [b.x, b.z])]; // meydan hep dahil
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cz = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    const r = Math.max(35, ...built.map((b) => Math.hypot(b.x - cx, b.z - cz) + Math.max(b.w, b.d) / 2));
    homeDist = Math.min(480, Math.max(140, r * 2.4));
    if (homeDist < 480) home.set(cx, 0, cz);
  }
}
controls.target.copy(home);
camera.position.copy(new THREE.Vector3(260, 230, 330).normalize().multiplyScalar(homeDist * aspectBoost)).add(home);
controls.update();

// --- zaman ---
// Zaman hızı yalnızca geliştirmede (vite dev, ?gelistir ya da ?test): yayında şehir gerçek saatle yaşar.
const dev = import.meta.env.DEV || params.has("gelistir") || params.has("denetle") || params.has("test");
let speed = dev ? Number(params.get("hiz")) || 1 : 1;
if (dev) {
  const speedBar = document.getElementById("speed"), hud = document.getElementById("hud");
  speedBar.hidden = false;
  // Telefonda hız düğmeleri üst bilginin hemen altında (üst bilgi satır ekledikçe aşağı kayar).
  const place = () => { speedBar.style.top = innerWidth < 900 ? `${Math.round(hud.getBoundingClientRect().bottom + 8)}px` : ""; };
  new ResizeObserver(place).observe(hud);
  addEventListener("resize", place);
}
let simBase = nowUnix();
let realBase = performance.now() / 1000;
// ?tarih=2026-10-29 (test): o günün aynı saatine (ya da ?saat'e) gider.
const dateDay = dev && /^\d{4}-\d{2}-\d{2}$/.test(params.get("tarih") ?? "") ? Date.parse(params.get("tarih") + "T00:00:00Z") / 86400000 : null;
if (dateDay != null) simBase += (dateDay - today) * 86400;
const fixed = dev && params.get("saat")?.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
if (fixed) simBase = (dateDay ?? today) * 86400 - sim.TZ_OFFSET + Number(fixed[1]) * 3600 + Number(fixed[2]) * 60 + Number(fixed[3] ?? 0);
// Fotoğraf modunda saat kaydırıcısı yalnız bakılan anı kaydırır (viewShift, saniye); çıkınca sıfırlanır.
let viewShift = 0;
const simNow = () => simBase + (performance.now() / 1000 - realBase) * speed + viewShift;
// Video kaydı (kaydet.mjs): sanal saate geçince sim saati ?saat'e geri alınır (17 Kasım akşamı: sayfa yüklenirken saat
// akıyordu, hız 2'de çekim ~10 sn geç başlıyordu; martının 3 sn'lik dalışı kaçıyordu). ofs: ısınma süresi (gerçek sn).
const simBase0 = simBase;
if (dev && fixed) globalThis.__saatBasaAl = (ofs = 0) => { simBase = simBase0 - ofs * speed; realBase = performance.now() / 1000; viewShift = 0; lastSim = null; };
function setSpeed(next) {
  simBase = simNow();
  realBase = performance.now() / 1000;
  speed = next;
}

// --- kamera uçuşu ---
let flight = null;
let follower = null; // takip (araç ya da sakin; harita ya da omuz görünümü), aşağıda kurulur
function flyTo(x, y, z, distance = 120, direction = null, sure = 1.3) {
  const dir = direction ? direction.clone().normalize() : camera.position.clone().sub(controls.target).normalize();
  if (!direction && dir.y < 0.45) dir.setY(0.45).normalize();
  flight = {
    t: 0, sure,
    fromT: controls.target.clone(), toT: new THREE.Vector3(x, y, z),
    fromC: camera.position.clone(), toC: new THREE.Vector3(x, y, z).addScaledVector(dir, distance),
  };
}

const nameTags = new NameTags(scene);
if (params.has("denetle")) globalThis.__ada = { world, people, traffic, residents, scene, zeplin, camera, controls, playgroundItems, anma };
const busColors = traffic.lines.map((l) => new THREE.Color(l.color));
const trafficRef = traffic;
follower = new Follower({ camera, controls, world, people, traffic, zeplin });
const claim = {}; // "Bu benim" (karttan Benim evim'e): ben oluşturulunca doldurulur
const ui = createUI({ residents, people, world, dollhouse, stories, traffic, zeplin, capture, claim, follow: { get: () => follower.get(), set: (t, view, o) => { if (t) follower.start(t, view, o); else follower.stop(); flight = null; } }, setSpeed, flyTo, speed, waiting, listError, secim, olay: olay.api, today: () => sim.dayOf(simNow()), minute: () => sim.minuteOf(simNow()) });
if (globalThis.__ada) Object.assign(globalThis.__ada, { ui, dollhouse, camera, controls, follower, olay: olay.api, followKey: () => follower.get()?.key ?? null });
// Video kaydı: hedeften kameraya giden ışında ilk opak engelin uzaklığı (yoksa Infinity). kaydet.mjs sakin çekiminde
// kamerayı engelin önüne alır (7 Kasım: terastaki sakinde kamera tentenin içine düştü, kare düz mavi kaldı).
if (globalThis.__ada) {
  const rc = new THREE.Raycaster(), o = new THREE.Vector3(), d = new THREE.Vector3();
  const opak = (h) => {
    const m = h.object.material;
    return !h.object.isSprite && h.object.visible && m && !(Array.isArray(m) ? m[0] : m).transparent;
  };
  // İki yönde: tek yüzlü düzlemler (tente, çatı) yalnız ön yüzden çarpar.
  const ilk = (ax, ay, az, bx, by, bz, near, kis) => {
    o.set(ax, ay, az); d.set(bx - ax, by - ay, bz - az);
    const L = d.length();
    rc.set(o, d.normalize()); rc.near = near; rc.far = Math.max(near, L - kis); rc.camera = camera; // sprite ışını kamera ister
    let hit = null;
    try { hit = rc.intersectObjects(scene.children, true).find(opak); } catch { /* ışın atılamayan nesne: engel yok say */ }
    return [hit ? hit.distance : Infinity, L];
  };
  // Kameradan bir noktaya bakan tek yönlü ışın: ekranda o yönde görünen ilk opak yüzey [uzaklık, x, y, z] (yoksa null).
  // kaydet.mjs kadrajı bununla ölçer (25 Aralık: iş yeri çekimlerinde kamera komşu duvara/çatıya bakıyordu).
  globalThis.__ada.gor = (cx, cy, cz, px, py, pz, uzak = 600) => {
    o.set(cx, cy, cz); d.set(px - cx, py - cy, pz - cz).normalize();
    rc.set(o, d); rc.near = 0.05; rc.far = uzak; rc.camera = camera;
    let hit = null;
    try { hit = rc.intersectObjects(scene.children, true).find(opak); } catch { /* ışın atılamayan nesne */ }
    return hit ? [hit.distance, hit.point.x, hit.point.y, hit.point.z] : null;
  };
  globalThis.__ada.engel = (ax, ay, az, bx, by, bz) => {
    const [h1] = ilk(ax, ay, az, bx, by, bz, 0.6, 0);
    const [h2, L] = ilk(bx, by, bz, ax, ay, az, 0, 0.6);
    return Math.min(h1, h2 < Infinity ? L - h2 : Infinity);
  };
}
// Takip edilen sakin evine ya da işine girince iç mekân açılır, çıkınca kapanır.
follower.onHide = (i) => { if (ui.selected() === i) ui.select(i, false, false); };
// Çevrimiçi sayacı yalnızca yayındaki sitede (ya da ?sayac ile denerken).
if (location.hostname === "mercanada.rumpuskit.com" || params.has("sayac")) startOnline();
const mapUI = createMapUI({ world, camera, controls, flyTo, ui, residents, zeplin });

// --- menü: gazete, fotoğraf, benim evim, anket, ada turu, saklı nesne ---
function shiftView(m) {
  if (m == null) { viewShift = 0; return; }
  viewShift += (m - sim.minuteOf(simNow())) * 60;
}
const menu = createMenu({ capture, minute: () => sim.minuteOf(simNow()), today: () => sim.dayOf(simNow()), shiftView, toast: ui.toast });
const tour = createTour({ world, people, residents, flyTo, cinema: people.cinema, vec: (x, y, z) => new THREE.Vector3(x, y, z) });
{ const move = controls.onUserMove; controls.onUserMove = (kind) => { move(kind); tour.stop(); }; } // kamerayı tutan turu bitirir
const ben = createBen({
  sayfa: menu.sayfa, residents, people, ui, today: () => sim.dayOf(simNow()), secim: () => secim, prefsData,
  onPrefs(patch) {
    // Değişiklik hemen bu ekranda: çiçekler yeniden kurulur, evin içi açıksa yeniden çizilir, gün planı yenilenir.
    if ("cicek" in patch) refreshFlowers();
    if ("duvar" in patch || "koltuk" in patch) dollhouse.rebuild?.();
    if ("gun" in patch) { const d = people.day; people.day = null; people.setDay(d); }
  },
});
const anket = createAnket({ sayfa: menu.sayfa, today: () => sim.dayOf(simNow()), world, toast: ui.toast, onVote: (id, secim) => { oylarim[id] = { ...(oylarim[id] ?? {}), benim: secim }; menu.refresh(); } });
const flyToTheme = () => {
  const th = people.theme;
  if (!th) return;
  const at = th.at ?? (th.yer === "cami" ? world.workplaces.cami?.find(Boolean)?.door : th.id === "sinema" && people.cinema ? people.cinema.spot : world.placeOf(th.yer).anchors[0]);
  if (at) { menu.sayfa.close(); ui.close(); flyTo(at[0], Math.max(0, world.height(at[0], at[1])), at[1], 90); }
};
// Sekmeler: "yeni" noktası bu cihazda yapılmamış şeyler için (bugünün gazetesi, açık anket, saklı nesne...).
const seen = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const todayKey = () => dateKey(sim.dayOf(simNow()));
const anketAcik = () => {
  const t = sim.dayOf(simNow()), wd = sim.weekday(t + 1);
  const temaAcik = !(wd === 5 || wd === 6 || (wd === 4 && world.workplaces.cami?.some(Boolean)) || anmaOf(t + 1));
  return (temaAcik && !oylarim[`tema:${dateKey(t + 1)}`]?.benim) || !oylarim[`film:${weekKey(t)}`]?.benim;
};
menu.add({ icon: "kitap", label: "Gazete", badge: () => seen.get("gazete") !== todayKey(), run: () => {
  seen.set("gazete", todayKey());
  menu.sayfa.open("Mercanada Gazetesi", gazete({
    residents, people, world, zeplin, today: () => sim.dayOf(simNow()), minute: () => sim.minuteOf(simNow()), at: (r) => (r?.hidden ? "Gizli komşu" : "@" + (r?.handle ?? "?")),
    select: (i) => { menu.sayfa.close(); ui.select(i); }, flyToTheme,
    olay: olay.api, flyToOlay: () => { if (!olay.api.odak) return; menu.sayfa.close(); ui.close(); olay.api.git(); },
    sakli: () => ({ ...hidden.info(), bulundu: hidden.found() }), tur: () => { menu.sayfa.close(); ui.close(); tour.start(); },
  }));
} });
menu.add({ icon: "ev", label: "Benim evim", short: "Evim", badge: () => !seen.get("evim"), hidden: () => !api.available, run: () => { seen.set("evim", "1"); ben.open(); } });
menu.add({ icon: "sepet", label: "Anket", badge: anketAcik, hidden: () => !api.available, run: () => anket.open() });
menu.add({ icon: "kamera", label: "Fotoğraf", badge: () => !seen.get("foto"), run: () => { seen.set("foto", "1"); ui.close(); menu.enterPhoto(); } });
menu.add({ icon: "goz", label: "Saklı nesne", short: "Saklı", badge: () => !hidden.found(), run: () => {
  const h = hidden.info();
  if (!h) return;
  if (hidden.found()) return ui.toast(`Bugünkü ${h.ad} bulundu. Yarın yenisi saklanacak.`);
  ui.toast(`İpucu: bugün ${h.area} ${h.ad} var. Yakınlaş ve ona dokun.`, 5000);
} });
ben.peek();
if (api.available) Object.assign(claim, { open: (h) => { seen.set("evim", "1"); ui.close(); ben.open(h); menu.refresh(); }, me: () => ben.handle });
if (globalThis.__ada) Object.assign(globalThis.__ada, { hidden, menu, tour, ben, city, capture });

// Bir sakine dokununca kartını aç.
const raycaster = new THREE.Raycaster();
let down = null;
canvas.addEventListener("pointerdown", (e) => { down = e.button === 0 ? [e.clientX, e.clientY] : null; });
canvas.addEventListener("pointerup", (e) => {
  // Yalnızca sol tık / dokunma seçer; sağ tık ve sürükleme yalnızca kamerayı döndürür.
  if (e.button !== 0 || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
  down = null;
  // Omuz görünümünde dokunmak/tıklamak yalnızca bakışı çevirir; seçimi değiştirmez.
  if (follower.target && follower.view === "omuz") return;
  const ndc = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  // Günün saklı nesnesi: bulana seri ve bugün kaç kişinin bulduğu.
  if (hidden.pick(raycaster)) {
    const h = hidden.info(), res = hidden.markFound();
    const seri = res.seri > 1 ? ` ${res.seri} gündür üst üste buluyorsun.` : "";
    menu.refresh();
    if (api.available) api.bulundu(dateKey(h.day), true).then((r) => ui.toast(`Buldun: ${h.ad}!${seri} Bugün ${r.n} kişi buldu.`, 5000)).catch(() => ui.toast(`Buldun: ${h.ad}!${seri}`, 5000));
    else ui.toast(`Buldun: ${h.ad}!${seri}`, 5000);
    return;
  }
  const index = people.pick(raycaster);
  if (index != null && !people.poses[index].inVehicle) return ui.select(index, false);
  const veh = vehicles.pick(raycaster);
  if (veh) return ui.selectVehicle(veh);
  if (zeplin?.pick(raycaster)) return ui.selectVehicle({ kind: "zeplin" });
  // Aracın içindeki sakine dokunulduysa (camdan) aracı seç; kartta sahibine/yolcuya geçilebilir.
  const inside = index != null ? traffic.active.get(people.poses[index].vehicleKey) : null;
  if (inside) return ui.selectVehicle({ kind: inside.kind, key: inside.key, owner: inside.owner, line: inside.line, dep: inside.dep });
  if (index != null) return ui.select(index, false);
  const building = city.pickBuilding(raycaster);
  if (building) return ui.openBuilding(building);
  // Yol, meydan, kumsal: oraya odaklan (seçim ve takip biter).
  const g = groundHit(raycaster.ray);
  if (g) {
    ui.close();
    const cd = camera.position.distanceTo(controls.target);
    flyTo(g.x, g.y, g.z, THREE.MathUtils.clamp(cd * 0.75, 35, cd));
  }
});

/** Işının araziye (ya da denize) değdiği nokta: kameradan uzaklaştıkça büyüyen adımlarla. */
function groundHit(ray) {
  const p = new THREE.Vector3();
  let t = 0, prev = 0;
  for (let k = 0; k < 400 && t < 4000; k++) {
    ray.at(t, p);
    const gy = Math.max(0, world.groundY(p.x, p.z));
    if (p.y <= gy) {
      // Son iki adım arasında ikiye bölerek incelt.
      let a = prev, b = t;
      for (let j = 0; j < 12; j++) {
        const m = (a + b) / 2;
        ray.at(m, p);
        if (p.y <= Math.max(0, world.groundY(p.x, p.z))) b = m; else a = m;
      }
      ray.at(b, p);
      return { x: p.x, y: Math.max(0, world.groundY(p.x, p.z)), z: p.z };
    }
    prev = t;
    t += Math.max(0.5, t * 0.02);
  }
  return null;
}

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight, false);
});

// --- paylaşım ve fotoğraf için sahne görüntüsü ---
/**
 * Sahneyi bu anda çizip w×h oranında (ortadan kırparak) bir tuvale kopyalar. frame verilirse kamera o kare
 * için oraya konur, sonra eski yerine döner. İşaretçi görüntüye girmez.
 */
function capture(frame = null, w = 1080, h = 1240) {
  const pos = camera.position.clone(), tgt = controls.target.clone();
  const view = camera.view?.enabled;
  if (view) camera.clearViewOffset();
  const mv = marker.visible, tv = nameTags.group.visible;
  marker.visible = false;
  nameTags.group.visible = false; // ad kartta yazıyor; yakın kadrajda etiket görüntüyü kapatır
  // frame: { target: [x, y, z], dist, up } — kamera bugünkü bakış yönünden, up eğimiyle (0 yatay, 1 tepeden).
  let look = controls.target;
  if (frame) {
    look = new THREE.Vector3(...frame.target);
    // Bugünkü bakış yönünden başlayıp çevresinde 16 yön ve iki eğim denenir; arada bina kalmayan (en açık) seçilir.
    const base = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
    let best = null, bestClear = -1;
    for (const up of [frame.up, frame.up + 0.3, frame.up - 0.2]) {
      for (let k = 0; k < 16; k++) {
        const a = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8);
        const dir = new THREE.Vector3(Math.sin(a) * Math.cos(up), Math.sin(up), Math.cos(a) * Math.cos(up));
        const clear = frame.inside ? frame.dist : rayClear(look, dir, frame.dist);
        if (clear > bestClear + 0.5) { bestClear = clear; best = dir; }
        if (clear >= frame.dist - 0.01) break;
      }
      if (bestClear >= frame.dist - 0.01) break;
    }
    camera.position.copy(look).addScaledVector(best, Math.max(4, bestClear));
  }
  camera.lookAt(look);
  fitDepth(camera.position.distanceTo(look));
  renderer.render(scene, camera);
  const src = renderer.domElement, sw = src.width, sh = src.height;
  const s = Math.min(sw / w, sh / h), cw = w * s, ch = h * s;
  const out = document.createElement("canvas");
  out.width = w; out.height = h;
  out.getContext("2d").drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, w, h);
  camera.position.copy(pos); controls.target.copy(tgt); camera.lookAt(tgt);
  marker.visible = mv;
  nameTags.group.visible = tv;
  return out;
}

/** Işın (o'dan dir yönünde) bir binaya çarpmadan gidebildiği uzaklık (en çok max). Binalar tam kutularıyla. */
function rayClear(o, dir, max) {
  let best = max;
  for (const b of world.buildings) {
    const R = Math.max(b.w, b.d) / 2 + max;
    if (Math.abs(b.x - o.x) > R || Math.abs(b.z - o.z) > R) continue;
    const c = Math.cos(b.rot), sn = Math.sin(b.rot);
    const ox = (o.x - b.x) * c - (o.z - b.z) * sn, oz = (o.x - b.x) * sn + (o.z - b.z) * c, oy = o.y - 1.2;
    const dx = dir.x * c - dir.z * sn, dz = dir.x * sn + dir.z * c;
    const hx = b.w / 2 + 0.3, hz = b.d / 2 + 0.3, top = b.floors * 3.2 + 2.5;
    if (Math.abs(ox) < b.w / 2 - 0.4 && Math.abs(oz) < b.d / 2 - 0.4 && oy < top) continue; // içindeyse (açık iç mekân)
    let t0 = 0, t1 = best;
    for (const [o1, d1, lo, hi] of [[ox, dx, -hx, hx], [oz, dz, -hz, hz], [oy, dir.y, -1, top]]) {
      if (Math.abs(d1) < 1e-6) { if (o1 < lo || o1 > hi) { t0 = Infinity; break; } continue; }
      let a = (lo - o1) / d1, bb = (hi - o1) / d1;
      if (a > bb) [a, bb] = [bb, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, bb);
      if (t0 > t1) break;
    }
    if (t0 <= t1 && t0 < best) best = Math.max(0, t0 - 0.5);
  }
  return best;
}

// --- pencereler ve lambalar ---
const tmpColor = new THREE.Color();
const LAMP_OFF = new THREE.Color("#cfd6de");
// Elektrik kesintisi (olay-elektrik.js, olay.elektrik): kesik mahallede pencere, lamba, saha ve tabela ışıkları söner, kimi
// pencerede mum yanar; fener (pilli) yanar. Pencere ve lamba başlarının mahallesi ilk kesintide bir kez sayılır.
const MUM = new THREE.Color("#ffad55");
const elHucre = { pencere: null, lamba: null, kesikti: false };
function updateWindows(minute, light, sunDeg) {
  const night = 1 - light;
  const { windows, windowOwners } = city;
  const el = olay.elektrik(minute);
  if (el && !elHucre.pencere) {
    const m4 = new THREE.Matrix4(), v = new THREE.Vector3();
    elHucre.pencere = Int16Array.from(windowOwners, (o, i) => { windows.getMatrixAt(i, m4); v.setFromMatrixPosition(m4); return el.hucre(v.x, v.z); });
    elHucre.lamba = roads.userData.lampHeadMeshes.map(({ xz }) => Int16Array.from(xz, ([x, z]) => el.hucre(x, z)));
  }
  for (let i = 0; i < windowOwners.length; i++) {
    const o = windowOwners[i];
    let lit;
    if (o.slot != null) lit = o.slot < population && people.athome[o.slot] === 1;
    else if (o.workplace === "otel" || o.workplace === "saglik" || o.workplace === "karakol") lit = (o.seed * 7) % 5 < 3;
    else lit = minute > 470 && minute < 1380 && (o.seed * 5) % 7 < 5;
    const kesik = el && !el.acik(elHucre.pencere[i]);
    if (kesik) lit = false;
    tmpColor.copy(P.WINDOW_DAY).lerp(lit ? P.WINDOW_NIGHT : P.WINDOW_DARK, kesik ? Math.min(1, night * 3) : night); // kesintide alacakaranlıkta da koyu
    if (o.slot != null) curtain(o.slot, tmpColor, night, lit); // seçtiği perde rengi
    if (kesik) { const mum = el.mum(i, o.slot != null && o.slot < population && people.athome[o.slot] === 1); if (mum) tmpColor.lerp(MUM, mum * Math.min(1, night * 2)); }
    windows.setColorAt(i, tmpColor);
  }
  windows.instanceColor.needsUpdate = true;
  // Lambalar güneş ufkun altına inince yanar; günün olayında gök kararınca (fırtına) ya da yoğun siste sokak lambaları da
  // (17 Kasım QC: olay metni lambaların yandığını söylüyor). Fenerin sis/fırtına ışığını hava.js ekler (setFlood sarmalı).
  const hv = olay.api.hava, gece = sunDeg < -1.5;
  const on = gece || Math.max(hv?.karanlik ?? 0, (hv?.sis ?? 0) * 0.9) > 0.45;
  if (el || elHucre.kesikti) {
    // Kesintide lamba başları tek tek (örnek rengi), bitince örnek renkleri beyaza döner ve eski yol sürer.
    roads.userData.lampHeadMeshes.forEach(({ mesh }, k) => {
      // Sönük lamba başı gece koyu gri (gündüz rengi LAMP_OFF karanlıkta parlak görünüyordu).
      const sonuk = tmpColor.copy(LAMP_OFF).multiplyScalar(1 - 0.8 * Math.min(1, night * 2));
      for (let j = 0; j < mesh.count; j++) mesh.setColorAt(j, !el ? tmpColor.setRGB(1, 1, 1) : on && el.acik(elHucre.lamba[k][j]) ? P.WINDOW_NIGHT : sonuk);
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    });
    elHucre.kesikti = !!el;
  }
  for (const m of roads.userData.lampHeads) el ? m.color.setRGB(1, 1, 1) : m.color.copy(LAMP_OFF).lerp(P.WINDOW_NIGHT, on ? 1 : 0);
  lampLight.setMask(el?.kesik ?? null, el?.surum);
  lampLight.setNight(gece ? Math.min(1, (-1.5 - sunDeg) / 6 + 0.35) : on ? 0.35 : 0);
  // Saha ışıkları yalnızca akşam (17:30-23:00), fener bütün gece.
  const stadium = on && minute >= 1050 && minute < 1380 && !el?.sahaKesik ? 1 : 0;
  city.setFlood(stadium, gece ? 1 : 0, gece && !el?.carsiKesik ? 1 : 0);
  lampLight.setStadium(stadium);
  harbor.userData.setNight(on && !el?.limanKesik ? 1 : 0);
}

// --- giriş: yükleme bitince "Adaya gir"; dokununca ses açılır ve kamera yüksekten adaya süzülür ---
// Paylaşılan bağlantıda (?bul, ?bak, ?takip) ve video kaydında giriş uçuşu yapılmaz.
const intro = !["bul", "bak", "takip", "denetle"].some((k) => params.has(k));
const homeView = { target: controls.target.clone(), pos: camera.position.clone() };
if (intro) camera.position.copy(homeView.target).add(new THREE.Vector3(-120, 900, 1100));
function ready() {
  progress(1, "Ada hazır");
  if (params.has("denetle")) return enter();
  const btn = document.getElementById("enter");
  btn.hidden = false;
  btn.focus({ preventScroll: true });
  btn.addEventListener("click", enter, { once: true });
}
function enter() {
  const el = document.getElementById("loading");
  el.classList.add("done");
  setTimeout(() => el.remove(), 1200);
  if (soundWanted && !params.has("denetle")) ambience.start();
  if (intro) {
    const off = homeView.pos.clone().sub(homeView.target);
    flyTo(homeView.target.x, homeView.target.y, homeView.target.z, off.length(), off, 2.6);
    // İlk gelişte (bu cihazda) ada turu önerilir.
    if (!tour.seen() && residents.length) setTimeout(() => tour.offer(), 3200);
  }
}

// --- döngü ---
let frame = 0;
let viewKay = 0; // telefonda kart açıkken görüntünün yukarı kayması (px, yumuşatılmış)
let lastReal = performance.now() / 1000;

// Uyarlanır kalite: zayıf telefonlarda kare hızı düşük kalırsa önce çözünürlük kademeli düşer, en sonda
// gölgeler kapanır. Yalnız düşürür (gidip gelme olmaz); video kaydında (sanal saat) devre dışı.
const quality = { t0: null, n: 0, steps: 0 };
function adaptQuality(real) {
  if (globalThis.__yonetmen !== undefined || document.hidden) return;
  if (quality.t0 == null || frame < 60) { quality.t0 = real; quality.n = 0; return; }
  quality.n++;
  const span = real - quality.t0;
  if (span < 4) return;
  const fps = quality.n / span;
  quality.t0 = real; quality.n = 0;
  if (fps >= 26 || quality.steps >= 4) return;
  const pr = renderer.getPixelRatio();
  if (pr > 1.01) renderer.setPixelRatio(Math.max(1, pr - 0.35));
  else if (renderer.shadowMap.enabled) { renderer.shadowMap.enabled = false; scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; }); }
  else return;
  renderer.setSize(innerWidth, innerHeight, false);
  quality.steps++;
  if (params.has("denetle")) console.info(`kalite düşürüldü: ${fps.toFixed(1)} fps → piksel oranı ${renderer.getPixelRatio()}, gölge ${renderer.shadowMap.enabled}`);
}
let lastSim = null;
let zeplinNight = 0;
let anmaGunu = false;
const bounds = world.bounds;
function tick() {
  const real = performance.now() / 1000;
  const dt = Math.min(0.1, real - lastReal);
  lastReal = real;
  const unix = simNow();
  const day = sim.dayOf(unix);
  const minute = sim.minuteOf(unix);
  const simDtSec = lastSim == null ? 0 : unix - lastSim;
  lastSim = unix;
  const U0 = performance.now();
  olay.setDay(day);
  people.setDay(day);
  const U1 = performance.now();
  people.update(minute, real);
  if (frame < 3 && params.has("denetle")) console.info(`kare ${frame}: gün ${Math.round(U1 - U0)} ms, güncelleme ${Math.round(performance.now() - U1)} ms`);
  city.setOpenDoors(people.openDoors);
  ball.visible = !!people.ball;
  if (people.ball) ball.position.set(people.ball[0], world.groundY(people.ball[0], people.ball[1]) + people.ball[2], people.ball[1]);
  // Araçlar: sürülenler, park halindekiler ve otobüsler.
  // Trafik benzetimi (sakinlerin araç yolculukları people.update içinde istenir).
  // 10 Kasım 09:05: saygı duruşunda araçlar durur (bir dakika).
  const anmaEvre = anmaPhase(day, minute);
  traffic.step(anmaEvre === "sukut" ? 0 : simDtSec, minute, day);
  if (anmaOf(day) !== anmaGunu) { anmaGunu = anmaOf(day); zeplin?.setAnma?.(anmaGunu); }
  signals.userData.update(minute * 60, olay.elektrik(minute)?.kesik); // elektrik kesintisinde trafik ışıkları söner
  // Araçlar: yoldakiler, park halindekiler (farlar sönük) ve bekleyen taksiler.
  vehicles.begin();
  const vp = {};
  for (const v of traffic.active.values()) {
    v.route.position(v.s, vp);
    if (olay.gizle(vp.x, vp.z, minute)) continue; // kaza yerine giren gerçek trafik (kavşak kapalı) çizilmez
    const y = world.surfaceY(vp.x, vp.z) + 0.06;
    const record = { kind: v.kind, key: v.key, owner: v.owner, line: v.line, dep: v.dep };
    if (v.kind === "car" || v.kind === "taxi") vehicles.addCar(vp.x, y, vp.z, vp.heading, v.color ?? 0, { taxi: v.kind === "taxi", lights: !v.parked, brake: v.braking, record });
    else if (v.kind === "bus") vehicles.add("bus", vp.x, y, vp.z, vp.heading, { color: busColors[v.line], brake: v.braking || v.v < 0.3, record });
    else vehicles.add(v.kind, vp.x, y, vp.z, vp.heading, { brake: v.braking, flash: v.emergency && v.phase !== "back" ? real : v.kind === "cop" ? real : null, record });
  }
  for (const [slot, color, owner] of people.parked) {
    const s = traffic.slots[slot];
    vehicles.addCar(s.x, world.surfaceY(s.x, s.z) + 0.06, s.z, s.heading, color, { lights: false, record: { kind: "car", owner, parked: true, slot } });
  }
  for (const c of people.staticCars) vehicles.addCar(c.x, world.surfaceY(c.x, c.z) + 0.06, c.z, c.heading, 0, { taxi: c.taxi, record: { kind: "taxi" } });
  olay.vehicles(vehicles, real, minute);

  zeplin?.update(unix, real, olay.elektrik(minute)?.zeplinKesik ? 0 : zeplinNight); // takipten önce: kamera zeplinin bu karedeki yerini izler
  if (flight) {
    flight.t = Math.min(1, flight.t + dt / flight.sure);
    const k = 1 - (1 - flight.t) ** 3;
    controls.target.lerpVectors(flight.fromT, flight.toT, k);
    camera.position.lerpVectors(flight.fromC, flight.toC, k);
    if (flight.t >= 1) flight = null;
  }
  // Takip: hedef aracın ya da sakinin üstünde (harita) veya arkasında (omuz).
  if (follower.target && !flight) follower.update(dt);
  const shoulder = follower.target && follower.view === "omuz";
  // Hedef adanın çevresinde kalır; yüksekliği zemini izler (kamera da birlikte kayar).
  {
    const t = controls.target;
    const nx = THREE.MathUtils.clamp(t.x, bounds.x0 - 200, bounds.x1 + 200), nz = THREE.MathUtils.clamp(t.z, bounds.z0 - 200, bounds.z1 + 300);
    const ny = flight || dollhouse.isOpen() || shoulder || follower.target?.kind === "zeplin" ? t.y : THREE.MathUtils.lerp(t.y, Math.max(0, world.height(t.x, t.z)), 0.1);
    const d = new THREE.Vector3(nx - t.x, ny - t.y, nz - t.z);
    if (!shoulder && d.lengthSq() > 1e-8) { t.add(d); camera.position.add(d); }
  }
  // Video kaydı (video/kaydet.mjs): senaryo, varsa, kamerayı her karede kendisi yerleştirir.
  globalThis.__yonetmen?.(dt, unix);
  controls.update(dt);

  hidden.setDay(day);
  hidden.update(real);
  const skyState = sky.update(day, minute, controls.target);
  olay.update(day, minute, real, { camera, light: skyState.light, sunDeg: skyState.sunDeg, dt });
  const light = skyState.light;
  zeplinNight = 1 - light;
  const dist = camera.position.distanceTo(controls.target);
  fitDepth(dist);
  const size = THREE.MathUtils.clamp(dist * 0.8, 25, 1400);
  const sc = sky.sun.shadow.camera;
  if (sc.right !== size) {
    sc.left = -size; sc.right = size; sc.top = size; sc.bottom = -size;
    sc.near = 1; sc.far = 2400;
    sc.updateProjectionMatrix();
  }
  if (frame % 6 === 0) updateWindows(minute, light * (1 - 0.6 * (olay.api.hava?.karanlik ?? 0)), skyState.sunDeg); // fırtınada ışıklar yanar
  dollhouse.update(1 - light, real);
  vehicles.end();
  if (frame % 15 === 0) ui.tick(unix, minute, day, skyState.times);
  if (frame % 8 === 0 && ambience.enabled) ambience.update({ ...soundEnv(dist, light, minute), anma: anmaEvre, olay: olay.ses() });
  driftClouds(clouds, dt);
  water.userData.tick(real);
  city.tick(real);
  harbor.userData.tick(real);
  beach.userData.tick?.(real);
  harbor.userData.setMinute(minute);
  bayram.update(day, minute, real, renderer.domElement.height / 900);
  anma.update(day, minute, real, { karanfil: people.anmaKaranfil, celenk: people.anmaCelenkYeri, gece: 1 - light });
  fadeTrees(trees, dist);
  // Telefonda kart ekranın altını kapatır: odak, üst panelle kartın arasındaki boşluğun ortasına kayar (sabit %20
  // kaydırma kısa uygulama içi tarayıcılarda sakini kartın altında bırakıyordu, 15 Kasım). Yatayda kart soldadır: kaydırma yok.
  const cardEl = document.getElementById("card");
  let hedefKay = 0;
  if (!cardEl.hidden && innerWidth < 900) {
    const ust = document.getElementById("hud").getBoundingClientRect().bottom, alt = cardEl.getBoundingClientRect().top;
    if (alt > ust + 80) hedefKay = Math.max(0, innerHeight / 2 - (ust + alt) / 2);
  }
  viewKay += (hedefKay - viewKay) * Math.min(1, dt * 8);
  if (Math.abs(viewKay) < 0.5 && !hedefKay) viewKay = 0;
  if (viewKay) camera.setViewOffset(innerWidth, innerHeight, 0, viewKay, innerWidth, innerHeight);
  else if (camera.view?.enabled) camera.clearViewOffset();
  scaleLabels(labels, camera, globalThis.__yerAdiYok);

  const sel = ui.selected();
  if (sel != null && shoulder) {
    marker.visible = false; // omuz görünümünde başının üstünde işaret olmaz
  } else if (sel != null) {
    marker.visible = true;
    const [x, z] = people.focusPoint(sel);
    const y = people.visible[sel] ? people.positions[sel * 3 + 1] : world.groundY(x, z);
    marker.position.set(x, y, z);
    pin.position.y = 2.6 + Math.sin(real * 3) * 0.15;
    // Video kaydında (__isaretsiz) iğne yok: yakın çekimde ad etiketinin önüne biniyordu (6 Kasım); halka kalır.
    pin.visible = !globalThis.__isaretsiz;
    ring.scale.setScalar(1 + (real % 1.2) * 0.4);
    ring.visible = globalThis.__isaretsiz !== "hepsi"; // sakin görünmüyorsa (kaydet.mjs) halka da yok
  } else {
    // Seçili araç: işaret aracın üstünde (park halindeyse park yerinde).
    const vr = ui.selectedVehicle();
    const lv = vr?.key ? traffic.active.get(vr.key) : null;
    const at = lv ? lv.route.position(lv.s) : vr?.slot != null ? traffic.slots[vr.slot] : null;
    marker.visible = !!at;
    if (at) {
      const tall = { bus: 1.7, itfaiye: 1.5, cop: 1.5, ambulans: 1.0 }[vr.kind] ?? 0;
      marker.position.set(at.x, world.surfaceY(at.x, at.z) + 0.06 + tall, at.z);
      pin.position.y = 2.6 + Math.sin(real * 3) * 0.15;
      pin.visible = true;
      ring.visible = false;
    }
  }

  tryFollow();
  // Video kaydı (__etiket): izlenen sakinin etiketi seçiliymiş gibi önde, ama işaretsiz.
  nameTags.update(camera, controls.target, people, residents, globalThis.__etiket ?? ui.selected(), shoulder ? follower.target.i ?? null : null);
  mapUI.update(real);
  renderer.render(scene, camera);
  if (frame === 1) {
    console.info(`Mercanada hazır: ${Math.round(performance.now())} ms`);
    ready();
  }
  adaptQuality(real);
  frame++;
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

// ?bak=x,z,uzaklık: kamerayı bir noktaya çevirir (ekran görüntüsü ve paylaşım için).
const look = params.get("bak")?.split(",").map(Number);
if (look?.length >= 2 && look.every(Number.isFinite)) {
  const [lx, lz, ld = 60] = look;
  const dir = camera.position.clone().sub(controls.target).normalize();
  controls.target.set(lx, world.groundY(lx, lz), lz);
  camera.position.copy(controls.target).addScaledVector(dir, ld);
}

const wanted = params.get("bul");
if (wanted) setTimeout(() => ui.find(wanted), 300);

// ?takip=yol|meydan|is|<hobi>[:sıra]: o anda bunu yapan (görünür) bir sakini seçer — denetim ve paylaşım için.
const follow = params.get("takip");
let followDone = !follow;
function tryFollow() {
  if (followDone || frame < 3) return;
  followDone = true;
  const [what, nth = "0"] = follow.split(":");
  const hits = [];
  for (let i = 0; i < residents.length; i++) {
    const a = people.activities[i];
    if (!people.visible[i] || !a) continue;
    if (a.ne === what || (a.ne === "hobi" && people.hobbies[i].id === what)) hits.push(i);
  }
  console.info(`takip ${what}: ${hits.length} kişi`);
  if (hits.length) ui.select(hits[Number(nth) % hits.length]);
}
