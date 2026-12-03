import type { ButtonHTMLAttributes } from 'react'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variante?: 'principal' | 'secondaire' }

/** Gros bouton tactile. « principal » prend la couleur d'accent du module. */
export function Bouton({ variante = 'principal', className = '', ...props }: Props) {
  const styles =
    variante === 'principal'
      ? 'bg-accent text-encre text-base font-bold'
      : 'bg-surface-2 text-texte font-semibold'
  return (
    <button
      type="button"
      {...props}
      className={`presse w-full rounded-[14px] px-4 py-3.5 disabled:opacity-40 ${styles} ${className}`}
    />
  )
}
