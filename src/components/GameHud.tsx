import { Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { HudSnapshot } from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  onStart: () => void;
  onPauseToggle: () => void;
  onTitle: () => void;
  onMuteToggle: () => void;
  onFireMissile: () => void;
}

export function GameHud({
  hud,
  onStart,
  onPauseToggle,
  onTitle,
  onMuteToggle,
  onFireMissile,
}: GameHudProps) {
  const { phase } = hud;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between">
      {/* Subtle hit flash border when damaged */}
      {hud.hitFlashId > 0 && (
        <div
          key={hud.hitFlashId}
          className="animate-hit-flash pointer-events-none fixed inset-0 border-[10px] border-red-500/80 bg-red-600/20"
        />
      )}

      {/* TITLE OVERLAY — keeps the live canyon jet scene completely visible */}
      {phase === 'title' && (
        <>
          <div className="flex flex-col items-center pt-10 text-center sm:pt-14">
            <h1
              className="font-display text-4xl font-bold tracking-wider text-white sm:text-6xl"
              style={{ textShadow: '0 4px 18px rgba(10, 32, 48, 0.48)' }}
            >
              REDROCK RUN
            </h1>
            {hud.highScore > 0 && (
              <div
                className="mt-1.5 text-sm font-semibold tracking-wide text-white/90 tabular-nums"
                style={{ textShadow: '0 2px 8px rgba(10, 32, 48, 0.5)' }}
              >
                Best {hud.highScore.toLocaleString()}
              </div>
            )}
          </div>

          {/* Iconic centered circular play trigger echoing the reference */}
          <div className="flex flex-col items-center justify-center">
            <button
              type="button"
              onClick={onStart}
              aria-label="Play Redrock Run"
              className="pointer-events-auto group flex h-24 w-24 items-center justify-center rounded-full bg-[#133846]/75 text-white ring-2 ring-white/35 transition-transform duration-150 hover:scale-105 hover:bg-[#133846]/90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300 active:scale-95 sm:h-28 sm:w-28"
            >
              <Play className="ml-1.5 h-11 w-11 fill-white text-white transition-transform duration-150 group-hover:scale-105 sm:h-12 sm:w-12" />
            </button>
          </div>

          {/* Quiet bottom hint bar + sound button */}
          <div className="flex items-end justify-between px-5 pb-5 sm:px-7 sm:pb-6">
            <div className="w-11" aria-hidden="true" />
            <p
              className="text-center text-xs font-medium tracking-wide text-white/90 sm:text-sm"
              style={{ textShadow: '0 2px 8px rgba(8, 36, 54, 0.6)' }}
            >
              WASD / Arrows Steer · Space Fire · Shift Missile · F Turbo
            </p>
            <button
              type="button"
              onClick={onMuteToggle}
              aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
              className="pointer-events-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#133846]/75 text-white transition-colors hover:bg-[#133846]/95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              {hud.muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
            </button>
          </div>
        </>
      )}

      {/* PLAYING HUD — crisp corner clusters, zero center occlusion */}
      {(phase === 'playing' || phase === 'paused') && (
        <>
          <div className="flex items-start justify-between px-4 pt-4 sm:px-6 sm:pt-5">
            {/* Top-left score & combo */}
            <div
              className="rounded-lg bg-[#0c2633]/65 px-3.5 py-2 text-white"
              style={{ minWidth: '132px' }}
            >
              <div className="font-display text-2xl font-bold leading-none tabular-nums sm:text-3xl">
                {hud.score.toLocaleString()}
              </div>
              <div className="mt-1 flex items-center gap-2 text-xs font-medium text-white/80 tabular-nums">
                <span>{hud.distance} m</span>
                <span aria-hidden="true">·</span>
                <span>{hud.speedKnots} kts</span>
                {hud.combo > 1 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-bold text-amber-300">×{hud.combo}</span>
                  </>
                )}
              </div>
              {hud.combo > 1 && (
                <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/20">
                  <div
                    className="h-full bg-amber-300 transition-[width] duration-75"
                    style={{ width: `${Math.round(hud.comboTimer * 100)}%` }}
                  />
                </div>
              )}
            </div>

            {/* Top-right hull bars, boost gauge, pause & mute */}
            <div className="flex items-center gap-2">
              <div className="rounded-lg bg-[#0c2633]/65 px-3.5 py-2 text-right">
                <div className="flex items-center justify-end gap-1.5">
                  <span className="mr-1 text-[11px] font-semibold tracking-wide text-white/75">
                    Hull
                  </span>
                  {Array.from({ length: hud.maxHull }).map((_, i) => (
                    <span
                      key={i}
                      className={`block h-2.5 w-6 rounded-sm transition-colors ${
                        i < hud.hull ? 'bg-emerald-400' : 'bg-white/20'
                      }`}
                    />
                  ))}
                </div>
                <div className="mt-1.5 flex items-center justify-end gap-2">
                  <span className="text-[11px] font-semibold tracking-wide text-white/75">
                    Turbo
                  </span>
                  <div className="h-1.5 w-20 overflow-hidden rounded-full bg-white/20">
                    <div
                      className={`h-full transition-[width] duration-75 ${
                        hud.isBoosting ? 'bg-amber-300' : 'bg-sky-300'
                      }`}
                      style={{ width: `${Math.round(hud.boost * 100)}%` }}
                    />
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={onPauseToggle}
                aria-label={phase === 'paused' ? 'Resume game' : 'Pause game'}
                className="pointer-events-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#0c2633]/65 text-white transition-colors hover:bg-[#0c2633]/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                {phase === 'paused' ? <Play className="h-4 w-4 fill-white" /> : <Pause className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={onMuteToggle}
                aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
                className="pointer-events-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#0c2633]/65 text-white transition-colors hover:bg-[#0c2633]/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                {hud.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Ephemeral action callout (arch bonus, kill combo, hit warning) */}
          {hud.callout && phase === 'playing' && (
            <div
              key={hud.callout.id}
              className={`animate-callout font-display pointer-events-none fixed left-1/2 top-[22%] text-xl font-bold tracking-wider tabular-nums sm:text-2xl ${
                hud.callout.tone === 'kill'
                  ? 'text-amber-300'
                  : hud.callout.tone === 'warn'
                    ? 'text-red-300'
                    : hud.callout.tone === 'heal'
                      ? 'text-emerald-300'
                      : 'text-sky-200'
              }`}
              style={{ textShadow: '0 3px 12px rgba(0,0,0,0.65)' }}
            >
              {hud.callout.text}
            </div>
          )}

          {/* Bottom compact missile indicator + subtle control reminder */}
          <div className="flex items-end justify-between px-4 pb-4 sm:px-6 sm:pb-5">
            <button
              type="button"
              onClick={onFireMissile}
              disabled={hud.missiles <= 0}
              className={`pointer-events-auto flex items-center gap-2.5 rounded-lg px-3.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${
                hud.missiles > 0
                  ? 'bg-[#0c2633]/70 text-white hover:bg-[#0c2633]/90'
                  : 'bg-[#0c2633]/45 text-white/50'
              }`}
            >
              <span className="text-xs font-semibold tracking-wide">Missiles</span>
              <span className="flex items-center gap-1">
                {Array.from({ length: hud.maxMissiles }).map((_, i) => (
                  <span
                    key={i}
                    className={`block h-3.5 w-1.5 rounded-sm ${
                      i < hud.missiles ? 'bg-amber-400' : 'bg-white/20'
                    }`}
                  />
                ))}
              </span>
              {hud.missiles < hud.maxMissiles && (
                <span className="ml-0.5 block h-1 w-8 overflow-hidden rounded-full bg-white/15">
                  <span
                    className="block h-full bg-amber-300/80"
                    style={{ width: `${Math.round(hud.missileRecharge * 100)}%` }}
                  />
                </span>
              )}
            </button>

            <span
              className="hidden text-xs font-medium text-white/80 sm:inline"
              style={{ textShadow: '0 2px 6px rgba(8, 36, 54, 0.55)' }}
            >
              Drag or WASD · Space Fire · Shift Missile · F Turbo
            </span>
          </div>

          {/* Pause modal */}
          {phase === 'paused' && (
            <div className="pointer-events-auto fixed inset-0 flex items-center justify-center bg-[#09202b]/55">
              <div className="flex w-72 flex-col items-center rounded-xl bg-[#0e2a38]/95 px-7 py-6 text-center text-white ring-1 ring-white/15">
                <h2 className="font-display text-3xl font-bold tracking-wider">PAUSED</h2>
                <div className="mt-5 flex w-full flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={onPauseToggle}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-amber-400 px-4 py-2.5 text-sm font-bold text-[#18222a] transition-colors hover:bg-amber-300"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Resume
                  </button>
                  <button
                    type="button"
                    onClick={onStart}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/20"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Restart
                  </button>
                  <button
                    type="button"
                    onClick={onTitle}
                    className="mt-1 text-xs font-medium text-white/70 hover:text-white"
                  >
                    Back to Title
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* GAME OVER OVERLAY */}
      {phase === 'gameover' && (
        <div className="pointer-events-auto fixed inset-0 flex items-center justify-center bg-[#09202b]/50 px-4">
          <div className="flex w-full max-w-sm flex-col items-center rounded-xl bg-[#0e2a38]/92 px-8 py-7 text-center text-white ring-1 ring-white/15">
            <h2 className="font-display text-3xl font-bold tracking-wider text-white">
              DOWNED
            </h2>
            {hud.newRecord && (
              <p className="mt-1 text-xs font-semibold tracking-wide text-amber-300">
                New High Score
              </p>
            )}

            <div className="mt-5 font-display text-5xl font-bold tabular-nums text-amber-300">
              {hud.score.toLocaleString()}
            </div>
            <div className="mt-3 flex items-center justify-center gap-3 text-xs font-medium text-white/80 tabular-nums">
              <span>{hud.distance} m</span>
              <span aria-hidden="true">·</span>
              <span>{hud.kills} Downed</span>
              <span aria-hidden="true">·</span>
              <span>Best {hud.highScore.toLocaleString()}</span>
            </div>

            <div className="mt-6 flex w-full flex-col gap-2.5">
              <button
                type="button"
                onClick={onStart}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-amber-400 px-5 py-3 text-sm font-bold text-[#142029] transition-colors hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <RotateCcw className="h-4 w-4" />
                Play Again
              </button>
              <button
                type="button"
                onClick={onTitle}
                className="py-1.5 text-xs font-medium text-white/70 transition-colors hover:text-white"
              >
                Back to Title
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
