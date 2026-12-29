export const videoId = (url: string) => /(?:youtu\.be\/|[?&]v=|shorts\/|embed\/|live\/)([\w-]{11})/.exec(url)?.[1] ?? null;
export function webAddress(value: string): URL | null {
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    return url.hostname.includes('.') ? url : null;
  } catch {
    return null;
  }
}
