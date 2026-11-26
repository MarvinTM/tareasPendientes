// Portada tile for a camera with showOnHome: opens its live view. No video on
// the Portada itself (out of scope in the plan).
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import VideocamIcon from '@mui/icons-material/Videocam';
import VideocamOffIcon from '@mui/icons-material/VideocamOff';

export default function CameraShortcutButton({ camera, available = true, onOpen, compact = false }) {
  const online = camera.online && available;
  const Icon = online ? VideocamIcon : VideocamOffIcon;
  return (
    <Box sx={{ width: '100%', display: 'flex', justifyContent: 'center' }}>
      <Button
        variant="outlined"
        onClick={() => onOpen(camera.id)}
        aria-label={`Ver la cámara ${camera.name}`}
        sx={{
          width: compact ? 140 : { xs: 160, sm: '100%' },
          height: compact ? 140 : { xs: 160, sm: 'auto' },
          minHeight: compact ? 140 : { xs: 160, sm: 230 },
          aspectRatio: '1 / 1',
          display: 'flex',
          flexDirection: 'column',
          gap: compact ? 0.25 : { xs: 0.5, sm: 1 },
          justifyContent: 'center',
          textTransform: 'none',
        }}
      >
        <Icon sx={{ fontSize: compact ? 40 : { xs: 48, sm: 58 } }} />
        <Typography fontWeight="bold" sx={{ fontSize: compact ? '0.85rem' : { xs: '1rem', sm: '1.25rem' }, lineHeight: 1.15, textAlign: 'center' }}>
          {camera.name}
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ fontSize: compact ? '0.65rem' : undefined, lineHeight: 1.15, textAlign: 'center' }}>
          {online ? 'Ver en directo' : 'Sin conexión'}
        </Typography>
      </Button>
    </Box>
  );
}
