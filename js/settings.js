// 설정 패널: 입력값 읽기, 값 표시, 프리셋 적용과 미리보기.
import { createRenderer } from './renderer.js';

const $ = id => document.getElementById(id);
const THUMB_COLS = 48;
const LABELS = {
  cols: v => v, pal: v => v, bri: v => v, fx: v => v, fps: v => v,
  con: v => (v / 100).toFixed(2),
};

/** 입력 요소의 값(0~100 단위)을 렌더러가 쓰는 값으로 바꾼다. */
const normalize = v => ({
  cols: +v.cols, ramp: v.ramp, mode: v.mode, pal: +v.pal,
  monoColor: v.monoColor, bgColor: v.bgColor,
  bri: v.bri / 100, con: v.con / 100, inv: v.inv,
  fps: +v.fps, fx: v.fx / 100,
  subject: v.subject, backRamp: v.backRamp,
});

export function createSettings(presets, onChange) {
  const form = $('settings');
  const fields = form.elements;
  const box = $('presets');
  let current;

  function sync() {
    for (const id in LABELS) $(id + 'V').textContent = LABELS[id](fields[id].value);
    for (const el of form.querySelectorAll('[data-mode]')) el.hidden = el.dataset.mode !== fields.mode.value;
    $('backWrap').hidden = fields.subject.value === 'off';
    const raw = { inv: fields.inv.checked };
    for (const id of ['cols', 'ramp', 'mode', 'pal', 'monoColor', 'bgColor', 'bri', 'con', 'fps', 'fx', 'subject', 'backRamp']) raw[id] = fields[id].value;
    current = normalize(raw);
    onChange(current);
  }

  function highlight(active) {
    for (const item of items) item.button.setAttribute('aria-pressed', item === active);
  }

  function apply(item) {
    for (const [id, value] of Object.entries(item.preset.values)) {
      if (fields[id].type === 'checkbox') fields[id].checked = value;
      else fields[id].value = value;
    }
    highlight(item);
    sync();
  }

  const items = presets.map(preset => {
    const button = document.createElement('button');
    const canvas = document.createElement('canvas');
    const label = document.createElement('span');
    button.type = 'button';
    label.textContent = preset.name;
    button.append(canvas, label);
    box.append(button);
    const item = { preset, button, render: createRenderer(canvas) };
    button.addEventListener('click', () => apply(item));
    return item;
  });

  form.addEventListener('submit', e => e.preventDefault());
  form.addEventListener('input', e => {
    // 프리셋에 들어 있는 값을 직접 바꾸면 선택을 푼다.
    if (e.target.name in presets[0].values || e.target.name === 'pal') highlight(null);
    if (e.target.name) sync();
  });
  apply(items[0]);

  return {
    read: () => current,
    /** 피사체 나누기를 끈다. */
    turnOffSubject() { fields.subject.value = 'off'; sync(); },
    /** 지금 열린 파일이 각 스타일에서 어떻게 보이는지 그린다. */
    drawPreviews(media) {
      for (const { preset, render } of items) {
        render(media, normalize({ pal: 10, fps: 20, fx: 0, subject: 'off', backRamp: ' ', ...preset.values, cols: THUMB_COLS }), 0);
      }
    },
  };
}
