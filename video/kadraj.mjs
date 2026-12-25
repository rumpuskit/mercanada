// Kadraj ölçümü (25 Aralık 2026). Sayfada çalışır: bir kamera kadrajının ne gösterdiğini ışınlarla ölçer ve iş yeri
// çekimlerinde temiz açıyı kendisi arar. Neden: üretim notlarında haftalarca aynı kusurlar vardı (kamera komşu duvara
// yapışık, önde çatı, boş çimen, gönder kadrajın ortasında); her seferinde hikâyede elle atlatılıyordu.
//
//   globalThis.__kadraj.puan(c, b, fov, {bina?, gercek?}) → { p, yakin, gok, zemin, konu, gorunur, bayrak }
//     yakin: kadrajın yakın bir engelle (hedefe uzaklığın %40'ından yakın) kapanan payı · konu: hedef binanın kadrajdaki payı
//     (altyazı bandının üstü) · gorunur: cephe noktalarından görünenlerin payı · bayrak: gönderin kadrajdaki ağırlığı
//   hizli ölçüm bina kutuları + ağaç taçlarıyla (~0,1 ms); gercek: true sahnenin kendisine 15 ışın (~8 ms/ışın).
//   globalThis.__kadraj.neden(puan) → kısa Türkçe kusur metni ya da null
export function KADRAJ() {
  if (globalThis.__kadraj) return;
  const A = globalThis.__ada, W = A.world, R = Math.PI / 180;
  const yerY = (x, z) => Math.max(0, W.groundY(x, z));
  const CATI = { flat: 1.2, gable: 4, hip: 3.5, dome: 7 };
  const kutular = W.buildings.map((b) => {
    const y0 = yerY(b.x, b.z);
    return { b, x: b.x, z: b.z, c: Math.cos(b.rot ?? 0), s: Math.sin(b.rot ?? 0), hw: b.w / 2, hd: b.d / 2, y0: y0 - 1, y1: y0 + (b.floors ?? 1) * 3.2 + (CATI[b.roofType] ?? 2), R: Math.hypot(b.w, b.d) / 2 };
  });
  /** Işın (o, birim d) – bina kutusu: giriş uzaklığı ya da Infinity; içeriden başlarsa 0. */
  const kes = (k, ox, oy, oz, dx, dy, dz, pay = 0) => {
    const px = ox - k.x, pz = oz - k.z, lx = px * k.c - pz * k.s, lz = px * k.s + pz * k.c, ex = dx * k.c - dz * k.s, ez = dx * k.s + dz * k.c;
    let t0 = 0, t1 = Infinity;
    for (const [q, e, lo, hi] of [[lx, ex, -k.hw - pay, k.hw + pay], [lz, ez, -k.hd - pay, k.hd + pay], [oy, dy, k.y0, k.y1 + pay]]) {
      if (Math.abs(e) < 1e-9) { if (q < lo || q > hi) return Infinity; continue; }
      let a = (lo - q) / e, b = (hi - q) / e;
      if (a > b) [a, b] = [b, a];
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
      if (t0 > t1) return Infinity;
    }
    return t0;
  };
  // Gönderler: bayram.js'in bayrak örgüsü (10×2 bölmeli düzlem), yalnız o an görünen gruplar.
  const bayraklar = [];
  A.scene.traverse((o) => {
    const g = o.geometry?.parameters;
    if (!o.isInstancedMesh || g?.widthSegments !== 10 || g?.heightSegments !== 2) return;
    for (let q = o; q; q = q.parent) if (!q.visible) return;
    const m = o.instanceMatrix.array;
    for (let i = 0; i < o.count; i++) bayraklar.push([m[i * 16 + 12], m[i * 16 + 13], m[i * 16 + 14]]);
  });
  const agaclar = W.trees ?? [];
  const eksen = (c, b) => {
    const L = Math.hypot(b[0] - c[0], b[1] - c[1], b[2] - c[2]) || 1, f = [(b[0] - c[0]) / L, (b[1] - c[1]) / L, (b[2] - c[2]) / L];
    const rl = Math.hypot(f[0], f[2]) || 1, r = [-f[2] / rl, 0, f[0] / rl];
    return { L, f, r, u: [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]] };
  };
  const icinde = (p, m = 0.8) => kutular.some((k) => {
    const px = p[0] - k.x, pz = p[2] - k.z;
    return Math.abs(px) < k.R + 2 && Math.abs(pz) < k.R + 2 && Math.abs(px * k.c - pz * k.s) < k.hw + m && Math.abs(px * k.s + pz * k.c) < k.hd + m && p[1] < k.y1 + 0.3;
  });
  /** Nokta kameradan görünüyor mu (bina kutuları ve ağaç taçları; bina: kendisi engel değil). */
  const gorur = (c, q, L, yakinB, yakinA, bina) => {
    const d = Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]), e = [(q[0] - c[0]) / d, (q[1] - c[1]) / d, (q[2] - c[2]) / d];
    for (const k of yakinB) if (k.b !== bina && kes(k, ...c, ...e) < d - 0.5) return false;
    for (const t of yakinA) if (tac(t, c, e) < d - 0.5) return false;
    return true;
  };
  const tac = (t, o, e) => {
    const x = t.x - o[0], y = t.y - o[1], z = t.z - o[2], m = x * e[0] + y * e[1] + z * e[2], d2 = x * x + y * y + z * z - m * m;
    if (d2 > t.r * t.r) return Infinity;
    const h = m - Math.sqrt(t.r * t.r - d2);
    return h > 0 ? h : m > 0 ? 0 : Infinity;
  };
  const puan = (c, b, fov = 40, { bina = null, gercek = false } = {}) => {
    const { L, f, r, u } = eksen(c, b), ty = Math.tan((fov / 2) * R), tx = ty * (A.camera.aspect || 0.5625);
    if (icinde(c, 0.5)) return { p: -9, yakin: 1, gok: 0, zemin: 0, konu: 0, gorunur: 0, bayrak: 0, icinde: true };
    const menzil = L * 1.6 + 40;
    const yakinB = kutular.filter((k) => Math.hypot(k.x - c[0], k.z - c[2]) < menzil + k.R);
    const yakinA = agaclar.filter((t) => Math.hypot(t.x - c[0], t.z - c[2]) < Math.min(menzil, 90)).map((t) => ({ x: t.x, y: yerY(t.x, t.z) + t.h * 0.68, z: t.z, r: t.h * 0.27 }));
    const X = gercek ? [-0.7, 0, 0.7] : [-0.85, -0.55, -0.28, 0, 0.28, 0.55, 0.85], Y = gercek ? [0.75, 0.4, 0.05, -0.2, -0.6] : [0.9, 0.65, 0.4, 0.15, -0.1, -0.35, -0.7];
    const gy = yerY(b[0], b[2]);
    let n = 0, yakin = 0, gok = 0, zemin = 0, konu = 0, nk = 0, onde = 0, duz = 0, deniz = 0;
    for (const y of Y) for (const x of X) {
      let e = [f[0] + r[0] * x * tx + u[0] * y * ty, f[1] + r[1] * x * tx + u[1] * y * ty, f[2] + r[2] * x * tx + u[2] * y * ty];
      const el = Math.hypot(...e); e = e.map((v) => v / el); n++;
      let d = Infinity, benim = false, yer = false;
      if (gercek) {
        const h = A.gor(c[0], c[1], c[2], c[0] + e[0], c[1] + e[1], c[2] + e[2], menzil);
        if (h) {
          d = h[0]; yer = W.groundY(h[1], h[3]) > 0.05 && h[2] < yerY(h[1], h[3]) + 0.5; if (!yer && h[2] < 0.6) { deniz++; continue; }
          if (bina) { const k = kutular.find((q) => q.b === bina), px = h[1] - k.x, pz = h[3] - k.z; benim = Math.abs(px * k.c - pz * k.s) < k.hw + 2 && Math.abs(px * k.s + pz * k.c) < k.hd + 3 && !yer; }
        }
        for (const t of yakinA) { const q = tac(t, c, e); if (q < d) { d = q; benim = yer = false; } }
      } else {
        for (const k of yakinB) { const q = kes(k, ...c, ...e); if (q < d) { d = q; benim = k.b === bina; } }
        for (const t of yakinA) { const q = tac(t, c, e); if (q < d) { d = q; benim = false; } }
        if (e[1] < -1e-3) { const q = (c[1] - gy) / -e[1]; if (q < d) { d = q; benim = false; yer = true; } }
      }
      if (y > -0.3) nk++; // altyazı bandının üstü
      if (d === Infinity) gok++;
      else if (yer) zemin++;
      else if (benim) { if (y > -0.3) konu++; if (d < 5) yakin++; } // kendi duvarına 5 m'den yakın: düz yüzey
      else if (d < Math.max(4, L * 0.4)) yakin++;
      else { if (d < L * 0.8) onde++; duz++; } // hedefin önündeki çatı/bina; duz: zemin de gök de olmayan yüzey
    }
    yakin /= n; gok /= n; zemin /= n; konu /= nk; onde /= n; duz /= n;
    let gorunur = 1;
    if (bina) {
      // Ön cephe: iki köşe ve orta, levha hizası ve üst kat.
      const k = kutular.find((q) => q.b === bina), H = (bina.floors ?? 1) * 3.2, P = [];
      for (const x of [-0.5, 0, 0.5]) for (const y of [Math.min(3.6, H * 0.8), H * 0.85]) {
        const lx = k.hw * x, lz = k.hd + 0.4;
        P.push([k.x + lx * k.c + lz * k.s, k.y0 + 1 + y, k.z - lx * k.s + lz * k.c]);
      }
      const kadrajda = (q) => { const v = [q[0] - c[0], q[1] - c[1], q[2] - c[2]], z = v[0] * f[0] + v[1] * f[1] + v[2] * f[2]; if (z < 1) return false; const x = (v[0] * r[0] + v[2] * r[2]) / z / tx, y = (v[0] * u[0] + v[1] * u[1] + v[2] * u[2]) / z / ty; return Math.abs(x) < 0.98 && y < 0.98 && y > -0.32; };
      gorunur = P.filter((q) => kadrajda(q) && gorur(c, q, L, yakinB, yakinA, bina)).length / P.length;
      // Cepheye yandan (>~70°) bakış okunmaz.
      const cos = (k.s * (c[0] - k.x) + k.c * (c[2] - k.z)) / (Math.hypot(c[0] - k.x, c[2] - k.z) || 1);
      if (cos < 0.35) gorunur *= Math.max(0, cos / 0.35);
    }
    let bayrak = 0;
    for (const q of bayraklar) {
      const v = [q[0] - c[0], q[1] - c[1], q[2] - c[2]], z = v[0] * f[0] + v[1] * f[1] + v[2] * f[2];
      if (z < 1 || z > 160) continue;
      const x = (v[0] * r[0] + v[2] * r[2]) / z / tx, y = (v[0] * u[0] + v[1] * u[1] + v[2] * u[2]) / z / ty;
      const dy = q[1] - yerY(q[0], q[2]), taban = y - (dy * u[1]) / z / ty; // direğin dibi kadrajda nerede
      if (Math.abs(x) > 1.05 || taban > 1 || y < -0.5) continue;
      const boy = 2.6 / (z * ty), orta = y > 1.05 ? [q[0], q[1] - dy * 0.5, q[2]] : q; // bayrak taşıyorsa direk ölçülür
      if (boy < 0.03 || !gorur(c, orta, Math.hypot(orta[0] - c[0], orta[1] - c[1], orta[2] - c[2]), yakinB, yakinA, null)) continue;
      bayrak += Math.min(1, boy * 4) * (1.2 - Math.min(1, Math.abs(x)) * 0.7) * (y > 1.05 ? 0.6 : 1);
    }
    bayrak = Math.min(1, bayrak);
    const p = (bina ? 1.2 * gorunur + 0.8 * Math.min(1, konu / 0.3) - Math.max(0, konu - 0.8) * 2 : 1) - 2.2 * yakin - 1.2 * Math.max(0, gok - 0.6) - 0.8 * Math.max(0, zemin - 0.7) - 1.1 * bayrak - 0.9 * onde - (gercek && !bina ? 1.5 * Math.max(0, duz - 0.6) : 0) - 1.6 * Math.max(0, -f[1] - 0.32);
    return { p, yakin, gok, zemin, konu, gorunur, bayrak, onde, duz };
  };
  // Deniz ayrı sayılır (olay, vapur ve iskele çekimlerinde kadrajın çoğu denizdir): kusur değil.
  const neden = (q, bina) => {
    if (q.icinde) return "kamera bir binanın içinde";
    const l = [];
    if (q.yakin > 0.3) l.push(`kadrajın %${Math.round(q.yakin * 100)}'i yakın bir engelle kapalı`);
    if (bina && q.gorunur < 0.34 && q.konu < 0.12) l.push("hedef bina kadrajda görünmüyor");
    if (q.gok > 0.85) l.push("neredeyse yalnız gökyüzü/deniz");
    if (q.zemin > 0.9) l.push("neredeyse yalnız zemin");
    if (q.bayrak > 0.45) l.push("gönder kadrajın belirgin parçası");
    return l.length ? l.join(", ") : null;
  };
  globalThis.__kadraj = { puan, neden, icinde };
}
