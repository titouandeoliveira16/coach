"""
Vérifie une saison fixe (fichier privé à importer dans l'appli) contre l'arbre de décision (docs/arbre-entrainement.md,
partie 21) : CPA (« structurer une saison en 8 étapes »), Methodic, études. Aucune valeur personnelle ici : CP, watts
repères, dates des courses et de passage dehors sont lus dans le fichier.
Usage : python3 outils/saison-fixe/verifier.py ma-saison.json   (fichier { "saisonFixe": {...} } ou la saison seule)
"""
import json, datetime as dt, sys
F = json.load(open(sys.argv[1]))
F = F.get('saisonFixe', F)
S = F['semaines']
CP = F['cpRef']
R = F.get('reperes', {})
Z2, SV1, SOUPLE, ECH, A_FOND = R.get('z2W', round(CP * 0.65 / 5) * 5), R.get('sv1W', round(CP * 0.75 / 5) * 5), R.get('soupleW'), R.get('echW'), 600
DEHORS = R.get('dehorsDes', '9999-12-31')
# Jours de la personne (0 = lundi) ; par défaut ceux de Titouan. Les règles restent les mêmes pour tout le monde.
COURTS = R.get('joursCourts', [0, 1, 2, 3, 4])  # jours à 1 h 15 au plus
MAX_SEMAINE = R.get('maxSemaineMin', 75)  # 80 pour Titouan depuis le 25/12/2026
REPOS = R.get('jourRepos', 3)
MUSCU_OU_REPOS = R.get('jourMuscuOuRepos', 5)  # None : pas de règle
SPRINTS = R.get('jourSprints', 0)
jour0 = lambda s, k: (dt.date.fromisoformat(s['lundi']) + dt.timedelta(days=k)).isoformat()
COURSES = {jour0(s, k): j['titre'] for s in S for k, j in enumerate(s['jours']) if j['t'] == 'course'}
DUREES_COURSES = {jour0(s, k): j.get('min') or sum(x[0] for x in j['seg']) for s in S for k, j in enumerate(s['jours']) if j['t'] == 'course'}
pb = []
def p(i, msg): pb.append(f"S{i+1} ({S[i]['lundi']}) : {msg}")
jour = lambda s, k: (dt.date.fromisoformat(s['lundi']) + dt.timedelta(days=k)).isoformat()
tempo = lambda j: j['t'] == 'long' and any(0.8 * CP <= seg[1] <= 0.9 * CP for seg in j['seg'])
dures = lambda s: [k for k, j in enumerate(s['jours']) if j['t'] in ('dur', 'test') or (j['t'] == 'sv1' and s['bloc'] == 'base') or tempo(j) or (j['t'] == 'fait' and '30/15' in j['titre'])]
velo = lambda s: [j for j in s['jours'] if j['t'] not in ('repos', 'muscu')]
charge = [s for s in S]
prev_charge = None; prev_long = []
# Semaines chargées d'affilée juste avant la 1re semaine du fichier (pour la règle 3 + 1)
serie = R.get('chargeesAvant', 0)
serie_avant_aff = 0
deja_charge = R.get('chargeesAvant', 0) > 0  # 3 + 1 : compté à partir de la 1re semaine chargée (début de saison)
for i, s in enumerate(S):
    t = s['type']; m = s['min']
    # Semaine aménagée (30/12/2026) : « examens » = 4 séances, 1 seule séance dure, volume réduit exprès ;
    # « reprise » = la semaine qui suit. Ni l'une ni l'autre ne sert de référence de charge ; la progression de +10 %
    # et le rapport allégée / chargée ne s'y appliquent pas (Mujika & Padilla 2000 : intensité gardée, volume réduit)
    amenagee = s.get('amenagee')
    # 1. Séances de semaine : 1 h 15 au plus
    for k, j in enumerate(s['jours']):
        if k in COURTS and j['t'] not in ('repos', 'muscu', 'course') and j['min'] > MAX_SEMAINE + 1: p(i, f"{j['titre']} fait {j['min']} min en semaine (max {MAX_SEMAINE} min)")
    # 2. Z2 : plus de 30 min = blocs 9 + 1 ; jamais sous 40 min en semaine (sauf semaine de course)
    for j in s['jours']:
        if j['t'] == 'z2':
            souples = sum(1 for seg in j['seg'] if seg[1] < 0.55 * CP)
            if j['min'] > 30 and souples == 0 and 'repères' not in j['titre']: p(i, f"{j['titre']} : pas de 1′ souple")
            # Exception (8/12/2026) : une Z2 qui commence par les paliers d'un test (titre « Test… ») les garde
            if not j['titre'].startswith('Test') and any(abs(seg[1] - Z2) > 0 and seg[1] not in (SOUPLE, ECH) and seg[1] < 1.5 * CP for seg in j['seg']): p(i, f"{j['titre']} : watts Z2 inattendus")
    # 3. Sprints : une Z2 avec sprints, l'autre sans (semaines chargées)
    z2s = [j for j in s['jours'] if j['t'] == 'z2']
    if t == 'chargee':
        avec = [j for j in z2s if 'sprints' in j['titre'] or 'repères' in j['titre']]
        if len(avec) != 1: p(i, f"{len(avec)} Z2 avec sprints (attendu : 1)")
    # 4. Nombre de séances dures
    nd = len(dures(s))
    if t == 'chargee':
        attendu = 1 if amenagee == 'examens' else 2 if m >= 300 else 1
        if nd != attendu: p(i, f"{nd} séance(s) dure(s) pour {m // 60} h {m % 60:02d} (attendu : {attendu})")
    if t == 'allegee' and nd != 1: p(i, f"semaine allégée avec {nd} intensités (attendu : 1)")
    if t == 'allegee' and not amenagee and len(velo(s)) < 5 and 'Repos ·' not in str(s['jours']): p(i, f"semaine allégée avec {len(velo(s))} séances (attendu : 5)")
    if s['bloc'] == 'vo2' and any(seg[1] == SV1 for j in s['jours'] if j['t'] == 'long' for seg in j['seg']): p(i, "1er seuil dans la longue pendant le bloc VO2max")
    for j in s['jours']:
        if j['seg'] and j['t'] not in ('course', 'fait') and abs(j['min'] % 5) != 0: p(i, f"{j['titre']} : durée pas ronde ({j['min']} min)")
        if any(seg[1] == SV1 for seg in j['seg']) and SV1 > 0.8 * CP: p(i, '1er seuil au-dessus de 80 % de la CP')
    if t == 'recuperation' and nd: p(i, "intensité en récupération")
    # Document kJ : 2 à 3 séances « stress » par semaine au plus (les 2 dures + au plus une longue au rythme de course)
    if nd > 2: p(i, f'{nd} séances au-dessus du 1er seuil (CPA : 1 à 2)')
    if any(tempo(j) for j in s['jours']) and s['bloc'] not in ('spe', 'spe2'): p(i, 'rythme de course dans la longue hors spécifique')
    # 5. Jamais deux jours durs de suite
    ds = sorted(dures(s) + [k for k, j in enumerate(s['jours']) if j['t'] == 'course'])
    for a, b in zip(ds, ds[1:]):
        if b - a == 1: p(i, f"deux jours durs de suite ({a}, {b})")
    # 6. 1er seuil : blocs de 10 à 25 min, au plus 60 % de la sortie longue, jamais en allégée
    for j in s['jours']:
        if 'shuttling' in j['titre']: continue
        # Paliers de 3 min d'un test (titre « Test… ») : pas des blocs au 1er seuil (9/12/2026, 1er seuil passé à 180 W)
        blocs = [seg for seg in j['seg'] if seg[1] == SV1 and not (j['titre'].startswith('Test') and seg[0] == 3)]
        if blocs and t in ('allegee', 'affutage', 'recuperation', 'course'): p(i, f"1er seuil en semaine {t}")
        for seg in blocs:
            if not 10 <= seg[0] <= 25: p(i, f"{j['titre']} : bloc au 1er seuil de {seg[0]:.0f} min (10 à 25)")
        if j['t'] == 'long' and blocs and sum(x[0] for x in blocs) > 0.6 * j['min']: p(i, "1er seuil > 60 % de la longue")
    # 8. Charge : +10 % au plus d'une semaine chargée à la précédente, sauf la 1re semaine du fichier
    if t == 'chargee' and not amenagee:
        if prev_charge and i > 0 and m > prev_charge * 1.10 + 1: p(i, f"charge +{round((m / prev_charge - 1) * 100)} % (max +10 %)")
        prev_charge = m
    # 9. Semaines chargées d'affilée : 3 au plus (5 en spécifique), jamais 5 avant l'affûtage
    if t == 'affutage' and serie > 4: p(i, f"{serie} semaines chargées juste avant l'affûtage (4 au plus)")
    # 9 bis. 3 chargées + 1 allégée autant que possible (20/12/2026, Titouan) : jamais une allégée après moins de 2 chargées
    if t == 'allegee' and i > 0 and serie < 2 and deja_charge: p(i, f"allégée après {serie} semaine(s) chargée(s) seulement (3 + 1 : 2 au moins, 3 de préférence)")
    if t == 'chargee': serie += 1; deja_charge = True
    else: serie = 0
    if t == 'chargee' and serie > (5 if s['bloc'] in ('spe', 'spe2') else 3): p(i, f"{serie} semaines chargées d'affilée")
    # 10. Allégée : −25 à −40 % de la dernière chargée
    if t == 'allegee' and not amenagee and prev_charge and not 0.6 <= m / prev_charge <= (0.8 if any(j['t'] == 'test' for j in s['jours']) else 0.75): p(i, f"allégée à {round(m / prev_charge * 100)} % de la semaine chargée")
    # 11. Affûtage : 70 % puis 55 % (course à part)
    if t == 'affutage' and prev_charge and not 0.8 <= m / prev_charge <= 1.0: p(i, f"affûtage à {round(m / prev_charge * 100)} % (CPA : −20 % au plus)")
    if t in ('affutage', 'course') and any(seg[1] == SV1 for j in s['jours'] for seg in j['seg']): p(i, 'affûtage : 1er seuil (CPA : Z1-Z2 seulement entre les séances dures)')
    if t in ('affutage', 'course') and any('sprints' in j['titre'] for j in s['jours']): p(i, 'affûtage : sprints')
    if t == 'course':
        hors = sum(j['min'] for j in velo(s) if j['t'] != 'course')
        if prev_charge and not 0.5 <= hors / prev_charge <= 0.85: p(i, f"semaine de course à {round(hors / prev_charge * 100)} % hors course")
        kc = [k for k, j in enumerate(s['jours']) if j['t'] == 'course'][0]
        if s['jours'][kc - 2]['t'] not in ('repos',): p(i, "pas de repos à J-2")
        if 'Ouverture' not in s['jours'][kc - 1]['titre']: p(i, "pas d'ouverture la veille")
        if jour(s, kc) not in COURSES: p(i, f"course le {jour(s, kc)} : mauvaise date")
    if t == 'recuperation' and prev_charge and not 0.3 <= m / prev_charge <= 0.68: p(i, f"récupération à {round(m / prev_charge * 100)} %")
    # 12. Sortie longue : +10 min au plus par semaine chargée, 2 h 30 sur home trainer, 4 h au plus
    lg = [j for j in s['jours'] if j['t'] == 'long']
    if lg:
        L = lg[0]['min']
        if L > 240: p(i, f"sortie longue de {L} min (> 4 h)")
        if s['lundi'] < DEHORS and L > 150: p(i, "sortie longue > 2 h 30 sur home trainer")
        hist = [x for x in prev_long[-6:]]
        if hist and t == 'chargee' and L > max(hist) * 1.1 + 1 and 'répétition' not in (s.get('note') or '').lower(): p(i, f"sortie longue {L} min > +10 % de la plus longue des 6 semaines ({max(hist)})")
        prev_long.append(L)
    for j in s['jours']:
        if j['t'] == 'course': prev_long.append(j['min'])
    # 13. Polarité : au moins 80 % du temps en facile (77 % toléré en spécifique)
    if s["facile"] < 75: p(i, f"seulement {s['facile']} % du temps en facile")
    # 14. Muscu (séance seule ou après une Z2) : au moins 5 jours avant une cyclo, 3 jours avant une course FFC courte
    #     (2 h 30 au plus) (12/12/2026, relecteur : Pritchard 2015 et 2018, Doma 2017)
    for k, j in enumerate(s['jours']):
        if j['t'] == 'muscu' or (j['t'] == 'z2' and 'muscu' in j['titre'].lower()):  # aussi « Z2 + muscu (après la Z2) »
            d = jour(s, k)
            for c in COURSES:
                e = (dt.date.fromisoformat(c) - dt.date.fromisoformat(d)).days
                if 0 <= e < (3 if DUREES_COURSES[c] <= 150 else 5): p(i, f"muscu {e} jours avant {COURSES[c]}")
    # 15. Jours : jeudi repos, samedi muscu ou repos (sauf veille de course, ou, exceptionnellement, test CP pendant des vacances, écrit dans la note de la semaine : 20/12/2026)
    JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche']
    if s['jours'][REPOS]['t'] not in ('repos',) and i > 0: p(i, f"{JOURS[REPOS]} n'est pas un repos")  # la 1re semaine du fichier peut être déjà commencée
    if MUSCU_OU_REPOS is not None and s['jours'][MUSCU_OU_REPOS]['t'] not in ('muscu', 'repos') and 'Ouverture' not in s['jours'][MUSCU_OU_REPOS]['titre'] and s['jours'][MUSCU_OU_REPOS]['t'] != 'course' and not (s['jours'][MUSCU_OU_REPOS]['t'] == 'test' and 'vacances' in (s.get('note') or '').lower()): p(i, f"{JOURS[MUSCU_OU_REPOS]} : ni muscu ni repos")
# 16. Tests : 2 à 3 par an (CPA), en semaine allégée, en fin de bloc ; les courses servent aussi de test
tests = [(i, jour(s, k)) for i, s in enumerate(S) for k, j in enumerate(s['jours']) if j['t'] == 'test']
if not 1 <= len(tests) + R.get('testsDejaFaits', 0) <= 3: pb.append(f"{len(tests)} test(s) prévus (CPA : 2 à 3 par an, courses en plus)")
for i, d in tests:
    if S[i]['type'] != 'allegee': p(i, "test hors semaine allégée")
    # Fin de bloc, ou fin d'un cycle 3 + 1 (allégée après 3 chargées) dans un bloc long (20/12/2026)
    cycle = i >= 3 and all(S[i - k]['type'] == 'chargee' for k in (1, 2, 3))
    if S[i + 1]['bloc'] == S[i]['bloc'] and not cycle: p(i, "le test n'est ni en fin de bloc ni après 3 semaines chargées")
print("\n".join(pb) if pb else "Aucun problème : toutes les règles sont respectées.")

# --- Audit séance par séance ---
avant_audit = len(pb)
from collections import Counter
for i, s in enumerate(S):
    for k, j in enumerate(s['jours']):
        seg = j['seg']
        if j['t'] in ('dur', 'sv1'):
            efforts = [x for x in (seg[7:] if len(seg) > 2 and seg[0][0] == 5 and seg[1][0] == 2 else seg[8:] if len(seg) > 3 and seg[0][0] == 5 and seg[1][0] == 5 and seg[2][0] == 2 else seg[2:]) if x[1] > 0.68 * CP and x[0] >= 0.25]  # sans la minute d'éveil de l'échauffement
            durees = Counter(round(x[0], 2) for x in efforts)
            if len(durees) > 1 and not any(w in j['titre'] for w in ('30/15', '40/20', 'Test', 'shuttling', 'relances', 'départ')): pb.append(f"S{i+1} {j['titre']} : blocs de longueurs différentes {dict(durees)}")
            if not 40 <= j['min'] <= MAX_SEMAINE: pb.append(f"S{i+1} {j['titre']} : {j['min']} min")
        # Retour au calme : 10 min au plus après le dernier effort d'une séance dure (21/12/2026, Titouan : le temps en plus va en Z2)
        if j['t'] in ('dur', 'sv1', 'test'):
            calme = 0
            for x in reversed(seg):
                if x[1] > 0.56 * CP: break
                calme += x[0]
            if calme > 10.01: pb.append(f"S{i+1} {j['titre']} : {calme:.0f} min de retour au calme (10 au plus)")
        if j['t'] == 'z2' and j['min'] < 30: pb.append(f"S{i+1} Z2 de {j['min']} min")
        if j['t'] == 'z2' and ('sprints' in j['titre'] or 'repères' in j['titre']) and k != SPRINTS and i > 0: pb.append(f"S{i+1} sprints hors du jour prévu")
        if j['t'] == 'long':
            b = [x for x in seg if x[1] >= SV1]
            if b:
                debut = 0
                for x in seg:
                    if x[1] >= SV1: break
                    debut += x[0]
                if debut < 20: pb.append(f"S{i+1} longue : blocs avant 20 min de Z2")
print('Audit séances :', '\n'.join(pb[avant_audit:]) or 'rien à signaler')
