import { jest, describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const user = { id: 'usr-1', email: 'test@test.com', name: 'Test', isApproved: true };
const jardin = { id: 'jardin', name: 'Jardín', room: 'Exterior', showOnHome: true };

const mockSend = jest.fn();
const mockAvailable = jest.fn();
const mockLogActivity = jest.fn().mockResolvedValue();
const mockLoadConfig = jest.fn();

jest.unstable_mockModule('../../services/cameraConfig.js', () => ({
  loadCameraConfig: mockLoadConfig,
  getCameras: () => mockLoadConfig().cameras,
  getCamera: id => mockLoadConfig().cameras.find(c => c.id === id) ?? null,
}));

jest.unstable_mockModule('../../services/localCommands.js', () => ({
  isLocalControlAvailable: mockAvailable,
  sendLocalCommand: mockSend,
}));

jest.unstable_mockModule('../../services/activityLog.js', () => ({
  logActivity: mockLogActivity,
  ACTIONS: {
    CAMERA_VIEWED: 'CAMERA_VIEWED',
    CAMERA_MOVED: 'CAMERA_MOVED',
    CAMERA_PRESET_USED: 'CAMERA_PRESET_USED',
    CAMERA_PRESET_SAVED: 'CAMERA_PRESET_SAVED',
    CAMERA_PRESET_DELETED: 'CAMERA_PRESET_DELETED',
  },
}));

const mockAuth = jest.fn((req, res, next) => {
  req.user = user;
  next();
});
jest.unstable_mockModule('../../middleware/auth.js', () => ({ authenticateToken: mockAuth }));

const ok = (data) => ({ delivered: true, ok: true, on: null, error: null, ...(data ? { data } : {}) });
const offer = 'v=0\r\no=- 1 1 IN IP4 0.0.0.0\r\n';

describe('Camera routes', () => {
  let app;
  let status;
  const envBackup = { ...process.env };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockLoadConfig.mockReturnValue({ cameras: [jardin], error: null });
    mockAvailable.mockReturnValue(true);
    mockSend.mockResolvedValue(ok());
    delete process.env.CAMERA_TURN_URLS;
    delete process.env.CAMERA_TURN_SECRET;
    delete process.env.CAMERA_STUN_URLS;

    const routes = await import('../../routes/cameras.js');
    routes._resetCameraRoutes();
    status = await import('../../services/cameraStatus.js');
    status._reset();
    app = express();
    app.use(express.json());
    app.use('/api/cameras', routes.default);
  });

  afterEach(() => {
    process.env = { ...envBackup };
    jest.useRealTimers();
  });

  describe('auth', () => {
    it.each([
      ['get', '/api/cameras'],
      ['get', '/api/cameras/ice'],
      ['post', '/api/cameras/jardin/webrtc'],
      ['post', '/api/cameras/jardin/step'],
      ['get', '/api/cameras/jardin/presets'],
      ['post', '/api/cameras/jardin/presets'],
      ['post', '/api/cameras/jardin/presets/1/goto'],
      ['delete', '/api/cameras/jardin/presets/1'],
    ])('%s %s requires login', async (method, path) => {
      mockAuth.mockImplementationOnce((req, res) => res.status(401).json({ error: 'Unauthorized' }));
      const res = await request(app)[method](path);
      expect(res.status).toBe(401);
      expect(mockSend).not.toHaveBeenCalled();
    });
  });

  describe('GET /api/cameras', () => {
    it('lists cameras with their state and the channel and relay flags', async () => {
      status.updateCameraStatus([
        { cameraId: 'jardin', online: true, capabilities: { ptz: true, presets: true, hd: true, audio: false } },
        { cameraId: 'cochera', online: true },
      ]);
      const res = await request(app).get('/api/cameras');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        cameras: [{
          ...jardin,
          online: true,
          capabilities: { ptz: true, presets: true, hd: true, audio: false },
          misconfigured: false,
        }],
        unlisted: ['cochera'],
        configError: null,
        localAvailable: true,
        relay: false,
      });
    });

    it('flags a camera the Pi does not report as misconfigured', async () => {
      status.updateCameraStatus([{ cameraId: 'otra', online: true }]);
      const res = await request(app).get('/api/cameras');
      expect(res.body.cameras[0]).toMatchObject({ online: false, misconfigured: true });
    });

    it('does not flag cameras before any report (e.g. after a restart)', async () => {
      const res = await request(app).get('/api/cameras');
      expect(res.body.cameras[0]).toMatchObject({ online: false, misconfigured: false });
    });

    it('passes the configuration error through', async () => {
      mockLoadConfig.mockReturnValue({ cameras: [], error: 'cameras[0]: bad' });
      const res = await request(app).get('/api/cameras');
      expect(res.body).toMatchObject({ cameras: [], configError: 'cameras[0]: bad' });
    });

    it('reports the relay when configured', async () => {
      process.env.CAMERA_TURN_URLS = 'turn:relay:3478';
      process.env.CAMERA_TURN_SECRET = 's';
      const res = await request(app).get('/api/cameras');
      expect(res.body.relay).toBe(true);
    });
  });

  describe('GET /api/cameras/ice', () => {
    it('is STUN only without a relay', async () => {
      const res = await request(app).get('/api/cameras/ice');
      expect(res.body).toEqual({ iceServers: [{ urls: ['stun:stun.l.google.com:19302'] }] });
    });

    it('adds TURN credentials for the user with a relay', async () => {
      process.env.CAMERA_TURN_URLS = 'turn:relay:3478';
      process.env.CAMERA_TURN_SECRET = 's';
      const res = await request(app).get('/api/cameras/ice');
      expect(res.body.iceServers).toHaveLength(2);
      expect(res.body.iceServers[1].username).toMatch(/^\d+:usr-1$/);
      expect(typeof res.body.iceServers[1].credential).toBe('string');
    });
  });

  describe('POST /api/cameras/:id/webrtc', () => {
    it('relays the offer and returns the answer, logging the view', async () => {
      mockSend.mockResolvedValueOnce(ok({ sdp: 'v=0 answer' }));
      const res = await request(app).post('/api/cameras/jardin/webrtc').send({ sdp: offer, quality: 'hd' });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ sdp: 'v=0 answer' });
      expect(mockSend).toHaveBeenCalledWith(
        { type: 'camera', action: 'webrtc', cameraId: 'jardin', quality: 'hd', sdp: offer },
        { resultTimeoutMs: 15000 },
      );
      expect(mockLogActivity).toHaveBeenCalledWith('usr-1', 'CAMERA_VIEWED', 'jardin', 'Jardín', { quality: 'hd' });
    });

    it('does not log a reconnect', async () => {
      mockSend.mockResolvedValueOnce(ok({ sdp: 'v=0 answer' }));
      const res = await request(app).post('/api/cameras/jardin/webrtc').send({ sdp: offer, quality: 'sd', reconnect: true });
      expect(res.status).toBe(200);
      expect(mockLogActivity).not.toHaveBeenCalled();
    });

    it('uses the configured handshake timeout', async () => {
      process.env.CAMERA_COMMAND_TIMEOUT_MS = '20000';
      mockSend.mockResolvedValueOnce(ok({ sdp: 'v=0' }));
      await request(app).post('/api/cameras/jardin/webrtc').send({ sdp: offer, quality: 'sd' });
      expect(mockSend.mock.calls[0][1]).toEqual({ resultTimeoutMs: 20000 });
    });

    it.each([
      [{ sdp: offer, quality: '4k' }],
      [{ sdp: 'hello', quality: 'sd' }],
      [{ quality: 'sd' }],
      [{ sdp: `v=0${'x'.repeat(70000)}`, quality: 'sd' }],
    ])('rejects %j', async (body) => {
      const res = await request(app).post('/api/cameras/jardin/webrtc').send(body);
      expect(res.status).toBe(400);
      expect(mockSend).not.toHaveBeenCalled();
    });

    it('502 when the Pi answers without an SDP', async () => {
      mockSend.mockResolvedValueOnce(ok({}));
      const res = await request(app).post('/api/cameras/jardin/webrtc').send({ sdp: offer, quality: 'sd' });
      expect(res.status).toBe(502);
    });
  });

  describe('command outcomes', () => {
    const step = () => request(app).post('/api/cameras/jardin/step').send({ direction: 'up' });

    it('404 for an unknown camera', async () => {
      const res = await request(app).post('/api/cameras/nope/step').send({ direction: 'up' });
      expect(res.status).toBe(404);
      expect(mockSend).not.toHaveBeenCalled();
    });

    it('503 when the Pi is not polling, decided before queueing', async () => {
      mockAvailable.mockReturnValue(false);
      const res = await step();
      expect(res.status).toBe(503);
      expect(res.body).toEqual({ error: 'local component unavailable' });
      expect(mockSend).not.toHaveBeenCalled();
    });

    it('503 when the command was not delivered', async () => {
      mockSend.mockResolvedValueOnce({ delivered: false, ok: false, error: 'not picked up' });
      expect((await step()).status).toBe(503);
    });

    it('502 with the Pi error when delivered and failed', async () => {
      mockSend.mockResolvedValueOnce({ delivered: true, ok: false, error: 'go2rtc unreachable' });
      const res = await step();
      expect(res.status).toBe(502);
      expect(res.body).toEqual({ error: 'go2rtc unreachable' });
    });

    it.each([['invalid', 400], ['unsupported', 400], ['not_found', 404], ['conflict', 409]])(
      'maps the Pi code %s to %i', async (code, httpStatus) => {
        mockSend.mockResolvedValueOnce({ delivered: true, ok: false, error: 'x', data: { code } });
        expect((await step()).status).toBe(httpStatus);
      },
    );
  });

  describe('POST /api/cameras/:id/step', () => {
    it('sends one step', async () => {
      const res = await request(app).post('/api/cameras/jardin/step').send({ direction: 'left' });
      expect(res.status).toBe(200);
      expect(mockSend).toHaveBeenCalledWith({ type: 'camera', action: 'step', cameraId: 'jardin', direction: 'left' }, undefined);
    });

    it('rejects an unknown direction', async () => {
      const res = await request(app).post('/api/cameras/jardin/step').send({ direction: 'diagonal' });
      expect(res.status).toBe(400);
    });

    it('answers 429 to a step while another is in flight, and accepts one after', async () => {
      let release;
      mockSend.mockImplementationOnce(() => new Promise(r => { release = () => r(ok()); }));
      const first = request(app).post('/api/cameras/jardin/step').send({ direction: 'up' }).then(r => r);
      await new Promise(r => setTimeout(r, 20));
      const second = await request(app).post('/api/cameras/jardin/step').send({ direction: 'up' });
      expect(second.status).toBe(429);
      release();
      expect((await first).status).toBe(200);
      const third = await request(app).post('/api/cameras/jardin/step').send({ direction: 'up' });
      expect(third.status).toBe(200);
      expect(mockSend).toHaveBeenCalledTimes(2);
    });

    it('frees the camera after a failed step', async () => {
      mockSend.mockResolvedValueOnce({ delivered: true, ok: false, error: 'x' });
      await request(app).post('/api/cameras/jardin/step').send({ direction: 'up' });
      const res = await request(app).post('/api/cameras/jardin/step').send({ direction: 'up' });
      expect(res.status).toBe(200);
    });

    it('logs movement at most once per user and camera per minute', async () => {
      const realNow = Date.now;
      let now = 1_000_000;
      Date.now = () => now;
      try {
        for (let i = 0; i < 5; i++) await request(app).post('/api/cameras/jardin/step').send({ direction: 'up' });
        expect(mockLogActivity).toHaveBeenCalledTimes(1);
        expect(mockLogActivity).toHaveBeenCalledWith('usr-1', 'CAMERA_MOVED', 'jardin', 'Jardín', null);
        now += 60000;
        await request(app).post('/api/cameras/jardin/step').send({ direction: 'up' });
        expect(mockLogActivity).toHaveBeenCalledTimes(2);
      } finally {
        Date.now = realNow;
      }
    });
  });

  describe('saved positions', () => {
    it('lists', async () => {
      mockSend.mockResolvedValueOnce(ok({ presets: [{ id: '1', name: 'Puerta' }] }));
      const res = await request(app).get('/api/cameras/jardin/presets');
      expect(res.body).toEqual({ presets: [{ id: '1', name: 'Puerta' }] });
      expect(mockSend.mock.calls[0][0]).toEqual({ type: 'camera', action: 'presets.list', cameraId: 'jardin' });
    });

    it('saves a trimmed name and logs it', async () => {
      mockSend.mockResolvedValueOnce(ok({ preset: { id: '2', name: 'Puerta' } }));
      const res = await request(app).post('/api/cameras/jardin/presets').send({ name: '  Puerta ' });
      expect(res.status).toBe(201);
      expect(res.body).toEqual({ preset: { id: '2', name: 'Puerta' } });
      expect(mockSend.mock.calls[0][0]).toMatchObject({ action: 'presets.save', name: 'Puerta' });
      expect(mockLogActivity).toHaveBeenCalledWith('usr-1', 'CAMERA_PRESET_SAVED', 'jardin', 'Jardín', { preset: 'Puerta' });
    });

    it.each([[''], ['   '], ['x'.repeat(31)], [undefined], [5]])('rejects the name %j', async (name) => {
      const res = await request(app).post('/api/cameras/jardin/presets').send({ name });
      expect(res.status).toBe(400);
      expect(mockSend).not.toHaveBeenCalled();
    });

    it('409 for a duplicate name', async () => {
      mockSend.mockResolvedValueOnce({ delivered: true, ok: false, error: 'exists', data: { code: 'conflict' } });
      const res = await request(app).post('/api/cameras/jardin/presets').send({ name: 'Puerta' });
      expect(res.status).toBe(409);
      expect(mockLogActivity).not.toHaveBeenCalled();
    });

    it('goes to a position and logs it', async () => {
      mockSend.mockResolvedValueOnce(ok({ preset: { id: '2', name: 'Puerta' } }));
      const res = await request(app).post('/api/cameras/jardin/presets/2/goto');
      expect(res.status).toBe(200);
      expect(mockSend.mock.calls[0][0]).toEqual({ type: 'camera', action: 'presets.goto', cameraId: 'jardin', presetId: '2' });
      expect(mockLogActivity).toHaveBeenCalledWith('usr-1', 'CAMERA_PRESET_USED', 'jardin', 'Jardín', { presetId: '2', preset: 'Puerta' });
    });

    it('deletes a position and logs it', async () => {
      mockSend.mockResolvedValueOnce(ok({ preset: { id: '2', name: 'Puerta' } }));
      const res = await request(app).delete('/api/cameras/jardin/presets/2');
      expect(res.status).toBe(200);
      expect(mockSend.mock.calls[0][0]).toEqual({ type: 'camera', action: 'presets.delete', cameraId: 'jardin', presetId: '2' });
      expect(mockLogActivity).toHaveBeenCalledWith('usr-1', 'CAMERA_PRESET_DELETED', 'jardin', 'Jardín', { presetId: '2', preset: 'Puerta' });
    });
  });
});
