import { useState } from 'react'
import { ClipboardCheck } from 'lucide-react'
import { Feuille } from '../../../core/ui/Feuille'
import { ficheCourte, type QuestionnaireEnvoye } from './questions'

/** Questionnaire reçu, dans les messages (maquette 10 du 13/12/2026) : fiche courte, points à surveiller, puis tout. */
export function FicheQuestionnaire({ q, nom, mien }: { q: QuestionnaireEnvoye; nom: string; mien: boolean }) {
  const [tout, setTout] = useState(false)
  if (mien) return <p className="flex items-center gap-1.5 text-[15px] font-semibold"><ClipboardCheck className="h-5 w-5 shrink-0" strokeWidth={1.8} aria-hidden />Questionnaire envoyé à ton entraîneur</p>
  return (
    <div className="w-[min(78vw,20rem)]">
      <b className="block text-base">Questionnaire de {nom}</b>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13.5px]">
        {ficheCourte(q).map(([k, v]) => <div key={k} className="contents"><dt className="text-texte-3">{k}</dt><dd className="font-semibold">{v}</dd></div>)}
      </dl>
      {q.alertes.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {q.alertes.map((a) => <span key={a} className="rounded-full bg-attention/15 px-2.5 py-1 text-xs font-bold text-attention">{a}</span>)}
        </div>
      )}
      <button type="button" onClick={() => setTout(true)} className="presse mt-2.5 min-h-10 w-full rounded-xl bg-fond/60 text-sm font-semibold text-accent">Voir toutes les réponses</button>
      {tout && (
        <Feuille titre={`Questionnaire de ${nom}`} onFermer={() => setTout(false)}>
          <div className="space-y-4">
            {q.etapes.map((e) => (
              <section key={e.titre}>
                <h3 className="etiquette mb-1">{e.titre}</h3>
                {e.lignes.map((l) => (
                  <div key={l.question} className="border-t border-bordure py-1.5 text-sm first:border-t-0">
                    <p className="text-texte-3">{l.question}</p>
                    <p className="font-semibold whitespace-pre-wrap">{l.reponse}</p>
                  </div>
                ))}
              </section>
            ))}
            {q.autre && <section><h3 className="etiquette mb-1">Autre chose</h3><p className="text-sm whitespace-pre-wrap">{q.autre}</p></section>}
          </div>
        </Feuille>
      )}
    </div>
  )
}
