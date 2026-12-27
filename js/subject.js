// 장면에서 피사체가 있는 칸을 찾는다. 사진은 AI 모델(subject-model.js)에 맡기고,
// 그림·글자는 여기서 계산한다. 화면 가장자리와 이어진 부분을 배경으로 보고,
// 가장자리에서 어떤 칸까지 가는 길에 색이 크게 바뀌면 피사체로 본다.
import { rgbToLab } from './palette.js';
import { isModelReady, scoreByModel } from './subject-model.js';

const MAX_COLS = 160;    // 이보다 칸이 많으면 묶어서 계산한다
const PASSES = 4;        // 네 방향으로 번갈아 훑는 횟수
const KEEP = 0.4;        // 영상에서 이전 장면의 결과를 남기는 비율. 경계의 깜빡임을 줄인다
const NEAR = 0.3;        // 이어지는 장면으로 보는 간격(초)
const MIN_CONTRAST = 0.06; // 배경과 피사체의 차이가 이보다 작으면 나누지 않는다

/**
 * 칸마다 '가장자리에서 오는 길에 지나는 색의 최댓값 - 최솟값'이 가장 작은 값을 구한다.
 * 은은하게 변하는 배경은 값이 작고, 윤곽을 넘어야 닿는 곳은 값이 크다.
 */
function barrier(values, cols, rows) {
  const size = cols * rows;
  const cost = new Float32Array(size).fill(Infinity), high = values.slice(), low = values.slice();
  // 사람은 화면 아래에서 잘리는 일이 많아 아래쪽 가장자리는 배경으로 보지 않는다.
  for (let x = 0; x < cols; x++) cost[x] = 0;
  for (let y = 0; y < rows; y++) cost[y * cols] = cost[y * cols + cols - 1] = 0;
  // from 칸을 지나 i 칸에 닿는 길이 더 나으면 바꾼다.
  const visit = (i, from) => {
    const value = values[i];
    const top = high[from] > value ? high[from] : value, bottom = low[from] < value ? low[from] : value;
    if (top - bottom < cost[i]) { cost[i] = top - bottom; high[i] = top; low[i] = bottom; }
  };
  for (let pass = 0; pass < PASSES; pass++) {
    if (pass % 2 === 0) {
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        if (x) visit(i, i - 1);
        if (y) visit(i, i - cols);
      }
    } else {
      for (let y = rows - 1; y >= 0; y--) for (let x = cols - 1; x >= 0; x--) {
        const i = y * cols + x;
        if (x < cols - 1) visit(i, i + 1);
        if (y < rows - 1) visit(i, i + cols);
      }
    }
  }
  return cost;
}

/** 이웃한 칸과 평균을 내 잡티를 줄인다. 가로로 한 번, 세로로 한 번 평균을 낸다. */
function blur(values, cols, rows) {
  const across = new Float32Array(values.length), result = new Float32Array(values.length);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const i = y * cols + x;
    across[i] = (values[x ? i - 1 : i] + values[i] + values[x < cols - 1 ? i + 1 : i]) / 3;
  }
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const i = y * cols + x;
    result[i] = (across[y ? i - cols : i] + across[i] + across[y < rows - 1 ? i + cols : i]) / 3;
  }
  return result;
}

const labs = new Map(); // 색 -> OKLab. 채널당 6비트로 묶어 한 번 계산한 색은 다시 쓴다
function labOf(r, g, b) {
  const key = (r >> 2) << 12 | (g >> 2) << 6 | b >> 2;
  let lab = labs.get(key);
  if (!lab) labs.set(key, lab = rgbToLab((r & 252) + 2, (g & 252) + 2, (b & 252) + 2));
  return lab;
}

/** 값을 두 무리로 가장 잘 나누는 기준(오츠의 방법). */
function split(values) {
  const BINS = 64, max = values.reduce((a, b) => Math.max(a, b), 0);
  if (!max) return 0; // 한 가지 색으로만 된 장면
  const counts = new Float64Array(BINS);
  for (const v of values) counts[Math.min(BINS - 1, Math.floor(v / max * BINS))]++;
  const total = values.length, all = counts.reduce((sum, n, i) => sum + n * i, 0);
  let below = 0, sum = 0, best = -1, at = 0;
  for (let i = 0; i < BINS - 1; i++) {
    below += counts[i]; sum += counts[i] * i;
    if (!below || below === total) continue;
    const gap = sum / below - (all - sum) / (total - below);
    const score = below * (total - below) * gap * gap;
    if (score > best) { best = score; at = i + 1; }
  }
  return at / BINS * max;
}

/** 칸마다 배경과 얼마나 뚜렷하게 나뉘는지. 칸이 많으면 몇 칸씩 묶어 계산하고 원래 크기로 늘린다. */
function scoreByColor(data, cols, rows) {
  const step = Math.ceil(cols / MAX_COLS), w = Math.ceil(cols / step), h = Math.ceil(rows / step);
  const lab = [0, 1, 2].map(() => new Float32Array(w * h)), counts = new Uint8Array(w * h);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const from = (y * cols + x) * 4, to = Math.floor(y / step) * w + Math.floor(x / step);
    const color = labOf(data[from], data[from + 1], data[from + 2]);
    lab[0][to] += color[0]; lab[1][to] += color[1]; lab[2][to] += color[2];
    counts[to]++;
  }
  const score = new Float32Array(w * h);
  for (const channel of lab) {
    const cost = barrier(blur(channel.map((sum, i) => sum / counts[i]), w, h), w, h);
    for (let i = 0; i < score.length; i++) score[i] += cost[i];
  }
  return step === 1 ? score : enlarge(score, w, h, cols, rows, step);
}

/** 이웃한 값 사이를 이어 늘린다. 그래야 묶어 계산한 경계가 계단처럼 보이지 않는다. */
function enlarge(values, w, h, cols, rows, step) {
  const result = new Float32Array(cols * rows);
  for (let y = 0; y < rows; y++) {
    const v = Math.max(0, Math.min(h - 1, (y + 0.5) / step - 0.5)), y0 = Math.floor(v), y1 = Math.min(h - 1, y0 + 1);
    for (let x = 0; x < cols; x++) {
      const u = Math.max(0, Math.min(w - 1, (x + 0.5) / step - 0.5)), x0 = Math.floor(u), x1 = Math.min(w - 1, x0 + 1);
      const top = values[y0 * w + x0] * (1 - u + x0) + values[y0 * w + x1] * (u - x0);
      const bottom = values[y1 * w + x0] * (1 - u + x0) + values[y1 * w + x1] * (u - x0);
      result[y * cols + x] = top * (1 - v + y0) + bottom * (v - y0);
    }
  }
  return result;
}

export function createSubjectFinder() {
  let last = null; // 바로 앞에 계산한 결과 { media, key, time, score, mask }

  /** 칸마다 피사체면 1, 배경이면 0. 나누지 않을 때는 null. method: 'off', 'art'(그림·글자), 'photo'(사진) */
  return function find(method, data, media, crop, cols) {
    if (method === 'off' || (method === 'photo' && !isModelReady())) return last = null;
    const rows = data.length / 4 / cols;
    const key = [method, crop.x, crop.y, crop.w, crop.h, cols, rows].join();
    const video = media.kind === 'video', time = video ? media.el.currentTime : 0;
    const same = last && last.media === media && last.key === key;
    // 움직이지 않는 사진이나 멈춘 영상은 다시 계산하지 않는다.
    if (same && !media.draw && time === last.time) return last.mask;

    const score = method === 'photo' ? scoreByModel(media, crop, cols, rows) : scoreByColor(data, cols, rows);
    // 되감거나 건너뛴 직후에는 이전 장면의 윤곽을 섞지 않는다.
    if (same && video && time > last.time && time - last.time < NEAR) {
      for (let i = 0; i < score.length; i++) score[i] = last.score[i] * KEEP + score[i] * (1 - KEEP);
    }
    const limit = method === 'photo' ? 0.5 : Math.max(MIN_CONTRAST, split(score));
    const mask = Uint8Array.from(score, v => v > limit ? 1 : 0);
    last = { media, key, time, score, mask };
    return mask;
  };
}
