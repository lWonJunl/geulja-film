// renderer.js의 줄마다 실행 기록을 끼워 넣은 실행본을 만든다. 저장 영상의 그림은 이 실행본이
// 그리므로, 코드 창에서 강조하는 줄은 그 장면을 그리며 실제로 실행된 줄이다.
// 한 장면에 수만 줄이 실행되므로 일부 칸을 골라 느린 화면처럼 따라간다.

const FUNCTIONS = ['readFrame', 'toLetters', 'drawLetters'];
const MAX_STEPS = 1 << 21;
const ROWS = 3; // 그리기 단계에서 따라갈 글자 줄 수
// 따라갈 칸의 위치(가로, 세로 비율)
const SPOTS = [[0, 0], [0.62, 0.36], [0.3, 0.7]];

/**
 * 소스를 나눠 화면에 보일 줄(주석 제외)과, 기록 코드를 넣은 실행용 소스를 만든다.
 * 기록 코드 __t(n)의 n은 화면에 보이는 줄 번호다.
 */
function instrument(source) {
  const all = source.split(/\r?\n/);
  const lines = [], functions = [], labels = [];
  for (const name of FUNCTIONS) {
    const from = all.findIndex(line => line.startsWith(`function ${name}(`));
    const to = all.indexOf('}', from);
    if (from < 0 || to < 0) throw new Error(`${name} 함수를 찾을 수 없습니다.`);
    if (lines.length) lines.push('');
    const start = lines.length;
    let label = all[from + 1].replace(/^\s*\/\/\s*/, '');
    for (let i = from; i <= to; i++) {
      const line = all[i];
      const comment = line.match(/^\s*\/\/\s*(.*)$/);
      if (comment) { label = comment[1]; continue; }
      const n = lines.push(line) - 1;
      labels[n] = label;
      if (i === from) all[i] = `${line} __t(${n});`;
      // 반복문은 한 번 돌 때마다 첫 줄로 돌아온다.
      else if (/^\s*for \(/.test(line)) all[i] = `${line} __t(${n});`;
      else if (!/^\s*}/.test(line)) all[i] = `__t(${n}); ${line}`;
    }
    functions.push({ name, start, end: lines.length });
  }
  return { code: all.join('\n'), lines, functions, labels };
}

export async function loadTracer() {
  // 이 파일의 주소에 붙은 버전(?v=)을 그대로 써서 같은 버전의 renderer.js를 읽는다.
  const { search } = new URL(import.meta.url);
  const res = await fetch(new URL(`./renderer.js${search}`, import.meta.url));
  if (!res.ok) throw new Error('renderer.js를 읽을 수 없습니다.');
  const { code, lines, functions, labels } = instrument(await res.text());

  const runnable = code.replace(/from '(\.\/[^']+)'/g, (_, path) => `from '${new URL(path, import.meta.url)}'`)
    + '\nlet __t = () => {};\nexport const setTrace = f => { __t = f; };\n';
  const url = URL.createObjectURL(new Blob([runnable], { type: 'text/javascript' }));
  const { createPainter, setTrace } = await import(url).finally(() => URL.revokeObjectURL(url));

  const [read, convert, paint] = functions;
  const find = (fn, text) => lines.findIndex((line, i) => i >= fn.start && i < fn.end && line.includes(text));
  const cellLine = find(convert, 'for (');
  const rowLine = find(paint, 'for (let');

  const steps = new Uint8Array(MAX_STEPS); // 실행된 줄 번호를 순서대로
  let count = 0, convertAt = 0, paintAt = 0, colorAt = 0; // colorAt: 마지막 글자 줄. 그 뒤에 색을 입힌다
  let cells = [], rowStarts = []; // 칸·글자 줄마다 처리를 시작한 순서

  setTrace(n => {
    if (count === MAX_STEPS) return;
    if (n === cellLine) cells.push(count);
    else if (n === rowLine) { colorAt = count; if (rowStarts.length <= ROWS) rowStarts.push(count); }
    else if (n === convert.start) convertAt = count;
    else if (n === paint.start) paintAt = count;
    steps[count++] = n;
  });

  return {
    lines,
    createPainter,
    begin() { count = 0; cells = []; rowStarts = []; },

    /** 방금 그린 장면의 실행 기록에서 ratio(0~1) 위치의 줄과 처리 중이던 칸을 찾는다. */
    locate(ratio, cycle, cols, rows) {
      const spots = SPOTS.slice(0, cycle < 5 ? 1 : cycle < 9 ? 2 : 3)
        .map(([x, y]) => Math.floor(y * rows) * cols + Math.floor(x * cols));
      const endOf = cell => cells[cell + 1] ?? paintAt;
      // [시작, 끝, 시간 배분]. 배분은 보통 실행되는 줄 수에 맞춘다.
      const parts = [
        [0, convertAt, 7],
        ...spots.map((cell, i) => [i ? cells[cell] : convertAt, endOf(cell), i ? 16 : 20]),
        [paintAt, Math.min(rowStarts[ROWS] ?? colorAt, colorAt), 10],
        [colorAt, count, 7],
      ].filter(([from, to]) => to > from);
      if (!parts.length) return null;

      let left = ratio * parts.reduce((sum, part) => sum + part[2], 0);
      let part = parts.at(-1), inside = 1;
      for (const candidate of parts) {
        if (left < candidate[2]) { part = candidate; inside = left / candidate[2]; break; }
        left -= candidate[2];
      }
      const [from, to] = part;
      const step = Math.min(to - 1, from + Math.floor(inside * (to - from)));
      const line = steps[step];
      const fn = functions.find(f => line >= f.start && line < f.end);

      let cell = null;
      if (fn === convert && step >= cells[0]) {
        const index = cells[0] === undefined ? -1 : spots.find(c => step >= cells[c] && step < endOf(c));
        if (index >= 0) cell = { x: index % cols, y: Math.floor(index / cols) };
      }
      return { line, step, name: fn.name, start: fn.start, end: fn.end, label: labels[line], cell };
    },
  };
}
