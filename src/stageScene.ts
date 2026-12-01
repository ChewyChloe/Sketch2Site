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
export function createLightDust(host: HTMLElement, colours: string[], strength: number): () => void {
  const renderer = makeRenderer(host, "stage-canvas stage-back");
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  camera.position.z = 12;
  const count = Math.round(180 + 520 * strength);
  const pos = new Float32Array(count * 3), col = new Float32Array(count * 3), speed = new Float32Array(count);
  const palette = (colours.length ? colours : ["#f2d49b", "#ffffff"]).map((c) => new THREE.Color(c));
  for (let i = 0; i < count; i++) {
    pos.set([(Math.random() - 0.5) * 26, (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 10], i * 3);
    const c = palette[i % palette.length];
    col.set([c.r, c.g, c.b], i * 3);
    speed[i] = 0.15 + Math.random() * 0.5;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const dot = document.createElement("canvas"); dot.width = dot.height = 64;
  const g = dot.getContext("2d")!; const rad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  rad.addColorStop(0, "rgba(255,255,255,1)"); rad.addColorStop(0.4, "rgba(255,255,255,.45)"); rad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = rad; g.fillRect(0, 0, 64, 64);
  const mat = new THREE.PointsMaterial({ size: 0.22 + 0.2 * strength, map: new THREE.CanvasTexture(dot), vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
  const points = new THREE.Points(geo, mat);
  scene.add(points);
  const ptr = pointer(host);
  const loop = run(host, renderer, camera, (t) => {
    ptr.ease();
    const a = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < count; i++) {
      let y = a.getY(i) + speed[i] * 0.004;
      if (y > 8) y = -8;
      a.setY(i, y);
      a.setX(i, a.getX(i) + Math.sin(t * 0.3 + i) * 0.0015);
    }
    a.needsUpdate = true;
    points.rotation.y = ptr.p.x * 0.12;
    points.rotation.x = ptr.p.y * 0.08;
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
  const cards = pics.map((img, i) => {
    const ratio = img.naturalWidth / Math.max(1, img.naturalHeight);
    const h = 2.4, w = h * ratio;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: textureOf(img), side: THREE.DoubleSide, transparent: true }));
    const n = pics.length, spread = Math.min(9, 3.2 * n);
    mesh.position.set(-spread / 2 + (spread / Math.max(1, n - 1)) * i || 0, (i % 2 ? 0.6 : -0.5), -1.5 * (i % 3));
    mesh.rotation.y = (i % 2 ? -0.18 : 0.18) * (0.5 + strength);
    group.add(mesh);
    return { mesh, base: mesh.position.clone(), phase: i * 1.3 };
  });
  const ptr = pointer(host);
  const loop = run(host, renderer, camera, (t) => {
    ptr.ease();
    const r = host.getBoundingClientRect();
    const scroll = (r.top + r.height / 2 - window.innerHeight / 2) / window.innerHeight; // -1..1 around the centre
    for (const c of cards) {
      c.mesh.position.y = c.base.y + Math.sin(t * 0.6 + c.phase) * 0.12 * (0.5 + strength) - scroll * 0.8 * strength;
      c.mesh.position.z = c.base.z + Math.cos(t * 0.4 + c.phase) * 0.2;
    }
    group.rotation.y = ptr.p.x * 0.35 * (0.4 + strength);
    group.rotation.x = ptr.p.y * 0.18 * (0.4 + strength);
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
  const uniforms = { map: { value: textureOf(img) }, time: { value: 0 }, mouse: { value: new THREE.Vector2(0, 0) }, amount: { value: 0.05 + 0.12 * strength } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `uniform float time; uniform vec2 mouse; uniform float amount; varying vec2 vUv;
      void main(){ vUv = uv; vec3 p = position; float d = distance(uv*2.0-1.0, mouse);
      p.z += sin(d*10.0 - time*2.4) * amount * exp(-d*2.2) + sin(uv.x*6.0 + time*0.8) * amount * 0.25;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform sampler2D map; varying vec2 vUv; void main(){ gl_FragColor = texture2D(map, vUv); }`,
  });
  mat.toneMapped = false;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(ratio * 2, 2, 96, 64), mat);
  scene.add(plane);
  const fit = () => { const a = host.clientWidth / Math.max(1, host.clientHeight); camera.position.z = (a > ratio ? 1 : ratio / a) / Math.tan((camera.fov * Math.PI) / 360); };
  const ptr = pointer(host);
  const loop = run(host, renderer, camera, (t) => {
    ptr.ease(); fit();
    uniforms.time.value = t;
    uniforms.mouse.value.set(ptr.p.x, -ptr.p.y);
    plane.rotation.y = ptr.p.x * 0.08; plane.rotation.x = ptr.p.y * 0.05;
    renderer.render(scene, camera);
  });
  return () => { loop.stop(); ptr.off(); free(scene); renderer.dispose(); renderer.domElement.remove(); };
}
