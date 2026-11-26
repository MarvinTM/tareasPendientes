import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mocks = vi.hoisted(() => ({
  listPresets: vi.fn(), savePreset: vi.fn(), gotoPreset: vi.fn(), deletePreset: vi.fn(),
}));
vi.mock('../../../services/cameras', async (importOriginal) => ({ ...(await importOriginal()), ...mocks }));
const { default: PresetBar } = await import('../../../components/camera/PresetBar');

describe('PresetBar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listPresets.mockResolvedValue([{ id: '1', name: 'Puerta' }, { id: '2', name: 'Piscina' }]);
    mocks.gotoPreset.mockResolvedValue({});
    mocks.deletePreset.mockResolvedValue({});
    mocks.savePreset.mockResolvedValue({ id: '3', name: 'Huerto' });
  });

  it('lists the positions and moves to one on tap', async () => {
    render(<PresetBar cameraId="jardin" />);
    fireEvent.click(await screen.findByText('Puerta'));
    await waitFor(() => expect(mocks.gotoPreset).toHaveBeenCalledWith('jardin', '1'));
  });

  it('reports a failed move', async () => {
    const onError = vi.fn();
    mocks.gotoPreset.mockRejectedValueOnce({ response: { status: 503 } });
    render(<PresetBar cameraId="jardin" onError={onError} />);
    fireEvent.click(await screen.findByText('Puerta'));
    await waitFor(() => expect(onError).toHaveBeenCalledWith('El equipo de casa no responde'));
  });

  it('saves a new position with a trimmed name and reloads the list', async () => {
    const user = userEvent.setup();
    render(<PresetBar cameraId="jardin" />);
    await user.click(await screen.findByRole('button', { name: /Guardar posición/ }));
    await user.type(screen.getByLabelText('Nombre'), '  Huerto ');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mocks.savePreset).toHaveBeenCalledWith('jardin', 'Huerto'));
    expect(mocks.listPresets).toHaveBeenCalledTimes(2);
  });

  it('refuses a duplicate or too long name before sending', async () => {
    const user = userEvent.setup();
    render(<PresetBar cameraId="jardin" />);
    await user.click(await screen.findByRole('button', { name: /Guardar posición/ }));
    await user.type(screen.getByLabelText('Nombre'), 'puerta');
    expect(screen.getByText('Ya hay una posición con ese nombre')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();
    await user.clear(screen.getByLabelText('Nombre'));
    await user.type(screen.getByLabelText('Nombre'), 'x'.repeat(31));
    expect(screen.getByText('Máximo 30 caracteres')).toBeInTheDocument();
    expect(mocks.savePreset).not.toHaveBeenCalled();
  });

  it('explains the camera\'s position limit', async () => {
    const user = userEvent.setup();
    mocks.savePreset.mockRejectedValueOnce({ response: { status: 409, data: { error: 'the camera holds at most 8 positions' } } });
    render(<PresetBar cameraId="jardin" />);
    await user.click(await screen.findByRole('button', { name: /Guardar posición/ }));
    await user.type(screen.getByLabelText('Nombre'), 'Nueva');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('La cámara admite como máximo 8 posiciones guardadas')).toBeInTheDocument();
  });

  it('deletes a position after confirmation, from the edit toggle', async () => {
    const user = userEvent.setup();
    render(<PresetBar cameraId="jardin" />);
    await user.click(await screen.findByRole('button', { name: 'Editar posiciones' }));
    await user.click(screen.getByText('Piscina'));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('¿Eliminar la posición «Piscina»?')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Eliminar' }));
    await waitFor(() => expect(mocks.deletePreset).toHaveBeenCalledWith('jardin', '2'));
    expect(mocks.gotoPreset).not.toHaveBeenCalled();
  });

  it('a long press enters edit mode instead of moving', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(<PresetBar cameraId="jardin" />);
      const chip = await screen.findByText('Puerta');
      fireEvent.pointerDown(chip);
      vi.advanceTimersByTime(700);
      fireEvent.pointerUp(chip);
      fireEvent.click(chip);
      expect(await screen.findByRole('button', { name: 'Terminar edición' })).toBeInTheDocument();
      expect(mocks.gotoPreset).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('says when there are no positions', async () => {
    mocks.listPresets.mockResolvedValueOnce([]);
    render(<PresetBar cameraId="jardin" />);
    expect(await screen.findByText('Sin posiciones guardadas')).toBeInTheDocument();
  });
});
