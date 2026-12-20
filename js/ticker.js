/**
 * 정한 초당 장면 수에 맞춰 그릴 때가 됐는지 알려 준다.
 * 그린 시각이 아니라 예정 시각에 간격을 더해 나가므로, 화면 주사율과
 * 나누어떨어지지 않는 속도(60Hz에서 25장 등)도 평균이 맞는다.
 */
export function createTicker() {
  let next = 0;
  return (now, fps) => {
    const step = 1000 / fps;
    if (now < next - 1) return false;
    // 한 장면 넘게 밀렸으면 따라잡으려 하지 않고 지금부터 다시 센다.
    next = now - next > step ? now + step : next + step;
    return true;
  };
}
