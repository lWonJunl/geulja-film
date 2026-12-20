// 저장 영상의 코드 창. 실행 기록이 가리키는 줄을 강조하고 따라간다.

const FILE = 'renderer.js';
const FONT = 'Consolas, "Cascadia Mono", "Malgun Gothic", monospace';
const EDGE = 2;    // 강조 줄이 위아래 끝에서 이만큼 안쪽에 머물게 한다
const FOLLOW = 9;  // 클수록 빨리 따라간다

const COLORS = { keyword: '#c99bf5', string: '#a5d6a0', number: '#f0b27a', call: '#82b7ff', text: '#d5dae6' };
const TOKEN = /(?<string>'[^']*'|`[^`]*`)|(?<keyword>\b(?:function|const|let|for|of|if|return|continue|new)\b)|(?<number>\b\d[\d.]*\b)|(?<call>[A-Za-z_]\w*(?=\())|[A-Za-z_]\w*|\s+|./g;

const tokenize = line => [...line.matchAll(TOKEN)].map(m => ({
  text: m[0],
  color: COLORS[Object.keys(m.groups).find(k => m.groups[k] !== undefined) ?? 'text'],
}));

export function createCodeView() {
  const cache = new Map(); // 줄 -> 토큰
  let scroll = 0, lastTime = 0;

  function follow(target, time) {
    const dt = time - lastTime;
    lastTime = time;
    // 처음이거나 되감겼으면 바로 옮긴다.
    scroll = dt < 0 || dt > 1 ? target : scroll + (target - scroll) * (1 - Math.exp(-dt * FOLLOW));
  }

  /** unit: 화면 짧은 변의 1%, at: tracer.locate()의 결과 */
  function draw(ctx, { x, y, w, h }, unit, { lines, at, time, fps }) {
    const size = unit * 2.7, row = size * 1.55, bar = unit * 7, pad = unit * 2;
    ctx.save();
    ctx.textBaseline = 'middle';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, unit * 2);
    ctx.fillStyle = '#10131a';
    ctx.fill();
    ctx.clip();

    // 제목 줄
    ctx.fillStyle = '#1a1e28';
    ctx.fillRect(x, y, w, bar);
    ctx.font = `bold ${unit * 2.8}px ${FONT}`;
    ctx.fillStyle = '#e9ecf4';
    ctx.fillText(FILE, x + pad * 1.4, y + bar / 2);
    ctx.font = `${unit * 2.6}px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillStyle = '#98a0b3';
    const label = `recording · ${fps} fps`;
    ctx.fillText(label, x + w - pad * 1.4, y + bar / 2);
    ctx.fillStyle = time % 1 < 0.6 ? '#ff5a5a' : '#6b2c33';
    ctx.beginPath();
    ctx.arc(x + w - pad * 1.4 - ctx.measureText(label).width - unit * 2, y + bar / 2, unit * 0.9, 0, Math.PI * 2);
    ctx.fill();

    if (at) {
      const top = y + bar + pad * 0.6, visible = Math.floor((h - bar - pad) / row);
      const { start, end } = at;
      let target = Math.min(at.line - EDGE, Math.max(scroll, at.line - visible + 1 + EDGE));
      target = Math.max(start, Math.min(target, Math.max(start, end - visible)));
      follow(target, time);

      ctx.beginPath();
      ctx.rect(x, y + bar, w, h - bar);
      ctx.clip();
      ctx.font = `${size}px ${FONT}`;
      for (let i = Math.max(0, Math.floor(scroll) - 1); i < Math.min(lines.length, scroll + visible + 2); i++) {
        const rowY = top + (i - scroll) * row, middle = rowY + row / 2;
        const active = i === at.line;
        if (active) {
          ctx.fillStyle = '#1c3a6b';
          ctx.fillRect(x, rowY, w, row);
        }
        ctx.globalAlpha = i >= start && i < end ? 1 : 0.32;
        ctx.textAlign = 'right';
        ctx.fillStyle = active ? '#ffffff' : '#667087';
        ctx.fillText(i + 1, x + unit * 5.5, middle);
        ctx.textAlign = 'left';
        let cursor = x + unit * 8;
        if (!cache.has(lines[i])) cache.set(lines[i], tokenize(lines[i]));
        for (const { text, color } of cache.get(lines[i])) {
          ctx.fillStyle = color;
          ctx.fillText(text, cursor, middle);
          cursor += ctx.measureText(text).width;
        }
        ctx.globalAlpha = 1;
      }
    }
    ctx.restore();
  }

  return { draw };
}
