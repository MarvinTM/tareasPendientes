// Saved positions under the video: a tap moves the camera there. "Guardar
// posición" stores the current orientation under a name. Deleting is behind
// an edit toggle (desktop) or a long press (touch), with confirmation.
// Positions live on the camera itself (plan 3.5), so this list is the camera's.
import { useCallback, useEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import AddLocationAltIcon from '@mui/icons-material/AddLocationAlt';
import EditIcon from '@mui/icons-material/Edit';
import DoneIcon from '@mui/icons-material/Done';
import { listPresets, savePreset, gotoPreset, deletePreset, cameraErrorMessage } from '../../services/cameras';

export const PRESET_NAME_MAX = 30;
const LONG_PRESS_MS = 600;

function saveErrorMessage(err) {
  if (err?.response?.status === 409) {
    const limit = String(err.response.data?.error ?? '').match(/at most (\d+)/);
    return limit
      ? `La cámara admite como máximo ${limit[1]} posiciones guardadas`
      : 'Ya hay una posición con ese nombre';
  }
  return cameraErrorMessage(err, 'No se pudo guardar la posición');
}

export default function PresetBar({ cameraId, onError }) {
  const [presets, setPresets] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [moving, setMoving] = useState(null);
  const [editing, setEditing] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [name, setName] = useState('');
  const [saveError, setSaveError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const pressTimer = useRef(null);
  const longPressed = useRef(false);

  const load = useCallback(async () => {
    try {
      setPresets(await listPresets(cameraId));
      setLoadError(null);
    } catch (err) {
      setLoadError(cameraErrorMessage(err, 'No se pudieron cargar las posiciones'));
    }
  }, [cameraId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => () => clearTimeout(pressTimer.current), []);

  const handleGoto = async (preset) => {
    if (longPressed.current) {
      longPressed.current = false;
      return;
    }
    if (editing) {
      setToDelete(preset);
      return;
    }
    setMoving(preset.id);
    try {
      await gotoPreset(cameraId, preset.id);
    } catch (err) {
      onError?.(cameraErrorMessage(err, 'No se pudo ir a la posición'));
    } finally {
      setMoving(null);
    }
  };

  const pressStart = () => {
    longPressed.current = false;
    clearTimeout(pressTimer.current);
    pressTimer.current = setTimeout(() => {
      longPressed.current = true;
      setEditing(true);
    }, LONG_PRESS_MS);
  };
  const pressEnd = () => clearTimeout(pressTimer.current);

  const trimmed = name.trim();
  const duplicate = presets?.some(p => p.name.toLocaleLowerCase('es') === trimmed.toLocaleLowerCase('es'));
  const nameError = trimmed.length > PRESET_NAME_MAX
    ? `Máximo ${PRESET_NAME_MAX} caracteres`
    : duplicate ? 'Ya hay una posición con ese nombre' : null;

  const openSave = () => {
    setName('');
    setSaveError(null);
    setSaveOpen(true);
  };

  const handleSave = async () => {
    if (!trimmed || nameError) return;
    setSaving(true);
    setSaveError(null);
    try {
      await savePreset(cameraId, trimmed);
      setSaveOpen(false);
      await load();
    } catch (err) {
      setSaveError(saveErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await deletePreset(cameraId, toDelete.id);
      setToDelete(null);
      await load();
    } catch (err) {
      setToDelete(null);
      onError?.(cameraErrorMessage(err, 'No se pudo eliminar la posición'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Box>
      <Box display="flex" alignItems="center" gap={1} sx={{ overflowX: 'auto', py: 1, WebkitOverflowScrolling: 'touch' }}>
        {presets === null && !loadError && <CircularProgress size={20} aria-label="Cargando posiciones" />}
        {loadError && (
          <Typography variant="body2" color="error" sx={{ whiteSpace: 'nowrap' }}>
            {loadError} <Button size="small" onClick={load}>Reintentar</Button>
          </Typography>
        )}
        {presets?.map(preset => (
          <Chip
            key={preset.id}
            label={preset.name}
            clickable
            color={editing ? 'default' : 'primary'}
            variant={editing ? 'outlined' : 'filled'}
            icon={moving === preset.id ? <CircularProgress size={16} color="inherit" /> : undefined}
            onClick={() => handleGoto(preset)}
            onDelete={editing ? () => setToDelete(preset) : undefined}
            onPointerDown={pressStart}
            onPointerUp={pressEnd}
            onPointerLeave={pressEnd}
            onPointerCancel={pressEnd}
            onContextMenu={(e) => e.preventDefault()}
            disabled={moving !== null && moving !== preset.id}
            sx={{ flexShrink: 0, userSelect: 'none', WebkitTouchCallout: 'none' }}
          />
        ))}
        {presets?.length === 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>Sin posiciones guardadas</Typography>
        )}
        <Box flexGrow={1} />
        {presets !== null && (
          <>
            {presets.length > 0 && (
              <Tooltip title={editing ? 'Terminar' : 'Editar posiciones'}>
                <IconButton aria-label={editing ? 'Terminar edición' : 'Editar posiciones'} onClick={() => setEditing(e => !e)} size="small">
                  {editing ? <DoneIcon /> : <EditIcon />}
                </IconButton>
              </Tooltip>
            )}
            <Button size="small" startIcon={<AddLocationAltIcon />} onClick={openSave} sx={{ flexShrink: 0, whiteSpace: 'nowrap' }}>
              Guardar posición
            </Button>
          </>
        )}
      </Box>

      <Dialog open={saveOpen} onClose={() => !saving && setSaveOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>Guardar posición</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ mb: 1 }}>Se guardará la orientación actual de la cámara.</DialogContentText>
          <TextField
            autoFocus
            fullWidth
            label="Nombre"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleSave(); }}
            error={Boolean(nameError || saveError)}
            helperText={nameError || saveError || `${trimmed.length}/${PRESET_NAME_MAX}`}
            inputProps={{ maxLength: PRESET_NAME_MAX + 10 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSaveOpen(false)} disabled={saving}>Cancelar</Button>
          <Button onClick={handleSave} variant="contained" disabled={!trimmed || Boolean(nameError) || saving}>
            {saving ? <CircularProgress size={20} /> : 'Guardar'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={toDelete !== null} onClose={() => !deleting && setToDelete(null)}>
        <DialogTitle>Eliminar posición</DialogTitle>
        <DialogContent>
          <DialogContentText>¿Eliminar la posición «{toDelete?.name}»?</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setToDelete(null)} disabled={deleting}>Cancelar</Button>
          <Button onClick={handleDelete} color="error" variant="contained" disabled={deleting}>
            {deleting ? <CircularProgress size={20} /> : 'Eliminar'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
