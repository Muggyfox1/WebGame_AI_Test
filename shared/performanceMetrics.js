function now() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

export function createPerformanceMetrics(label = 'app') {
  const metrics = {
    label,
    frameCount: 0,
    frameTimeTotal: 0,
    frameTimeMax: 0,
    lastFrameTime: 0,
    startedAt: now()
  };

  return {
    beginFrame() {
      return now();
    },
    endFrame(startTime) {
      const duration = Math.max(0, now() - startTime);
      metrics.frameCount += 1;
      metrics.frameTimeTotal += duration;
      metrics.frameTimeMax = Math.max(metrics.frameTimeMax, duration);
      metrics.lastFrameTime = duration;
      return duration;
    },
    recordFrame(duration) {
      const value = Math.max(0, Number(duration) || 0);
      metrics.frameCount += 1;
      metrics.frameTimeTotal += value;
      metrics.frameTimeMax = Math.max(metrics.frameTimeMax, value);
      metrics.lastFrameTime = value;
    },
    snapshot(extra = {}) {
      const elapsed = Math.max(1, now() - metrics.startedAt);
      return {
        label: metrics.label,
        frames: metrics.frameCount,
        fps: metrics.frameCount * 1000 / elapsed,
        frameMs: metrics.frameCount ? metrics.frameTimeTotal / metrics.frameCount : 0,
        lastFrameMs: metrics.lastFrameTime,
        maxFrameMs: metrics.frameTimeMax,
        ...extra
      };
    }
  };
}

export function formatPerformanceMetric(value, digits = 1) {
  return Number.isFinite(value) ? value.toFixed(digits) : '0.0';
}
