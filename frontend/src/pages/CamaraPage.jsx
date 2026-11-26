// Live view of one camera: video, arrows, saved positions
// (docs/plans/tapo-camera.md, 3.7). The stream starts on arrival and stops on
// leaving the page, after 30 s hidden, or after 5 idle minutes.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Snackbar from '@mui/material/Snackbar';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ReplayIcon from '@mui/icons-material/Replay';
import CameraView from '../components/camera/CameraView';
import PtzPad from '../components/camera/PtzPad';
import PresetBar from '../components/camera/PresetBar';
import { useCameraStream } from '../hooks/useCameraStream';
import { useViewTimeouts } from '../hooks/useViewTimeouts';
import { listCameras, stepCamera, cameraErrorMessage, PI_UNREACHABLE } from '../services/cameras';

const QUALITY_KEY = 'camera.quality';

function readQuality(fallback) {
  try {
    const q = window.localStorage.getItem(QUALITY_KEY);
    return q === 'sd' || q === 'hd' ? q : fallback;
  } catch {
    return fallback;
  }
}

function writeQuality(q) {
  try {
    window.localStorage.setItem(QUALITY_KEY, q);
  } catch {
    // Private mode or blocked storage: the choice just is not remembered.
  }
}

export default function CamaraPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const theme = useTheme();
  const narrow = useMediaQuery(theme.breakpoints.down('sm'));
  const [info, setInfo] = useState(null); // { camera, localAvailable, relay, count }
  const [loadError, setLoadError] = useState(null);
  const [quality, setQuality] = useState(() => readQuality(narrow ? 'sd' : 'hd'));
  const [toast, setToast] = useState(null);

  const stream = useCameraStream(id, { quality, relay: info?.relay ?? false });
  const { start, stop, status, relayed } = stream;

  // Away from home the video is relayed by the server, and its traffic is
  // paid for: drop to SD once per visit. Choosing HD afterwards is respected,
  // and this switch is not remembered as the device's preference.
  const relaySwitched = useRef(false);
  useEffect(() => {
    if (!relayed || relaySwitched.current) return;
    relaySwitched.current = true;
    if (quality === 'hd') {
      setQuality('sd');
      setToast('Fuera de casa: calidad SD para ahorrar datos');
    }
  }, [relayed, quality]);

  const ready = Boolean(info?.camera && info.localAvailable && info.camera.online && !info.camera.misconfigured);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const data = await listCameras();
      const camera = data.cameras.find(c => c.id === id) ?? null;
      setInfo({ camera, localAvailable: data.localAvailable, relay: data.relay, count: data.cameras.length });
    } catch (err) {
      setLoadError(cameraErrorMessage(err, 'No se pudo cargar la cámara'));
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  // Start once the camera is known to be reachable.
  useEffect(() => {
    if (ready && status === 'idle') start();
  }, [ready, status, start]);

  const { promptLeft, keepWatching } = useViewTimeouts({
    active: status === 'playing' || status === 'connecting',
    onStop: stop,
  });

  const changeQuality = (q) => {
    setQuality(q);
    writeQuality(q);
  };

  const showError = useCallback((message) => setToast(message), []);
  const onStep = useCallback((direction) => stepCamera(id, direction), [id]);
  const onStepError = useCallback((err) => showError(cameraErrorMessage(err, 'No se pudo mover la cámara')), [showError]);

  const retryAll = async () => {
    await load();
  };

  if (loadError) {
    return <Alert severity="error" action={<Button color="inherit" onClick={load}>Reintentar</Button>}>{loadError}</Alert>;
  }
  if (!info) {
    return <Box display="flex" justifyContent="center" py={4}><CircularProgress /></Box>;
  }
  if (!info.camera) {
    return (
      <Alert severity="warning" action={<Button color="inherit" onClick={() => navigate('/camaras')}>Volver</Button>}>
        Esta cámara no existe.
      </Alert>
    );
  }

  const { camera } = info;
  let notice = null;
  if (!info.localAvailable) notice = PI_UNREACHABLE;
  else if (camera.misconfigured) notice = 'La cámara no está configurada en el equipo de casa';
  else if (!camera.online) notice = 'Cámara sin conexión';
  const noticeProps = notice && {
    text: notice,
    action: <Button variant="contained" startIcon={<ReplayIcon />} onClick={retryAll}>Reintentar</Button>,
  };

  return (
    <Box sx={{ flex: 1, overflowY: 'auto', minHeight: 0 }}>
      <Box display="flex" alignItems="center" gap={1} mb={1.5}>
        {info.count > 1 && (
          <IconButton aria-label="Volver a las cámaras" onClick={() => navigate('/camaras')} edge="start">
            <ArrowBackIcon />
          </IconButton>
        )}
        <Box minWidth={0}>
          <Typography variant="h5" component="h1" noWrap>{camera.name}</Typography>
          {camera.room && <Typography variant="body2" color="text.secondary" noWrap>{camera.room}</Typography>}
        </Box>
      </Box>

      <Box sx={{ maxWidth: 1100, mx: 'auto' }}>
        <CameraView
          {...stream}
          quality={quality}
          onQualityChange={changeQuality}
          hd={camera.capabilities.hd}
          audio={camera.capabilities.audio}
          onRetry={start}
          onResume={start}
          notice={noticeProps}
          overlay={camera.capabilities.ptz && <PtzPad onStep={onStep} onError={onStepError} />}
          footer={camera.capabilities.presets && !notice && <PresetBar cameraId={camera.id} onError={showError} />}
        />
      </Box>

      <Dialog open={promptLeft !== null} onClose={keepWatching}>
        <DialogTitle>¿Sigues ahí?</DialogTitle>
        <DialogContent>
          <DialogContentText>La vista se detendrá en {promptLeft} s.</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => stop('idle')}>Detener</Button>
          <Button variant="contained" onClick={keepWatching} autoFocus>Seguir viendo</Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={toast !== null}
        autoHideDuration={5000}
        onClose={() => setToast(null)}
        message={toast}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        sx={{ bottom: { xs: 80, md: 24 } }}
      />
    </Box>
  );
}
