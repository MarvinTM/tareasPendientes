import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

const mocks = vi.hoisted(() => ({ listCameras: vi.fn() }));
vi.mock('../../services/cameras', async (importOriginal) => ({ ...(await importOriginal()), ...mocks }));
const { default: CamarasPage } = await import('../../pages/CamarasPage');

const cam = (id, over = {}) => ({
  id, name: id.toUpperCase(), room: 'Exterior', online: true, misconfigured: false,
  capabilities: { ptz: true, presets: true, hd: true, audio: true }, ...over,
});

function Where() {
  const location = useLocation();
  return <div data-testid="where">{location.pathname}</div>;
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/portada', '/camaras']} initialIndex={1}>
      <Routes>
        <Route path="/camaras" element={<CamarasPage />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('CamarasPage', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows one tile per camera with its state, and opens one', async () => {
    mocks.listCameras.mockResolvedValue({
      cameras: [cam('jardin'), cam('patio', { online: false }), cam('cochera', { misconfigured: true })],
      unlisted: [], configError: null, localAvailable: true, relay: false,
    });
    renderPage();
    expect(await screen.findByText('JARDIN')).toBeInTheDocument();
    expect(screen.getByText('En línea')).toBeInTheDocument();
    expect(screen.getByText('Sin conexión')).toBeInTheDocument();
    expect(screen.getByText('Sin configurar en casa')).toBeInTheDocument();
    fireEvent.click(screen.getByText('PATIO'));
    expect(screen.getByTestId('where')).toHaveTextContent('/camaras/patio');
  });

  it('opens the only camera directly', async () => {
    mocks.listCameras.mockResolvedValue({
      cameras: [cam('jardin')], unlisted: [], configError: null, localAvailable: true, relay: false,
    });
    renderPage();
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/camaras/jardin'));
  });

  it('says when the home equipment does not answer', async () => {
    mocks.listCameras.mockResolvedValue({
      cameras: [cam('a'), cam('b')], unlisted: [], configError: null, localAvailable: false, relay: false,
    });
    renderPage();
    expect(await screen.findByText('El equipo de casa no responde')).toBeInTheDocument();
    expect(screen.getAllByText('Equipo de casa sin respuesta')).toHaveLength(2);
  });

  it('shows a configuration error, an empty list, and cameras only the Pi knows', async () => {
    mocks.listCameras.mockResolvedValue({
      cameras: [], unlisted: ['garaje'], configError: 'cameras[0]: bad', localAvailable: true, relay: false,
    });
    renderPage();
    expect(await screen.findByText(/no es válida: cameras\[0\]: bad/)).toBeInTheDocument();
    expect(screen.getByText(/garaje/)).toBeInTheDocument();
  });

  it('says when there are no cameras', async () => {
    mocks.listCameras.mockResolvedValue({ cameras: [], unlisted: [], configError: null, localAvailable: true, relay: false });
    renderPage();
    expect(await screen.findByText('No hay cámaras configuradas.')).toBeInTheDocument();
  });
});
