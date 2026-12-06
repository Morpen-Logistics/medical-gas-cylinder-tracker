import { useEffect, useState } from 'react';

const CYLINDER_IMAGE_PATH = '/assets/aistudio/Cylinder_image_3ccff24c.png';

function createCutoutCylinderDataUrl(img: HTMLImageElement): string | null {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h) return null;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(img, 0, 0);
  const imgData = ctx.getImageData(0, 0, w, h);
  const px = imgData.data;

  const isNearWhite = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    const r = px[i];
    const g = px[i + 1];
    const b = px[i + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    return minC > 224 && maxC - minC < 22;
  };

  // Flood-fill only outer edge-connected near-white pixels so the white cylinder body stays solid
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const pushIfBg = (x: number, y: number) => {
    const pos = y * w + x;
    if (visited[pos] || !isNearWhite(x, y)) return;
    visited[pos] = 1;
    queue[tail++] = pos;
  };

  for (let x = 0; x < w; x++) {
    pushIfBg(x, 0);
    pushIfBg(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    pushIfBg(0, y);
    pushIfBg(w - 1, y);
  }

  while (head < tail) {
    const pos = queue[head++];
    const x = pos % w;
    const y = (pos - x) / w;
    if (x > 0) pushIfBg(x - 1, y);
    if (x < w - 1) pushIfBg(x + 1, y);
    if (y > 0) pushIfBg(x, y - 1);
    if (y < h - 1) pushIfBg(x, y + 1);
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const pos = y * w + x;
      const i = pos * 4;
      if (visited[pos]) {
        px[i + 3] = 0;
      } else {
        const minC = Math.min(px[i], px[i + 1], px[i + 2]);
        if (minC > 214) {
          const touchesBg =
            (x > 0 && visited[pos - 1]) ||
            (x < w - 1 && visited[pos + 1]) ||
            (y > 0 && visited[pos - w]) ||
            (y < h - 1 && visited[pos + w]);
          if (touchesBg) {
            px[i + 3] = Math.max(
              0,
              Math.min(255, Math.round(((245 - minC) / 31) * 255))
            );
          }
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}

export function CylinderPlaque() {
  const [cutoutSrc, setCutoutSrc] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      try {
        const processed = createCutoutCylinderDataUrl(img);
        if (processed) setCutoutSrc(processed);
      } catch {
        // Fallback smoothly to original cylinder asset
      }
    };
    img.onerror = () => {
      if (!cancelled) setImgFailed(true);
    };
    img.src = CYLINDER_IMAGE_PATH;
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div
      className="relative shrink-0 rounded-lg border border-[#96b2c2] bg-gradient-to-br from-white via-[#e3eef5] to-[#9fb8c7] p-[2px] shadow-[0_4px_10px_rgba(0,0,0,0.35),0_1px_2px_rgba(0,0,0,0.25),inset_0_1px_1px_rgba(255,255,255,0.95)]"
      aria-hidden="true"
    >
      {/* SVG 3D specular bevel & directional drop-shadow filter for the raised cylinder relief */}
      <svg
        className="pointer-events-none absolute h-0 w-0 overflow-hidden"
        width="0"
        height="0"
      >
        <defs>
          <filter
            id="cylinder-emboss-relief"
            x="-18%"
            y="-10%"
            width="142%"
            height="126%"
            colorInterpolationFilters="sRGB"
          >
            <feGaussianBlur in="SourceAlpha" stdDeviation="1.1" result="blurAlpha" />
            <feSpecularLighting
              in="blurAlpha"
              surfaceScale="3"
              specularConstant="0.72"
              specularExponent="20"
              lightingColor="#ffffff"
              result="specLight"
            >
              <feDistantLight azimuth="225" elevation="48" />
            </feSpecularLighting>
            <feComposite
              in="specLight"
              in2="SourceAlpha"
              operator="in"
              result="specBevel"
            />
            <feComposite
              in="SourceGraphic"
              in2="specBevel"
              operator="arithmetic"
              k1="0"
              k2="1"
              k3="0.52"
              k4="0"
              result="litCylinder"
            />
            <feDropShadow
              in="litCylinder"
              dx="1.8"
              dy="2.5"
              stdDeviation="1.5"
              floodColor="#0b3046"
              floodOpacity="0.45"
            />
          </filter>
        </defs>
      </svg>

      {/* Recessed metallic-porcelain inner plaque well */}
      <div className="relative flex h-10 w-7 items-center justify-center overflow-hidden rounded-[6px] border border-[#b4cad7] bg-gradient-to-br from-[#f6fafc] via-[#ddeaf2] to-[#c1d3e0] px-0.5 py-0.5 shadow-[inset_0_1.5px_4px_rgba(11,48,70,0.24),inset_0_-1px_1.5px_rgba(255,255,255,0.9)] ring-1 ring-inset ring-white/65 sm:h-11 sm:w-8">
        {/* Diagonal satin specular highlight across the plaque surface */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-transparent via-white/35 to-white/60" />

        {!imgFailed ? (
          <img
            src={cutoutSrc || CYLINDER_IMAGE_PATH}
            alt="Medical oxygen cylinder emblem"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className={`relative z-10 h-full w-full object-contain ${
              cutoutSrc
                ? '[filter:url(#cylinder-emboss-relief)]'
                : 'drop-shadow-[2px_3px_2px_rgba(11,48,70,0.36)]'
            }`}
          />
        ) : (
          <div className="relative z-10 flex h-11 w-5 flex-col items-center justify-center rounded-t-full rounded-b-sm border-2 border-slate-900 bg-white shadow-md">
            <span className="text-xs font-bold leading-none text-red-600">+</span>
          </div>
        )}
      </div>
    </div>
  );
}
