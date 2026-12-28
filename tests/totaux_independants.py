"""Recalcule les totaux des builds sans utiliser le code de l'app : données brutes relues sur pred.gg, calcul en Python.
Compare avec ce que la page affiche (tests/captures/totaux.json, écrit par le test du navigateur)."""
import json, os, urllib.request
ICI = os.path.dirname(os.path.abspath(__file__))
def q(t):
    r = urllib.request.Request('https://pred.gg/gql', json.dumps({'query': t}).encode(), {'content-type': 'application/json', 'user-agent': 'PredItems (projet de fan non officiel)'})
    return json.load(urllib.request.urlopen(r, timeout=60))['data']
items = {i['data']['name']: i['data'] for i in q('{ items { data { name totalPrice stats { stat value } } } }')['items'] if i['data']}
heros = {h['data']['name']: h['data'] for h in q('{ heroes { data { name attributes { stat values } } } }')['heroes'] if h['data']}
def arrondi(v, d=0):
    x = round(v + 1e-9, d); return f'{x:.{d}f}'.rstrip('0').rstrip('.') if d else f'{x:.0f}'
def lu(t): return float(t.replace('\u202f', '').replace('\u00a0', '').replace(' ', '').replace('%', '').replace('or', '').replace('+', '').replace(',', '.'))
ok = ko = 0
for b in json.load(open(os.path.join(ICI, 'captures', 'totaux.json'))):
    A = {a['stat']: a['values'] for a in heros[b['heros']]['attributes']}
    niv = lambda s: sum(A.get(s, [0])[:b['niveau']])            # valeur de base + gains de chaque niveau
    S = lambda s: sum(x['value'] for i in b['items'] for x in items[i]['stats'] if x['stat'] == s)
    haste = S('ABILITY_HASTE'); va = niv('ATTACK_SPEED') + S('ATTACK_SPEED')
    vrai = {'PV': niv('MAX_HEALTH') + S('HEALTH'), 'PHYSIQUE': S('PHYSICAL_POWER'), 'MAGIQUE': S('MAGICAL_POWER'), 'ARMURE_P': niv('BASIC_ARMOR') + S('PHYSICAL_ARMOR'), 'ARMURE_M': niv('ABILITY_ARMOR') + S('MAGICAL_ARMOR'),
            'VITESSE_ATT': va, 'ACCELERATION': haste, 'CRITIQUE': min(100, S('CRITICAL_CHANCE')), 'PEN_P': S('PHYSICAL_PENETRATION') + S('HYBRID_PENETRATION'), 'PEN_M': S('MAGICAL_PENETRATION') + S('HYBRID_PENETRATION'),
            'VOL': S('LIFESTEAL'), 'VOL_M': S('MAGICAL_LIFESTEAL'), 'OMNI': S('OMNIVAMP'), 'TENACITE': S('TENACITY'), 'SOINS': S('HEAL_AND_SHIELD_POWER'), 'REGEN_PV': niv('HEALTH_REGEN') * (1 + S('BASE_HEALTH_REGENERATION') / 100),
            'DEPLACEMENT': A['MOVEMENT_SPEED'][0] * (1 + S('MOVEMENT_SPEED') / 100), 'PRIX': sum(items[i]['totalPrice'] for i in b['items'])}
    if A.get('MAX_MANA', [0])[0]: vrai |= {'MANA': niv('MAX_MANA') + S('MANA'), 'REGEN_MANA': niv('MANA_REGEN') * (1 + S('BASE_MANA_REGENERATION') / 100)}
    ecarts = []
    for k, t in b['totaux'].items():
        dec = len(t.replace('\u202f', '').replace('\u00a0', '').rstrip('% or').split(',')[1]) if ',' in t else 0
        tol = 0.5 if dec == 0 and k in ('PV', 'MANA', 'ARMURE_P', 'ARMURE_M', 'VITESSE_ATT', 'DEPLACEMENT') else 0.0051
        if abs(lu(t) - vrai[k]) <= tol + 1e-6: ok += 1
        else: ko += 1; ecarts.append(f'{k} : page {t}, calcul {vrai[k]:.3f}')
    manquants = [k for k, v in vrai.items() if v and k not in b['totaux']]
    ko += len(manquants)
    plafond = 4 if 'CursedRing' in b['items'] else 3; ps = min(plafond, va / 100 / A['BASIC_ATTACK_TIME'][0])
    if abs(lu(b['attaques'].split()[0]) - ps) > 0.0051: ko += 1; ecarts.append(f"attaques par seconde : page {b['attaques']}, calcul {ps:.3f}")
    print(f"{b['heros']:<9} niveau {b['niveau']:>2}, {len(b['items'])} items : PV {vrai['PV']:.0f}, puissance {vrai['PHYSIQUE']:g}/{vrai['MAGIQUE']:g}, prix {vrai['PRIX']} ->", 'IDENTIQUE' if not ecarts and not manquants else f'ÉCARTS {ecarts} manquants {manquants}')
print(f'{ok} totaux identiques, {ko} écarts'); raise SystemExit(1 if ko else 0)
