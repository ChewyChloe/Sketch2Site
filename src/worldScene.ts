import * as THREE from "three";
import { worldCorner, type WorldFill, type WorldLight, type WorldProp, type WorldShelves, type WorldWall } from "./worlds";

// The bookshop world (2026-12-01): one long shop built from the site's own colours, words and
// pictures. Each section is a corner of it (a wall of books, a table of open books, a picture
// wall, a reading nook, the counter); scrolling tracks the camera from corner to corner and the
// last section pulls back to show the whole shop. Everything is drawn here from plain data; no
// model output runs as code. World3D.tsx shows the plain page when WebGL or motion is not allowed.

export type WorldStation = {
  role: string;
  title: string;
  items: { title: string; text: string }[];
  images: HTMLImageElement[];
};
export type WorldData = {
  colours: { paper: string; ink: string; accent: string; accent2: string; surface: string };
  light: WorldLight;
  /** What stands on the shelves, and what the opening wall is. */
  shelves: WorldShelves;
  wall: WorldWall;
  /** Written by the direction: the shape of what stands on the shelves, and its own objects in the room. */
  stock?: WorldFill;
  props?: WorldProp[];
  font: string;
  stations: WorldStation[];
  /** Which station is in view, as a number: 0 is the first, 1.5 is halfway from the second to the third. */
  where: () => number;
};
export type World = { dispose: () => void; stamp: () => void; /** A picture of every corner as its camera frames it, for the direction to look at (side: which side the subject sits on; the words take the other). */ shots: (width: number, height: number) => { image: string; side: number }[] };

const GAP = 15;
const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const back = (x: number) => { const t = Math.min(1, Math.max(0, x)), c = 1.4; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
/** Small repeatable random numbers, so a site's shop looks the same on every visit. */
function seeded(seed: number) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

type Pose = { subject: THREE.Vector3; dist: number; yaw: number; pitch: number; side: number; /** Lifts the subject on screen (words go below). */ up?: number };
type Zone = { pose: Pose; update: (t: number, local: number, near: number) => void; hover?: (ray: THREE.Raycaster) => boolean; click?: () => void; stamp?: () => void };

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
/** Text broken into lines that fit (Chinese breaks anywhere, Latin at spaces). */
function wrap(g: CanvasRenderingContext2D, text: string, max: number, lines: number): string[] {
  const out: string[] = []; let line = "";
  for (const ch of Array.from(text.replace(/\s+/g, " ").trim())) {
    if (g.measureText(line + ch).width > max && line) { out.push(line); line = ch === " " ? "" : ch; if (out.length === lines) break; } else line += ch;
  }
  if (line && out.length < lines) out.push(line);
  return out;
}
function photoTexture(img: HTMLImageElement, aspect: number) {
  const t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true;
  // Cover fit: the picture fills its frame without stretching.
  const a = img.naturalWidth / Math.max(1, img.naturalHeight);
  if (a > aspect) { t.repeat.set(aspect / a, 1); t.offset.set((1 - aspect / a) / 2, 0); } else { t.repeat.set(1, a / aspect); t.offset.set(0, (1 - a / aspect) / 2); }
  return t;
}

export function createWorld(host: HTMLElement, data: WorldData): World {
  // What fills the shelves: [width from, width spread, height from, height spread, gap from, gap spread, empty chance].
  let fill: readonly number[] = ({ books: [0.07, 0.09, 0.44, 0.24, 0.008, 0, 0.07], objects: [0.2, 0.3, 0.18, 0.42, 0.12, 0.2, 0.16], plants: [0.24, 0.2, 0.26, 0.34, 0.16, 0.22, 0.12], records: [0.026, 0.012, 0.6, 0.03, 0.006, 0, 0.05], boxes: [0.5, 0.34, 0.34, 0.2, 0.06, 0.08, 0.1] } as const)[data.shelves];
  // The direction's own shelf filling replaces the named one.
  if (data.stock) fill = [data.stock.wide * 0.7, data.stock.wide * 0.6, data.stock.tall * 0.7, data.stock.tall * 0.6, data.stock.wide * 0.35, data.stock.wide * 0.6, 0.12];
  const loose = data.shelves === "books" && !data.stock && !data.props?.length;
  const paper = new THREE.Color(data.colours.paper), ink = new THREE.Color(data.colours.ink), accent = new THREE.Color(data.colours.accent), accent2 = new THREE.Color(data.colours.accent2), surface = new THREE.Color(data.colours.surface);
  const night = data.light === "night" || lum(paper) < 0.25;
  const dusk = !night && data.light === "dusk";
  const wood = accent2.clone().lerp(new THREE.Color("#7a5230"), 0.6).multiplyScalar(night ? 0.55 : 0.9);
  const darkWood = wood.clone().multiplyScalar(0.55);
  const wall = night ? paper.clone().lerp(new THREE.Color("#000"), 0.1) : paper.clone();
  const rng = seeded(Array.from(data.stations.map((s) => s.title).join("|")).reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 11));

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = night ? 1.15 : 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.className = "world-canvas";
  renderer.domElement.setAttribute("aria-hidden", "true");
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = wall.clone();
  scene.fog = new THREE.Fog(wall.clone(), 16, 60);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);

  // ---- light ----
  scene.add(new THREE.HemisphereLight(night ? "#9fb4ff" : "#ffffff", wall, night ? 0.45 : dusk ? 0.8 : 1.15));
  const sun = new THREE.DirectionalLight(night ? "#b9c6ff" : dusk ? "#ffb070" : "#fff2dc", night ? 0.5 : dusk ? 2.2 : 2.0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 50 });
  sun.shadow.bias = -0.0004; sun.shadow.radius = 5;
  scene.add(sun, sun.target);

  // ---- the long room ----
  const n = Math.max(1, data.stations.length);
  const span = (n - 1) * GAP;
  const mat = (c: THREE.Color, rough = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: 0 });
  const box = (w: number, h: number, d: number, m: THREE.Material, cast = true) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.castShadow = cast; o.receiveShadow = true; return o; };
  const floorTone = night ? wood.clone().multiplyScalar(0.6) : wood.clone().lerp(paper, 0.35);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(span + 120, 60), mat(floorTone, 0.7));
  floor.rotation.x = -Math.PI / 2; floor.position.set(span / 2, 0, 6); floor.receiveShadow = true;
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(span + 120, 30), mat(wall, 1));
  backWall.position.set(span / 2, 15, -3.4); backWall.receiveShadow = true;
  const skirting = box(span + 120, 0.28, 0.08, mat(darkWood)); skirting.position.set(span / 2, 0.14, -3.34);
  scene.add(floor, backWall, skirting);
  // Floor boards: thin dark lines across, so the camera's travel is felt.
  const lines = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.004, 60), new THREE.MeshBasicMaterial({ color: floorTone.clone().multiplyScalar(0.8) }), Math.ceil((span + 120) / 1.2));
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < lines.count; i++) { m4.makeTranslation(-60 + i * 1.2, 0.003, 6); lines.setMatrixAt(i, m4); }
  scene.add(lines);

  const paletteTones = [accent, accent2, ink.clone().lerp(paper, 0.25), accent.clone().lerp(paper, 0.45), accent2.clone().lerp(ink, 0.35), surface.clone().lerp(ink, 0.12), accent.clone().lerp(ink, 0.4), new THREE.Color("#e9dfcf")];
  const green = (h: string) => new THREE.Color(h);
  const bookTones = data.shelves === "plants" ? [green("#4f8a55"), green("#7fb069"), green("#2f6b46"), green("#a3c585"), green("#c8794f"), accent] : data.shelves === "boxes" ? [green("#c8a26b"), green("#b58a52"), green("#d9bb8a"), accent, accent2] : paletteTones;

  /** A bookcase full of books that fly into place, lean out toward the pointer and hop when clicked. */
  function bookcase(parent: THREE.Object3D, cx: number, width: number, rows: number, z: number, delay0: number) {
    const rowH = 0.78, depth = 0.46, base = 0.34, height = rows * rowH + 0.1;
    const frameMat = mat(darkWood, 0.7);
    const g = new THREE.Group(); g.position.set(cx, 0, z); parent.add(g);
    const backBoard = box(width + 0.16, height + base, 0.06, mat(darkWood.clone().multiplyScalar(0.8))); backBoard.position.set(0, (height + base) / 2, -depth / 2); g.add(backBoard);
    for (const sx of [-1, 1]) { const side = box(0.08, height + base, depth, frameMat); side.position.set(sx * (width / 2 + 0.04), (height + base) / 2, 0); g.add(side); }
    for (let r = 0; r <= rows; r++) { const board = box(width, 0.06, depth, frameMat); board.position.set(0, base + r * rowH, 0); g.add(board); }
    const plinth = box(width + 0.16, base, depth, frameMat); plinth.position.set(0, base / 2, 0); g.add(plinth);
    type B = { x: number; y: number; w: number; h: number; d: number; lean: number; sx: number; sy: number; sz: number; spin: number; delay: number; pull: number; target: number; kick: number };
    const books: B[] = [];
    for (let r = 0; r < rows; r++) {
      let x = -width / 2 + 0.06;
      while (x < width / 2 - 0.2) {
        if (rng() < fill[6]) { x += 0.18 + rng() * 0.3; continue; }
        const w = fill[0] + rng() * fill[1], h = fill[2] + rng() * fill[3], lean = loose && rng() < 0.08 ? (rng() - 0.5) * 0.5 : 0;
        if (x + w > width / 2 - 0.04) break;
        books.push({ x: x + w / 2, y: base + r * rowH + 0.03 + h / 2, w, h, d: 0.3 + rng() * 0.1, lean, sx: (rng() - 0.5) * 14, sy: 3 + rng() * 7, sz: 4 + rng() * 9, spin: (rng() - 0.5) * 9, delay: delay0 + rng() * 1.1 + r * 0.05, pull: 0, target: 0, kick: 0 });
        x += w + fill[4] + rng() * fill[5] + (lean ? 0.06 : 0);
      }
    }
    const solid = data.stock?.shape === "cylinder" ? new THREE.CylinderGeometry(0.5, 0.5, 1, 18) : data.stock?.shape === "sphere" ? new THREE.SphereGeometry(0.5, 18, 12) : data.stock?.shape === "cone" ? new THREE.ConeGeometry(0.5, 1, 18) : new THREE.BoxGeometry(1, 1, 1);
    const mesh = new THREE.InstancedMesh(solid, new THREE.MeshStandardMaterial({ roughness: 0.7 }), books.length);
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
    books.forEach((_, i) => mesh.setColorAt(i, bookTones[Math.floor(rng() * bookTones.length)].clone().multiplyScalar(0.85 + rng() * 0.3)));
    g.add(mesh);
    const q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    let hot = -1, born = -1;
    return {
      group: g, height: height + base,
      /** Already full of books (no flying in). */
      settle() { born = -1000; },
      update(t: number) {
        if (born === -1) born = t;
        for (let i = 0; i < books.length; i++) {
          const b = books[i];
          b.pull += (b.target - b.pull) * 0.14; b.kick *= 0.94;
          const k = back((t - born - b.delay) / 1.2), f = 1 - k;
          const hop = Math.sin(Math.min(1, 1 - b.kick) * Math.PI) * b.kick;
          p.set(b.x + b.sx * f, b.y + b.sy * f + hop * 1.2, b.sz * f + b.pull * 0.26 + hop * 0.5);
          e.set(b.spin * f - b.pull * 0.2, b.spin * f * 0.6 + b.kick * 6, b.lean + b.spin * f * 0.4);
          q.setFromEuler(e); s.set(b.w, b.h, b.d);
          m4.compose(p, q, s); mesh.setMatrixAt(i, m4);
        }
        mesh.instanceMatrix.needsUpdate = true;
      },
      hover(ray: THREE.Raycaster) {
        const hit = ray.intersectObject(mesh, false)[0];
        hot = hit?.instanceId ?? -1;
        for (let i = 0; i < books.length; i++) { const dx = hot < 0 ? 9 : Math.abs(i - hot); books[i].target = dx === 0 ? 1 : dx === 1 ? 0.45 : dx === 2 ? 0.15 : 0; }
        return hot >= 0;
      },
      click() { if (hot >= 0) books[hot].kick = 1; },
    };
  }

  /** A warm lamp: a glowing shade on a pole. */
  function lamp(parent: THREE.Object3D, x: number, z: number, h: number) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, h, 10), mat(ink.clone().lerp(darkWood, 0.5), 0.5)); pole.position.set(x, h / 2, z); pole.castShadow = true;
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.05, 20), pole.material); foot.position.set(x, 0.03, z);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.5, 24, 1, true), new THREE.MeshStandardMaterial({ color: "#ffe1a8", emissive: "#ffb347", emissiveIntensity: night ? 2.2 : 0.9, side: THREE.DoubleSide, roughness: 0.9 })); shade.position.set(x, h + 0.1, z);
    const glow = new THREE.PointLight("#ffbf70", night ? 26 : dusk ? 12 : 5, 14, 1.8); glow.position.set(x, h - 0.05, z);
    // A room the direction furnished itself keeps the light, not the standing lamp.
    if (data.props?.length) parent.add(glow); else parent.add(pole, foot, shade, glow);
  }
  /** A pile of books lying flat. */
  function pile(parent: THREE.Object3D, x: number, z: number, count: number, y0 = 0) {
    let y = y0;
    // Stacks of books belong to a room of books only.
    if (!loose) return y;
    for (let i = 0; i < count; i++) {
      const h = 0.07 + rng() * 0.07, b = box(0.5 + rng() * 0.16, h, 0.7 + rng() * 0.14, mat(bookTones[Math.floor(rng() * bookTones.length)].clone(), 0.7));
      b.position.set(x + (rng() - 0.5) * 0.06, y + h / 2, z + (rng() - 0.5) * 0.06); b.rotation.y = (rng() - 0.5) * 0.7; y += h; parent.add(b);
    }
    return y;
  }

  // ---- corners ----
  const zones: Zone[] = [];
  const ray = new THREE.Raycaster();
  const corners: THREE.Group[] = [];
  data.stations.forEach((st, i) => {
    const x0 = i * GAP, g = new THREE.Group(); scene.add(g); corners.push(g);
    const kind = worldCorner(i, st.role, st.items.length, st.images.length);
    if (kind === "wall" && data.wall === "pictures") {
      // A wall of the site's own pictures: panels fly in to form it and come forward under the pointer.
      const all = data.stations.flatMap((x) => x.images).filter((im, k, arr) => arr.indexOf(im) === k);
      const cols = 4, rows = 3, pw = 1.56, ph = 1.22, gapX = 0.14, gapY = 0.14, cx = x0 + 3.5, cy = 2.9;
      const panels = Array.from({ length: cols * rows }, (_, k) => {
        const c = k % cols, r = Math.floor(k / cols), img = all.length && (k % 2 === 0 || all.length > 5) ? all[(k >> (all.length > 5 ? 0 : 1)) % all.length] : undefined;
        const panel = box(pw, ph, 0.08, mat(bookTones[k % bookTones.length].clone(), 0.6));
        if (img) { const pic = new THREE.Mesh(new THREE.PlaneGeometry(pw - 0.06, ph - 0.06), new THREE.MeshStandardMaterial({ map: photoTexture(img, (pw - 0.06) / (ph - 0.06)), roughness: 0.55 })); pic.position.z = 0.042; panel.add(pic); }
        const home = new THREE.Vector3(cx + (c - (cols - 1) / 2) * (pw + gapX), cy + ((rows - 1) / 2 - r) * (ph + gapY), -3.1);
        panel.userData.own = true; g.add(panel);
        return { panel, home, from: new THREE.Vector3((rng() - 0.5) * 16, 2 + rng() * 6, 5 + rng() * 9), spin: (rng() - 0.5) * 7, delay: 0.15 + rng() * 0.9, lift: 0, want: 0 };
      });
      lamp(g, x0 + 7.9, -1.6, 3.4);
      let born = -1;
      zones.push({
        pose: { subject: new THREE.Vector3(cx, cy, -3), dist: 10.8, yaw: -0.2, pitch: 0.05, side: 1 },
        update(t) {
          if (born < 0) born = t;
          for (const p of panels) {
            const k = back((t - born - p.delay) / 1.25), f = 1 - k;
            p.lift += (p.want - p.lift) * 0.14;
            p.panel.position.copy(p.home).lerp(p.from, f); p.panel.position.z += p.lift * 0.55;
            p.panel.rotation.set(p.spin * f, p.spin * f * 0.7, p.spin * f * 0.4 + p.lift * 0.03);
            p.panel.scale.setScalar(1 + p.lift * 0.06);
          }
        },
        hover(r) { const hit = r.intersectObjects(panels.map((p) => p.panel), true)[0]; for (const p of panels) p.want = hit && (hit.object === p.panel || hit.object.parent === p.panel) ? 1 : 0; return !!hit; },
      });
    } else if (kind === "wall") {
      // A wall of books; the site's first picture is the book on display.
      const bc = bookcase(g, x0 + 3.4, 6.4, 6, -2.9, 0.15);
      let cover: THREE.Mesh | undefined;
      const img = st.images[0];
      if (img) {
        const w = 1.9, h = 2.4;
        const stand = box(w + 0.16, h + 0.16, 0.12, mat(surface.clone().lerp(paper, 0.5), 0.6));
        cover = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: photoTexture(img, w / h), roughness: 0.55 }));
        cover.position.z = 0.065; stand.add(cover);
        stand.position.set(x0 + 3.4, 2.75, -2.25); stand.userData.home = stand.position.clone(); g.add(stand);
        cover.userData.stand = stand;
      }
      lamp(g, x0 + 7.6, -1.6, 3.4);
      pile(g, x0 + 0.1, -2.2, 7); pile(g, x0 - 0.7, -1.7, 4);
      let born = -1;
      zones.push({
        pose: { subject: new THREE.Vector3(x0 + 3.4, 2.75, -2.6), dist: 10.5, yaw: -0.2, pitch: 0.05, side: 1 },
        update(t) {
          bc.update(t);
          if (born < 0) born = t;
          const stand = cover?.userData.stand as THREE.Mesh | undefined;
          if (stand) { const k = back((t - born - 0.9) / 1.3); stand.position.copy(stand.userData.home as THREE.Vector3); stand.position.z += (1 - k) * 9; stand.rotation.y = (1 - k) * 2.4; } // hangs still once placed (owner, 2026-12-01: the swaying frame looked restless)
        },
        hover: (r) => bc.hover(r), click: () => bc.click(),
      });
    } else if (kind === "table") {
      // A round table; one book per step, each opening as the visitor scrolls past.
      const top = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.1, 0.14, 48), mat(wood, 0.55)); top.position.set(x0, 1.0, 0.4); top.castShadow = true; top.receiveShadow = true;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.6, 0.95, 20), mat(darkWood)); leg.position.set(x0, 0.48, 0.4); leg.castShadow = true;
      g.add(top, leg);
      const items = st.items.slice(0, 4);
      const tone = night ? "#f3ead8" : "#fffaf0", inkCss = "#" + (night ? new THREE.Color("#2a2118") : ink).getHexString();
      const books = items.map((it, k) => {
        const bw = 0.95, bd = 1.3, bh = 0.09;
        const book = new THREE.Group();
        const coverMat = mat(bookTones[k % 2 === 0 ? 0 : 1].clone(), 0.6), pageMat = mat(new THREE.Color(tone), 0.9);
        const half = (sx: number, tex: THREE.Texture) => {
          const h = new THREE.Group();
          const c = box(bw, 0.03, bd, coverMat); c.position.set(sx * bw / 2, -bh + 0.015, 0);
          const pg = box(bw - 0.05, bh - 0.03, bd - 0.07, pageMat); pg.position.set(sx * (bw / 2 - 0.01), -(bh - 0.03) / 2, 0);
          const face = new THREE.Mesh(new THREE.PlaneGeometry(bw - 0.07, bd - 0.09), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 })); face.rotation.x = -Math.PI / 2; face.position.set(sx * (bw / 2 - 0.01), 0.002, 0); face.receiveShadow = true;
          h.add(c, pg, face); return h;
        };
        const leftTex = canvasTexture(512, 700, (c) => { c.fillStyle = tone; c.fillRect(0, 0, 512, 700); c.fillStyle = "#" + accent.getHexString(); c.textAlign = "center"; c.textBaseline = "middle"; c.font = `800 330px ${data.font}`; c.fillText(String(k + 1), 256, 330); c.fillStyle = inkCss; c.font = `600 34px ${data.font}`; c.fillText(st.title.slice(0, 10), 256, 610); });
        const rightTex = canvasTexture(512, 700, (c) => {
          c.fillStyle = tone; c.fillRect(0, 0, 512, 700); c.fillStyle = inkCss; c.textAlign = "left"; c.textBaseline = "top";
          c.font = `800 76px ${data.font}`; const head = wrap(c, it.title, 420, 2); head.forEach((l, j) => c.fillText(l, 46, 110 + j * 92));
          c.fillStyle = "#" + accent.getHexString(); c.fillRect(46, 130 + head.length * 92, 90, 8);
          c.fillStyle = inkCss; c.font = `500 40px ${data.font}`; wrap(c, it.text, 420, 6).forEach((l, j) => c.fillText(l, 46, 180 + head.length * 92 + j * 58));
        });
        const right = half(1, rightTex), left = half(-1, leftTex);
        // The closed cover: its number shows on the outside of the left half.
        const coverTex = canvasTexture(512, 700, (c) => { c.fillStyle = "#" + (coverMat.color as THREE.Color).getHexString(); c.fillRect(0, 0, 512, 700); c.strokeStyle = "rgba(255,255,255,.75)"; c.lineWidth = 6; c.strokeRect(34, 34, 444, 632); c.fillStyle = "#fff"; c.textAlign = "center"; c.textBaseline = "middle"; c.font = `800 250px ${data.font}`; c.fillText(String(k + 1), 256, 300); c.font = `700 56px ${data.font}`; wrap(c, it.title, 400, 2).forEach((l, j) => c.fillText(l, 256, 500 + j * 66)); });
        const outside = new THREE.Mesh(new THREE.PlaneGeometry(bw - 0.02, bd - 0.02), new THREE.MeshStandardMaterial({ map: coverTex, roughness: 0.6 })); outside.rotation.x = Math.PI / 2; outside.rotation.z = Math.PI; outside.position.set(-bw / 2, -bh - 0.002, 0);
        left.add(outside);
        book.add(right, left);
        const a = items.length === 1 ? 0 : (k / (items.length - 1) - 0.5) * Math.min(1.9, 0.75 * items.length);
        book.position.set(x0 + Math.sin(a) * 2.0, 1.07 + bh, 0.4 + 0.9 - Math.cos(a) * 0.9 + 0.35);
        book.rotation.y = -a * 0.55;
        book.traverse((o) => { (o as THREE.Mesh).castShadow = true; });
        g.add(book);
        return { book, left, open: 0, baseY: book.position.y };
      });
      lamp(g, x0 - 4.2, -1.8, 3.6);
      const side = bookcase(g, x0 + 5.6, 3.2, 5, -2.9, 0); side.settle(); side.update(0);
      zones.push({
        pose: { subject: new THREE.Vector3(x0, 1.2, 0.9), dist: 8.6, yaw: 0, pitch: 0.82, side: -0.62 },
        update(t, local, near) {
          books.forEach((b, k) => {
            // All open by the time the section is centred; they close again when it leaves.
            const want = near < 0.75 ? smooth(Math.min(1, Math.max(0, (local - 0.12) / 0.34)) * books.length - k) : 0;
            b.open += (want - b.open) * 0.1;
            b.left.rotation.z = -Math.PI * (1 - b.open);
            b.book.position.y = b.baseY + Math.sin(b.open * Math.PI) * 0.35 + Math.sin(t * 1.1 + k) * 0.012;
          });
        },
      });
    } else if (kind === "pictures") {
      // The site's pictures, framed on the wall under picture lights; they come forward under the pointer.
      const imgs = st.images.slice(0, 6);
      const slots = [[-2.9, 3.3, 2.5, 3.1], [0.1, 3.75, 2.9, 2.2], [3.1, 3.2, 2.3, 2.9], [0.2, 1.55, 2.6, 1.7], [-2.8, 0.95, 1.9, 1.3], [3.0, 1.0, 2.0, 1.4]];
      const frames = imgs.map((img, k) => {
        const [fx, fy, fw, fh] = slots[k];
        const f = new THREE.Group();
        const rim = box(fw + 0.22, fh + 0.22, 0.1, mat(k % 2 ? darkWood : ink.clone().lerp(darkWood, 0.5), 0.5));
        const matte = new THREE.Mesh(new THREE.PlaneGeometry(fw + 0.08, fh + 0.08), mat(new THREE.Color("#fbf7ee"), 1)); matte.position.z = 0.052;
        const pic = new THREE.Mesh(new THREE.PlaneGeometry(fw - 0.12, fh - 0.12), new THREE.MeshStandardMaterial({ map: photoTexture(img, (fw - 0.12) / (fh - 0.12)), roughness: 0.6 })); pic.position.z = 0.056;
        f.add(rim, matte, pic); f.position.set(x0 + fx, fy + 0.5, -3.28); f.userData.own = true; g.add(f);
        const spot = new THREE.SpotLight("#fff1d6", night ? 60 : 16, 9, 0.5, 0.7, 1.6); spot.position.set(x0 + fx, fy + 3.2, -0.6); spot.target = f; g.add(spot);
        return { f, pic, z: -3.28, lift: 0, want: 0, sway: rng() * 6, delay: k * 0.13, shown: 0 };
      });
      const bench = box(4.2, 0.12, 0.9, mat(wood, 0.6)); bench.position.set(x0, 0.55, 0.6);
      for (const sx of [-1.8, 1.8]) { const l = box(0.12, 0.5, 0.8, mat(darkWood)); l.position.set(x0 + sx, 0.25, 0.6); g.add(l); }
      g.add(bench); pile(g, x0 + 1.2, 0.6, 3, 0.61);
      zones.push({
        pose: { subject: new THREE.Vector3(x0, 3.55, -3.2), dist: 11.6, yaw: 0.1, pitch: 0.03, side: 0 },
        update(t, _local, near) {
          for (const fr of frames) {
            fr.shown += ((near < 0.8 ? 1 : 0) - fr.shown) * 0.05;
            fr.lift += (fr.want - fr.lift) * 0.12;
            const k = back(fr.shown * 1.25 - fr.delay);
            fr.f.position.z = fr.z + fr.lift * 0.9 + (1 - k) * 0.01;
            fr.f.scale.setScalar(0.72 + 0.28 * k + fr.lift * 0.07);
            fr.f.rotation.z = Math.sin(t * 0.7 + fr.sway) * 0.012 + (1 - k) * 0.35;
            fr.f.rotation.y = fr.lift * 0.08;
          }
        },
        hover(r) {
          const hit = r.intersectObjects(frames.map((f) => f.pic), false)[0];
          for (const fr of frames) fr.want = hit && hit.object === fr.pic ? 1 : 0;
          return !!hit;
        },
      });
    } else if (kind === "counter") {
      // The counter: a library card and a stamp that comes down when the form is sent.
      const desk = box(4.6, 1.15, 1.5, mat(wood, 0.6)); desk.position.set(x0, 0.575, 0.2);
      const slab = box(4.9, 0.1, 1.8, mat(darkWood, 0.45)); slab.position.set(x0, 1.2, 0.2);
      g.add(desk, slab);
      const cardTex = (stamped: boolean) => canvasTexture(640, 420, (c) => {
        c.fillStyle = "#fffaf0"; c.fillRect(0, 0, 640, 420); c.fillStyle = "#" + accent.getHexString(); c.fillRect(0, 0, 640, 74);
        c.fillStyle = "#fff"; c.font = `800 40px ${data.font}`; c.textBaseline = "middle"; c.fillText(st.title.slice(0, 12) || "借書卡", 30, 38);
        c.strokeStyle = "rgba(0,0,0,.22)"; c.lineWidth = 2; for (let y = 140; y < 400; y += 62) { c.beginPath(); c.moveTo(30, y); c.lineTo(610, y); c.stroke(); }
        if (stamped) { c.save(); c.translate(470, 270); c.rotate(-0.22); c.strokeStyle = c.fillStyle = "#" + accent.getHexString(); c.lineWidth = 10; c.beginPath(); c.arc(0, 0, 96, 0, Math.PI * 2); c.stroke(); c.font = `900 60px ${data.font}`; c.textAlign = "center"; c.fillText("OK", 0, 4); c.restore(); }
      });
      const card = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.0), new THREE.MeshStandardMaterial({ map: cardTex(false), roughness: 0.9 }));
      card.rotation.x = -Math.PI / 2; card.rotation.z = -0.12; card.position.set(x0 - 0.3, 1.262, 0.45); card.receiveShadow = true; g.add(card);
      const stampG = new THREE.Group();
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.5, 18), mat(darkWood, 0.4)); handle.position.y = 0.37;
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 14), mat(darkWood, 0.4)); knob.position.y = 0.68;
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.12, 24), mat(accent.clone(), 0.5)); pad.position.y = 0.06;
      stampG.position.set(x0 + 0.75, 1.75, 0.5);
      stampG.add(handle, knob, pad); stampG.traverse((o) => { (o as THREE.Mesh).castShadow = true; }); g.add(stampG);
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.26, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#d9a441", metalness: 0.85, roughness: 0.25 })); bell.position.set(x0 + 1.6, 1.25, 0.3); bell.castShadow = true; g.add(bell);
      pile(g, x0 - 1.8, 0.1, 4, 1.25);
      const shelf = bookcase(g, x0, 7.2, 4, -2.9, 0); shelf.settle(); shelf.update(0);
      lamp(g, x0 + 3.6, -0.4, 3.2);
      let hit = -9, done = false;
      zones.push({
        pose: { subject: new THREE.Vector3(x0 - 0.1, 1.7, 0.2), dist: 8.2, yaw: 0.3, pitch: 0.42, side: -0.8 },
        update(t) {
          const k = t - hit;
          const down = k < 0.22 ? smooth(k / 0.22) : k < 0.5 ? 1 : 1 - smooth((k - 0.5) / 0.5);
          if (k > 0.22 && !done && hit > 0) { done = true; (card.material as THREE.MeshStandardMaterial).map?.dispose(); (card.material as THREE.MeshStandardMaterial).map = cardTex(true); }
          const rest = new THREE.Vector3(x0 + 0.75, 1.25 + 0.5 + Math.sin(t * 1.6) * 0.06, 0.5), on = new THREE.Vector3(x0 + 0.05, 1.27, 0.62);
          stampG.position.lerpVectors(rest, on, k < 1.2 ? down : 0);
          stampG.rotation.z = (k < 1.2 ? 1 - down : 1) * -0.25;
        },
        stamp() { hit = performance.now() / 1000; done = false; },
      });
    } else if (kind === "over") {
      zones.push({ pose: { subject: new THREE.Vector3(span / 2, 1.6, 0), dist: Math.max(24, span * 0.5 + 10), yaw: 0.0, pitch: 0.36, side: 0, up: 0.42 }, update() {} });
    } else {
      // A reading nook: a small bookcase, a lamp, a stool and piles of books.
      const bc = bookcase(g, x0 + 2.9, 4.4, 5, -2.9, 0);
      lamp(g, x0 + 0.1, -1.2, 3.3);
      const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.62, 0.55, 28), mat(accent.clone().lerp(wall, 0.2), 0.95)); seat.position.set(x0 + 2.3, 0.28, 0.4); seat.castShadow = true; seat.receiveShadow = true; g.add(seat);
      const open = box(0.9, 0.05, 0.62, mat(new THREE.Color("#fffaf0"), 0.9)); open.position.set(x0 + 2.3, 0.59, 0.4); open.rotation.y = 0.5; g.add(open);
      pile(g, x0 + 4.0, 0.6, 9); pile(g, x0 + 4.9, 0.1, 5); pile(g, x0 + 0.9, 0.5, 3);
      zones.push({ pose: { subject: new THREE.Vector3(x0 + 2.7, 1.85, -0.6), dist: 8.6, yaw: -0.3, pitch: 0.16, side: 1 }, update(t) { bc.update(t); }, hover: (r) => bc.hover(r), click: () => bc.click() });
    }
  });

  // A room the direction furnishes itself starts empty: walls, floor, light and the site's own
  // pictures stay; the shelves, tables, booklets, benches and counters this file would add do not
  // (2026-12-04, owner: "why are there books in a coffee shop?").
  if (data.props?.length) {
    for (const g of corners) for (const o of [...g.children]) {
      if (o.userData.own || (o as THREE.Light).isLight) continue;
      g.remove(o);
      o.traverse((m) => { const q = m as THREE.Mesh; q.geometry?.dispose(); for (const x of Array.isArray(q.material) ? q.material : q.material ? [q.material] : []) x.dispose(); });
    }
    for (const z of zones) { z.hover = undefined; z.click = undefined; }
  }

  // ---- the direction's own objects ----
  for (const p of data.props ?? []) {
    const tone = p.tone === "glow" ? new THREE.Color("#ffd9a0") : p.tone === "wood" ? wood.clone() : p.tone === "paper" ? paper.clone().lerp(surface, 0.3) : p.tone === "ink" ? ink.clone() : p.tone === "accent2" ? accent2.clone() : accent.clone();
    const geo = p.shape === "cylinder" ? new THREE.CylinderGeometry(p.w / 2, p.w / 2, p.h, 28) : p.shape === "sphere" ? new THREE.SphereGeometry(p.w / 2, 28, 18) : p.shape === "cone" ? new THREE.ConeGeometry(p.w / 2, p.h, 28) : p.shape === "torus" ? new THREE.TorusGeometry(p.w / 2, Math.min(p.d, p.w / 2) / 2, 16, 48) : new THREE.BoxGeometry(p.w, p.h, p.d);
    const o = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: tone, roughness: 0.6, ...(p.tone === "glow" ? { emissive: new THREE.Color("#ffb347"), emissiveIntensity: night ? 2 : dusk ? 1.2 : 0.5 } : {}) }));
    const tall = p.shape === "sphere" || p.shape === "torus" ? p.w : p.h;
    // Placed around what that corner's camera looks at, so the direction's objects are in the picture:
    // its 0..7 across becomes the width the camera sees, and nothing stands nearer than the camera can frame.
    const at = zones[Math.min(p.corner, zones.length - 1)]?.pose.subject, x = Math.min(7, Math.max(0, p.x));
    o.position.set(at ? at.x + (x - 3.5) * 0.85 : Math.min(p.corner, n - 1) * GAP + x, Math.min(6, Math.max(0, p.y)) + tall / 2, Math.min(0.7, Math.max(-2.8, p.z * 0.5))); o.rotation.y = (p.turn * Math.PI) / 180;
    // Discipline: in a corner that hangs the site's pictures on the wall, nothing the direction built stands in front of them.
    if ((data.stations[Math.min(p.corner, n - 1)]?.images.length ?? 0) >= 2 && p.tone !== "glow" && o.position.y + tall / 2 > 1.2) { const k = Math.min(1, 1.2 / tall); o.scale.setScalar(k); o.position.y = (tall * k) / 2; }
    o.castShadow = p.tone !== "glow"; o.receiveShadow = true; scene.add(o);
  }

  // ---- dust in the light ----
  const dustN = 420, dpos = new Float32Array(dustN * 3);
  for (let i = 0; i < dustN; i++) dpos.set([-10 + rng() * (span + 20), 0.3 + rng() * 6, -3 + rng() * 9], i * 3);
  const dgeo = new THREE.BufferGeometry(); dgeo.setAttribute("position", new THREE.BufferAttribute(dpos, 3));
  const dot = canvasTexture(64, 64, (c) => { const r = c.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = r; c.fillRect(0, 0, 64, 64); });
  const dust = new THREE.Points(dgeo, new THREE.PointsMaterial({ size: 0.07, map: dot, color: night ? "#ffd9a0" : "#ffffff", transparent: true, opacity: night ? 0.8 : 0.55, depthWrite: false, blending: night ? THREE.AdditiveBlending : THREE.NormalBlending }));
  scene.add(dust);

  // ---- camera ----
  const pos = new THREE.Vector3(), look = new THREE.Vector3(), a = { pos: new THREE.Vector3(), look: new THREE.Vector3() }, b = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  const place = (z: Zone, out: { pos: THREE.Vector3; look: THREE.Vector3 }) => {
    const p = z.pose, tall = camera.aspect < 0.95;
    // A room with the direction's own objects is seen from nearer and lower, so what it built fills the picture.
    const own = data.props?.length ? 1 : 0;
    const dist = p.dist * (1 - own * 0.2) * (tall ? Math.min(2.1, 1.05 / camera.aspect) : camera.aspect < 1.4 ? 1.4 / camera.aspect : 1);
    out.pos.set(p.subject.x + Math.sin(p.yaw) * Math.cos(p.pitch) * dist, p.subject.y + Math.sin(p.pitch) * dist, p.subject.z + Math.cos(p.yaw) * Math.cos(p.pitch) * dist);
    const halfH = dist * Math.tan((camera.fov * Math.PI) / 360), halfW = halfH * camera.aspect;
    // The subject sits to one side on wide screens (the words take the other) and in the upper half on tall ones.
    out.look.copy(p.subject);
    if (tall) out.look.y -= halfH * 0.42; else {
      out.look.y -= halfH * ((p.up ?? 0) + own * 0.34); out.look.x += Math.cos(p.yaw) * -p.side * halfW * 0.46; out.look.z += Math.sin(p.yaw) * p.side * halfW * 0.46; }
  };
  let px = 0, py = 0, tx = 0, ty = 0, moved = false, at = 0, first = true;
  const root = host.parentElement ?? host;
  const onMove = (e: PointerEvent) => { const r = host.getBoundingClientRect(); tx = ((e.clientX - r.left) / r.width) * 2 - 1; ty = ((e.clientY - r.top) / r.height) * 2 - 1; moved = true; };
  const interactive = (t: EventTarget | null) => !!(t as Element | null)?.closest?.("a,button,input,textarea,select,label,summary,[contenteditable]");
  let hot: Zone | undefined;
  const onClick = (e: MouseEvent) => { if (!interactive(e.target)) hot?.click?.(); };
  root.addEventListener("pointermove", onMove); root.addEventListener("click", onClick);

  let frame = 0, visible = true, last = 0;
  const size = () => { const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  const ro = new ResizeObserver(size); ro.observe(host); size();
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; tick(); }); io.observe(host);
  const draw = (t: number) => {
    const want = Math.min(zones.length - 1, Math.max(0, data.where()));
    at = first ? want : at + (want - at) * Math.min(1, (t - last) * 5.5);
    first = false; last = t;
    const i = Math.min(zones.length - 1, Math.floor(at)), j = Math.min(zones.length - 1, i + 1), f = smooth(at - i);
    place(zones[i], a); place(zones[j], b);
    pos.lerpVectors(a.pos, b.pos, f); look.lerpVectors(a.look, b.look, f);
    // Between corners the camera rises a little, so the move reads as a crane shot, not a slide.
    pos.y += Math.sin(f * Math.PI) * 1.1; pos.z += Math.sin(f * Math.PI) * 1.6;
    px += (tx - px) * 0.05; py += (ty - py) * 0.05;
    pos.x += px * 0.55; pos.y -= py * 0.3;
    camera.position.copy(pos); camera.lookAt(look);
    // The air clears as the camera pulls back, so the whole shop shows from afar.
    const far = pos.distanceTo(look); (scene.fog as THREE.Fog).near = far * 0.9 + 6; (scene.fog as THREE.Fog).far = far * 2.4 + 40;
    sun.position.set(look.x - 7, 13, 9); sun.target.position.set(look.x, 0, -1); sun.target.updateMatrixWorld();
    zones.forEach((z, k) => { const near = Math.abs(at - k); if (near < 1.6) z.update(t, Math.min(1, Math.max(0, at - k + 0.5)), near); });
    if (moved) {
      moved = false;
      ray.setFromCamera(new THREE.Vector2(tx, -ty), camera);
      const z = zones[Math.round(at)];
      const hit = z?.hover?.(ray) ?? false;
      hot = hit ? z : undefined;
      root.style.cursor = hit ? "pointer" : "";
    }
    const dp = dgeo.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < dustN; k++) { let y = dp.getY(k) + 0.0016 + (k % 7) * 0.0003; if (y > 6.5) y = 0.3; dp.setY(k, y); }
    dp.needsUpdate = true;
    renderer.render(scene, camera);
  };
  const tick = () => { cancelAnimationFrame(frame); if (!visible || document.hidden) return; frame = requestAnimationFrame((ms) => { draw(ms / 1000); tick(); }); };
  document.addEventListener("visibilitychange", tick);
  tick();

  return {
    stamp: () => zones.forEach((z) => z.stamp?.()),
    shots(width, height) {
      renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix();
      const out = zones.map((z) => {
        place(z, a); camera.position.copy(a.pos); camera.lookAt(a.look);
        const far = a.pos.distanceTo(a.look); (scene.fog as THREE.Fog).near = far * 0.9 + 6; (scene.fog as THREE.Fog).far = far * 2.4 + 40;
        sun.position.set(a.look.x - 7, 13, 9); sun.target.position.set(a.look.x, 0, -1); sun.target.updateMatrixWorld();
        // Everything in view settles first (pictures that fly in, lights that come up), as it has by the time a visitor rests here.
        const now = performance.now() / 1000, k = zones.indexOf(z);
        for (let step = 0; step <= 60; step++) zones.forEach((o, j) => { const near = Math.abs(k - j); if (near < 1.6) o.update(now + step * 0.1, Math.min(1, Math.max(0, k - j + 0.5)), near); });
        renderer.render(scene, camera);
        return { image: renderer.domElement.toDataURL("image/jpeg", 0.72), side: z.pose.side };
      });
      size(); first = true;
      return out;
    },
    dispose() {
      cancelAnimationFrame(frame); ro.disconnect(); io.disconnect(); document.removeEventListener("visibilitychange", tick);
      root.removeEventListener("pointermove", onMove); root.removeEventListener("click", onClick); root.style.cursor = "";
      scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); const ms = Array.isArray(m.material) ? m.material : m.material ? [m.material] : []; for (const x of ms) { for (const v of Object.values(x)) if (v instanceof THREE.Texture) v.dispose(); x.dispose(); } });
      renderer.dispose(); renderer.domElement.remove();
    },
  };
}
