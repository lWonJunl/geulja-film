// 파일로 저장: PNG, 실시간 녹화(MP4·WebM), 장면별 변환(GIF).
import { createGif } from './gif.js';

const GIF_FRAME_MS = 80;
export const GIF_FPS = 1000 / GIF_FRAME_MS;
export const GIF_MAX_SECONDS = 10;

// MP4는 인스타그램 등에서 널리 열리는 H.264만 쓴다.
const TYPES = {
  mp4: ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.4D0028', 'video/mp4;codecs=avc1.42E028', 'video/mp4;codecs=avc1.42E01E'],
  webm: ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'],
};
const mimeFor = format => window.MediaRecorder && TYPES[format].find(t => MediaRecorder.isTypeSupported(t));
export const canSave = format => format === 'gif' || !!mimeFor(format);

export async function savePng(canvas) {
  const blob = await new Promise(resolve => canvas.toBlob(resolve));
  if (!blob) throw new Error('이미지를 저장하지 못했습니다. 글자 수를 줄이고 다시 저장해 주세요.');
  download(blob, 'geuljafilm.png');
}

const whenAborted = signal => new Promise((_, reject) => {
  signal.addEventListener('abort', () => reject(signal.reason), { once: true });
});

/** 화면에 그려지는 canvas를 그대로 녹화한다. 영상은 끝까지, 사진은 seconds초. */
export async function recordCanvas({ canvas, media, format, seconds, signal, onProgress, redraw }) {
  const mimeType = mimeFor(format);
  const video = media.kind === 'video' ? media.el : null;
  const aborted = whenAborted(signal);
  aborted.catch(() => {});
  let stream, timer;
  try {
    if (video) {
      video.pause();
      video.loop = false;
      await seek(video, 0, signal);
    }
    redraw(); // 되감기가 끝난 시점의 장면으로 바꿔 두어야 첫 프레임이 이전 장면이 아니다
    stream = canvas.captureStream(); // 그린 장면을 빠짐없이 받는다. 속도는 그리는 쪽에서 맞춘다
    const recorder = new MediaRecorder(stream, {
      mimeType, videoBitsPerSecond: Math.min(canvas.width, canvas.height) > 800 ? 16e6 : 8e6,
    });
    const chunks = [];
    recorder.ondataavailable = e => e.data.size && chunks.push(e.data);
    const failed = new Promise((_, reject) => {
      recorder.onerror = () => reject(new Error('영상을 저장하지 못했습니다. 해상도나 글자 수를 낮추고 다시 저장해 주세요.'));
    });
    const stopped = new Promise(resolve => { recorder.onstop = resolve; });
    failed.catch(() => {});
    const broken = video ? whenBroken(video, signal) : failed;
    broken.catch(() => {});

    recorder.start();
    const started = performance.now();
    timer = setInterval(() => {
      onProgress(Math.min(1, video ? video.currentTime / video.duration : (performance.now() - started) / (seconds * 1000)));
    }, 200);
    const finished = video
      ? new Promise(resolve => video.addEventListener('ended', resolve, { once: true }))
      : new Promise(resolve => setTimeout(resolve, seconds * 1000));
    try {
      if (video) await Promise.race([video.play(), broken, aborted]);
      await Promise.race([finished, failed, broken, aborted]);
    } finally {
      if (recorder.state !== 'inactive') recorder.stop();
    }
    await Promise.race([stopped, failed]);
    signal.throwIfAborted(); // 녹화를 마무리하는 동안 멈춰도 저장하지 않는다
    download(new Blob(chunks, { type: mimeType.split(';')[0] }), `geuljafilm.${format}`);
  } finally {
    clearInterval(timer);
    stream?.getTracks().forEach(track => track.stop());
    if (video) {
      video.loop = true;
      video.play().catch(() => {});
    }
  }
}

/** 장면을 하나씩 그려 GIF로 만든다. drawAt(초)은 composer.canvas를 그 시각의 장면으로 바꾼다. */
export async function saveGif({ composer, media, seconds, drawAt, signal, onProgress }) {
  const video = media.kind === 'video' ? media.el : null;
  const length = video ? Math.min(video.duration, GIF_MAX_SECONDS) : seconds;
  const frames = Math.max(1, Math.round(length * 1000 / GIF_FRAME_MS));
  let gif = null;
  video?.pause();
  try {
    for (let i = 0; i < frames; i++) {
      signal.throwIfAborted();
      const time = i * GIF_FRAME_MS / 1000;
      if (video) await seek(video, Math.min(time, video.duration - 0.01), signal);
      drawAt(time);
      const { width, height } = composer.canvas;
      gif ??= createGif(width, height, GIF_FRAME_MS);
      gif.addFrame(composer.ctx.getImageData(0, 0, width, height));
      onProgress((i + 1) / frames);
      await new Promise(resolve => setTimeout(resolve)); // 화면이 멈추지 않게 쉬어 간다
    }
    signal.throwIfAborted(); // 마지막 장면 뒤에 멈춰도 저장하지 않는다
    download(gif.finish(), 'geuljafilm.gif');
  } finally {
    video?.play().catch(() => {});
  }
}

const whenBroken = (video, signal) => new Promise((_, reject) => {
  const fail = () => reject(new Error('영상을 끝까지 읽지 못했습니다. 파일을 다시 열고 저장해 주세요.'));
  if (video.error) fail();
  else video.addEventListener('error', fail, { once: true, signal });
});

/** 영상 위치를 옮긴다. 기다리는 중에도 취소와 읽기 오류에 바로 반응한다. */
async function seek(video, time, signal) {
  signal.throwIfAborted();
  if (Math.abs(video.currentTime - time) < 0.001) return;
  const done = new AbortController(); // 끝나면 남은 이벤트 등록을 정리한다
  try {
    await new Promise((resolve, reject) => {
      const once = { once: true, signal: done.signal };
      video.addEventListener('seeked', resolve, once);
      signal.addEventListener('abort', () => reject(signal.reason), once);
      whenBroken(video, done.signal).catch(reject);
      video.currentTime = time;
    });
  } finally {
    done.abort();
  }
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
