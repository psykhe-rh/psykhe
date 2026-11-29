"use client";
// Two scanned marbles on one fixed, transparent canvas:
//   slide 01 — Canova's embracing pair, standing tall on the right, cut by the bottom edge
//   slide 02 — Michelangelo's David as a bust on a white socle, framed by thin arcs
// Scrolling between them is the transition: the pair turns away and drifts out as the bust rises into place.
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { scene as bus } from "@/lib/bus";

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); };
const span = (p: number, a: number, b: number) => ease((p - a) / (b - a));

/** Carrara marble: warm stone, soft sheen, faint grey veins in object space. */
function marble() {
  const mat = new THREE.MeshPhysicalMaterial({
    color: "#DCD5C7", roughness: 0.4, metalness: 0.02, sheen: 0.25, sheenColor: new THREE.Color("#FFF8EB"), sheenRoughness: 0.6,
    clearcoat: 0.08, clearcoatRoughness: 0.6, transparent: true,
  });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vObj;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvObj = position;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
varying vec3 vObj;
float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x), mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x), mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y), f.z); }
float fbm(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * n3(p); p *= 2.03; a *= 0.5; } return s; }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
  vec3 q = vObj * 0.9;
  float w = fbm(q * 3.0);
  float vein = 1.0 - smoothstep(0.0, 0.03, abs(sin(q.x * 2.2 + q.y * 1.5 + w * 6.5)));
  diffuseColor.rgb *= 0.97 + 0.045 * w;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.64, 0.63, 0.6), vein * 0.16);`);
  };
  return mat;
}

/** Normalise a loaded scan: centred on x/z, base at y = 0, given height. */
function fit(obj: THREE.Object3D, height: number) {
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  obj.scale.multiplyScalar(height / size.y);
  const b2 = new THREE.Box3().setFromObject(obj);
  const c = b2.getCenter(new THREE.Vector3());
  obj.position.x -= c.x; obj.position.z -= c.z; obj.position.y -= b2.min.y;
}

function arc(r: number, from: number, to: number, opacity: number) {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 120; i++) { const a = from + (to - from) * (i / 120); pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0)); }
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: "#E8E2D4", transparent: true, opacity, depthWrite: false }));
  l.userData.base = opacity;
  return l;
}

export default function SculptureCanvas({ className }: { className?: string }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.transition = "opacity 1.2s cubic-bezier(0.22, 1, 0.36, 1)";
    renderer.domElement.style.opacity = "0";
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.18;

    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);
    camera.position.set(0, 0, 9);

    // museum light: warm key raking from the upper left (like the reference photo), emerald rim behind, low fill
    const key = new THREE.DirectionalLight("#F5E6C8", 3.2);
    key.position.set(-8, 5, 1.5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0003;
    key.shadow.normalBias = 0.02;
    Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 40 });
    scene.add(key, key.target);
    const rim = new THREE.DirectionalLight("#2F6F65", 2.4);
    rim.position.set(5, 3, -5);
    scene.add(rim);
    const back = new THREE.DirectionalLight("#CFE3DA", 0.6);
    back.position.set(4, 1, -4);
    scene.add(back);
    scene.add(new THREE.HemisphereLight("#46655E", "#1D3532", 0.32));

    const pairStone = marble();
    const bustStone = marble();

    // slide 01
    const pairRig = new THREE.Group();
    const pairTurn = new THREE.Group();
    pairRig.add(pairTurn);
    scene.add(pairRig);
    // slide 02
    const bustRig = new THREE.Group();
    const bustTurn = new THREE.Group();
    bustRig.add(bustTurn);
    scene.add(bustRig);
    const socle = new THREE.Mesh(
      new THREE.LatheGeometry([[0, 0], [0.46, 0], [0.46, 0.05], [0.42, 0.08], [0.3, 0.12], [0.26, 0.2], [0.3, 0.27], [0.38, 0.3], [0.38, 0.34], [0, 0.34]].map(([x, y]) => new THREE.Vector2(x, y)), 96),
      bustStone,
    );
    socle.castShadow = socle.receiveShadow = true;
    bustTurn.add(socle);
    // thin arcs behind the bust, as in the reference
    const arcs = new THREE.Group();
    [[1.15, 1.75, 4.3, 0.45], [1.42, 1.9, 4.55, 0.32], [1.72, 2.0, 4.7, 0.22]].forEach(([r, a, b, o]) => arcs.add(arc(r, a, b, o)));
    bustRig.add(arcs);

    const draco = new DRACOLoader().setDecoderPath("/draco/");
    const loader = new GLTFLoader().setDRACOLoader(draco);
    const prep = (g: THREE.Object3D, mat: THREE.Material) => g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) { m.material = mat; m.castShadow = m.receiveShadow = true; m.geometry.computeVertexNormals(); }
    });
    let ready = 0;
    // slide 01 uses the photographed marble (Cupid and Psyche) in the DOM; only the bust is 3D
    ready++;
    loader.load("/models/david-bust.glb", (g) => {
      const obj = new THREE.Group();
      obj.add(g.scene);
      prep(obj, bustStone);
      g.scene.rotation.y = Number(el.dataset.bustYaw ?? -0.45);
      fit(obj, 1.55);
      obj.position.y += 0.3; // sits on the socle
      bustTurn.add(obj);
      ready++;
    });

    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    // where a point at screen fraction (fx, fy) lands on the z = 0 plane
    const halfH = Math.tan(THREE.MathUtils.degToRad(15)) * 9;
    const at = (fx: number, fy: number) => ({ x: (fx * 2 - 1) * halfH * camera.aspect, y: (1 - fy * 2) * halfH });

    let raf = 0, t0 = performance.now(), visible = true, p = 0, tx = 0, ty = 0, side = 0, drawn = true, warmed = false;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const onVis = () => { visible = !document.hidden; if (visible) { t0 = performance.now(); raf = requestAnimationFrame(frame); } };
    document.addEventListener("visibilitychange", onVis);

    function frame(now: number) {
      if (!visible) return;
      const dt = Math.min((now - t0) / 1000, 0.05); t0 = now;
      const time = now / 1000;
      const k = 1 - Math.exp(-dt * (reduce ? 30 : el.closest("[data-pager]") ? 14 : 3)); // the pager already eases; scroll needs damping
      p += (bus.progress - p) * k;
      side += ((bus.panel ? 1 : 0) - side) * k;
      const narrow = camera.aspect < 0.9;

      // pointer inertia, at most 3.5 degrees
      tx += (bus.my * 0.061 - tx) * 0.04;
      ty += (bus.mx * 0.061 - ty) * 0.04;

      // 01 → 02: the pair turns away and drifts right and back, dissolving
      const out1 = span(p, 0.02, 0.3);
      const a1 = narrow ? at(0.5, 0.53) : at(0.68, 1.45);
      pairRig.position.set(a1.x + out1 * 2.2 - side * 4.5, a1.y - out1 * 0.4, -out1 * 2.5);
      pairTurn.rotation.set(tx * 0.6, ty + (reduce ? 0 : Math.sin(time * 0.08) * 0.05) - out1 * 1.1, 0);
      pairRig.scale.setScalar(narrow ? 0.42 : 1);
      pairStone.opacity = 1 - span(p, 0.12, 0.3);
      pairRig.visible = pairStone.opacity > 0.01;

      // the bust rises out of the floor into slide 02, then turns and leaves left for slide 03
      const in2 = span(p, 0.12, 0.33), out2 = span(p, 0.36, 0.62);
      const a2 = narrow ? at(0.5, 0.44) : at(0.33, 0.84);
      bustRig.position.set(a2.x - out2 * 2.6 - side * 3, a2.y - (1 - in2) * 1.6 + out2 * 0.3, -out2 * 1.5);
      bustTurn.rotation.set(tx, ty + (1 - in2) * 0.9 - out2 * 0.8, 0);
      bustRig.scale.setScalar(narrow ? 0.72 : 1.3);
      bustStone.opacity = in2 * (1 - span(p, 0.5, 0.62));
      bustRig.visible = bustStone.opacity > 0.01;
      arcs.position.set(0.15, 1.1, -0.6);
      arcs.children.forEach((c, i) => {
        const l = c as THREE.Line;
        (l.material as THREE.LineBasicMaterial).opacity = l.userData.base * bustStone.opacity;
        l.rotation.z = (1 - in2) * (i % 2 ? 0.6 : -0.6) + (reduce ? 0 : Math.sin(time * 0.05 + i) * 0.03);
      });

      key.position.set(5 - out1 * 2, 6, 6);
      if (ready === 2 && !warmed) {
        // compile the marble shaders and upload the bust now, so its first entrance never stutters
        warmed = true;
        const v = bustRig.visible; bustRig.visible = true;
        renderer.compile(scene, camera); renderer.render(scene, camera);
        bustRig.visible = v; drawn = true;
        renderer.domElement.style.opacity = "1";
      }
      // nothing 3D on screen: skip the GPU work entirely
      if (bustRig.visible || drawn) renderer.render(scene, camera);
      drawn = bustRig.visible;
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVis);
      ro.disconnect();
      draco.dispose();
      renderer.dispose();
      pmrem.dispose();
      el.removeChild(renderer.domElement);
    };
  }, []);

  return <div ref={host} className={className} aria-hidden="true" />;
}
