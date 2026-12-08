// Pomodoro timer emits remaining seconds and a completed-session event.
export function createFocusTimer(onTick, onComplete, durationSeconds = 25 * 60) {
  let remaining = durationSeconds;
  let intervalId = null;
  let running = false;

  function tick() {
    remaining -= 1;
    onTick(remaining);
    if (remaining <= 0) {
      pause();
      onComplete(durationSeconds);
    }
  }

  function start() {
    if (running) return;
    if (remaining <= 0) remaining = durationSeconds;
    running = true;
    intervalId = window.setInterval(tick, 1000);
    onTick(remaining);
  }

  function pause() {
    if (intervalId !== null) window.clearInterval(intervalId);
    intervalId = null;
    running = false;
  }

  function reset() {
    pause();
    remaining = durationSeconds;
    onTick(remaining);
  }

  function finish() {
    const elapsed = durationSeconds - remaining;
    pause();
    remaining = durationSeconds;
    onTick(remaining);
    if (elapsed > 0) onComplete(elapsed);
    return elapsed;
  }

  return {
    start,
    pause,
    reset,
    finish,
    isRunning: () => running,
    getRemaining: () => remaining
  };
}

export function formatDuration(seconds) {
  const minutes = Math.floor(Math.max(0, seconds) / 60);
  const remainder = Math.max(0, seconds) % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}
