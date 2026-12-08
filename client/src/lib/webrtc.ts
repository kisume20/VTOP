import { apiRequest } from './api';

export async function getIceConfig(): Promise<RTCConfiguration> {
  try {
    const res = await apiRequest<{ iceServers: RTCIceServer[] }>('/live/ice-config');
    return { iceServers: res.iceServers };
  } catch {
    return { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
  }
}

export function stopMediaStream(stream: MediaStream | null): void {
  if (!stream) return;
  stream.getTracks().forEach((t) => {
    try {
      t.stop();
    } catch {
      // ignore
    }
  });
}
