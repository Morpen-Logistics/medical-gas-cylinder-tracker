import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';

function createUnifiedEmbossedBanner(img: HTMLImageElement): string | null {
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

  // Locate and protect the US Flag rectangle so white stars and stripes remain solid white
  let fx1 = w;
  let fy1 = h;
  let fx2 = -1;
  let fy2 = -1;
  const searchMinX = Math.floor(w * 0.16);
  const searchMaxX = Math.ceil(w * 0.45);

  for (let y = 0; y < h; y++) {
    for (let x = searchMinX; x < searchMaxX; x++) {
      const i = (y * w + x) * 4;
      const r = px[i];
      const g = px[i + 1];
      const b = px[i + 2];
      const isFlagRed = r - g > 55 && r - b > 55 && r > 120;
      const isFlagBlue = b - r > 40 && b - g > 20 && b > 80;
      if (isFlagRed || isFlagBlue) {
        if (x < fx1) fx1 = x;
        if (y < fy1) fy1 = y;
        if (x > fx2) fx2 = x;
        if (y > fy2) fy2 = y;
      }
    }
  }

  const flagBounds =
    fx2 > fx1 && fy2 > fy1
      ? {
          x1: Math.max(0, fx1 - 1),
          y1: Math.max(0, fy1 - 1),
          x2: Math.min(w - 1, fx2 + 1),
          y2: Math.min(h - 1, fy2 + 1),
        }
      : null;

  const inFlag = (x: number, y: number) =>
    flagBounds !== null &&
    x >= flagBounds.x1 &&
    x <= flagBounds.x2 &&
    y >= flagBounds.y1 &&
    y <= flagBounds.y2;

  const isNearWhite = (x: number, y: number) => {
    if (inFlag(x, y)) return false;
    const i = (y * w + x) * 4;
    const r = px[i];
    const g = px[i + 1];
    const b = px[i + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    return minC > 226 && maxC - minC < 20;
  };

  // Flood-fill only the outer off-white background across the unified banner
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
      } else if (!inFlag(x, y)) {
        const minC = Math.min(px[i], px[i + 1], px[i + 2]);
        if (minC > 218) {
          const touchesBg =
            (x > 0 && visited[pos - 1]) ||
            (x < w - 1 && visited[pos + 1]) ||
            (y > 0 && visited[pos - w]) ||
            (y < h - 1 && visited[pos + w]);
          if (touchesBg) {
            px[i + 3] = Math.max(
              0,
              Math.min(255, Math.round(((245 - minC) / 27) * 255))
            );
          }
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}

export function PartnerHeader() {
  const [imgFailed, setImgFailed] = useState(false);
  const [unifiedSrc, setUnifiedSrc] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      try {
        const processed = createUnifiedEmbossedBanner(img);
        if (processed) setUnifiedSrc(processed);
      } catch {
        // Fallback smoothly to original banner image
      }
    };
    img.onerror = () => {
      if (!cancelled) setImgFailed(true);
    };
    img.src = '/assets/partner-banner.jpg';
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="border-b border-slate-200 bg-gradient-to-b from-[#f8fbfd] via-white to-[#eef4f8] shadow-[inset_0_1px_0_#ffffff]">
      {/* SVG 3D emboss + directional drop-shadow filter applied to the unified banner */}
      <svg
        className="pointer-events-none absolute h-0 w-0 overflow-hidden"
        aria-hidden="true"
        width="0"
        height="0"
      >
        <defs>
          <filter
            id="partner-logo-emboss"
            x="-4%"
            y="-12%"
            width="108%"
            height="128%"
            colorInterpolationFilters="sRGB"
          >
            <feGaussianBlur in="SourceAlpha" stdDeviation="1" result="blurAlpha" />
            <feSpecularLighting
              in="blurAlpha"
              surfaceScale="2.6"
              specularConstant="0.65"
              specularExponent="22"
              lightingColor="#ffffff"
              result="specLight"
            >
              <feDistantLight azimuth="225" elevation="50" />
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
              k3="0.48"
              k4="0"
              result="litGraphic"
            />
            <feDropShadow
              in="litGraphic"
              dx="1.2"
              dy="2.4"
              stdDeviation="1.4"
              floodColor="#0b3046"
              floodOpacity="0.28"
            />
          </filter>
        </defs>
      </svg>

      <div className="mx-auto max-w-[1680px] px-4 py-2 sm:px-6">
        {!imgFailed ? (
          <img
            src={unifiedSrc || '/assets/partner-banner.jpg'}
            alt="PNG Department of Health, United States of America, and EpiC partner banner"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className={`mx-auto block max-h-28 w-full object-contain object-center ${
              unifiedSrc
                ? '[filter:url(#partner-logo-emboss)]'
                : 'drop-shadow-[0_2px_3px_rgba(11,48,70,0.16)]'
            }`}
          />
        ) : (
          <div className="flex items-center justify-center gap-3 py-3 text-slate-700">
            <ShieldCheck className="h-6 w-6 text-[#087fae]" aria-hidden="true" />
            <span className="font-display text-sm font-semibold">
              PNG National Department of Health · United States of America · EpiC
            </span>
          </div>
        )}
      </div>

      <p className="border-t border-slate-200/80 bg-white/90 px-4 py-1.5 text-center text-xs font-medium italic text-[#2f698f] sm:text-sm">
        An initiative of the EpiC PNG LOX Expansion Project, in partnership with the PNG NDoH, funded by the US DOS.
      </p>
    </div>
  );
}
