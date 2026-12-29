export const canFullscreen = () => typeof document !== 'undefined' && !!document.documentElement.requestFullscreen;
/** Must run inside a tap or click. Resolves to whether the exam now fills the screen. */
export async function enterFullscreen(wanted: boolean): Promise<boolean> {
  if (!wanted || !canFullscreen()) return false;
  if (document.fullscreenElement) return true;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    return true;
  } catch {
    return false;
  }
}
