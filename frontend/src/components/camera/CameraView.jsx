// The video of one camera, its connection states, and the SD/HD, sound and
// fullscreen controls. `overlay` (the arrows) is drawn over the video while
// it plays; `footer` (saved positions) goes under it, or over its bottom edge
// in fullscreen.
//
// Fullscreen uses the element Fullscreen API where it exists; iPhone Safari
// only offers it for a bare <video>, which would hide the arrows, so there it
// falls back to covering the viewport with CSS.
import { useCallback, useEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import IconButton from '@mui/material/IconButton';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import VolumeOffIcon from '@mui/icons-material/VolumeOff';
import VolumeUpIcon from '@mui/icons-material/VolumeUp';
import FullscreenIcon from '@mui/icons-material/Fullscreen';
import FullscreenExitIcon from '@mui/icons-material/FullscreenExit';
import ReplayIcon from '@mui/icons-material/Replay';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import CloudIcon from '@mui/icons-material/Cloud';

function Message({ children, action }) {
  return (
    <Box
      role="status"
      sx={{
        position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center', gap: 1.5, p: 2, textAlign: 'center', color: 'common.white',
      }}
    >
      <Typography>{children}</Typography>
      {action}
    </Box>
  );
}

export default function CameraView({
  status, error, stream, stopReason, relayed = false,
  quality, onQualityChange, hd = true, audio = true,
  onRetry, onResume, notice, overlay, footer,
}) {
  const videoRef = useRef(null);
  const frameRef = useRef(null);
  const [muted, setMuted] = useState(true);
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  const [cssFullscreen, setCssFullscreen] = useState(false);
  const fullscreen = nativeFullscreen || cssFullscreen;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = stream ?? null;
    if (stream) video.play?.()?.catch?.(() => {});
  }, [stream]);

  useEffect(() => {
    const onChange = () => setNativeFullscreen(document.fullscreenElement === frameRef.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => {
    if (!cssFullscreen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setCssFullscreen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cssFullscreen]);

  const toggleSound = () => {
    const video = videoRef.current;
    const next = !muted;
    setMuted(next);
    if (video) {
      video.muted = next;
      if (!next) video.play?.()?.catch?.(() => {});
    }
  };

  const toggleFullscreen = useCallback(() => {
    const el = frameRef.current;
    if (fullscreen) {
      if (document.fullscreenElement) document.exitFullscreen?.();
      setCssFullscreen(false);
      return;
    }
    if (el?.requestFullscreen) {
      el.requestFullscreen().catch(() => setCssFullscreen(true));
    } else {
      setCssFullscreen(true);
    }
  }, [fullscreen]);

  let message = null;
  if (notice) {
    message = <Message action={notice.action}>{notice.text}</Message>;
  } else if (status === 'failed') {
    message = (
      <Message action={onRetry && <Button variant="contained" startIcon={<ReplayIcon />} onClick={onRetry}>Reintentar</Button>}>
        {error}
      </Message>
    );
  } else if (status === 'stopped') {
    message = (
      <Message action={onResume && <Button variant="contained" startIcon={<PlayArrowIcon />} onClick={onResume}>Reanudar</Button>}>
        {stopReason === 'hidden' ? 'Vista detenida al salir de la página' : 'Vista detenida'}
      </Message>
    );
  }

  return (
    <Box
      ref={frameRef}
      sx={{
        bgcolor: 'common.black',
        borderRadius: fullscreen ? 0 : 1,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        ...(cssFullscreen ? { position: 'fixed', inset: 0, zIndex: 1400 } : {}),
        ...(nativeFullscreen ? { width: '100%', height: '100%' } : {}),
      }}
    >
      <Box sx={{ position: 'relative', width: '100%', flex: fullscreen ? 1 : 'none', aspectRatio: fullscreen ? 'auto' : '16 / 9', minHeight: 0 }}>
        <Box
          component="video"
          ref={videoRef}
          data-testid="camera-video"
          autoPlay
          playsInline
          muted={muted}
          sx={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block', visibility: status === 'playing' ? 'visible' : 'hidden' }}
        />
        {status === 'connecting' && !notice && (
          <Box sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <CircularProgress sx={{ color: 'common.white' }} aria-label="Conectando" />
          </Box>
        )}
        {message}
        {status === 'playing' && !notice && overlay}
        {status === 'playing' && relayed && (
          <Chip
            size="small"
            icon={<CloudIcon />}
            label="Vía servidor"
            title="Fuera de casa: el vídeo pasa por el servidor"
            sx={{ position: 'absolute', top: 8, left: 8, bgcolor: 'rgba(0,0,0,0.55)', color: 'common.white', '& .MuiChip-icon': { color: 'common.white' } }}
          />
        )}
      </Box>

      <Box
        sx={{
          display: 'flex', alignItems: 'center', gap: 1, px: 1, py: 0.5,
          bgcolor: fullscreen ? 'rgba(0,0,0,0.6)' : 'grey.900', color: 'common.white',
        }}
      >
        {hd && (
          <ToggleButtonGroup
            size="small"
            exclusive
            value={quality}
            onChange={(e, v) => v && onQualityChange?.(v)}
            aria-label="Calidad"
            sx={{ '& .MuiToggleButton-root': { color: 'grey.300', borderColor: 'grey.700', py: 0.25 }, '& .Mui-selected': { color: 'common.white !important' } }}
          >
            <ToggleButton value="sd">SD</ToggleButton>
            <ToggleButton value="hd">HD</ToggleButton>
          </ToggleButtonGroup>
        )}
        <Box flexGrow={1} />
        {audio && (
          <Tooltip title={muted ? 'Activar sonido' : 'Silenciar'}>
            <IconButton aria-label={muted ? 'Activar sonido' : 'Silenciar'} onClick={toggleSound} sx={{ color: 'common.white' }}>
              {muted ? <VolumeOffIcon /> : <VolumeUpIcon />}
            </IconButton>
          </Tooltip>
        )}
        <Tooltip title={fullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}>
          <IconButton aria-label={fullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'} onClick={toggleFullscreen} sx={{ color: 'common.white' }}>
            {fullscreen ? <FullscreenExitIcon /> : <FullscreenIcon />}
          </IconButton>
        </Tooltip>
      </Box>

      {footer && (
        <Box sx={fullscreen ? { bgcolor: 'rgba(255,255,255,0.92)', px: 1 } : { bgcolor: 'background.paper', px: 0 }}>
          {footer}
        </Box>
      )}
    </Box>
  );
}
