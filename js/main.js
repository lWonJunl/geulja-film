// 각 모듈을 연결하고 재생 상태를 관리한다.
import { createRenderer } from './renderer.js';
import { createSettings } from './settings.js';
import { PRESETS } from './presets.js';
import { createSample } from './sample.js';
import { loadFile } from './media.js';
import { savePng } from './exporter.js';
import { createTicker } from './ticker.js';
import { createExportDialog } from './export-dialog.js';
import { isModelReady, loadModel } from './subject-model.js';

const $ = id => document.getElementById(id);
const MODEL_WAIT = '피사체를 찾는 AI 모델을 내려받는 중입니다. 처음 한 번만 받습니다.';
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
let preparing = false; // 피사체 찾기 모델을 내려받는 중인지

const setStatus = text => { $('status').textContent = text; };
const clearModelWait = () => { if ($('status').textContent === MODEL_WAIT) setStatus(''); };
const settings = createSettings(PRESETS, s => {
  dirty = true;
  // 무대가 작품 배경색을 따라가 그림이 화면에 이어져 보이게 한다.
  $('stage').style.setProperty('--art-bg', s.bgColor);
  if (s.subject === 'photo' && !isModelReady()) prepareModel();
  else clearModelWait(); // 다른 방법을 골랐으면 기다리라는 안내가 필요 없다
});
const exporter = createExportDialog({ onClose: () => { dirty = true; setPlaying(playing); } });

// ---------- 피사체 찾기 모델 ----------
async function prepareModel() {
  setStatus(MODEL_WAIT); // 받는 중에 다시 골라도 안내한다
  if (preparing) return;
  preparing = true;
  try {
    await loadModel();
    clearModelWait();
  } catch {
    // 기다리는 동안 다른 방법을 골랐으면 그 선택을 그대로 둔다.
    if (settings.read().subject === 'photo') {
      settings.turnOffSubject();
      setStatus('피사체를 찾는 AI 모델을 내려받지 못했습니다. 인터넷 연결을 확인하고 다시 골라 주세요.');
    }
  } finally {
    preparing = false;
    dirty = true;
  }
}

/** 모델이 준비되기 전에 저장하면 피사체가 나뉘지 않은 채 저장된다. 기다려야 하면 알리고 true를 돌려준다. */
function mustWaitForModel() {
  const waiting = preparing && settings.read().subject === 'photo';
  if (waiting) setStatus(MODEL_WAIT);
  return waiting;
}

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
  if (mustWaitForModel()) return;
  try {
    await savePng(out);
    setStatus('저장했습니다: geuljafilm.png');
  } catch (err) {
    setStatus(err.message);
  }
});
$('rec').addEventListener('click', () => {
  if (mustWaitForModel()) return;
  setStatus('');
  exporter.open(media, settings.read());
});
