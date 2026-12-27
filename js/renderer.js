// 사진·영상의 현재 장면을 글자로 바꿔 그린다.
//
// readFrame, toLetters, drawLetters는 저장 영상의 코드 창에 나온다. tracer.js가 줄마다
// 실행 기록을 끼워 넣으므로 이 세 함수는 한 문장을 한 줄에 쓴다.
// 안쪽 주석은 코드 창에서 빠지고, 위쪽 단계 설명으로 쓰인다.
import { createPalette } from './palette.js';
import { createSubjectFinder } from './subject.js';

const FONT = 'Consolas, "Courier New", monospace';
const SCREEN_FONT_SIZE = 12;

const small = document.createElement('canvas');
const sctx = small.getContext('2d', { willReadFrequently: true });
sctx.font = `100px ${FONT}`;
const CELL_RATIO = sctx.measureText('M').width / 100; // 글자 폭 ÷ 글자 높이

// 글자는 100px 크기로 배치하고 화면 크기에 맞춰 통째로 줄인다. 작은 글꼴은 폭이 반올림되어 줄 끝에서 칸과 어긋난다.
const EM = 100;
const CELL = EM * CELL_RATIO;
const BARS = ' ▁▂▃▄▅▆▇█';

function readFrame(media, crop, cols, rows) {
  // 프레임 읽기
  const { x, y, w, h } = crop;
  if (small.width !== cols || small.height !== rows) {
    small.width = cols;
    small.height = rows;
  }
  sctx.clearRect(0, 0, cols, rows);
  sctx.drawImage(media.el, x, y, w, h, 0, 0, cols, rows);
  return sctx.getImageData(0, 0, cols, rows);
}

function toLetters(data, cols, s, time, palette) {
  // 글자 준비하기
  const letters = new Array(data.length / 4).fill(' ');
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
    // 피사체와 배경에 다른 글자 쓰기
    const ramp = pickRamp(s, i / 4);
    const last = ramp.length - 1;
    const index = Math.round(light * last);
    letters[i / 4] = ramp[clamp(index, 0, last)];
    // 색 고르기
    setColor(data, i, s, palette);
  }
  return letters;
}

function drawLetters(layer, letters, colors, cols) {
  // 글자를 한 줄씩 그리기
  const rows = letters.length / cols;
  for (let y = 0; y < rows; y++) {
    const line = letters.slice(y * cols, (y + 1) * cols);
    writeLine(layer, line, y * EM);
  }
  // 글자에 색 입히기
  sctx.putImageData(colors, 0, 0);
  layer.globalCompositeOperation = 'source-in';
  layer.drawImage(small, 0, 0, cols * CELL, rows * EM);
}

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const hexToRgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

/** 피사체를 나누지 않으면(mask 없음) 모든 칸이 피사체용 글자를 쓴다. */
const pickRamp = (s, cell) => s.mask && !s.mask[cell] ? s.back : s.front;

/** 글자 폭이 모두 칸 폭과 같으면 한 줄을 한 번에 그린다. 아니면 칸에 맞춰 하나씩 그린다. */
function writeLine(layer, line, top) {
  if (layer.bars) {
    drawBars(layer, line, top);
    line = line.map(letter => BARS.includes(letter) ? ' ' : letter);
  }
  if (layer.evenWidth) layer.fillText(line.join(''), 0, top);
  else line.forEach((letter, x) => letter !== ' ' && layer.fillText(letter, x * CELL, top));
}

/** ▁▂▃은 글꼴마다 폭이 달라 사각형으로 그린다. 이웃한 같은 높이는 이어서 한 번에 그린다. */
function drawBars(layer, line, top) {
  for (let from = 0, to; from < line.length; from = to) {
    for (to = from + 1; line[to] === line[from];) to++;
    const height = BARS.indexOf(line[from]) / 8 * EM;
    if (height > 0) layer.fillRect(from * CELL, top + EM - height, (to - from) * CELL, height);
  }
}

/** 칸의 원본 색을 글자색으로 바꿔 적는다. 원본 색을 그대로 쓰면 불투명하게만 한다. */
function setColor(data, i, s, palette) {
  if (s.mode !== 'orig') {
    const color = s.mode === 'mono' ? s.monoRgb : palette.color(data[i], data[i + 1], data[i + 2]);
    data[i] = color[0]; data[i + 1] = color[1]; data[i + 2] = color[2];
  }
  data[i + 3] = 255;
}

function wave(x, y, time, amount) {
  if (!amount) return 0;
  return amount * 0.09 * (Math.sin(x * 0.25 + y * 0.35 - time * 3) + Math.sin(x * 0.07 - time * 1.7));
}

/** 그린 글자 수와 색 수. */
function count(letters, data) {
  const colors = new Set();
  let total = 0;
  letters.forEach((letter, k) => {
    if (letter === ' ') return;
    total++;
    colors.add(data[k * 4] << 16 | data[k * 4 + 1] << 8 | data[k * 4 + 2]);
  });
  return { letters: total, colors: colors.size };
}

const fullFrame = media => ({ x: 0, y: 0, w: media.width, h: media.height });

export function createPainter() {
  const palette = createPalette();
  const findSubject = createSubjectFinder();
  // 글자만 먼저 그려 둘 층. 색을 칸마다 바꾸며 그리지 않고 글자를 다 그린 뒤 한 번에 입혀야 빠르다.
  const layer = document.createElement('canvas').getContext('2d');

  function prepareLayer({ width, height }, ramp, left, top, size) {
    if (layer.canvas.width !== width || layer.canvas.height !== height) {
      layer.canvas.width = width;
      layer.canvas.height = height;
    }
    layer.resetTransform();
    layer.globalCompositeOperation = 'source-over';
    layer.imageSmoothingEnabled = false;
    layer.clearRect(0, 0, width, height);
    layer.setTransform(size / EM, 0, 0, size / EM, left, top);
    layer.font = `${EM}px ${FONT}`;
    layer.textBaseline = 'top';
    layer.fillStyle = '#fff'; // 색은 나중에 입힌다. 어두운 색으로 그리면 획이 얇아진다
    layer.bars = ramp.includes(BARS[1]);
    layer.evenWidth = ramp.every(letter => (layer.bars && BARS.includes(letter)) || Math.abs(layer.measureText(letter).width - CELL) < 0.1);
  }

  /** 글자 크기가 1일 때 그림이 차지하는 크기. */
  function measure(media, s, crop = fullFrame(media)) {
    // 글자 칸은 세로로 길기 때문에 칸 비율만큼 줄 수를 보정한다.
    const rows = Math.max(1, Math.round(s.cols * (crop.h / crop.w) * CELL_RATIO));
    return { rows, width: s.cols * CELL_RATIO, height: rows };
  }

  /** 그린 글자 수와 색 수를 돌려준다. */
  function paint(ctx, media, s, time, left, top, size, crop = fullFrame(media)) {
    const { rows } = measure(media, s, crop);
    const frame = readFrame(media, crop, s.cols, rows);
    const { data } = frame;
    if (s.mode === 'palette') palette.update(data, media, crop, s.pal);
    const subject = findSubject(s.subject, data, media, crop, s.cols);
    const front = [...s.ramp], back = [...s.backRamp];
    const style = {
      ...s, front, back, mask: subject,
      fx: media.kind === 'image' ? s.fx : 0, // 물결은 사진에만 넣는다
      monoRgb: s.mode === 'mono' && hexToRgb(s.monoColor),
    };
    const letters = toLetters(data, s.cols, style, time, palette);
    prepareLayer(ctx.canvas, subject ? [...front, ...back] : front, left, top, size);
    drawLetters(layer, letters, frame, s.cols);
    ctx.drawImage(layer.canvas, 0, 0);
    return count(letters, data);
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
