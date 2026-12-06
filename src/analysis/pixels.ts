// AI 없이 이미지 픽셀만으로 특성을 뽑는 순수 함수들. DOM에 의존하지 않아 테스트와 서버에서도 씁니다.

export interface PixelFeatures {
  width: number;
  height: number;
  /** 평균 밝기 0..1 */
  brightness: number;
  /** 밝기 표준편차(대비) 0..~0.5 */
  contrast: number;
  /** 평균 채도 0..1 */
  saturation: number;
  /** Hasler–Süsstrunk 다채로움, 0..1로 정규화 */
  colorfulness: number;
  /** 채도 가중 색상 히스토그램(12구간, 합 1) */
  hueHistogram: number[];
  /** 지배 색상(도) */
  dominantHue: number;
  /** 지배 색상 구간 비중 0..1 */
  dominantHueShare: number;
  /** 따뜻함 -1(차가움) .. 1(따뜻함) */
  warmth: number;
  /** 소벨 경계 밀도 0..1 (날카로움) */
  edgeDensity: number;
  /** 라플라시안 분산(선명도). 흐린 사진일수록 작음 */
  sharpness?: number;
  /** 가운데가 가장자리보다 얼마나 두드러지는지 0..1 (존재감) */
  centerFocus: number;
  /** 밝기 엔트로피 0..1 (복잡도) */
  entropy: number;
  /** 화면 위쪽 1/3이 파랗고 밝은 정도 0..1 (하늘) */
  skyness: number;
  /** 주요 색 최대 3개 (#rrggbb) 와 비중 */
  palette: { hex: string; share: number }[];
}

export function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, max === 0 ? 0 : d / max, max / 255];
}

const luma = (r: number, g: number, b: number) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;

/** RGBA 픽셀 배열 → 특성 */
export function computeFeatures(data: Uint8ClampedArray | Uint8Array, width: number, height: number): PixelFeatures {
  const n = width * height;
  const L = new Float32Array(n);
  let sumL = 0;
  let sumS = 0;
  const hueBins = new Array(12).fill(0);
  let warm = 0;
  let cool = 0;
  let rgSum = 0, ybSum = 0, rgSq = 0, ybSq = 0;
  const lumHist = new Array(32).fill(0);
  const colorBins = new Map<number, number>();
  let skyScore = 0;
  let skyCount = 0;

  for (let i = 0; i < n; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    const l = luma(r, g, b);
    L[i] = l;
    sumL += l;
    lumHist[Math.min(31, Math.floor(l * 32))] += 1;
    const [h, s, v] = rgbToHsv(r, g, b);
    sumS += s;
    const w = s * v;
    hueBins[Math.floor(h / 30) % 12] += w;
    if (w > 0.15) {
      if (h < 70 || h >= 330) warm += w;
      else if (h >= 160 && h < 270) cool += w;
    }
    const rg = r - g;
    const yb = 0.5 * (r + g) - b;
    rgSum += rg; ybSum += yb; rgSq += rg * rg; ybSq += yb * yb;
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    colorBins.set(key, (colorBins.get(key) ?? 0) + 1);
    const y = Math.floor(i / width);
    if (y < height / 3) {
      skyCount++;
      if (h >= 180 && h < 250 && s > 0.15 && v > 0.45) skyScore += 1;
      else if (s < 0.12 && v > 0.8) skyScore += 0.5; // 흐린 하늘
    }
  }

  const brightness = sumL / n;
  let varL = 0;
  for (let i = 0; i < n; i++) varL += (L[i] - brightness) ** 2;
  const contrast = Math.sqrt(varL / n);
  const saturation = sumS / n;

  const rgMean = rgSum / n, ybMean = ybSum / n;
  const rgStd = Math.sqrt(Math.max(0, rgSq / n - rgMean ** 2));
  const ybStd = Math.sqrt(Math.max(0, ybSq / n - ybMean ** 2));
  const cf = Math.sqrt(rgStd ** 2 + ybStd ** 2) + 0.3 * Math.sqrt(rgMean ** 2 + ybMean ** 2);
  const colorfulness = Math.min(1, cf / 120);

  const hueTotal = hueBins.reduce((a, b) => a + b, 0) || 1;
  const hueHistogram = hueBins.map((x) => x / hueTotal);
  let domBin = 0;
  hueHistogram.forEach((x, i) => (x > hueHistogram[domBin] ? (domBin = i) : 0));
  const dominantHue = domBin * 30 + 15;
  const dominantHueShare = hueHistogram[domBin];
  const warmth = warm + cool > 0 ? (warm - cool) / (warm + cool) : 0;

  // 소벨 경계
  let edgeSum = 0;
  let lapSum = 0, lapSq = 0;
  let centerEdge = 0, centerCount = 0, borderEdge = 0, borderCount = 0;
  let centerL = 0, borderL = 0;
  const cx0 = width * 0.25, cx1 = width * 0.75, cy0 = height * 0.25, cy1 = height * 0.75;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const gx = -L[i - width - 1] - 2 * L[i - 1] - L[i + width - 1] + L[i - width + 1] + 2 * L[i + 1] + L[i + width + 1];
      const gy = -L[i - width - 1] - 2 * L[i - width] - L[i - width + 1] + L[i + width - 1] + 2 * L[i + width] + L[i + width + 1];
      const m = Math.sqrt(gx * gx + gy * gy);
      edgeSum += m;
      const lap = 4 * L[i] - L[i - 1] - L[i + 1] - L[i - width] - L[i + width];
      lapSum += lap;
      lapSq += lap * lap;
      const inCenter = x >= cx0 && x < cx1 && y >= cy0 && y < cy1;
      if (inCenter) { centerEdge += m; centerCount++; centerL += Math.abs(L[i] - brightness); }
      else { borderEdge += m; borderCount++; borderL += Math.abs(L[i] - brightness); }
    }
  }
  const inner = Math.max(1, (width - 2) * (height - 2));
  const edgeDensity = Math.min(1, edgeSum / inner / 0.6);
  const lapMean = lapSum / inner;
  const sharpness = lapSq / inner - lapMean * lapMean;
  const ce = centerCount ? centerEdge / centerCount : 0;
  const be = borderCount ? borderEdge / borderCount : 0;
  const cl = centerCount ? centerL / centerCount : 0;
  const bl = borderCount ? borderL / borderCount : 0;
  // 가운데의 경계와 밝기 편차가 가장자리보다 클수록 1에 가까움
  const ratio = (ce + cl + 1e-3) / (be + bl + 1e-3);
  const centerFocus = Math.max(0, Math.min(1, (ratio - 0.6) / 1.4));

  let entropy = 0;
  for (const c of lumHist) if (c > 0) entropy -= (c / n) * Math.log2(c / n);
  entropy /= 5; // log2(32)

  const palette = [...colorBins.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([k, c]) => {
      const r = ((k >> 6) & 7) * 32 + 16, g = ((k >> 3) & 7) * 32 + 16, b = (k & 7) * 32 + 16;
      return { hex: '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join(''), share: c / n };
    });

  return {
    width,
    height,
    brightness,
    contrast,
    saturation,
    colorfulness,
    hueHistogram,
    dominantHue,
    dominantHueShare,
    warmth,
    edgeDensity,
    sharpness,
    centerFocus,
    entropy,
    skyness: skyCount ? skyScore / skyCount : 0,
    palette,
  };
}

/** 9×8 그레이스케일(72개 값, 0..255)에서 64비트 dHash를 16진수로 */
export function dHashFromGray(gray: ArrayLike<number>): string {
  let hex = '';
  let nibble = 0;
  let bits = 0;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      nibble = (nibble << 1) | (gray[y * 9 + x] > gray[y * 9 + x + 1] ? 1 : 0);
      bits++;
      if (bits === 4) {
        hex += nibble.toString(16);
        nibble = 0;
        bits = 0;
      }
    }
  }
  return hex;
}

/** RGBA 배열을 9×8 그레이스케일로 줄이기(박스 평균) */
export function grayGrid9x8(data: Uint8ClampedArray | Uint8Array, width: number, height: number): number[] {
  const out: number[] = [];
  for (let gy = 0; gy < 8; gy++) {
    for (let gx = 0; gx < 9; gx++) {
      const x0 = Math.floor((gx * width) / 9), x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * width) / 9));
      const y0 = Math.floor((gy * height) / 8), y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * height) / 8));
      let s = 0, c = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const i = (y * width + x) * 4;
        s += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        c++;
      }
      out.push(s / c);
    }
  }
  return out;
}
