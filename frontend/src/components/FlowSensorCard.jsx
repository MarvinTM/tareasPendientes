import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import Typography from '@mui/material/Typography';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import WaterIcon from '@mui/icons-material/Water';
import { formatLitres, formatRate } from '../utils/flow';

// Read-only flow sensor on the Portada: a slim row with the current rate and
// today's litres that opens the Agua module. Deliberately quieter than the
// device and camera tiles: there is nothing to switch here.
export default function FlowSensorCard({ device, onOpen }) {
  const isOffline = device.online === false;
  const status = device.sensorStatus || {};

  return (
    <Card variant="outlined" sx={{ opacity: isOffline ? 0.7 : 1 }}>
      <CardActionArea
        onClick={() => onOpen(device.id)}
        aria-label={`${device.name}: ver histórico de agua`}
        sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-start', gap: 1, px: 1.5, py: 0.75 }}
      >
        <WaterIcon color="primary" fontSize="small" />
        <Typography variant="body2" color="text.secondary" noWrap sx={{ flexShrink: 1, minWidth: 0 }}>
          {isOffline ? 'Sin conexión' : device.name}
        </Typography>
        <Box flexGrow={1} />
        <Typography variant="body2" fontWeight="medium" sx={{ whiteSpace: 'nowrap' }}>
          {formatRate(isOffline ? null : status.rateLpm)}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
          {formatLitres(status.todayLitres)} hoy
        </Typography>
        <ChevronRightIcon fontSize="small" color="action" />
      </CardActionArea>
    </Card>
  );
}
