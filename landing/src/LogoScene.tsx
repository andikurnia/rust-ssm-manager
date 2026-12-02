import { useEffect, useRef } from "react";
import * as THREE from "three";

/**
 * The app icon in 3D: an extruded bone plaque wearing the logo artwork as
 * an unlit face texture, so the gradients, lamps and SSM label render exactly
 * as the SVG designs them while the body keeps real edges to catch the light.
 * It drifts and yaws gently, leans toward the pointer, and freezes with the
 * page's motion toggle.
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

    // The icon's own footprint: the artwork's rounded square (112 of the 128
    // viewBox, corner r24), inset a hair so the bone edge never peeks past
    // the art at the corners.
    const s = 1.1295;
    const r = 0.4875;
    const shape = new THREE.Shape();
    shape.moveTo(-s + r, -s);
    shape.lineTo(s - r, -s);
    shape.absarc(s - r, -s + r, r, -Math.PI / 2, 0, false);
    shape.lineTo(s, s - r);
    shape.absarc(s - r, s - r, r, 0, Math.PI / 2, false);
    shape.lineTo(-s + r, s);
    shape.absarc(-s + r, s - r, r, Math.PI / 2, Math.PI, false);
    shape.lineTo(-s, -s + r);
    shape.absarc(-s + r, -s + r, r, Math.PI, Math.PI * 1.5, false);

    // Screen-context palette resolved once from the shared tokens.
    const css = getComputedStyle(document.documentElement);
    const screenBone =
      css.getPropertyValue("--screen-text").trim() || "#ebe7e1";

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
      color: screenBone,
      roughness: 0.6,
      metalness: 0,
    });
    const tile = new THREE.Mesh(tileGeo, tileMat);

    // The face is the artwork itself, fetched as text and re-sized to 1024
    // before decode so the vectors rasterize sharp across the stage. The map
    // lands only on load: a texture with no image would paint the face black.
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 2.6),
      new THREE.MeshBasicMaterial({ transparent: true }),
    );
    face.position.z = 0.34 / 2 + 0.035 + 0.005;
    let alive = true;
    let faceTexture: THREE.Texture | null = null;
    let objectUrl: string | null = null;
    fetch("./logo.svg")
      .then((response) => response.text())
      .then((text) => {
        const svg = text.replace(
          'width="128" height="128"',
          'width="1024" height="1024"',
        );
        objectUrl = URL.createObjectURL(
          new Blob([svg], { type: "image/svg+xml" }),
        );
        new THREE.TextureLoader().load(objectUrl, (texture) => {
          if (!alive) {
            texture.dispose();
            return;
          }
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.anisotropy = Math.min(
            8,
            renderer.capabilities.getMaxAnisotropy(),
          );
          faceTexture = texture;
          const material = face.material as THREE.MeshBasicMaterial;
          material.map = texture;
          material.needsUpdate = true;
        });
      })
      .catch(() => {
        // Asset never arrived: the bone plaque still carries the mark.
      });

    const mark = new THREE.Group();
    mark.add(tile);
    mark.add(face);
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
      alive = false;
      cancelAnimationFrame(raf);
      observer.disconnect();
      host.removeEventListener("pointermove", onPointer);
      host.removeEventListener("pointerleave", onLeave);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      faceTexture?.dispose();
      face.geometry.dispose();
      (face.material as THREE.MeshBasicMaterial).dispose();
      tileGeo.dispose();
      tileMat.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return <div ref={hostRef} className="stage" aria-hidden="true" />;
}
