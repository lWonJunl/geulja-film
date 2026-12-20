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
        width: el.videoWidth, height: el.videoHeight,
        dispose: () => { el.pause(); el.removeAttribute('src'); el.load(); URL.revokeObjectURL(url); },
      });
    };
    el.src = url;
  });
}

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
