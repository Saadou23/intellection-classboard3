import React, { useMemo } from 'react';

// Thème de Noël pour l'écran d'affichage étudiant.
// Actif automatiquement chaque année du 15 décembre au 15 janvier inclus.
// Forçage possible via l'URL : ?theme=noel (activer) ou ?theme=normal (désactiver).
export const isChristmasSeason = (date = new Date()) => {
  try {
    const param = new URLSearchParams(window.location.search).get('theme');
    if (param === 'noel') return true;
    if (param === 'normal') return false;
  } catch {
    // ignore
  }
  const month = date.getMonth(); // 0 = janvier, 11 = décembre
  const day = date.getDate();
  return (month === 11 && day >= 15) || (month === 0 && day <= 15);
};

export const getNewYear = (date = new Date()) =>
  date.getMonth() === 11 ? date.getFullYear() + 1 : date.getFullYear();

// Neige légère (CSS pur, peu de flocons pour rester fluide sur les TV/box)
export const Snowfall = ({ count = 40 }) => {
  const flakes = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        id: i,
        left: Math.random() * 100,
        size: 4 + Math.random() * 8,
        duration: 10 + Math.random() * 14,
        delay: -Math.random() * 24,
        drift: (Math.random() - 0.5) * 80,
        opacity: 0.35 + Math.random() * 0.5,
      })),
    [count]
  );

  return (
    <div className="xmas-snow" aria-hidden="true">
      {flakes.map(f => (
        <span
          key={f.id}
          className="xmas-flake"
          style={{
            left: `${f.left}%`,
            width: f.size,
            height: f.size,
            opacity: f.opacity,
            animationDuration: `${f.duration}s`,
            animationDelay: `${f.delay}s`,
            '--drift': `${f.drift}px`,
          }}
        />
      ))}
    </div>
  );
};

// Guirlande lumineuse sous l'en-tête
export const Garland = ({ bulbs = 48 }) => {
  const colors = ['#ef4444', '#facc15', '#22c55e', '#38bdf8', '#f472b6'];
  return (
    <div className="xmas-garland" aria-hidden="true">
      {Array.from({ length: bulbs }, (_, i) => (
        <span
          key={i}
          className="xmas-bulb"
          style={{
            '--c': colors[i % colors.length],
            animationDelay: `${(i % 5) * 0.3}s`,
          }}
        />
      ))}
    </div>
  );
};

// Bonnet de Père Noël posé sur le logo
export const SantaHat = () => (
  <svg
    className="xmas-hat"
    viewBox="0 0 64 48"
    aria-hidden="true"
  >
    <path d="M8 38 C14 14, 34 2, 52 10 C46 14, 44 22, 46 32 Z" fill="#dc2626" />
    <path d="M52 10 C58 14, 60 20, 58 26" stroke="#dc2626" strokeWidth="6" fill="none" strokeLinecap="round" />
    <circle cx="58" cy="28" r="5" fill="#ffffff" />
    <rect x="4" y="34" width="46" height="10" rx="5" fill="#ffffff" />
  </svg>
);

export const ChristmasStyles = () => (
  <style>{`
    .xmas-snow {
      position: fixed;
      inset: 0;
      pointer-events: none;
      overflow: hidden;
      z-index: 30;
    }
    .xmas-flake {
      position: absolute;
      top: -20px;
      border-radius: 9999px;
      background: radial-gradient(circle, #ffffff 0%, rgba(255,255,255,0.6) 60%, rgba(255,255,255,0) 100%);
      animation-name: xmasFall;
      animation-timing-function: linear;
      animation-iteration-count: infinite;
      will-change: transform;
    }
    @keyframes xmasFall {
      0%   { transform: translate3d(0, -20px, 0); }
      100% { transform: translate3d(var(--drift), 105vh, 0); }
    }

    .xmas-garland {
      display: flex;
      justify-content: space-between;
      padding: 0 12px;
      height: 18px;
      background:
        radial-gradient(ellipse at 50% -40%, transparent 60%, #14532d 61%, #14532d 66%, transparent 67%) repeat-x;
      background-size: 40px 18px;
    }
    .xmas-bulb {
      width: 9px;
      height: 13px;
      margin-top: 4px;
      border-radius: 50% 50% 45% 45%;
      background: var(--c);
      box-shadow: 0 0 10px 2px var(--c);
      animation: xmasTwinkle 1.5s ease-in-out infinite alternate;
    }
    @keyframes xmasTwinkle {
      0%   { opacity: 1; filter: brightness(1.2); }
      100% { opacity: 0.35; filter: brightness(0.7); }
    }

    .xmas-logo-wrap { position: relative; }
    .xmas-hat {
      position: absolute;
      width: 52px;
      top: -18px;
      left: -10px;
      transform: rotate(-18deg);
      filter: drop-shadow(0 2px 3px rgba(0,0,0,0.5));
      z-index: 2;
    }

    .xmas-greeting {
      background: linear-gradient(90deg, #fde68a, #ffffff, #fca5a5, #ffffff, #fde68a);
      background-size: 200% auto;
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
      animation: xmasShine 6s linear infinite;
    }
    @keyframes xmasShine {
      0%   { background-position: 0% center; }
      100% { background-position: 200% center; }
    }

    @media (prefers-reduced-motion: reduce) {
      .xmas-flake, .xmas-bulb, .xmas-greeting { animation: none; }
      .xmas-snow { display: none; }
    }
  `}</style>
);
