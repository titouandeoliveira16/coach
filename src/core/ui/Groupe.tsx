/** Titre d'un groupe de réglages (« Moi », « Appareils », « L'appli »). */
export function Groupe({ titre }: { titre: string }) {
  return <h2 className="px-1 pt-3 text-[13px] font-semibold tracking-wide text-texte-3 uppercase">{titre}</h2>
}
