import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import PtzPad from '../../../components/camera/PtzPad';

// A step that answers after `ms`, like the real round trip to the camera.
const slowStep = (ms) => vi.fn(() => new Promise(r => setTimeout(r, ms)));
const flush = async (ms) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

describe('PtzPad', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('a tap sends exactly one step', async () => {
    const onStep = slowStep(100);
    render(<PtzPad onStep={onStep} />);
    const up = screen.getByLabelText('Mover arriba');
    fireEvent.pointerDown(up);
    fireEvent.pointerUp(up);
    await flush(2000);
    expect(onStep).toHaveBeenCalledTimes(1);
    expect(onStep).toHaveBeenCalledWith('up');
  });

  it('holding repeats every 400 ms and stops on release', async () => {
    const onStep = slowStep(100);
    render(<PtzPad onStep={onStep} />);
    const right = screen.getByLabelText('Mover a la derecha');
    fireEvent.pointerDown(right);
    await flush(1250); // steps at 0, 400, 800, 1200
    expect(onStep).toHaveBeenCalledTimes(4);
    fireEvent.pointerUp(right);
    await flush(2000);
    expect(onStep).toHaveBeenCalledTimes(4);
  });

  it('never sends the next step before the previous one answered', async () => {
    const onStep = slowStep(1000);
    render(<PtzPad onStep={onStep} />);
    const left = screen.getByLabelText('Mover a la izquierda');
    fireEvent.pointerDown(left);
    await flush(2500); // answers at 1000 and 2000: steps at 0, 1000, 2000
    expect(onStep).toHaveBeenCalledTimes(3);
    fireEvent.pointerLeave(left);
    await flush(3000);
    expect(onStep).toHaveBeenCalledTimes(3);
  });

  it('stops when the window loses focus', async () => {
    const onStep = slowStep(50);
    render(<PtzPad onStep={onStep} />);
    fireEvent.pointerDown(screen.getByLabelText('Mover abajo'));
    await flush(500);
    const sent = onStep.mock.calls.length;
    fireEvent.blur(window);
    await flush(2000);
    expect(onStep).toHaveBeenCalledTimes(sent);
  });

  it('arrow keys hold and release like the buttons, but not while typing', async () => {
    const onStep = slowStep(50);
    render(<><PtzPad onStep={onStep} /><input aria-label="nombre" /></>);
    fireEvent.keyDown(window, { key: 'ArrowUp' });
    await flush(900);
    expect(onStep).toHaveBeenCalledTimes(3);
    fireEvent.keyUp(window, { key: 'ArrowUp' });
    await flush(1000);
    expect(onStep).toHaveBeenCalledTimes(3);

    fireEvent.keyDown(screen.getByLabelText('nombre'), { key: 'ArrowLeft' });
    await flush(1000);
    expect(onStep).toHaveBeenCalledTimes(3);
  });

  it('a busy answer (429) keeps holding; another error stops and is reported', async () => {
    const onError = vi.fn();
    const onStep = vi.fn()
      .mockRejectedValueOnce({ response: { status: 429 } })
      .mockRejectedValueOnce({ response: { status: 502 } })
      .mockResolvedValue({});
    render(<PtzPad onStep={onStep} onError={onError} />);
    fireEvent.pointerDown(screen.getByLabelText('Mover arriba'));
    await flush(2000);
    expect(onStep).toHaveBeenCalledTimes(2);
    expect(onError).toHaveBeenCalledWith({ response: { status: 502 } });
  });
});
