import { useEffect, useRef, useState } from 'react';

export type GamepadAction =
  | 'LEFT'
  | 'RIGHT'
  | 'UP'
  | 'DOWN'
  | 'CONFIRM'
  | 'BACK'
  | 'DETAILS'
  | 'FILTER'
  | 'TAB_PREV'
  | 'TAB_NEXT'
  | 'TOGGLE_MODE';

export interface GamepadState {
  connected: boolean;
  battery: number | null;
  name: string | null;
}

export function useGamepad(
  onAction: (action: GamepadAction) => void,
  enabled = true
): GamepadState {
  const [state, setState] = useState<GamepadState>({
    connected: false,
    battery: null,
    name: null,
  });
  const [hasHtml5Pad, setHasHtml5Pad] = useState(false);
  const [isActiveWindow, setIsActiveWindow] = useState(
    () => typeof document !== 'undefined' && document.visibilityState === 'visible' && document.hasFocus()
  );

  const cbRef = useRef(onAction);
  cbRef.current = onAction;
  const nativeActiveRef = useRef(false);

  // Track window visibility & focus so HTML5 polling NEVER runs in the background or while gaming!
  useEffect(() => {
    const syncWindowActivity = () => {
      setIsActiveWindow(document.visibilityState === 'visible' && document.hasFocus());
    };
    window.addEventListener('focus', syncWindowActivity);
    window.addEventListener('blur', syncWindowActivity);
    document.addEventListener('visibilitychange', syncWindowActivity);
    return () => {
      window.removeEventListener('focus', syncWindowActivity);
      window.removeEventListener('blur', syncWindowActivity);
      document.removeEventListener('visibilitychange', syncWindowActivity);
    };
  }, []);

  // 1. Native Windows XInput bridge (works reliably across all 4 XInput slots + real battery + Xbox Guide)
  useEffect(() => {
    const api = window.komaWindow;
    if (!api?.onGamepadStatus || !api?.onGamepadAction) return;

    void api.getGamepadStatus?.().then((st) => {
      if (st?.connected) {
        nativeActiveRef.current = true;
        setState({ connected: true, battery: st.battery || 100, name: 'XInput Controller' });
      }
    });

    const offStatus = api.onGamepadStatus((st) => {
      nativeActiveRef.current = st.connected;
      setState((prev) => ({
        connected: st.connected,
        battery: st.connected ? st.battery || 100 : null,
        name: st.connected ? prev.name || 'XInput Controller' : null,
      }));
    });

    const offAction = api.onGamepadAction((action) => {
      if (!enabled) return;
      cbRef.current(action as GamepadAction);
    });

    return () => {
      offStatus();
      offAction();
    };
  }, [enabled]);

  // 2. HTML5 Gamepad API fallback (for PlayStation DualSense / DirectInput controllers & browser preview)
  useEffect(() => {
    const syncConnected = () => {
      const pads = navigator.getGamepads
        ? Array.from(navigator.getGamepads()).filter((p): p is Gamepad => Boolean(p && p.connected))
        : [];
      setHasHtml5Pad(pads.length > 0);
      if (nativeActiveRef.current) return;
      if (pads.length > 0) {
        setState({ connected: true, battery: 86, name: pads[0].id });
      } else {
        setState({ connected: false, battery: null, name: null });
      }
    };

    window.addEventListener('gamepadconnected', syncConnected);
    window.addEventListener('gamepaddisconnected', syncConnected);
    syncConnected();

    return () => {
      window.removeEventListener('gamepadconnected', syncConnected);
      window.removeEventListener('gamepaddisconnected', syncConnected);
    };
  }, []);

  // 3. Zero-overhead rAF loop: ONLY active when window is visible+focused AND an HTML5 controller is plugged in!
  useEffect(() => {
    if (!enabled || !isActiveWindow || !hasHtml5Pad || nativeActiveRef.current) return;

    let rafId = 0;
    const prevButtonsByIndex = new Map<number, boolean[]>();
    let lastNavMove = 0;

    const poll = () => {
      if (!nativeActiveRef.current && navigator.getGamepads) {
        const pads = Array.from(navigator.getGamepads()).filter(
          (p): p is Gamepad => Boolean(p && p.connected)
        );
        const now = performance.now();

        for (const pad of pads) {
          const prevButtons = prevButtonsByIndex.get(pad.index) || [];
          const pressed = (idx: number) => Boolean(pad.buttons[idx]?.pressed);
          const justPressed = (idx: number) => pressed(idx) && !prevButtons[idx];

          if (justPressed(0)) cbRef.current('CONFIRM');
          if (justPressed(1)) cbRef.current('BACK');
          if (justPressed(2)) cbRef.current('FILTER');
          if (justPressed(3)) cbRef.current('DETAILS');
          if (justPressed(4)) cbRef.current('TAB_PREV');
          if (justPressed(5)) cbRef.current('TAB_NEXT');
          if (justPressed(16)) cbRef.current('TOGGLE_MODE');

          const axX = pad.axes[0] ?? 0;
          const axY = pad.axes[1] ?? 0;
          const left = pressed(14) || axX < -0.5;
          const right = pressed(15) || axX > 0.5;
          const up = pressed(12) || axY < -0.5;
          const down = pressed(13) || axY > 0.5;
          const freshDpad = justPressed(12) || justPressed(13) || justPressed(14) || justPressed(15);

          if (freshDpad || now - lastNavMove > 180) {
            if (left) {
              cbRef.current('LEFT');
              lastNavMove = now;
            } else if (right) {
              cbRef.current('RIGHT');
              lastNavMove = now;
            } else if (up) {
              cbRef.current('UP');
              lastNavMove = now;
            } else if (down) {
              cbRef.current('DOWN');
              lastNavMove = now;
            }
          }

          const nextPrev: boolean[] = [];
          for (let i = 0; i < pad.buttons.length; i++) {
            nextPrev[i] = pressed(i);
          }
          prevButtonsByIndex.set(pad.index, nextPrev);
        }
      }
      rafId = requestAnimationFrame(poll);
    };

    rafId = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(rafId);
  }, [enabled, isActiveWindow, hasHtml5Pad]);

  return state;
}
