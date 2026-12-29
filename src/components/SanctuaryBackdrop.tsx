import { useEffect, useMemo, useRef } from 'react';
import { HERO_ART } from '../data/cards';
import { ELEMENTS, type ElementId } from '../data/elements';
import { resolveAssetUrl } from '../utils/assets';

interface SanctuaryBackdropProps {
  /** Dominant element on the player's side (drives left portal mist & motes) */
  playerElement: ElementId | null;
  /** Dominant element on the opponent's side (drives right archway & firelight tint) */
  opponentElement: ElementId | null;
  /** Currently selected hand card element (spills subtle bottom rim light into the sanctuary) */
  selectedElement: ElementId | null;
  /** True when it is the player's active turn */
  myTurn: boolean;
  /** Current match phase for subtle sanctuary lighting shifts */
  phase: string;
  /** True when player has queued/pending attacks ready to unleash */
  combatReady: boolean;
}

interface AmbientMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  side: 'left' | 'right' | 'center';
}

/**
 * Living, card-reactive stone sanctuary backdrop.
 * Left runic portal, right torchlit archway, 4 corner braziers, and drifting
 * elemental motes dynamically respond to the elements in play and selected card.
 */
export function SanctuaryBackdrop({
  playerElement,
  opponentElement,
  selectedElement,
  myTurn,
  phase,
  combatReady
}: SanctuaryBackdropProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const leftColor = useMemo(
    () => (selectedElement ? ELEMENTS[selectedElement].color : playerElement ? ELEMENTS[playerElement].color : '#6FAAC9'),
    [playerElement, selectedElement]
  );
  const rightColor = useMemo(
    () => (phase === 'combat' ? '#E86A3A' : opponentElement ? ELEMENTS[opponentElement].color : '#E38A35'),
    [opponentElement, phase]
  );
  const rimColor = useMemo(
    () => (selectedElement ? ELEMENTS[selectedElement].color : myTurn ? '#D8A756' : '#537396'),
    [selectedElement, myTurn]
  );

  const visualsRef = useRef({ leftColor, rightColor, combatReady });
  visualsRef.current = { leftColor, rightColor, combatReady };

  // Subtle ambient elemental motes responding to board elements (paused on prefers-reduced-motion or hidden tab)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let w = window.innerWidth;
    let h = window.innerHeight;
    const moteCount = 34;
    const motes: AmbientMote[] = [];

    const resetMote = (m?: AmbientMote): AmbientMote => {
      const sideRoll = Math.random();
      const side: AmbientMote['side'] = sideRoll < 0.4 ? 'left' : sideRoll < 0.8 ? 'right' : 'center';
      const x =
        side === 'left'
          ? w * (0.02 + Math.random() * 0.22)
          : side === 'right'
            ? w * (0.76 + Math.random() * 0.22)
            : w * (0.2 + Math.random() * 0.6);
      const y = h * (0.15 + Math.random() * 0.78);
      const obj = m ?? {
        x: 0, y: 0, vx: 0, vy: 0, size: 2, alpha: 0.4, life: 0, maxLife: 4, side: 'left'
      };
      obj.x = x;
      obj.y = y;
      obj.side = side;
      obj.vx = side === 'left' ? 8 + Math.random() * 14 : side === 'right' ? -(8 + Math.random() * 12) : (Math.random() - 0.5) * 10;
      obj.vy = -(10 + Math.random() * 22);
      obj.size = 1.4 + Math.random() * 2.4;
      obj.alpha = 0.2 + Math.random() * 0.45;
      obj.life = Math.random() * 2.5;
      obj.maxLife = 3.2 + Math.random() * 3.8;
      return obj;
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    for (let i = 0; i < moteCount; i++) {
      motes.push(resetMote());
    }

    let rafId = 0;
    let last = performance.now();
    let disposed = false;

    const tick = (now: number) => {
      if (disposed || document.hidden) {
        rafId = 0;
        return;
      }
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const { leftColor: lc, rightColor: rc, combatReady: ready } = visualsRef.current;
      const intensity = ready ? 1.25 : 0.85;
      ctx.clearRect(0, 0, w, h);

      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        m.life += dt;
        m.x += m.vx * dt + Math.sin(now * 0.001 + i) * 6 * dt;
        m.y += m.vy * dt;
        if (m.life >= m.maxLife || m.y < -10) {
          resetMote(m);
          m.life = 0;
          m.y = m.side === 'center' ? h * 0.85 : h * (0.28 + Math.random() * 0.62);
        }
        const t = m.life / m.maxLife;
        const fade = t < 0.2 ? t / 0.2 : t > 0.78 ? (1 - t) / 0.22 : 1;
        ctx.globalAlpha = m.alpha * fade * intensity;
        ctx.fillStyle = m.side === 'left' ? lc : m.side === 'right' ? rc : '#F0CB80';
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      rafId = window.requestAnimationFrame(tick);
    };

    const handleVisibility = () => {
      if (document.hidden) {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!disposed && !rafId) {
        last = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', handleVisibility);
    if (!document.hidden) {
      rafId = window.requestAnimationFrame(tick);
    }
    return () => {
      disposed = true;
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden bg-[#090B10]">
      {/* High-resolution painted stone sanctuary backdrop (responsive 16:9 desktop / 9:16 mobile) */}
      <picture className="absolute inset-0 h-full w-full">
        <source media="(min-width: 640px)" srcSet={resolveAssetUrl(HERO_ART.arenaTable)} />
        <img
          src={resolveAssetUrl(HERO_ART.arenaTableMobile)}
          alt="Santuário de pedra arcano"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover object-center opacity-95"
        />
      </picture>

      {/* Atmospheric lighting scrim — keeps hand-painted stonework rich while framing cards clearly */}
      <div
        className="absolute inset-0 transition-opacity duration-500"
        style={{
          background:
            'radial-gradient(ellipse 68% 60% at 50% 48%, rgba(9, 11, 16, 0.14) 0%, rgba(9, 11, 16, 0.42) 68%, rgba(6, 7, 11, 0.78) 100%)'
        }}
      />

      {/* Dynamic Left Archway Portal Aura (soft multi-stop gradient — 60fps with zero GPU blur pass) */}
      <div
        className="arcana-portal-swirl absolute left-[-10%] sm:left-[-2%] top-[12%] h-[48vh] w-[48vw] sm:h-[64vh] sm:w-[30vw] rounded-full transition-[background,opacity] duration-700"
        style={{
          background: `radial-gradient(ellipse at 42% 50%, ${leftColor}55 0%, ${leftColor}28 28%, ${leftColor}0d 54%, transparent 74%)`,
          opacity: selectedElement ? 1 : playerElement ? 0.8 : 0.56
        }}
      />

      {/* Dynamic Right Torchlit Archway Aura (reacts to opponent element & combat phase) */}
      <div
        className="arcana-brazier-flicker absolute right-[-10%] sm:right-[-2%] top-[16%] h-[48vh] w-[46vw] sm:h-[62vh] sm:w-[30vw] rounded-full transition-[background,opacity] duration-700"
        style={{
          background: `radial-gradient(ellipse at 58% 50%, ${rightColor}52 0%, ${rightColor}24 30%, ${rightColor}0c 56%, transparent 74%)`,
          opacity: phase === 'combat' ? 1 : opponentElement ? 0.78 : 0.58
        }}
      />

      {/* Four desktop corner brazier firelight glows (centered on painted sanctuary fire bowls) */}
      <div className="hidden sm:block">
        <div
          className="arcana-brazier-flicker absolute left-[25.5%] top-[10.5%] h-32 w-32 -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{ background: 'radial-gradient(circle, rgba(255,190,88,0.44) 0%, rgba(232,106,36,0.18) 38%, transparent 72%)' }}
        />
        <div
          className="arcana-brazier-flicker absolute right-[23.5%] top-[9.5%] h-32 w-32 translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{ animationDelay: '-0.8s', background: 'radial-gradient(circle, rgba(255,190,88,0.44) 0%, rgba(232,106,36,0.18) 38%, transparent 72%)' }}
        />
        <div
          className="arcana-brazier-flicker absolute left-[16%] bottom-[17%] h-36 w-36 -translate-x-1/2 translate-y-1/2 rounded-full"
          style={{ animationDelay: '-1.4s', background: 'radial-gradient(circle, rgba(255,180,76,0.4) 0%, rgba(226,96,30,0.15) 42%, transparent 74%)' }}
        />
        <div
          className="arcana-brazier-flicker absolute right-[15%] bottom-[17%] h-36 w-36 translate-x-1/2 translate-y-1/2 rounded-full"
          style={{ animationDelay: '-0.4s', background: 'radial-gradient(circle, rgba(255,180,76,0.4) 0%, rgba(226,96,30,0.15) 42%, transparent 74%)' }}
        />
      </div>

      {/* Subtle bottom rim wash reflecting selected card / active turn */}
      <div
        className="absolute inset-x-0 bottom-0 h-[34%] transition-all duration-500"
        style={{
          background: `radial-gradient(ellipse 65% 80% at 50% 100%, ${rimColor}28 0%, transparent 72%)`
        }}
      />

      {/* Ambient reactive elemental motes */}
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      {/* Subtle top & bottom framing scrims so HUD rails stay ultra-readable */}
      <div className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-[#07080D]/82 via-[#07080D]/32 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#07080D]/90 via-[#07080D]/42 to-transparent" />
    </div>
  );
}
