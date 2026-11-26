// Portada tile for the cameras: one "Cámaras" tile for every camera marked
// showOnHome, opening the Cámaras module (which goes straight to the camera
// when there is only one). No video on the Portada itself.
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import VideocamIcon from '@mui/icons-material/Videocam';
import VideocamOffIcon from '@mui/icons-material/VideocamOff';

export default function CameraShortcutButton({ online = false, onOpen, compact = false }) {
  const Icon = online ? VideocamIcon : VideocamOffIcon;
  return (
    <Box sx={{ width: '100%', display: 'flex', justifyContent: 'center' }}>
      <Button
        variant="outlined"
        onClick={onOpen}
        aria-label="Ver las cámaras"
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
          Cámaras
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ fontSize: compact ? '0.65rem' : undefined, lineHeight: 1.15, textAlign: 'center' }}>
          {online ? 'Ver en directo' : 'Sin conexión'}
        </Typography>
      </Button>
    </Box>
  );
}
