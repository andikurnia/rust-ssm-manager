import { useEffect, useRef } from "react";
import * as THREE from "three";

/**
 * The amber prompt tile in 3D: geometry only (extruded rounded square, ink
 * chevron and cursor bar on the face) so it stays flat-shaded and crisp at
 * any size. It drifts and yaws gently, leans toward the pointer, and freezes
 * with the page's motion toggle.
 */
export default function LogoScene({ paused }: { paused: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const width = host.clientWidth || 420;
    const height = host.clientHeight || 420;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 50);
    camera.position.set(0, 0, 7);

    const renderer = (() => {
      try {
        return new THREE.WebGLRenderer({ antialias: true, alpha: true });
      } catch {
        return null;
      }
    })();
    if (!renderer) {
      // No WebGL (locked-down webview, blocked context): the flat logo still
      // carries the hero rather than leaving an empty stage.
      const fallback = document.createElement("img");
      fallback.src = "./logo.svg";
      fallback.alt = "";
      fallback.width = 440;
      fallback.height = 440;
      fallback.style.width = "100%";
      fallback.style.height = "100%";
      host.appendChild(fallback);
      return () => fallback.remove();
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    host.appendChild(renderer.domElement);

    // Rounded-rect tile profile.
    const s = 1.15;
    const r = 0.34;
    const shape = new THREE.Shape();
    shape.moveTo(-s + r, -s);
    shape.lineTo(s - r, -s);
    shape.quadraticCurveTo(s, -s, s, -s + r);
    shape.lineTo(s, s - r);
    shape.quadraticCurveTo(s, s, s - r, s);
    shape.lineTo(-s + r, s);
    shape.quadraticCurveTo(-s, s, -s, s - r);
    shape.lineTo(-s, -s + r);
    shape.quadraticCurveTo(-s, -s, -s + r, -s);

    // Screen-context palette resolved once from the shared tokens.
    const css = getComputedStyle(document.documentElement);
    const screenAmber =
      css.getPropertyValue("--screen-amber").trim() || "#eba440";
    const screenInk = css.getPropertyValue("--screen-ink").trim() || "#160e04";

    const tileGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.34,
      bevelEnabled: true,
      bevelThickness: 0.035,
      bevelSize: 0.035,
      bevelSegments: 3,
      curveSegments: 16,
    });
    tileGeo.center();
    const tileMat = new THREE.MeshStandardMaterial({
      color: screenAmber,
      roughness: 0.42,
      metalness: 0.06,
    });
    const tile = new THREE.Mesh(tileGeo, tileMat);

    const ink = new THREE.MeshBasicMaterial({ color: screenInk });
    const zFace = 0.34 / 2 + 0.035 + 0.045;
    const glyph = new THREE.Group();
    const seg = (w: number, h: number, x: number, y: number, rot: number) => {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.05), ink);
      bar.position.set(x, y, zFace);
      bar.rotation.z = rot;
      glyph.add(bar);
    };
    seg(0.88, 0.17, -0.24, 0.33, -Math.PI / 4);
    seg(0.88, 0.17, -0.24, -0.33, Math.PI / 4);
    seg(0.9, 0.17, 0.4, -0.66, 0);

    const mark = new THREE.Group();
    mark.add(tile);
    mark.add(glyph);
    scene.add(mark);

    scene.add(new THREE.AmbientLight(0xffffff, 0.95));
    const key = new THREE.DirectionalLight(0xfff1dd, 1.15);
    key.position.set(3, 4, 6);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0x9fb4ff, 0.45);
    fill.position.set(-4, -2, 2);
    scene.add(fill);

    let raf = 0;
    let last = performance.now();
    let t = 0;
    const pointer = { x: 0, y: 0 };
    const eased = { x: 0, y: 0 };

    const onPointer = (event: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
      pointer.y = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
    };
    const onLeave = () => {
      pointer.x = 0;
      pointer.y = 0;
    };
    host.addEventListener("pointermove", onPointer);
    host.addEventListener("pointerleave", onLeave);

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (!pausedRef.current) t += dt;
      eased.x += (pointer.x - eased.x) * 0.06;
      eased.y += (pointer.y - eased.y) * 0.06;
      mark.rotation.y = Math.sin(t * 0.45) * 0.24 + eased.x * 0.3;
      mark.rotation.x = Math.sin(t * 0.33) * 0.07 - eased.y * 0.2;
      mark.position.y = Math.sin(t * 0.9) * 0.09;
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(tick);

    const observer = new ResizeObserver(() => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    });
    observer.observe(host);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      host.removeEventListener("pointermove", onPointer);
      host.removeEventListener("pointerleave", onLeave);
      glyph.traverse((object) => {
        const mesh = object as THREE.Mesh;
        mesh.geometry?.dispose();
      });
      ink.dispose();
      tileGeo.dispose();
      tileMat.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return <div ref={hostRef} className="stage" aria-hidden="true" />;
}
