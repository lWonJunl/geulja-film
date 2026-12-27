// 장면에서 대표색을 뽑고, 픽셀마다 가장 가까운 대표색을 찾아 준다.
// 사람이 느끼는 색 차이와 비슷하게 비교하려고 RGB 대신 OKLab 색 공간을 쓴다.

const BINS = 32 * 32 * 32; // 채널당 5비트로 묶어 비슷한 색을 한 번에 처리한다
const REFRESH_MS = 200;    // 영상에서 대표색을 다시 계산하는 간격
const binOf = (r, g, b) => (r >> 3) << 10 | (g >> 3) << 5 | b >> 3;

const toLinear = v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const toSrgb = v => {
  v = Math.min(1, Math.max(0, v));
  return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
};

export function rgbToLab(r, g, b) {
  r = toLinear(r); g = toLinear(g); b = toLinear(b);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}

function labToRgb([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  return [
    toSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    toSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    toSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s),
  ];
}

// 밝기는 글자의 빽빽함으로도 표현되므로 색까지 어두우면 이중으로 어두워진다.
// 어두운 색일수록 더 밝히고, 물이 빠져 보이지 않게 채도도 함께 올린다.
const LIFT = 0.4;
function brighten([L, a, b]) {
  const lifted = L + (1 - L) * LIFT;
  const chroma = Math.min(1.5, lifted / Math.max(L, 0.01));
  return [lifted, a * chroma, b * chroma];
}

const dist = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;

function nearest(centers, lab) {
  let index = 0, best = Infinity;
  for (let i = 0; i < centers.length; i++) {
    const d = dist(centers[i], lab);
    if (d < best) { best = d; index = i; }
  }
  return { index, d: best };
}

/** 픽셀을 비슷한 색끼리 묶어 [{ lab, weight }]로 만든다. */
function collect(data) {
  const bins = new Map();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const key = binOf(data[i], data[i + 1], data[i + 2]);
    let bin = bins.get(key);
    if (!bin) bins.set(key, bin = [0, 0, 0, 0]);
    bin[0] += data[i]; bin[1] += data[i + 1]; bin[2] += data[i + 2]; bin[3]++;
  }
  return [...bins.values()].map(([r, g, b, n]) => ({ lab: rgbToLab(r / n, g / n, b / n), weight: n }));
}

/** 넓고(weight) 이미 고른 색과 많이 다른 색부터 채운다. */
function fill(samples, centers, count) {
  centers = centers.slice(0, count);
  if (!centers.length) centers.push(samples.reduce((a, b) => b.weight > a.weight ? b : a).lab);
  while (centers.length < count) {
    let pick = null, best = 1e-6;
    for (const s of samples) {
      const score = s.weight * nearest(centers, s.lab).d;
      if (score > best) { best = score; pick = s.lab; }
    }
    if (!pick) break; // 장면의 색이 요청한 개수보다 적다
    centers.push(pick);
  }
  return centers;
}

/** k-평균: 가까운 색끼리 묶고 묶음의 평균으로 옮기는 과정을 반복한다. */
function refine(samples, start, count, rounds) {
  let centers = start, error = 0;
  for (let round = 0; round < rounds; round++) {
    const sums = centers.map(() => [0, 0, 0, 0]);
    error = 0;
    for (const { lab, weight } of samples) {
      const { index, d } = nearest(centers, lab);
      const sum = sums[index];
      for (let c = 0; c < 3; c++) sum[c] += lab[c] * weight;
      sum[3] += weight;
      error += d * weight;
    }
    const used = sums.filter(s => s[3]).map(s => [s[0] / s[3], s[1] / s[3], s[2] / s[3]]);
    centers = fill(samples, used, count); // 안 쓰이는 색은 새 색으로 바꾼다
  }
  return { centers, error };
}

export function extractPalette(data, count, previous = []) {
  const samples = collect(data);
  if (!samples.length) return [];
  const fresh = refine(samples, fill(samples, [], count), count, 8);
  if (!previous.length) return fresh.centers;
  // 이전 색에서 이어 가면 깜빡임이 적다. 장면이 바뀌어 잘 안 맞으면 새로 뽑은 색을 쓴다.
  const warm = refine(samples, fill(samples, previous, count), count, 3);
  return warm.error <= fresh.error * 1.3 + 1e-9 ? warm.centers : fresh.centers;
}

/** 픽셀 색 -> 가장 가까운 대표색 번호. 한 번 찾은 색은 기억해 둔다. */
export function createIndexer(centers) {
  const lookup = new Int16Array(BINS).fill(-1);
  return {
    colors: centers.map(labToRgb),
    index(r, g, b) {
      const key = binOf(r, g, b);
      if (lookup[key] < 0) lookup[key] = nearest(centers, rgbToLab((r & 248) + 4, (g & 248) + 4, (b & 248) + 4)).index;
      return lookup[key];
    },
  };
}

export function createPalette() {
  let centers = [], colors = [], indexer = null, media = null, area = '', count = 0, updated = 0;

  return {
    /** 필요할 때만 대표색을 다시 계산한다. crop은 장면에서 보이는 범위. 범위나 격자 크기가 바뀌면 다시 계산한다. */
    update(data, nextMedia, crop, nextCount, now = performance.now()) {
      // 같은 범위라도 글자 격자 크기가 바뀌면 칸에 섞이는 색이 달라진다.
      const nextArea = [crop.x, crop.y, crop.w, crop.h, data.length].join();
      // 앞 장면이 모두 투명했으면 뽑아 둔 색이 없다.
      const changed = !centers.length || nextMedia !== media || nextArea !== area || nextCount !== count;
      if (!changed && (nextMedia.kind !== 'video' || now - updated < REFRESH_MS)) return;
      centers = extractPalette(data, nextCount, changed ? [] : centers);
      colors = centers.map(c => labToRgb(brighten(c)));
      indexer = createIndexer(centers);
      media = nextMedia; area = nextArea; count = nextCount; updated = now;
    },
    color: (r, g, b) => colors[indexer.index(r, g, b)],
  };
}
