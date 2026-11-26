import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { installFakeWebrtc, lastPc, FakePeerConnection } from '../components/camera/fakeWebrtc';

const mocks = vi.hoisted(() => ({
  listCameras: vi.fn(),
  getIceServers: vi.fn(),
  startStream: vi.fn(),
  stepCamera: vi.fn(),
  listPresets: vi.fn(),
}));

vi.mock('../../services/cameras', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, ...mocks, savePreset: vi.fn(), gotoPreset: vi.fn(), deletePreset: vi.fn() };
});

const { default: CamaraPage } = await import('../../pages/CamaraPage');

const camera = {
  id: 'jardin', name: 'Jardín', room: 'Exterior', showOnHome: true, online: true, misconfigured: false,
  capabilities: { ptz: true, presets: true, hd: true, audio: true },
};
const listing = (over = {}, cam = {}) => ({
  cameras: [{ ...camera, ...cam }], unlisted: [], configError: null, localAvailable: true, relay: false, ...over,
});

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/camaras/jardin']}>
      <ThemeProvider theme={createTheme()}>
        <Routes><Route path="/camaras/:id" element={<CamaraPage />} /></Routes>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe('CamaraPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    installFakeWebrtc();
    const store = new Map();
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: {
        getItem: k => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: k => store.delete(k),
        clear: () => store.clear(),
      },
    });
    mocks.listCameras.mockResolvedValue(listing());
    mocks.getIceServers.mockResolvedValue([{ urls: ['stun:stun.example:3478'] }]);
    mocks.startStream.mockResolvedValue('v=0\r\nanswer');
    mocks.listPresets.mockResolvedValue([]);
    mocks.stepCamera.mockResolvedValue({});
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens a receive-only session and shows the video once connected', async () => {
    renderPage();
    await waitFor(() => expect(mocks.startStream).toHaveBeenCalled());
    const pc = lastPc();
    expect(pc.config).toEqual({ iceServers: [{ urls: ['stun:stun.example:3478'] }] });
    expect(pc.transceivers).toEqual([{ kind: 'video', direction: 'recvonly' }, { kind: 'audio', direction: 'recvonly' }]);
    expect(mocks.startStream).toHaveBeenCalledWith('jardin', { sdp: 'v=0\r\noffer', quality: 'hd', reconnect: false });
    await waitFor(() => expect(pc.remoteDescription).toEqual({ type: 'answer', sdp: 'v=0\r\nanswer' }));
    expect(screen.getByLabelText('Conectando')).toBeInTheDocument();

    act(() => pc.connect());
    expect(screen.queryByLabelText('Conectando')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Mover arriba')).toBeInTheDocument();
    expect(screen.getByTestId('camera-video')).toHaveStyle({ visibility: 'visible' });
  });

  it('a quality change reopens the session as a reconnect, and remembers the choice', async () => {
    renderPage();
    await waitFor(() => expect(mocks.startStream).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(lastPc().remoteDescription).not.toBeNull());
    const first = lastPc();
    act(() => first.connect());

    fireEvent.click(screen.getByRole('button', { name: 'SD' }));
    await waitFor(() => expect(mocks.startStream).toHaveBeenCalledTimes(2));
    expect(first.closed).toBe(true);
    expect(mocks.startStream.mock.calls[1][1]).toMatchObject({ quality: 'sd', reconnect: true });
    expect(window.localStorage.getItem('camera.quality')).toBe('sd');
  });

  it('closes the connection when leaving the page', async () => {
    const { unmount } = renderPage();
    await waitFor(() => expect(lastPc()?.remoteDescription).toBeTruthy());
    const pc = lastPc();
    unmount();
    expect(pc.closed).toBe(true);
  });

  it('says the home equipment does not answer, before trying', async () => {
    mocks.listCameras.mockResolvedValue(listing({ localAvailable: false }));
    renderPage();
    expect(await screen.findByText('El equipo de casa no responde')).toBeInTheDocument();
    expect(mocks.startStream).not.toHaveBeenCalled();
  });

  it('says the camera is offline, and retries on request', async () => {
    mocks.listCameras.mockResolvedValueOnce(listing({}, { online: false })).mockResolvedValueOnce(listing());
    renderPage();
    expect(await screen.findByText('Cámara sin conexión')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(mocks.startStream).toHaveBeenCalled());
  });

  it('shows a 503 during the handshake as the home equipment not answering, with retry', async () => {
    mocks.startStream.mockRejectedValueOnce({ response: { status: 503, data: { error: 'local component unavailable' } } });
    renderPage();
    expect(await screen.findByText('El equipo de casa no responde')).toBeInTheDocument();
    expect(lastPc().closed).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(mocks.startStream).toHaveBeenCalledTimes(2));
    // The first attempt never got an answer, so the retry still counts as the view.
    expect(mocks.startStream.mock.calls[1][1].reconnect).toBe(false);
  });

  it('shows the backend error of a failed handshake', async () => {
    mocks.startStream.mockRejectedValueOnce({ response: { status: 502, data: { error: 'go2rtc unreachable' } } });
    renderPage();
    expect(await screen.findByText('No se pudo iniciar la vista: go2rtc unreachable')).toBeInTheDocument();
  });

  it('explains home-only access when no connection comes up in 10 s', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderPage();
    await waitFor(() => expect(lastPc()?.remoteDescription).toBeTruthy());
    await act(async () => { vi.advanceTimersByTime(10000); });
    expect(screen.getByText('No se pudo conectar. La cámara solo está disponible desde la wifi de casa.')).toBeInTheDocument();
    expect(lastPc().closed).toBe(true);
  });

  it('with a relay configured, a failed connection is a plain retryable failure', async () => {
    mocks.listCameras.mockResolvedValue(listing({ relay: true }));
    renderPage();
    await waitFor(() => expect(lastPc()?.remoteDescription).toBeTruthy());
    act(() => lastPc().fail());
    expect(screen.getByText('No se pudo conectar')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });

  it('a connection lost while playing says so', async () => {
    renderPage();
    await waitFor(() => expect(lastPc()?.remoteDescription).toBeTruthy());
    act(() => lastPc().connect());
    act(() => lastPc().fail());
    expect(screen.getByText('Se perdió la conexión con la cámara')).toBeInTheDocument();
  });

  it('hides the arrows and positions when the camera reports neither', async () => {
    mocks.listCameras.mockResolvedValue(listing({}, { capabilities: { ptz: false, presets: false, hd: true, audio: false } }));
    renderPage();
    await waitFor(() => expect(lastPc()?.remoteDescription).toBeTruthy());
    act(() => lastPc().connect());
    expect(screen.queryByLabelText('Mover arriba')).not.toBeInTheDocument();
    expect(screen.queryByText('Guardar posición')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Activar sonido')).not.toBeInTheDocument();
  });

  it('stops after the idle prompt runs out, and resumes as a reconnect', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderPage();
    await waitFor(() => expect(lastPc()?.remoteDescription).toBeTruthy());
    act(() => lastPc().connect());
    await act(async () => { vi.advanceTimersByTime(5 * 60 * 1000); });
    expect(screen.getByText('¿Sigues ahí?')).toBeInTheDocument();
    await act(async () => { vi.advanceTimersByTime(30000); });
    expect(screen.getByText('Vista detenida')).toBeInTheDocument();
    expect(lastPc().closed).toBe(true);
    // Let the prompt's closing transition finish (it hides the page meanwhile).
    await act(async () => { vi.advanceTimersByTime(1000); });

    fireEvent.click(await screen.findByRole('button', { name: 'Reanudar' }));
    await waitFor(() => expect(mocks.startStream).toHaveBeenCalledTimes(2));
    expect(mocks.startStream.mock.calls[1][1].reconnect).toBe(true);
  });

  it('stops after the page has been hidden for 30 s', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderPage();
    await waitFor(() => expect(lastPc()?.remoteDescription).toBeTruthy());
    act(() => lastPc().connect());
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await act(async () => { vi.advanceTimersByTime(30000); });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    expect(screen.getByText('Vista detenida al salir de la página')).toBeInTheDocument();
    expect(FakePeerConnection.instances.every(pc => pc.closed)).toBe(true);
  });

  it('away from home (relayed) switches to SD once, shows it, and does not remember it', async () => {
    mocks.listCameras.mockResolvedValue(listing({ relay: true }));
    renderPage();
    await waitFor(() => expect(lastPc()?.remoteDescription).toBeTruthy());
    lastPc().relayed = true;
    act(() => lastPc().connect());
    expect(await screen.findByText('Fuera de casa: calidad SD para ahorrar datos')).toBeInTheDocument();
    await waitFor(() => expect(mocks.startStream).toHaveBeenCalledTimes(2));
    expect(mocks.startStream.mock.calls[1][1]).toMatchObject({ quality: 'sd', reconnect: true });
    expect(window.localStorage.getItem('camera.quality')).toBeNull();

    // The reopened SD session is relayed too: the badge stays.
    await waitFor(() => expect(lastPc().remoteDescription).toBeTruthy());
    lastPc().relayed = true;
    act(() => lastPc().connect());
    expect(await screen.findByText('Vía servidor')).toBeInTheDocument();

    // Choosing HD again is respected: no second automatic switch.
    fireEvent.click(screen.getByRole('button', { name: 'HD' }));
    await waitFor(() => expect(mocks.startStream).toHaveBeenCalledTimes(3));
    expect(mocks.startStream.mock.calls[2][1].quality).toBe('hd');
    await waitFor(() => expect(lastPc().remoteDescription).toBeTruthy());
    lastPc().relayed = true;
    act(() => lastPc().connect());
    await screen.findByText('Vía servidor');
    expect(mocks.startStream).toHaveBeenCalledTimes(3);
  });

  it('on the home Wi-Fi (direct) shows no relay badge and keeps HD', async () => {
    renderPage();
    await waitFor(() => expect(lastPc()?.remoteDescription).toBeTruthy());
    act(() => lastPc().connect());
    await act(async () => {});
    expect(screen.queryByText('Vía servidor')).not.toBeInTheDocument();
    expect(mocks.startStream).toHaveBeenCalledTimes(1);
  });
});
