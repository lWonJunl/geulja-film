// 각 모듈을 연결하고 재생 상태를 관리한다.
import { createRenderer } from './renderer.js';
import { createSettings } from './settings.js';
import { PRESETS } from './presets.js';
import { createSample } from './sample.js';
import { loadFile } from './media.js';
import { savePng } from './exporter.js';
import { createTicker } from './ticker.js';
import { createExportDialog } from './export-dialog.js';

const $ = id => document.getElementById(id);
const PREVIEW_MS = 2000; // 영상 재생 중 스타일 미리보기를 새로 그리는 간격

const out = $('out');
const render = createRenderer(out);
const isDue = createTicker();

let media = null;
let playing = true;
let dirty = true;      // 설정이 바뀌어 다시 그려야 하는지
let lastDraw = 0;
let lastPreview = 0;
let clock = 0;         // 움직임에 쓰는 시간(초). 일시정지하면 멈춘다
let loadId = 0;        // 파일을 연달아 고르면 마지막 것만 쓴다

const settings = createSettings(PRESETS, s => {
  dirty = true;
  // 무대가 작품 배경색을 따라가 그림이 화면에 이어져 보이게 한다.
  $('stage').style.setProperty('--art-bg', s.bgColor);
});
const exporter = createExportDialog({ onClose: () => { dirty = true; setPlaying(playing); } });
const setStatus = text => { $('status').textContent = text; };

// ---------- 입력 ----------
function setPlaying(value) {
  playing = value;
  if (media.kind === 'video') {
    if (playing) media.el.play().catch(() => {});
    else media.el.pause();
  }
  $('play').textContent = playing ? '일시정지' : '재생';
  $('clock').classList.toggle('paused', !playing);
}

function useMedia(next, autoplay = true) {
  media?.dispose();
  media = next;
  clock = 0;
  dirty = true;
  $('fxWrap').hidden = media.kind !== 'image';
  $('name').textContent = media.name;
  setPlaying(autoplay);
  settings.drawPreviews(media);
  lastPreview = performance.now();
  setStatus('');
}

async function openFile(file) {
  if (!file || exporter.isOpen) return;
  const id = ++loadId;
  setStatus('파일을 여는 중입니다.');
  $('rec').disabled = true; // 여는 중에 저장 창이 뜨면 새 파일이 적용되지 않는다
  try {
    const next = await loadFile(file);
    if (id === loadId && !exporter.isOpen) useMedia(next);
    else next.dispose();
  } catch (err) {
    if (id === loadId) setStatus(err.message);
  } finally {
    if (id === loadId) $('rec').disabled = false;
  }
}

$('open').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', e => {
  openFile(e.target.files[0]);
  e.target.value = ''; // 같은 파일을 다시 골라도 change가 발생하게 한다
});

// 창 어디에 놓아도 받는다.
const setDragging = on => document.body.classList.toggle('dragging', on);
window.addEventListener('dragover', e => { e.preventDefault(); setDragging(!exporter.isOpen); });
window.addEventListener('dragleave', e => { if (!e.relatedTarget) setDragging(false); });
window.addEventListener('drop', e => {
  e.preventDefault();
  setDragging(false);
  openFile(e.dataTransfer.files[0]);
});

// ---------- 재생 루프 ----------
function loop(now) {
  requestAnimationFrame(loop);
  if (exporter.isOpen) return; // 저장 창이 대신 그린다
  const s = settings.read();
  const animated = playing && (media.kind === 'video' || media.draw || s.fx > 0);
  const due = animated && isDue(now, s.fps);
  if (!dirty && !due) return;
  // 다른 탭에 다녀와도 한 번에 건너뛰지 않도록 최대 0.2초만 더한다.
  if (animated) clock += Math.min(0.2, (now - lastDraw) / 1000);
  lastDraw = now;
  dirty = false;
  media.draw?.(clock);
  const stats = render(media, s, clock);
  $('stats').textContent = `letters ${stats.letters.toLocaleString('en-US')} · palette ${stats.colors.toLocaleString('en-US')} colors`;
  $('clock').textContent = `t ${clock.toFixed(2).padStart(5, '0')}s`;

  if (media.kind === 'video' && playing && now - lastPreview > PREVIEW_MS) {
    lastPreview = now;
    settings.drawPreviews(media);
  }
}
useMedia(createSample(), !matchMedia('(prefers-reduced-motion: reduce)').matches);
requestAnimationFrame(loop);

// ---------- 저장 ----------
$('play').addEventListener('click', () => setPlaying(!playing));
$('png').addEventListener('click', async () => {
  try {
    await savePng(out);
    setStatus('저장했습니다: geuljafilm.png');
  } catch (err) {
    setStatus(err.message);
  }
});
$('rec').addEventListener('click', () => {
  setStatus('');
  exporter.open(media, settings.read());
});
