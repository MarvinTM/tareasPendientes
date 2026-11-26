// The go2rtc API on the Pi (bound to 127.0.0.1 only). go2rtc answers a
// WebRTC offer for a named stream, opening the camera's RTSP source on the
// first viewer and closing it after the last one leaves.

export const GO2RTC_API = (process.env.GO2RTC_API_URL || 'http://127.0.0.1:1984').replace(/\/+$/, '');

export function streamName(cameraId, quality) {
  return `${cameraId}_${quality}`;
}

// Posts a raw SDP offer and returns the raw SDP answer.
export async function requestWebrtcAnswer(cameraId, quality, offerSdp, {
  baseUrl = GO2RTC_API,
  fetchImpl = fetch,
  timeoutMs = 12000,
} = {}) {
  const url = `${baseUrl}/api/webrtc?src=${encodeURIComponent(streamName(cameraId, quality))}`;
  let res;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/sdp' },
      body: offerSdp,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    throw new Error(`go2rtc unreachable: ${err.message}`);
  }
  const body = await res.text();
  if (!res.ok) throw new Error(`go2rtc HTTP ${res.status}${body ? `: ${body.trim().slice(0, 200)}` : ''}`);
  if (!body.startsWith('v=')) throw new Error('go2rtc returned no SDP answer');
  return body;
}
