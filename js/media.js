// 입력 파일을 { el, kind, width, height, name, dispose } 형태로 통일한다.

export function loadFile(file) {
  if (file.type.startsWith('video/')) return loadVideo(file);
  if (file.type.startsWith('image/')) return loadImage(file);
  return Promise.reject(new Error('이 파일은 열 수 없습니다. 사진이나 영상 파일을 골라 주세요.'));
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const el = new Image();
    el.onload = () => resolve({
      el, kind: 'image', name: file.name,
      // 크기 정보가 없는 SVG는 0이 나올 수 있다.
      width: el.naturalWidth || 640, height: el.naturalHeight || 360,
      dispose: () => URL.revokeObjectURL(url),
    });
    el.onerror = () => { URL.revokeObjectURL(url); reject(new Error('사진을 열 수 없습니다. JPG나 PNG로 바꿔서 다시 열어 주세요.')); };
    el.src = url;
  });
}

function loadVideo(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement('video');
    const fail = () => {
      URL.revokeObjectURL(url);
      reject(new Error('영상을 열 수 없습니다. MP4(H.264)로 바꿔서 다시 열어 주세요.'));
    };
    el.muted = true;
    el.loop = true;
    el.playsInline = true;
    el.preload = 'auto';
    el.onerror = fail;
    el.onloadeddata = async () => {
      if (!el.videoWidth) return fail(); // 소리만 있는 파일
      el.onloadeddata = null;
      await fixDuration(el);
      el.onerror = null;
      resolve({
        el, kind: 'video', name: file.name,
        width: el.videoWidth, height: el.videoHeight, hasAudio: await hasAudio(file), canHear: canHear(el),
        dispose: () => { el.pause(); el.removeAttribute('src'); el.load(); URL.revokeObjectURL(url); },
      });
    };
    el.src = url;
  });
}

/**
 * 파일에 소리 트랙이 적혀 있는지. 소리를 풀지 못하는 브라우저는 트랙이 없다고 답하므로 파일을 직접 읽는다.
 * 알아볼 수 없는 파일은 소리가 있다고 보고 저장할 때 시도한다.
 */
async function hasAudio(file) {
  try {
    const text = async (from, to) => new TextDecoder('latin1').decode(await file.slice(from, to).arrayBuffer());
    const head = await text(0, 1 << 20);
    if (head.startsWith('\x1aE\xdf\xa3')) return /A_(OPUS|VORBIS|AAC|MPEG|FLAC|AC3|EAC3|PCM)/.test(head); // WebM, MKV
    if (head.slice(4, 8) !== 'ftyp') return true;
    // MP4, MOV는 [크기 4바이트][이름 4바이트] 상자가 이어진다. 트랙 목록은 moov 상자에 있다.
    for (let at = 0; at + 8 <= file.size;) {
      const box = new DataView(await file.slice(at, at + 16).arrayBuffer());
      const name = await text(at + 4, at + 8);
      let size = box.getUint32(0);
      if (size === 1) size = Number(box.getBigUint64(8));
      if (size === 0) size = file.size - at;
      if (size < 8) return true;
      if (name === 'moov') return /hdlr[^]{8}soun/.test(await text(at, at + size));
      at += size;
    }
  } catch { /* 아래에서 있다고 본다 */ }
  return true;
}

/** 이 브라우저가 영상의 소리를 풀 수 있는지. VS Code 안의 브라우저처럼 AAC를 풀지 못하는 곳이 있다. */
const canHear = video => !video.captureStream || video.captureStream().getAudioTracks().length > 0;

/** 브라우저로 녹화한 영상은 길이 정보가 없다. 끝으로 한 번 이동하면 길이를 알 수 있다. */
async function fixDuration(video) {
  if (Number.isFinite(video.duration)) return;
  for (const time of [1e7, 0]) {
    await new Promise(resolve => {
      video.addEventListener('seeked', resolve, { once: true });
      video.currentTime = time;
    });
  }
}
