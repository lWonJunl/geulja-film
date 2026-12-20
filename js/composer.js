// 저장할 화면을 구성한다: 정보 줄, 작품, 코드 창을 정한 비율과 해상도에 배치한다.
import { createPainter } from './renderer.js';
import { loadTracer } from './tracer.js';
import { createCodeView } from './code-view.js';

const RATIOS = { '9:16': 9 / 16, '1:1': 1, '16:9': 16 / 9 };
const FONT = 'Consolas, "Cascadia Mono", "Malgun Gothic", monospace';
const INFO = 15;       // 정보 줄 높이(짧은 변의 %)
const CODE = 66;       // 코드 창 높이(짧은 변의 %)
const VIDEO_CYCLE = 8; // 영상에서 실행 기록을 한 번 따라가는 시간(초). 더 짧은 영상은 그 길이에 맞춘다

const isLight = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 140;
};

export function createComposer(canvas) {
  const ctx = canvas.getContext('2d');
  const codeView = createCodeView();
  const plain = createPainter();
  let tracer = null, traced = null; // 실행을 기록하며 그리는 같은 코드
  const ready = loadTracer().then(result => {
    tracer = result;
    traced = tracer.createPainter();
  }).catch(err => console.warn('실행 기록을 쓸 수 없어 코드 창을 비웁니다.', err));

  /** ratio: 'orig' 또는 RATIOS의 키, short: 짧은 변 픽셀 수 */
  function canvasSize(media, { ratio, short, code }) {
    let aspect = RATIOS[ratio] ?? media.width / media.height;
    // 그림대로 저장할 때는 아래로 늘려 정보 줄과 코드 창 자리를 만든다.
    if (ratio === 'orig' && code) aspect = 1 / (1 / aspect + (INFO + CODE) / 100);
    let w = aspect >= 1 ? short * aspect : short;
    let h = aspect >= 1 ? short : short / aspect;
    const fit = Math.min(1, short * 16 / 9 / Math.max(w, h));
    const even = v => Math.max(2, Math.round(v * fit / 2) * 2); // H.264는 짝수 크기만 받는다
    return [even(w), even(h)];
  }

  function layout(W, H, code) {
    const unit = Math.min(W, H) / 100;
    if (!code) return { unit, art: { x: 0, y: 0, w: W, h: H } };
    const info = INFO * unit, gap = 3 * unit;
    if (W > H * 1.2) {
      const split = Math.round(W * 0.54);
      return {
        unit,
        art: { x: 0, y: info, w: split, h: H - info },
        panel: { x: split + gap, y: info, w: W - split - gap * 2, h: H - info - gap },
      };
    }
    const height = Math.min(CODE * unit, H * 0.42);
    return {
      unit,
      art: { x: 0, y: info, w: W, h: H - info - height - gap },
      panel: { x: gap, y: H - height, w: W - gap * 2, h: height - gap },
    };
  }

  /** 자리를 빈틈없이 채우도록 장면의 가운데를 자를 범위. */
  function coverCrop(media, area) {
    const target = area.w / area.h, { width, height } = media;
    const w = Math.min(width, height * target), h = Math.min(height, width / target);
    return { x: (width - w) / 2, y: (height - h) / 2, w, h };
  }

  function draw(media, s, time, options) {
    const [W, H] = canvasSize(media, options);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    ctx.fillStyle = s.bgColor;
    ctx.fillRect(0, 0, W, H);
    const { unit, art, panel } = layout(W, H, options.code);

    const tracing = panel && tracer;
    const painter = tracing ? traced : plain;
    const fill = options.fill && options.ratio !== 'orig';
    const crop = fill ? coverCrop(media, art) : undefined;
    const margin = fill || options.ratio === 'orig' ? 0 : unit * 4;
    const one = painter.measure(media, s, crop);
    const byWidth = (art.w - margin * 2) / one.width, byHeight = (art.h - margin * 2) / one.height;
    const size = fill ? Math.max(byWidth, byHeight) : Math.min(byWidth, byHeight);
    ctx.save();
    ctx.beginPath();
    ctx.rect(art.x, art.y, art.w, art.h);
    ctx.clip();
    const left = art.x + (art.w - one.width * size) / 2, top = art.y + (art.h - one.height * size) / 2;
    if (tracing) tracer.begin();
    const stats = painter.paint(ctx, media, s, time, left, top, size, crop);
    const cycle = media.kind === 'video' ? Math.min(VIDEO_CYCLE, media.el.duration || VIDEO_CYCLE) : options.seconds;
    const at = tracing ? tracer.locate((time % cycle) / cycle, cycle, s.cols, one.rows) : null;
    if (at?.cell) {
      const cellW = size * one.width / s.cols;
      drawMarker(left + at.cell.x * cellW, top + at.cell.y * size, cellW, size, unit);
    }
    ctx.restore();

    if (panel) {
      drawInfo(W, unit, s, stats, at, time, options.title);
      codeView.draw(ctx, panel, unit, { lines: tracer?.lines ?? [], at, time, fps: options.fps });
    }
  }

  /** 지금 줄이 처리하는 칸. */
  function drawMarker(x, y, w, h, unit) {
    const pad = unit * 0.7;
    ctx.lineWidth = unit * 0.9;
    ctx.strokeStyle = '#000000';
    ctx.strokeRect(x - pad, y - pad, w + pad * 2, h + pad * 2);
    ctx.lineWidth = unit * 0.45;
    ctx.strokeStyle = '#ffffff';
    ctx.strokeRect(x - pad, y - pad, w + pad * 2, h + pad * 2);
  }

  function drawInfo(W, unit, s, stats, at, time, title) {
    const strong = isLight(s.bgColor) ? '#10131a' : '#f3f5fa', weak = isLight(s.bgColor) ? '#4a5063' : '#98a0b3';
    const left = unit * 4.5, right = W - unit * 4.5;
    const clock = `t ${time.toFixed(2).padStart(5, '0')}s`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.font = `bold ${unit * 3.4}px ${FONT}`;
    ctx.fillStyle = isLight(s.bgColor) ? '#137a3a' : '#7fe79a';
    ctx.fillText(clock, right, unit * 4.5);
    const clockW = ctx.measureText(clock).width;
    ctx.beginPath();
    ctx.arc(right - clockW - unit * 2.4, unit * 4.4, unit, 0, Math.PI * 2);
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = strong;
    ctx.font = `bold ${unit * 3.8}px ${FONT}`;
    ctx.fillText(shorten(title, right - clockW - unit * 6 - left), left, unit * 4.5);
    ctx.fillStyle = weak;
    ctx.font = `${unit * 2.8}px ${FONT}`;
    if (at) ctx.fillText(`stage ${at.name}()  ${at.label}`, left, unit * 8.6);
    ctx.fillText(`letters ${stats.letters.toLocaleString('en-US')} · palette ${stats.colors.toLocaleString('en-US')} colors`, left, unit * 12.2);
  }

  function shorten(text, max) {
    if (ctx.measureText(text).width <= max) return text;
    while (text && ctx.measureText(`${text}…`).width > max) text = text.slice(0, -1);
    return `${text}…`;
  }

  return { canvas, ctx, draw, canvasSize, ready };
}
