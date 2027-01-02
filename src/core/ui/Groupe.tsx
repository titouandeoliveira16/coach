/** Titre en minuscules, en gras (audit du 2/1/2027 : plus de petites capitales espacées). Titre d'un groupe de réglages (« Moi », « Appareils », « L'appli »). */
export function Groupe({ titre }: { titre: string }) {
  return <h2 className="px-1 pt-3 text-[15px] font-bold text-texte-2">{titre}</h2>
}
