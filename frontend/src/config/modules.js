import ChecklistRtlIcon from '@mui/icons-material/ChecklistRtl';
import LightbulbIcon from '@mui/icons-material/Lightbulb';
import WaterDropIcon from '@mui/icons-material/WaterDrop';
import SolarPowerIcon from '@mui/icons-material/SolarPower';
import WaterIcon from '@mui/icons-material/Water';
import PersonIcon from '@mui/icons-material/Person';
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings';
import HomeIcon from '@mui/icons-material/Home';
import VideocamIcon from '@mui/icons-material/Videocam';

// `shortLabel` is used only by the mobile bottom navigation, where seven modules
// share the screen width; everything else (drawer, page header) uses `label`.
export const modules = [
  {
    id: 'portada',
    label: 'Portada',
    icon: HomeIcon,
    path: '/portada',
    subNav: [],
  },
  {
    id: 'tareas',
    label: 'Tareas',
    icon: ChecklistRtlIcon,
    path: '/tareas',
    subNav: [
      { label: 'Tablero', path: '/tareas' },
      { label: 'Recurrentes', path: '/tareas/recurrentes' },
      { label: 'Puntuación', path: '/tareas/puntuacion' },
    ],
  },
  {
    id: 'dispositivos',
    label: 'Dispositivos',
    shortLabel: 'Aparatos',
    icon: LightbulbIcon,
    path: '/dispositivos',
    subNav: [
      { label: 'Dispositivos', path: '/dispositivos' },
      { label: 'Planes de activación', path: '/dispositivos/planes' },
    ],
  },
  {
    id: 'camaras',
    label: 'Cámaras',
    icon: VideocamIcon,
    path: '/camaras',
    subNav: [],
  },
  {
    id: 'riego',
    label: 'Riego',
    icon: WaterDropIcon,
    path: '/riego',
    subNav: [
      { label: 'Control', path: '/riego' },
      { label: 'Planes', path: '/riego/planes' },
      { label: 'Histórico de Riegos', path: '/riego/eventos' },
    ],
  },
  {
    id: 'agua',
    label: 'Agua',
    icon: WaterIcon,
    path: '/agua',
    subNav: [
      { label: 'Depósito', path: '/agua' },
    ],
  },
  {
    id: 'solar',
    label: 'Paneles Solares',
    shortLabel: 'Solar',
    icon: SolarPowerIcon,
    path: '/solar',
    subNav: [
      { label: 'Monitor', path: '/solar' },
    ],
  },
  {
    id: 'usuario',
    label: 'Usuario',
    icon: PersonIcon,
    path: '/usuario',
    subNav: [
      { label: 'Historial', path: '/usuario/historial' },
      { label: 'Configuración', path: '/usuario/configuracion' },
    ],
  },
  {
    id: 'admin',
    label: 'Administración',
    icon: AdminPanelSettingsIcon,
    path: '/admin',
    adminOnly: true,
    subNav: [
      { label: 'Usuarios', path: '/admin' },
      { label: 'Categorías', path: '/admin/categorias' },
    ],
  },
];
