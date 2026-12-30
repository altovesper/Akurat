/** Next compiles this file for the edge runtime too, so everything that needs Node stays behind this exact condition. */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startClockwork } = await import('./lib/clockwork');
    startClockwork();
  }
}
