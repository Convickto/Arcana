import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

export interface ParticleCanvasHandle {
  burst: (
    x: number,
    y: number,
    color: string,
    count?: number,
    style?: 'radial' | 'rise' | 'slash' | 'ring'
  ) => void;
  burstNormalized: (
    nx: number,
    ny: number,
    color: string,
    count?: number,
    style?: 'radial' | 'rise' | 'slash' | 'ring'
  ) => void;
  confettiVictory: () => void;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  color: string;
  gravity: number;
  kind: 'spark' | 'ring' | 'ember';
}

const POOL_SIZE = 240;

export const ParticleCanvas = forwardRef<ParticleCanvasHandle>(function ParticleCanvas(_, ref) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const poolRef = useRef<Particle[]>([]);
  const cursorRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const runningRef = useRef(false);
  const lastTimeRef = useRef(0);

  const spawnParticle = (
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    maxLife: number,
    color: string,
    gravity: number,
    kind: Particle['kind']
  ) => {
    const pool = poolRef.current;
    if (pool.length === 0) return;
    const p = pool[cursorRef.current];
    cursorRef.current = (cursorRef.current + 1) % POOL_SIZE;
    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.size = size;
    p.alpha = 1;
    p.life = 0;
    p.maxLife = maxLife;
    p.color = color;
    p.gravity = gravity;
    p.kind = kind;
  };

  const ensureLoop = () => {
    if (runningRef.current) return;
    runningRef.current = true;
    lastTimeRef.current = performance.now();

    const tick = (now: number) => {
      const canvas = canvasRef.current;
      if (!canvas) {
        runningRef.current = false;
        return;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        runningRef.current = false;
        return;
      }

      const rawDt = (now - lastTimeRef.current) / 1000;
      lastTimeRef.current = now;
      const dt = Math.min(rawDt, 0.05);

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.width / dpr;
      const height = canvas.height / dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      let anyActive = false;
      const pool = poolRef.current;

      for (let i = 0; i < POOL_SIZE; i++) {
        const p = pool[i];
        if (!p.active) continue;
        p.life += dt;
        if (p.life >= p.maxLife) {
          p.active = false;
          continue;
        }
        anyActive = true;
        const progress = p.life / p.maxLife;
        p.alpha = 1 - progress;

        if (p.kind === 'ring') {
          const radius = p.size + progress * 92;
          ctx.save();
          ctx.globalAlpha = p.alpha * 0.85;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(1, 5 * (1 - progress));
          ctx.beginPath();
          ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
          continue;
        }

        p.vy += p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.985;

        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        if (p.kind === 'spark') {
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(1, p.size * (1 - progress * 0.5)), 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Diamond ember / rune flake
          const s = p.size * (1 - progress * 0.35);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.life * 4.5);
          ctx.fillRect(-s * 0.5, -s * 0.5, s, s);
        }
        ctx.restore();
      }

      if (anyActive) {
        rafRef.current = window.requestAnimationFrame(tick);
      } else {
        runningRef.current = false;
        ctx.clearRect(0, 0, width, height);
      }
    };

    rafRef.current = window.requestAnimationFrame(tick);
  };

  useEffect(() => {
    poolRef.current = Array.from({ length: POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 3,
      alpha: 0,
      life: 0,
      maxLife: 0.6,
      color: '#F4C86A',
      gravity: 0,
      kind: 'spark'
    }));

    const resize = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
    };
    resize();
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const burst = (
    x: number,
    y: number,
    color: string,
    count = 22,
    style: 'radial' | 'rise' | 'slash' | 'ring' = 'radial'
  ) => {
    // Always add crisp expanding shockwave ring for evolution/heavy hits
    if (style === 'ring' || style === 'radial') {
      spawnParticle(x, y, 0, 0, 14, 0.55, color, 0, 'ring');
    }

    for (let i = 0; i < count; i++) {
      if (style === 'rise') {
        const spread = (Math.random() - 0.5) * 90;
        const speedY = -(80 + Math.random() * 140);
        spawnParticle(x + spread * 0.4, y + 10, spread * 0.4, speedY, 3 + Math.random() * 3.5, 0.7 + Math.random() * 0.45, i % 3 === 0 ? '#FFF3C4' : color, -20, 'ember');
      } else if (style === 'slash') {
        const angle = (Math.random() - 0.5) * 0.9 + (Math.random() > 0.5 ? -0.4 : 2.7);
        const speed = 130 + Math.random() * 210;
        spawnParticle(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, 2.5 + Math.random() * 3.5, 0.38 + Math.random() * 0.25, i % 2 === 0 ? '#FFF2D6' : color, 260, 'spark');
      } else {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
        const speed = 70 + Math.random() * 190;
        spawnParticle(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed - 30, 2.8 + Math.random() * 3.8, 0.55 + Math.random() * 0.35, i % 4 === 0 ? '#FFF4D4' : color, 160, i % 3 === 0 ? 'ember' : 'spark');
      }
    }
    ensureLoop();
  };

  useImperativeHandle(ref, () => ({
    burst,
    burstNormalized(nx, ny, color, count = 22, style = 'radial') {
      burst(nx * window.innerWidth, ny * window.innerHeight, color, count, style);
    },
    confettiVictory() {
      const palette = ['#F4C86A', '#E05230', '#3A9BBF', '#FFF4D4', '#9A7CCF'];
      for (let b = 0; b < 4; b++) {
        window.setTimeout(() => {
          const x = window.innerWidth * (0.2 + b * 0.2);
          const y = window.innerHeight * 0.32;
          burst(x, y, palette[b % palette.length], 28, 'radial');
        }, b * 140);
      }
    }
  }));

  return (
    <canvas
      ref={canvasRef}
      data-testid="particle-canvas"
      className="pointer-events-none fixed inset-0 z-[60]"
      aria-hidden="true"
    />
  );
});
