/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { RedrockGameEngine, TargetReticlePos } from './game/engine';
import { HudSnapshot } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  score: 0,
  highScore: 0,
  distance: 0,
  kills: 0,
  hull: 3,
  maxHull: 3,
  combo: 1,
  comboTimer: 0,
  missiles: 3,
  maxMissiles: 3,
  missileRecharge: 1,
  boost: 1,
  isBoosting: false,
  speedKnots: 421,
  lockedTarget: false,
  callout: null,
  hitFlashId: 0,
  muted: false,
  webglError: false,
  newRecord: false,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RedrockGameEngine | null>(null);
  const reticleRef = useRef<HTMLDivElement | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const handleReticle = (pos: TargetReticlePos) => {
      const el = reticleRef.current;
      if (!el) return;
      if (pos.visible) {
        el.style.opacity = '1';
        el.style.transform = `translate3d(${pos.x}vw, ${pos.y}vh, 0) translate(-50%, -50%)`;
      } else {
        el.style.opacity = '0';
      }
    };

    const engine = new RedrockGameEngine(container, setHud, handleReticle);
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#2da8d0]">
      {/* Isolated WebGL mount container */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* Direct-DOM target lock-on reticle (updated outside React state for 60fps smoothness) */}
      <div
        ref={reticleRef}
        className="pointer-events-none fixed left-0 top-0 z-10 h-11 w-11 opacity-0 transition-opacity duration-75"
        aria-hidden="true"
      >
        <div className="absolute left-0 top-0 h-3 w-3 border-l-2 border-t-2 border-amber-300" />
        <div className="absolute right-0 top-0 h-3 w-3 border-r-2 border-t-2 border-amber-300" />
        <div className="absolute bottom-0 left-0 h-3 w-3 border-b-2 border-l-2 border-amber-300" />
        <div className="absolute bottom-0 right-0 h-3 w-3 border-b-2 border-r-2 border-amber-300" />
      </div>

      {hud.webglError ? (
        <div className="fixed inset-0 z-20 flex flex-col items-center justify-center bg-[#133846] px-6 text-center text-white">
          <h1 className="font-display text-3xl font-bold tracking-wider">REDROCK RUN</h1>
          <p className="mt-3 max-w-sm text-sm text-white/80">
            WebGL is required to render the 3D canyon. Please enable hardware acceleration or use a WebGL-capable browser.
          </p>
        </div>
      ) : (
        <GameHud
          hud={hud}
          onStart={() => engineRef.current?.startGame()}
          onPauseToggle={() => engineRef.current?.togglePause()}
          onTitle={() => engineRef.current?.returnToTitle()}
          onMuteToggle={() => engineRef.current?.toggleMute()}
          onFireMissile={() => engineRef.current?.fireMissileAction()}
        />
      )}
    </div>
  );
}
