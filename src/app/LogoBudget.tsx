/** Logo de l'appli Budget : un « € » jaune tracé comme le C de Cycle (le fond suit le thème de l'écran). */
export function LogoBudget({ taille = 96 }: { taille?: number }) {
  const r = 21.5, cx = 55, cy = 50
  const pt = (a: number) => `${(cx + r * Math.cos((a * Math.PI) / 180)).toFixed(2)} ${(cy - r * Math.sin((a * Math.PI) / 180)).toFixed(2)}`
  return (
    <svg width={taille} height={taille} viewBox="0 0 100 100" role="img" aria-label="Budget">
      <defs>
        <linearGradient id="logo-budget" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffd60a" /><stop offset="1" stopColor="#fab005" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="url(#logo-budget)" strokeWidth={11} strokeLinecap="round">
        <path d={`M ${pt(48)} A ${r} ${r} 0 1 0 ${pt(312)}`} />
      </g>
      <g stroke="url(#logo-budget)" strokeWidth={6.8} strokeLinecap="round">
        <line x1={cx - r - 7} x2={cx + r * 0.15} y1={cy - 6.8} y2={cy - 6.8} />
        <line x1={cx - r - 7} x2={cx + r * 0.15} y1={cy + 6.8} y2={cy + 6.8} />
      </g>
    </svg>
  )
}
