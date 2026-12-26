// 파일로 저장: PNG, 실시간 녹화(MP4·WebM, 원본 소리 포함 가능), 장면별 변환(GIF).
import { createGif } from './gif.js';

const GIF_FRAME_MS = 80;
export const GIF_FPS = 1000 / GIF_FRAME_MS;
export const GIF_MAX_SECONDS = 10;

// MP4는 인스타그램 등에서 널리 열리는 H.264만 쓴다.
const TYPES = {
  mp4: ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.4D0028', 'video/mp4;codecs=avc1.42E028', 'video/mp4;codecs=avc1.42E01E'],
  webm: ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'],
};
const AUDIO_CODEC = { mp4: 'mp4a.40.2', webm: 'opus' };
const mimeFor = (format, sound = false) => window.MediaRecorder && TYPES[format]
  .map(t => sound && t.includes('codecs=') ? `${t},${AUDIO_CODEC[format]}` : t)
  .find(t => MediaRecorder.isTypeSupported(t));
export const canSave = format => format === 'gif' || !!mimeFor(format);
export const canSound = format => format !== 'gif' && !!window.AudioContext && !!mimeFor(format, true);

const voices = new WeakMap(); // 영상 -> 소리를 꺼내 쓰는 연결. 영상 하나에 한 번만 만들 수 있다
/**
 * 영상의 소리를 녹화용 스트림으로 꺼낸다. 스피커로는 음량 0으로만 이어 저장하는 동안 들리지 않는다.
 * 소리를 꺼내려면 음소거를 풀어야 해서, close()에서 다시 음소거한다.
 */
async function openVoice(video, fps, signal) {
  let voice = voices.get(video);
  if (!voice) {
    const context = new AudioContext();
    voice = { context, source: context.createMediaElementSource(video) };
    // 출력 끝까지 이어져 있어야 영상이 멈추지 않는다. 음량을 0으로 두어 소리는 들리지 않는다.
    const silent = context.createGain();
    silent.gain.value = 0;
    voice.source.connect(silent);
    silent.connect(context.destination);
    voices.set(video, voice);
  }
  const { context } = voice;
  await context.resume();
  // 오디오 장치가 준비되면 지연 시간을 알 수 있다. 준비 전에 녹화하면 소리와 그림이 어긋난다.
  for (let i = 0; i < 20 && !context.outputLatency; i++) await new Promise(resolve => setTimeout(resolve, 25));
  signal.throwIfAborted(); // 준비하는 동안 저장을 멈췄으면 영상의 음소거를 풀지 않는다
  // 브라우저는 스피커까지 가는 시간만큼 소리를 미리 내보내고, 그림은 평균 반 장만큼 늦게 그려진다.
  const delay = context.createDelay(1);
  delay.delayTime.value = Math.min(0.5, (context.baseLatency || 0) + (context.outputLatency || 0) + 0.5 / fps);
  const sink = context.createMediaStreamDestination();
  voice.source.connect(delay);
  delay.connect(sink);
  video.muted = false;
  return {
    tracks: sink.stream.getAudioTracks(),
    close() {
      voice.source.disconnect(delay);
      delay.disconnect();
      video.muted = true;
    },
  };
}

export async function savePng(canvas) {
  const blob = await new Promise(resolve => canvas.toBlob(resolve));
  if (!blob) throw new Error('이미지를 저장하지 못했습니다. 글자 수를 줄이고 다시 저장해 주세요.');
  download(blob, 'geuljafilm.png');
}

const whenAborted = signal => new Promise((_, reject) => {
  signal.addEventListener('abort', () => reject(signal.reason), { once: true });
});

/** 화면에 그려지는 canvas를 그대로 녹화한다. 영상은 끝까지, 사진은 seconds초. */
export async function recordCanvas({ canvas, media, format, seconds, signal, onProgress, redraw, sound, fps }) {
  const video = media.kind === 'video' ? media.el : null;
  const withSound = !!(sound && video && canSound(format));
  const mimeType = mimeFor(format, withSound);
  const aborted = whenAborted(signal);
  aborted.catch(() => {});
  let stream, timer, voice;
  try {
    if (video) {
      video.pause();
      video.loop = false;
      await seek(video, 0, signal);
    }
    if (withSound) {
      try {
        voice = await Promise.race([openVoice(video, fps, signal), aborted]);
      } catch {
        signal.throwIfAborted();
        throw new Error("영상의 소리를 가져오지 못했습니다. '원본 소리 넣기'를 끄고 다시 저장해 주세요.");
      }
    }
    redraw(); // 되감기가 끝난 시점의 장면으로 바꿔 두어야 첫 프레임이 이전 장면이 아니다
    stream = canvas.captureStream(); // 그린 장면을 빠짐없이 받는다. 속도는 그리는 쪽에서 맞춘다
    if (voice) stream = new MediaStream([...stream.getTracks(), ...voice.tracks]);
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
    voice?.close();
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
