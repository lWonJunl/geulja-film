// 처음 열었을 때 보이는 장면: 달이 뜬 밤바다. draw(time)이 매 장면을 다시 그린다.

const W = 640, H = 360, SEA = 232;
const MOON = { x: 430, y: 118, r: 74 };

export function createSample() {
  const el = document.createElement('canvas');
  el.width = W;
  el.height = H;
  const g = el.getContext('2d');

  const sky = g.createLinearGradient(0, 0, 0, SEA);
  sky.addColorStop(0, '#0d1440');
  sky.addColorStop(1, '#c65f7c');
  const sea = g.createLinearGradient(0, SEA, 0, H);
  sea.addColorStop(0, '#54407e');
  sea.addColorStop(1, '#101640');

  const circle = (x, y, r, color) => {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  };

  const hill = (color, peak, center, width) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(center - width, SEA);
    for (let x = -width; x <= width; x += 6) {
      const slope = Math.cos((x / width) * Math.PI / 2);
      g.lineTo(center + x, SEA - peak * slope - 6 * slope * Math.sin(x * 0.09));
    }
    g.fill();
  };

  function cloud(x, y, scale) {
    g.fillStyle = '#e9a3ad';
    for (const [dx, dy, rx, ry] of [[0, 0, 62, 9], [-22, -8, 30, 9], [20, -11, 34, 11]]) {
      g.beginPath();
      g.ellipse(x + dx * scale, y + dy * scale, rx * scale, ry * scale, 0, 0, Math.PI * 2);
      g.fill();
    }
  }

  function draw(time) {
    g.fillStyle = sky;
    g.fillRect(0, 0, W, SEA);
    circle(MOON.x, MOON.y, MOON.r, '#fff4cf');
    circle(MOON.x - 24, MOON.y - 20, 15, '#d9bd92');
    circle(MOON.x + 26, MOON.y + 8, 20, '#d9bd92');
    circle(MOON.x - 12, MOON.y + 34, 10, '#d9bd92');
    const drift = (x, speed) => (x + time * speed) % (W + 200) - 100;
    cloud(drift(300, 5), 70, 1);
    cloud(drift(60, 3), 150, 1.25);
    hill('#3a2a5e', 92, 70, 230);
    hill('#1b1638', 50, 240, 150);

    g.fillStyle = sea;
    g.fillRect(0, SEA, W, H - SEA);
    // 달빛이 물결에 부서지는 가로줄
    for (let y = SEA + 4; y < H; y += 9) {
      const depth = (y - SEA) / (H - SEA);
      const half = 26 + depth * 78 + 20 * Math.sin(y * 0.7 + time * 2.2);
      const shift = 12 * Math.sin(y * 0.31 - time * 1.4);
      g.fillStyle = depth < 0.5 ? '#ffe9b8' : '#e8b79a';
      g.fillRect(MOON.x - half + shift, y, half * 2, 4.5);
      g.fillStyle = '#7d69a8';
      for (let k = 0; k < 4; k++) {
        const x = ((k * 197 + y * 53 + time * 14) % (W + 80)) - 80;
        g.fillRect(x, y + 3, 30 + depth * 50, 3);
      }
    }
  }

  draw(0);
  return { el, kind: 'image', name: '예시 그림', width: W, height: H, draw, dispose() {} };
}
