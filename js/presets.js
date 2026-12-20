// 프리셋을 추가하려면 이 배열에 항목을 하나 더 넣으면 된다.
// values의 키는 index.html 입력 요소의 name, ramp는 글자 종류에 있는 값과 같아야 한다.

const CLASSIC = ' .:-=+*#%@';
const LETTER = ' o08B@';
const BLOCK = ' ░▒▓█';
const DOT = ' ·•●';

export const PRESETS = [
  { name: '컬러 10색',   values: { cols: 110, ramp: LETTER, mode: 'palette', pal: 10, bgColor: '#000000', con: 130, bri: 30, inv: false } },
  { name: 'PC통신',      values: { cols: 140, ramp: CLASSIC, mode: 'mono', monoColor: '#f4f7ff', bgColor: '#0a1cae', con: 130, bri: 0, inv: false } },
  { name: '레트로 초록', values: { cols: 90,  ramp: CLASSIC, mode: 'mono', monoColor: '#39ff7a', bgColor: '#000000', con: 130, bri: 0, inv: false } },
  { name: '앰버 터미널', values: { cols: 100, ramp: CLASSIC, mode: 'mono', monoColor: '#ffb000', bgColor: '#0a0600', con: 130, bri: 0, inv: false } },
  { name: '흑백 필름',   values: { cols: 170, ramp: CLASSIC, mode: 'mono', monoColor: '#e8e8e8', bgColor: '#000000', con: 115, bri: 0, inv: false } },
  { name: '포스터',      values: { cols: 110, ramp: BLOCK, mode: 'palette', pal: 10, bgColor: '#0b0b10', con: 140, bri: 0, inv: false } },
  { name: '도트 팔레트', values: { cols: 150, ramp: DOT, mode: 'palette', pal: 6, bgColor: '#0b0d10', con: 130, bri: 5, inv: false } },
  { name: '선명 컬러',   values: { cols: 200, ramp: CLASSIC, mode: 'orig', bgColor: '#000000', con: 120, bri: 0, inv: false } },
];
