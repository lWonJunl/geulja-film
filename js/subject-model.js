// 사진에서 사람을 찾는 AI 모델(구글 MediaPipe의 selfie segmenter).
// 고른 사람만 내려받도록 처음 쓸 때 불러온다. 사진과 영상은 보내지 않고 이 기기에서 계산한다.
// 1.0.0부터는 사용 통계를 구글로 보내므로, 보내지 않는 마지막 버전을 쓴다. 올리기 전에 꼭 확인한다.
const LIBRARY = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite';
const SIZE = 256; // 모델이 받는 그림의 한 변

let model = null, loading = null;
const input = document.createElement('canvas');
input.width = input.height = SIZE;
const ctx = input.getContext('2d');

export const isModelReady = () => !!model;

/** 여러 번 불러도 한 번만 내려받는다. 실패하면 다음에 다시 시도한다. */
export function loadModel() {
  loading ??= (async () => {
    const { ImageSegmenter } = await import(`${LIBRARY}/vision_bundle.mjs`);
    model = await ImageSegmenter.createFromOptions({
      wasmLoaderPath: `${LIBRARY}/wasm/vision_wasm_internal.js`,
      wasmBinaryPath: `${LIBRARY}/wasm/vision_wasm_internal.wasm`,
    }, {
      baseOptions: { modelAssetPath: MODEL },
      runningMode: 'IMAGE',
      outputCategoryMask: false,
      outputConfidenceMasks: true,
    });
  })().catch(err => { loading = null; throw err; });
  return loading;
}

/** 칸마다 피사체일 가능성(0~1). */
export function scoreByModel(media, crop, cols, rows) {
  ctx.clearRect(0, 0, SIZE, SIZE);
  ctx.drawImage(media.el, crop.x, crop.y, crop.w, crop.h, 0, 0, SIZE, SIZE);
  const result = model.segment(input);
  const mask = result.confidenceMasks.at(-1), { width, height } = mask;
  const values = mask.getAsFloat32Array();
  const score = new Float32Array(cols * rows);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const from = Math.floor((y + 0.5) / rows * height) * width + Math.floor((x + 0.5) / cols * width);
    score[y * cols + x] = values[from];
  }
  result.close();
  return score;
}
