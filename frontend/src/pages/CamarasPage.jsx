// The cameras declared in backend/config/cameras.json, one tile each. No video
// here. With a single camera the page opens it directly, replacing this
// history entry so Back does not bounce into the camera again.
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Grid from '@mui/material/Grid';
import Typography from '@mui/material/Typography';
import VideocamIcon from '@mui/icons-material/Videocam';
import VideocamOffIcon from '@mui/icons-material/VideocamOff';
import { listCameras, PI_UNREACHABLE } from '../services/cameras';

export function cameraStateLabel(camera, localAvailable) {
  if (camera.misconfigured) return { label: 'Sin configurar en casa', color: 'warning' };
  if (!localAvailable) return { label: 'Equipo de casa sin respuesta', color: 'default' };
  return camera.online ? { label: 'En línea', color: 'success' } : { label: 'Sin conexión', color: 'default' };
}

export default function CamarasPage() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      const result = await listCameras();
      if (result.cameras.length === 1 && !result.configError) {
        navigate(`/camaras/${result.cameras[0].id}`, { replace: true });
        return;
      }
      setData(result);
      setError(null);
    } catch {
      setError('No se pudieron cargar las cámaras');
    }
  }, [navigate]);

  useEffect(() => { load(); }, [load]);

  return (
    <Box sx={{ flex: 1, overflowY: 'auto', minHeight: 0 }}>
      <Typography variant="h4" component="h1" mb={2}>Cámaras</Typography>
      {error && <Alert severity="error">{error}</Alert>}
      {!data && !error && <Box display="flex" justifyContent="center" py={4}><CircularProgress /></Box>}
      {data?.configError && (
        <Alert severity="error" sx={{ mb: 2 }}>La configuración de cámaras no es válida: {data.configError}</Alert>
      )}
      {data && !data.localAvailable && data.cameras.length > 0 && (
        <Alert severity="warning" sx={{ mb: 2 }}>{PI_UNREACHABLE}</Alert>
      )}
      {data && data.cameras.length === 0 && !data.configError && (
        <Card sx={{ p: 2 }}><Typography color="text.secondary">No hay cámaras configuradas.</Typography></Card>
      )}
      {data && data.cameras.length > 0 && (
        <Grid container spacing={2}>
          {data.cameras.map(camera => {
            const state = cameraStateLabel(camera, data.localAvailable);
            const Icon = camera.online && data.localAvailable ? VideocamIcon : VideocamOffIcon;
            return (
              <Grid item xs={12} sm={6} md={4} key={camera.id}>
                <Card>
                  <CardActionArea onClick={() => navigate(`/camaras/${camera.id}`)} sx={{ p: 2 }}>
                    <Box display="flex" alignItems="center" gap={1.5}>
                      <Icon color={camera.online ? 'primary' : 'disabled'} sx={{ fontSize: 40 }} />
                      <Box minWidth={0} flexGrow={1}>
                        <Typography variant="h6" noWrap>{camera.name}</Typography>
                        {camera.room && <Typography variant="body2" color="text.secondary" noWrap>{camera.room}</Typography>}
                      </Box>
                      <Chip size="small" label={state.label} color={state.color} />
                    </Box>
                  </CardActionArea>
                </Card>
              </Grid>
            );
          })}
        </Grid>
      )}
      {data?.unlisted?.length > 0 && (
        <Alert severity="info" sx={{ mt: 2 }}>
          El equipo de casa tiene cámaras que la aplicación no muestra: {data.unlisted.join(', ')}
        </Alert>
      )}
    </Box>
  );
}
