import React, { useMemo, useRef, useState } from 'react';
import Backdrop from './Backdrop.jsx';
import Icon from './Icon.jsx';
import { formatKey, normalizeKey, verifyKey } from '../utils/access.js';

export default function LockScreen({ onUnlock }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [state, setState] = useState('idle'); // idle | checking | success
  const [slideX, setSlideX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const trackRef = useRef(null);
  const thumbRef = useRef(null);
  const dragStart = useRef({ x: 0, base: 0 });

  const sessionId = useMemo(() => {
    try {
      let id = sessionStorage.getItem('blue_device_id');
      if (!id) {
        id = `dev_${Math.random().toString(16).slice(2, 10)}`;
        sessionStorage.setItem('blue_device_id', id);
      }
      return id;
    } catch {
      return 'dev_session';
    }
  }, []);

  const maxTravel = () => {
    const track = trackRef.current;
    const thumb = thumbRef.current;
    if (!track || !thumb) return 200;
    return Math.max(0, track.clientWidth - thumb.clientWidth - 6);
  };

  const attemptUnlock = async () => {
    if (state === 'checking' || state === 'success') return;
    const key = normalizeKey(value);
    if (key.length !== 8) {
      setError('Enter the full 8-character key');
      setState('idle');
      setSlideX(0);
      return;
    }
    setState('checking');
    setError('');
    const ok = await verifyKey(key);
    if (ok) {
      setState('success');
      setTimeout(onUnlock, 750);
    } else {
      setError('Invalid key — access denied');
      setState('idle');
      setSlideX(0);
      setTimeout(() => setError(''), 2600);
    }
  };

  const onPointerDown = (e) => {
    if (state === 'success') return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragStart.current = { x: e.clientX, base: slideX };
    setDragging(true);
  };

  const onPointerMove = (e) => {
    if (!dragging) return;
    const dx = e.clientX - dragStart.current.x;
    setSlideX(Math.min(Math.max(dragStart.current.base + dx, 0), maxTravel()));
  };

  const onPointerUp = () => {
    if (!dragging) return;
    setDragging(false);
    if (slideX >= maxTravel() * 0.82) {
      setSlideX(maxTravel()); // snap to the end, then validate
      attemptUnlock();
    } else {
      setSlideX(0); // spring back
    }
  };

  const progress = (() => {
    const max = maxTravel();
    return max > 0 ? Math.min(slideX / max, 1) : 0;
  })();

  return (
    <div className={`gate ${state === 'success' ? 'gate-success' : ''} ${error ? 'gate-shake' : ''}`}>
      <Backdrop />

      <header className="gate-nav">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">B</span>
          <span className="brand-name">BLUE</span>
        </div>
        <span className="gate-nav-tag">Token Checker</span>
      </header>

      <main className="gate-main fade-in">
        <p className="gate-label">Restricted access</p>

        <h1 className="gate-title">
          Best tools.
          <br />
          Made by Blue.
        </h1>

        <p className="gate-sub">Discord token checker — enter your access key to continue.</p>

        <div className={`gate-box ${error ? 'box-error' : ''}`}>
          <div className="key-field">
            <span className="key-icon"><Icon name="key" size={15} /></span>
            <input
              className="key-input"
              value={value}
              onChange={(e) => { setValue(formatKey(e.target.value)); setError(''); }}
              onKeyDown={(e) => { if (e.key === 'Enter') { setSlideX(maxTravel()); attemptUnlock(); } }}
              placeholder="ACCESS KEY · XXXX-XXXX"
              maxLength={9}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck="false"
              aria-label="Activation key"
              disabled={state === 'success'}
            />
          </div>

          <div
            className="slide-track"
            ref={trackRef}
            style={{ '--fill': `${progress * 100}%` }}
            role="slider"
            aria-label="Slide to enter"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSlideX(maxTravel()); attemptUnlock(); } }}
          >
            <span className="slide-fill" />
            <span className="slide-label">
              {state === 'checking' ? 'Checking' : state === 'success' ? 'Unlocked' : 'Slide to enter'}
            </span>
            <button
              type="button"
              ref={thumbRef}
              className="slide-thumb"
              style={{ transform: `translateX(${slideX}px)` }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              aria-label="Drag to unlock"
              disabled={state === 'success'}
            >
              {state === 'success' ? <Icon name="check" size={16} /> : <Icon name="arrow" size={16} />}
            </button>
          </div>
        </div>

        <div className="gate-msg" aria-live="polite">
          {error ? <span className="gate-error"><Icon name="alert" size={13} /> {error}</span> : null}
        </div>

        <div className="gate-foot">
          1 key · 1 device · protected — <span className="mono">{sessionId}</span>
        </div>
      </main>

      <footer className="gate-giant" aria-hidden="true">
        <span>B</span><span>L</span><span className="accent">U</span><span>E</span>
      </footer>
    </div>
  );
}
