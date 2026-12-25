// Mercanada markası, tuval hâli: amblem (mercan ada, fener, ışık) ve yazı. Sekme simgesi public/favicon.svg'de,
// yazının çizimi index.html'deki #mk-yazi simgesinde durur (giriş ekranı onu betik yüklenmeden gösterir).
const DENIZ = "#155a93";
const AMBLEM = [
  ["#2a78b6", "M57 33.4L-10 2V65Z"],
  ["#ff6348", "M-14 104C0 88 24 79.5 54 79.5C82 79.5 102 90 114 104Z"],
  ["#ff6348", "M50 26A12 12 0 0 1 74 26Z"],
  ["#dc4630", "M65.6 14.6A12 12 0 0 1 74 26H65.6Z"],
  ["#ffd05e", "M52.5 28.8H71.5V38H52.5Z"],
  ["#ffffff", "M44.5 41L79.5 41C80.1 41 80.5 41.4 80.5 42L80.5 44.6C80.5 45.2 80.1 45.6 79.5 45.6L44.5 45.6C43.9 45.6 43.5 45.2 43.5 44.6L43.5 42C43.5 41.4 43.9 41 44.5 41Z"],
  ["#ffffff", "M52 48.6H72L73.3 59.7H50.7Z"],
  ["#cfe0ee", "M65 48.6H72L73.3 59.7H65.4Z"],
  ["#ff6348", "M50.4 62.3H73.6L75 73.3H49Z"],
  ["#dc4630", "M65.5 62.3H73.6L75 73.3H65.9Z"],
  ["#ffffff", "M48.7 75.9H75.3L76.6 87H47.4Z"],
  ["#cfe0ee", "M66 75.9H75.3L76.6 87H66.4Z"],
];
const YAZI = { w: 648.4, kap: 100 };

/** Yuvarlak amblem. */
export function drawEmblem(g, cx, cy, r) {
  g.save();
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fillStyle = DENIZ; g.fill(); g.clip();
  g.translate(cx - r, cy - r); g.scale(r / 50, r / 50);
  // Daire köşeleri kestiği için çizim ortaya alınır.
  g.translate(-6, 0);
  g.fillStyle = AMBLEM[1][0]; g.fillRect(100, 88, 20, 20);
  for (const [renk, d] of AMBLEM) { g.fillStyle = renk; g.fill(new Path2D(d)); }
  g.restore();
}

/** "Mercanada" yazısı: sol alt köşesi (x, taban), büyük harf yüksekliği kap. Dönen: genişlik. */
export function drawWordmark(g, x, taban, kap, renk) {
  const k = kap / YAZI.kap;
  g.save();
  g.translate(x, taban - kap); g.scale(k, k);
  for (const p of document.querySelectorAll("#mk-yazi path")) {
    const f = p.getAttribute("fill");
    g.fillStyle = f === "currentColor" ? renk : f;
    g.fill(new Path2D(p.getAttribute("d")), p.getAttribute("fill-rule") ?? "nonzero");
  }
  g.restore();
  return YAZI.w * k;
}
