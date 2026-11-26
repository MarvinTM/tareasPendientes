// Four arrows over the video. A tap is one step; holding repeats (see
// useStepHold). Releasing, leaving the button, the page losing focus or being
// hidden all stop it. Arrow keys do the same on a desktop.
import { useEffect } from 'react';
import IconButton from '@mui/material/IconButton';
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import KeyboardArrowLeftIcon from '@mui/icons-material/KeyboardArrowLeft';
import KeyboardArrowRightIcon from '@mui/icons-material/KeyboardArrowRight';
import { useStepHold } from '../../hooks/useStepHold';

const ARROWS = [
  { direction: 'up', label: 'Mover arriba', Icon: KeyboardArrowUpIcon, pos: { top: 8, left: '50%', transform: 'translateX(-50%)' } },
  { direction: 'down', label: 'Mover abajo', Icon: KeyboardArrowDownIcon, pos: { bottom: 8, left: '50%', transform: 'translateX(-50%)' } },
  { direction: 'left', label: 'Mover a la izquierda', Icon: KeyboardArrowLeftIcon, pos: { left: 8, top: '50%', transform: 'translateY(-50%)' } },
  { direction: 'right', label: 'Mover a la derecha', Icon: KeyboardArrowRightIcon, pos: { right: 8, top: '50%', transform: 'translateY(-50%)' } },
];
const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

function isTyping(target) {
  const tag = target?.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable;
}

export default function PtzPad({ onStep, onError, keyboard = true }) {
  const { start, stop } = useStepHold(onStep, { onError });

  useEffect(() => {
    const onKeyDown = (e) => {
      const direction = KEYS[e.key];
      if (!direction || !keyboard || isTyping(e.target)) return;
      e.preventDefault();
      start(direction);
    };
    const onKeyUp = (e) => { if (KEYS[e.key]) stop(); };
    const onHidden = () => { if (document.hidden) stop(); };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', stop);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', stop);
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, [keyboard, start, stop]);

  return (
    <>
      {ARROWS.map(({ direction, label, Icon, pos }) => (
        <IconButton
          key={direction}
          aria-label={label}
          onPointerDown={(e) => { e.preventDefault(); start(direction); }}
          onPointerUp={stop}
          onPointerLeave={stop}
          onPointerCancel={stop}
          onContextMenu={(e) => e.preventDefault()}
          sx={{
            position: 'absolute',
            ...pos,
            width: 48,
            height: 48,
            color: 'common.white',
            bgcolor: 'rgba(0,0,0,0.35)',
            touchAction: 'none',
            userSelect: 'none',
            WebkitUserSelect: 'none',
            WebkitTouchCallout: 'none',
            '&:hover': { bgcolor: 'rgba(0,0,0,0.5)' },
            '&:active': { bgcolor: 'rgba(0,0,0,0.65)' },
          }}
        >
          <Icon fontSize="large" />
        </IconButton>
      ))}
    </>
  );
}
