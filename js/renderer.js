// 사진·영상의 현재 장면을 글자로 바꿔 그린다.
//
// readFrame, toLetters, drawLetters는 저장 영상의 코드 창에 나온다. tracer.js가 줄마다
// 실행 기록을 끼워 넣으므로 이 세 함수는 한 문장을 한 줄에 쓴다.
// 안쪽 주석은 코드 창에서 빠지고, 위쪽 단계 설명으로 쓰인다.
import { createPalette } from './palette.js';

const FONT = 'Consolas, "Courier New", monospace';
const SCREEN_FONT_SIZE = 12;

const small = document.createElement('canvas');
const sctx = small.getContext('2d', { willReadFrequently: true });
sctx.font = `100px ${FONT}`;
const CELL_RATIO = sctx.measureText('M').width / 100; // 글자 폭 ÷ 글자 높이

function readFrame(media, crop, cols, rows) {
  // 프레임 읽기
  const { x, y, w, h } = crop;
  if (small.width !== cols || small.height !== rows) {
    small.width = cols;
    small.height = rows;
  }
  sctx.clearRect(0, 0, cols, rows);
  sctx.drawImage(media.el, x, y, w, h, 0, 0, cols, rows);
  return sctx.getImageData(0, 0, cols, rows).data;
}

function toLetters(data, cols, s, time, palette) {
  // 글자 준비하기
  const groups = new Map();
  const ramp = [...s.ramp];
  const last = ramp.length - 1;
  for (let i = 0; i < data.length; i += 4) {
    // 픽셀 읽기
    if (data[i + 3] < 128) continue;
    const x = (i / 4) % cols;
    const y = Math.floor(i / 4 / cols);
    const r = data[i], g = data[i + 1], b = data[i + 2];
    // 밝기 구하기
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    let light = (luma / 255 - 0.5) * s.con + 0.5;
    light += s.bri + wave(x, y, time, s.fx);
    if (s.inv) light = 1 - light;
    // 글자 고르기
    const index = Math.round(light * last);
    const letter = ramp[clamp(index, 0, last)];
    if (letter === ' ') continue;
    // 색 고르기
    const color = pickColor(r, g, b, s, palette);
    if (!groups.has(color)) groups.set(color, []);
    groups.get(color).push(letter, x, y);
  }
  return groups;
}

function drawLetters(ctx, groups, left, top, size) {
  // 화면에 그리기
  ctx.font = `${size}px ${FONT}`;
  ctx.textBaseline = 'top';
  for (const [color, list] of groups) {
    ctx.fillStyle = color;
    for (let k = 0; k < list.length; k += 3) {
      const x = left + list[k + 1] * size * CELL_RATIO;
      const y = top + list[k + 2] * size;
      ctx.fillText(list[k], x, y);
    }
  }
}

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

function pickColor(r, g, b, s, palette) {
  if (s.mode === 'mono') return s.monoColor;
  if (s.mode === 'orig') return `rgb(${r},${g},${b})`;
  return palette.color(r, g, b);
}

function wave(x, y, time, amount) {
  if (!amount) return 0;
  return amount * 0.09 * (Math.sin(x * 0.25 + y * 0.35 - time * 3) + Math.sin(x * 0.07 - time * 1.7));
}

const fullFrame = media => ({ x: 0, y: 0, w: media.width, h: media.height });

export function createPainter() {
  const palette = createPalette();

  /** 글자 크기가 1일 때 그림이 차지하는 크기. */
  function measure(media, s, crop = fullFrame(media)) {
    // 글자 칸은 세로로 길기 때문에 칸 비율만큼 줄 수를 보정한다.
    const rows = Math.max(1, Math.round(s.cols * (crop.h / crop.w) * CELL_RATIO));
    return { rows, width: s.cols * CELL_RATIO, height: rows };
  }

  /** 그린 글자 수와 색 수를 돌려준다. */
  function paint(ctx, media, s, time, left, top, size, crop = fullFrame(media)) {
    const { rows } = measure(media, s, crop);
    const data = readFrame(media, crop, s.cols, rows);
    if (s.mode === 'palette') palette.update(data, media, crop, s.pal);
    const still = media.kind === 'image' ? s : { ...s, fx: 0 }; // 물결은 사진에만 넣는다
    const groups = toLetters(data, s.cols, still, time, palette);
    drawLetters(ctx, groups, left, top, size);
    let letters = 0;
    for (const list of groups.values()) letters += list.length / 3;
    return { letters, colors: groups.size };
  }

  return { measure, paint };
}

/** 화면에 보이는 캔버스용: 글자 수에 맞춰 캔버스 크기를 바꾼다. */
export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const painter = createPainter();
  return function render(media, s, time) {
    const { width, height } = painter.measure(media, s);
    const W = Math.round(width * SCREEN_FONT_SIZE), H = height * SCREEN_FONT_SIZE;
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    ctx.fillStyle = s.bgColor;
    ctx.fillRect(0, 0, W, H);
    return painter.paint(ctx, media, s, time, 0, 0, SCREEN_FONT_SIZE);
  };
}
