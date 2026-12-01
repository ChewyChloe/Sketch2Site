import * as THREE from "three";

// 3D signature scenes a design direction may give a site (directionMotion.ts, 2026-12-01). The AI
// only names a scene, its strength and its section; this code draws it with three.js. Each scene
// uses the site's own colours and pictures, pauses off screen, and returns a function that frees
// everything. The caller (Stage3D.tsx) shows the plain section when WebGL or motion is not allowed.

export { stageScenes, type StageSceneId } from "./stageScenes";

type Loop = { renderer: THREE.WebGLRenderer; stop: () => void };
function makeRenderer(host: HTMLElement, className: string): THREE.WebGLRenderer {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.domElement.className = className;
  r.domElement.setAttribute("aria-hidden", "true");
  host.appendChild(r.domElement);
  return r;
}
/** Runs draw() each frame while the host is on screen and the tab is visible; keeps the size in step. */
function run(host: HTMLElement, renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, draw: (t: number) => void): Loop {
  let frame = 0, visible = true;
  const size = () => {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(size); ro.observe(host); size();
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; tick(); });
  io.observe(host);
  const tick = () => {
    cancelAnimationFrame(frame);
    if (!visible || document.hidden) return;
    frame = requestAnimationFrame((t) => { draw(t / 1000); tick(); });
  };
  document.addEventListener("visibilitychange", tick);
  tick();
  return { renderer, stop: () => { cancelAnimationFrame(frame); ro.disconnect(); io.disconnect(); document.removeEventListener("visibilitychange", tick); } };
}
/** Pointer position over the host, -1..1, eased. */
function pointer(host: HTMLElement) {
  const p = { x: 0, y: 0, tx: 0, ty: 0 };
  const move = (e: PointerEvent) => { const r = host.getBoundingClientRect(); p.tx = ((e.clientX - r.left) / r.width) * 2 - 1; p.ty = ((e.clientY - r.top) / r.height) * 2 - 1; };
  const leave = () => { p.tx = 0; p.ty = 0; };
  host.addEventListener("pointermove", move); host.addEventListener("pointerleave", leave);
  return { p, ease: () => { p.x += (p.tx - p.x) * 0.06; p.y += (p.ty - p.y) * 0.06; }, off: () => { host.removeEventListener("pointermove", move); host.removeEventListener("pointerleave", leave); } };
}
const free = (scene: THREE.Scene) => scene.traverse((o) => {
  const m = o as THREE.Mesh;
  m.geometry?.dispose();
  const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
  for (const mat of mats) { for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose(); mat.dispose(); }
});
function textureOf(img: HTMLImageElement) {
  const t = new THREE.Texture(img);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** Warm specks of light drifting slowly, with a little depth when the pointer moves. */
export function createLightDust(host: HTMLElement, colours: string[], strength: number, darkPaper = false): () => void {
  const renderer = makeRenderer(host, "stage-canvas stage-back");
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  camera.position.z = 12;
  // On a light page coloured specks read as dirt (owner feedback 2026-12-01): there it is
  // sunlight instead, a few soft white glints and large pale glows, never dark dots.
  const count = Math.round(darkPaper ? 500 + 1300 * strength : 140 + 220 * strength);
  const pos = new Float32Array(count * 3), col = new Float32Array(count * 3), speed = new Float32Array(count);
  const palette = (darkPaper ? (colours.length ? colours : ["#f2d49b", "#ffffff"]) : ["#ffffff", "#fffdf6"]).map((c) => new THREE.Color(c));
  for (let i = 0; i < count; i++) {
    pos.set([(Math.random() - 0.5) * 26, (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 10], i * 3);
    const c = palette[i % palette.length];
    col.set([c.r, c.g, c.b], i * 3);
    speed[i] = 0.4 + Math.random() * 1.1;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const dot = document.createElement("canvas"); dot.width = dot.height = 64;
  const g = dot.getContext("2d")!; const rad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  rad.addColorStop(0, "rgba(255,255,255,1)"); rad.addColorStop(0.4, "rgba(255,255,255,.45)"); rad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = rad; g.fillRect(0, 0, 64, 64);
  // Glowing specks on a dark page; soft white light on a light one.
  const mat = new THREE.PointsMaterial({ size: (darkPaper ? 0.32 : 0.5) + 0.35 * strength, map: new THREE.CanvasTexture(dot), vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: darkPaper ? THREE.AdditiveBlending : THREE.NormalBlending });
  const points = new THREE.Points(geo, mat);
  scene.add(points);
  // A few large out-of-focus circles in front, like light through a window.
  const bokehN = Math.round(14 + 20 * strength), bpos = new Float32Array(bokehN * 3), bcol = new Float32Array(bokehN * 3);
  for (let i = 0; i < bokehN; i++) { bpos.set([(Math.random() - 0.5) * 22, (Math.random() - 0.5) * 12, 2 + Math.random() * 4], i * 3); const c = palette[(i + 1) % palette.length]; bcol.set([c.r, c.g, c.b], i * 3); }
  const bgeo = new THREE.BufferGeometry();
  bgeo.setAttribute("position", new THREE.BufferAttribute(bpos, 3)); bgeo.setAttribute("color", new THREE.BufferAttribute(bcol, 3));
  const bmat = new THREE.PointsMaterial({ size: 2.2 + 1.6 * strength, map: mat.map, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: mat.blending });
  const bokeh = new THREE.Points(bgeo, bmat);
  scene.add(bokeh);
  let born = -1;
  const ptr = pointer(host);
  const loop = run(host, renderer, camera, (t) => {
    ptr.ease();
    if (born < 0) born = t;
    // Fades in over the first 1.2 s; the specks rise and sway, the big circles breathe.
    const k = Math.min(1, (t - born) / 1.2);
    mat.opacity = k * (darkPaper ? 0.95 : 0.9);
    bmat.opacity = k * (darkPaper ? 0.28 : 0.55) * (0.8 + 0.2 * Math.sin(t * 0.7));
    const a = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < count; i++) {
      let y = a.getY(i) + speed[i] * 0.01;
      if (y > 8) y = -8;
      a.setY(i, y);
      a.setX(i, a.getX(i) + Math.sin(t * 0.6 + i) * 0.006);
    }
    a.needsUpdate = true;
    points.rotation.y = ptr.p.x * 0.3;
    points.rotation.x = ptr.p.y * 0.18;
    bokeh.position.x = -ptr.p.x * 1.6 + Math.sin(t * 0.2) * 0.8;
    bokeh.position.y = ptr.p.y * 1.0;
    renderer.render(scene, camera);
  });
  return () => { loop.stop(); ptr.off(); free(scene); renderer.dispose(); renderer.domElement.remove(); };
}

/** The section's photos as cards hanging at different depths; they turn toward the pointer and drift as the page scrolls. */
export function createFloatingGallery(host: HTMLElement, images: HTMLImageElement[], strength: number): () => void {
  const renderer = makeRenderer(host, "stage-canvas stage-front");
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  camera.position.z = 10;
  scene.add(new THREE.AmbientLight(0xffffff, 1.6));
  const group = new THREE.Group(); scene.add(group);
  const pics = images.slice(0, 6);
  // Cards laid out across the visible width at z = 0, alternating high and low and near and far.
  const cards = pics.map((img, i) => {
    const ratio = img.naturalWidth / Math.max(1, img.naturalHeight);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(ratio, 1), new THREE.MeshBasicMaterial({ map: textureOf(img), side: THREE.DoubleSide, transparent: true }));
    mesh.rotation.y = (i % 2 ? -0.22 : 0.22) * (0.5 + strength);
    group.add(mesh);
    return { mesh, ratio, base: new THREE.Vector3(), phase: i * 1.3 };
  });
  const layout = () => {
    const vh = 2 * Math.tan((camera.fov * Math.PI) / 360) * camera.position.z, vw = vh * camera.aspect;
    const n = cards.length;
    // A gap between cards (step 1.12 widths), the row fitted to 86% of the width.
    const step = 1.12;
    const h = Math.min(vh * 0.6, (vw * 0.86) / cards.reduce((a, c) => a + c.ratio * step, 0));
    let x = -cards.reduce((a, c) => a + c.ratio * h * step, 0) / 2;
    cards.forEach((c, i) => {
      const w = c.ratio * h;
      c.mesh.scale.set(h, h, 1);
      c.base.set(x + (w * step) / 2, (i % 2 ? 0.1 : -0.08) * vh, -0.6 * (i % 3) * (n > 3 ? 1 : 0.5));
      x += w * step;
    });
  };
  const ptr = pointer(host);
  let laidFor = 0, born = -1;
  const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
  const loop = run(host, renderer, camera, (t) => {
    ptr.ease();
    if (laidFor !== camera.aspect) { layout(); laidFor = camera.aspect; }
    if (born < 0) born = t;
    const r = host.getBoundingClientRect();
    const scroll = (r.top + r.height / 2 - window.innerHeight / 2) / window.innerHeight; // -1..1 around the centre
    cards.forEach((c, i) => {
      // Each card flies in from deep behind the page, one after another.
      const k = ease((t - born - i * 0.18) / 1.3);
      c.mesh.position.x = c.base.x * (0.4 + 0.6 * k);
      c.mesh.position.y = c.base.y + Math.sin(t * 0.6 + c.phase) * 0.18 * (0.5 + strength) - scroll * 1.2 * strength + (1 - k) * -2;
      c.mesh.position.z = c.base.z + Math.cos(t * 0.4 + c.phase) * 0.3 - (1 - k) * 14;
      (c.mesh.material as THREE.MeshBasicMaterial).opacity = k;
    });
    // The whole row turns a little; each card leans toward the pointer on its own.
    group.rotation.y = ptr.p.x * 0.14;
    group.rotation.x = ptr.p.y * 0.07;
    cards.forEach((c, i) => { c.mesh.rotation.y = (i % 2 ? -0.16 : 0.16) * (0.5 + strength) + ptr.p.x * 0.25 * strength; c.mesh.rotation.x = -ptr.p.y * 0.12 * strength; });
    renderer.render(scene, camera);
  });
  return () => { loop.stop(); ptr.off(); free(scene); renderer.dispose(); renderer.domElement.remove(); };
}

/** One photo on a sheet that ripples like paper where the pointer passes. */
export function createPhotoWave(host: HTMLElement, img: HTMLImageElement, strength: number): () => void {
  const renderer = makeRenderer(host, "stage-canvas stage-over");
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  const ratio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const uniforms = { map: { value: textureOf(img) }, time: { value: 0 }, mouse: { value: new THREE.Vector2(0, 0) }, amount: { value: 0.1 + 0.22 * strength }, land: { value: 0 } };
  // The sheet's height field and its slope: the slope lights and darkens the folds, so the waves
  // read as paper rather than a flat picture.
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `uniform float time; uniform vec2 mouse; uniform float amount; uniform float land; varying vec2 vUv; varying float vShade;
      float h(vec2 uv){ float d = distance(uv*2.0-1.0, mouse);
        float idle = sin(uv.x*5.0 + time*1.1) * 0.35 + sin(uv.y*4.0 - time*0.9) * 0.25;
        float burst = (1.0 - land) * sin(uv.x*9.0 - time*6.0) * 1.6;
        return (sin(d*11.0 - time*3.0) * exp(-d*1.8) + idle + burst) * amount; }
      void main(){ vUv = uv; vec3 p = position; float z = h(uv); p.z += z;
        float sx = h(uv + vec2(0.01, 0.0)) - z, sy = h(uv + vec2(0.0, 0.01)) - z;
        vShade = clamp((sx * -1.2 + sy * 0.8) * 9.0, -0.45, 0.45);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform sampler2D map; varying vec2 vUv; varying float vShade; void main(){ vec4 c = texture2D(map, vUv); gl_FragColor = vec4(c.rgb * (1.0 + vShade), c.a); }`,
  });
  mat.toneMapped = false;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(ratio * 2, 2, 96, 64), mat);
  scene.add(plane);
  // Cover the frame like the photo did (crop, never letterbox): the plane is 2 high and 2 × ratio wide.
  const fit = () => { const a = host.clientWidth / Math.max(1, host.clientHeight); camera.position.z = (a > ratio ? ratio / a : 1) / Math.tan((camera.fov * Math.PI) / 360); };
  const ptr = pointer(host);
  let born = -1;
  const loop = run(host, renderer, camera, (t) => {
    ptr.ease(); fit();
    if (born < 0) born = t;
    // The sheet lands: tipped back and rippling hard, it settles flat over 1.6 s.
    const k = Math.min(1, (t - born) / 1.6), e = 1 - Math.pow(1 - k, 3);
    uniforms.land.value = e;
    uniforms.time.value = t;
    uniforms.mouse.value.set(ptr.p.x, -ptr.p.y);
    plane.rotation.y = ptr.p.x * 0.16;
    plane.rotation.x = ptr.p.y * 0.1 - (1 - e) * 0.9;
    plane.position.z = -(1 - e) * 1.5;
    renderer.render(scene, camera);
  });
  return () => { loop.stop(); ptr.off(); free(scene); renderer.dispose(); renderer.domElement.remove(); };
}
