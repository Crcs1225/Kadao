/** A short two-note alert. Browsers may block audio until the page has been clicked once. */
export function chime() {
  try {
    const ctx = new window.AudioContext();
    [0, 0.25].forEach((t, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = i === 0 ? 880 : 1175;
      gain.gain.setValueAtTime(0.15, ctx.currentTime + t);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.2);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + t);
      osc.stop(ctx.currentTime + t + 0.22);
    });
    setTimeout(() => void ctx.close(), 1000);
  } catch {
    // No audio available: what is on the page is the alert.
  }
}
