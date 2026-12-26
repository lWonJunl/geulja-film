// 영상 저장 창: 옵션을 고르고, 저장될 화면을 미리 보고, 저장을 진행한다.
import { createComposer } from './composer.js';
import { createTicker } from './ticker.js';
import { canSave, canSound, recordCanvas, saveGif, GIF_FPS, GIF_MAX_SECONDS } from './exporter.js';

const $ = id => document.getElementById(id);
const GIF_SHORT = 480; // GIF는 용량이 커서 크기를 고정한다
const BAR = 16;        // 진행 막대 글자 수

export function createExportDialog({ onClose }) {
  const dialog = $('exportDialog'), form = $('exportForm'), fields = form.elements;
  const composer = createComposer($('exportCanvas'));
  let media, settings, clock = 0, last = 0;
  let dirty = true;     // 옵션이 바뀌어 바로 다시 그려야 하는지
  const isDue = createTicker();
  let saving = null;    // 저장 중이면 AbortController
  let offline = false;  // GIF는 장면을 직접 넘기므로 미리보기 재생을 멈춘다

  for (const radio of fields.format) radio.disabled = !canSave(radio.value);
  fields.format.value = ['mp4', 'webm', 'gif'].find(canSave);

  const read = () => ({
    ratio: fields.ratio.value,
    format: fields.format.value,
    short: fields.format.value === 'gif' ? GIF_SHORT : +fields.short.value,
    seconds: +fields.seconds.value,
    code: fields.code.checked,
    fill: fields.fill.checked,
    sound: !$('soundWrap').hidden && !fields.sound.disabled && fields.sound.checked,
    title: fields.title.value.trim() || '글자필름',
    fps: fields.format.value === 'gif' ? GIF_FPS : settings.fps,
  });

  function sync() {
    const { format, ratio, code } = read(), video = media.kind === 'video';
    $('shortWrap').hidden = format === 'gif';
    $('secondsWrap').hidden = video;
    $('fillWrap').hidden = ratio === 'orig';
    // 옵션이 말없이 사라지지 않게, 소리가 없는 영상에서는 끄고 이유를 알린다.
    const hasSound = video && media.hasAudio !== false;
    $('soundWrap').hidden = !(video && canSound(format));
    const canHear = media.canHear !== false;
    fields.sound.disabled = !hasSound || !canHear;
    $('titleWrap').hidden = !code;
    const notes = [];
    if (fields.format[0].disabled) notes.push('이 브라우저에서는 MP4로 저장할 수 없습니다.');
    if (format === 'gif') notes.push(`GIF는 용량을 줄이려고 ${composer.canvasSize(media, read()).join(' × ')} 크기로 저장합니다.`);
    if (video && !hasSound) notes.push('이 영상에는 소리가 없습니다.');
    else if (hasSound && format === 'gif') notes.push('GIF에는 소리를 넣을 수 없습니다.');
    else if (hasSound && !canSound(format)) notes.push('이 브라우저에서는 소리를 넣을 수 없습니다.');
    else if (hasSound && !canHear) notes.push('이 브라우저는 이 영상의 소리를 재생하지 못합니다. Chrome이나 Edge에서 열면 소리를 넣을 수 있습니다.');
    if (format === 'gif' && video && media.el.duration > GIF_MAX_SECONDS) notes.push(`영상의 처음 ${GIF_MAX_SECONDS}초만 저장합니다.`);
    $('exportNote').textContent = notes.join(' ');
    dirty = true;
  }

  function drawAt(time) {
    media.draw?.(time);
    composer.draw(media, settings, time, read());
    const { width, height } = composer.canvas;
    $('exportSize').textContent = `${width} × ${height}`;
  }

  function loop(now) {
    if (!dialog.open) return;
    requestAnimationFrame(loop);
    if (offline) return;
    if (!isDue(now, settings.fps) && !dirty) return;
    // 화면 갱신 시각(now)은 창을 연 시각보다 조금 앞설 수 있어 음수를 막는다.
    clock += Math.max(0, Math.min(0.2, (now - last) / 1000));
    last = now;
    dirty = false;
    // 영상은 원본의 재생 위치를 따라가야 되감기가 느려도 화면과 코드 표시가 어긋나지 않는다.
    drawAt(media.kind === 'video' ? media.el.currentTime : clock);
  }

  function setSaving(controller) {
    saving = controller;
    $('exportOptions').disabled = !!saving;
    $('exportStart').hidden = !!saving;
    $('exportCancel').textContent = saving ? '저장 멈추기' : '닫기';
    $('exportProgress').textContent = '';
  }

  function onProgress(ratio) {
    if (!Number.isFinite(ratio)) return;
    const done = Math.round(ratio * BAR);
    $('exportProgress').textContent = `${'■'.repeat(done)}${'□'.repeat(BAR - done)} ${Math.round(ratio * 100)}%`;
  }

  async function start() {
    const options = read();
    const controller = new AbortController();
    setSaving(controller);
    $('exportStatus').textContent = '끝날 때까지 이 탭을 열어 두세요.';
    const common = { media, seconds: options.seconds, signal: controller.signal, onProgress, sound: options.sound, fps: options.fps };
    try {
      await composer.ready;
      clock = 0;
      if (options.format === 'gif') {
        offline = true;
        await saveGif({ ...common, composer, drawAt });
      } else {
        const redraw = () => {
          clock = 0;
          drawAt(media.kind === 'video' ? media.el.currentTime : 0);
        };
        redraw();
        await recordCanvas({ ...common, canvas: composer.canvas, format: options.format, redraw });
      }
      $('exportStatus').textContent = `저장했습니다: geuljafilm.${options.format}`;
    } catch (err) {
      $('exportStatus').textContent = controller.signal.aborted ? '저장을 멈췄습니다.' : err.message;
    } finally {
      offline = false;
      setSaving(null);
    }
  }

  function cancel() {
    if (saving) saving.abort();
    else dialog.close();
  }

  form.addEventListener('input', sync);
  form.addEventListener('submit', e => { e.preventDefault(); if (!saving) start(); });
  $('exportCancel').addEventListener('click', cancel);
  dialog.addEventListener('cancel', e => { e.preventDefault(); cancel(); }); // Esc 키
  dialog.addEventListener('close', () => { saving?.abort(); onClose(); });

  return {
    get isOpen() { return dialog.open; },
    open(nextMedia, nextSettings) {
      media = nextMedia;
      settings = nextSettings;
      clock = 0;
      last = performance.now();
      if (media.kind === 'video') media.el.play().catch(() => {});
      if (fields.title.dataset.for !== media.name) {
        fields.title.value = media.name.replace(/\.[^.]+$/, '');
        fields.title.dataset.for = media.name;
      }
      $('exportStatus').textContent = '';
      setSaving(null);
      sync();
      dialog.showModal();
      requestAnimationFrame(loop);
    },
  };
}
