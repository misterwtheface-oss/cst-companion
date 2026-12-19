"""Build the CST companion's shipped data + assets from the sibling ../_cst_extract datamine.

usage: python tools/build_data.py [--strict] [--force]

In:   ../_cst_extract/data/app/*.json (built there by tools/build_app_data.py; chances computed there, never here)
      ../_cst_extract/assets/images/Sprite/<name> @<pathID>.png (card art, matched by name + pathID; SPEC § 5)
      ../_cst_extract/assets/fonts/ (UI survey: ../_cst_extract/code/procedural/06_ui.md)
Out:  data/data.js          window.CST = {...} (SPEC § 3; the only data file the app loads)
      data/provenance.json  every shipped asset -> its source file in the extract (file name carries the pathID)
      assets/cards/ (art, lossy WebP q88 at native size), assets/thumbs/ (128 px wide, Lanczos down), assets/ui/
      (frames, icons; lossless), assets/fonts/ (woff2 subsets), assets/app/ + manifest.webmanifest, precache-list.json
Guards (A-provenance-guards): unknown card / area references, art that does not resolve to exactly one file, repeated
area display names and data over budget are errors; every path in data.js exists and has provenance. --strict exits
non-zero on any error.
"""
import hashlib
import json
import os
import re
import sys
from collections import defaultdict

APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WS = os.path.dirname(APP)
X = os.path.join(WS, '_cst_extract')
SRC = os.path.join(X, 'assets')
DATA = os.path.join(X, 'data', 'app')
sys.path.insert(0, os.path.join(WS, 'tools', 'app'))
from assets import Shipper  # noqa: E402
import pwa  # noqa: E402

STRICT = '--strict' in sys.argv
sh = Shipper(APP, SRC, force='--force' in sys.argv)
errors = sh.errors
BUDGET = 1_500_000  # data.js raw bytes (SPEC § 3.3)


def load(name):
    with open(os.path.join(DATA, f'{name}.json'), encoding='utf-8') as f:
        return json.load(f)


cards_x, actions_x, areas_x = load('cards'), load('actions'), load('areas')
bps_x, recipes_x, stats_x, tags_x = load('blueprints'), load('recipes'), load('stats'), load('tags')
sources_x, made_x, used_x = load('sources'), load('made_by'), load('used_in')

SPRITES = defaultdict(list)
for fn in os.listdir(os.path.join(SRC, 'images', 'Sprite')):
    m = re.fullmatch(r'(.*) @(-?\d+)\.png', fn)
    if m:
        SPRITES[(m.group(1), int(m.group(2)))].append(fn)


def sprite(ref, what):
    """{name, pid} from the extract -> its one exported PNG (relative to SRC), or an error."""
    hits = SPRITES.get((ref['name'], ref['pid']), [])
    if len(hits) != 1:
        errors.append(f'{what}: art {ref["name"]} @{ref["pid"]} matches {len(hits)} files')
        return None
    return f'images/Sprite/{hits[0]}'


art_map = {}  # art key "<sprite>-<pid>" -> [full URL, thumb URL or null]; records carry the key (SPEC § 3 `img`)


def art(ref, what, thumb=True):
    """sprite ref -> art key; one shipped file per sprite (1870 cards share 789 art files)"""
    if not ref:
        return None
    key = f'{ref["name"]}-{ref["pid"]}'
    if key not in art_map or (thumb and art_map[key] and not art_map[key][1]):
        src = sprite(ref, what)
        if not src:
            art_map[key] = None
            return None
        art_map[key] = [sh.ver(sh.ship(src, 'cards', name=key, quality=88)),
                        sh.ver(sh.ship(src, 'thumbs', name=key, size=192, quality=88)) if thumb else None]
    return key if art_map[key] else None


def chance(c):
    """[skills 0, skills max]; a single number when both are equal (most actions do not scale with skills)"""
    return c['base'] if c['base'] == c['skilled'] else [c['base'], c['skilled']]


mod_table, mod_index = [], {}


def intern_mod(m):
    """modifiers repeat across outcomes: stored once in CST.mods, outcomes carry indexes (SPEC § 3.3 size lever)"""
    key = json.dumps(m, sort_keys=True)
    if key not in mod_index:
        mod_index[key] = len(mod_table)
        mod_table.append(m)
    return mod_index[key]


def card_ref(cid, what):
    if cid not in cards_x:
        errors.append(f'{what}: unknown card {cid}')
    return cid


# ---- cards ----------------------------------------------------------------------------------------------------
cards = {}
for cid, c in cards_x.items():
    rec = {'n': c['name'] or cid, 't': c['type'], 'd': c['description'], 'img': art(c['image'], f'card {cid}'),
           'bg': art(c['background'], f'card {cid} background', thumb=False),
           'tags': c['tags'], 'w': c['weight']}
    cards[cid] = {k: v for k, v in rec.items() if v not in (None, '', [], 0) or k == 'n'}

# ---- actions --------------------------------------------------------------------------------------------------
KIND = {'button': 'b', 'drag': 'd', 'automatic': 'a', 'milestone': 'm'}
DUR_KEY = re.compile(r'Required(\w+?)Percent')


def requirements(r):
    out = {}
    if r.get('stats'):
        out['stats'] = [{'s': x['stat'], 'r': x['range']} for x in r['stats']]
    cs = [{'c': card_ref(x['TriggerCard'], 'requirement'), 'not': x.get('Inverted', False),
           'hand': x.get('OnlyInHand', False)} for x in r.get('cards_on_board', []) if x.get('TriggerCard')]
    if cs:
        out['cards'] = cs
    ts = [{'tag': x['TriggerTag'], 'not': x.get('Inverted', False), 'hand': x.get('OnlyInHand', False)}
          for x in r.get('tags_on_board', []) if x.get('TriggerTag')]
    if ts:
        out['tags'] = ts
    dur = {}
    for k, v in (r.get('receiving_durability') or {}).items():
        m = DUR_KEY.fullmatch(k)
        if m and v:
            dur[m.group(1)] = v
    if dur:
        out['dur'] = dur
    return out


def modifier(m):
    if m['kind'] == 'stat':
        return {'k': 'stat', 's': m['stat'], 'r': m['range'], 'w': m['weight'], 'oor': m['out_of_range']}
    if m['kind'] == 'durability':
        return {'k': 'dur', 'd': m['durability'], 'r': m['range'], 'w': m['weight'], 'oor': m['out_of_range']}
    out = {'k': 'card', 'per': m['per_card'], 'max': m['max_stack']}
    if m.get('card'):
        out['c'] = card_ref(m['card'], 'modifier')
    if m.get('tag'):
        out['tag'] = m['tag']
    if m.get('only_in_hand'):
        out['hand'] = True
    return out


def outcome(r, what):
    o = {'n': r['name'], 'msg': r['message'], 'p': chance(r['chance']),
         'it': [{'c': card_ref(i['card'], what), 'lo': i['min'], 'hi': i['max'], 'p': chance(i['chance']),
                 'e': chance(i['expected'])} for i in r['items']],
         'liq': {'c': card_ref(r['liquid']['card'], what), 'lo': r['liquid']['amount'][0],
                 'hi': r['liquid']['amount'][1]} if r.get('liquid') else None,
         'enc': r.get('encounter'), 'uses': r['uses'] if r['uses'] != [0, 0] else None,
         'mods': [intern_mod(modifier(m)) for m in r['modifiers']], 'ok': r.get('success') or None}
    return {k: v for k, v in o.items() if v not in (None, '', [])}


CHG = {'Destroy': 'D', 'Transform': 'T', 'DurabilityChanges': 'U'}


def change(ch, what):
    """what the action does to its card: D destroy / T transform / U durability changes, ':<card>' = becomes it"""
    if not ch:
        return None
    if ch['type'] not in CHG:
        errors.append(f'{what}: unknown card change {ch["type"]}')
        return None
    return CHG[ch['type']] + (f':{card_ref(ch["into"], what)}' if ch.get('into') else '')


def tagged(tags):
    return {c for t in tags or [] for c in tags_x.get(t, {}).get('cards', [])}


actions = []
for i, a in enumerate(actions_x):
    if a['id'] != i:
        errors.append(f'action ids out of order at {i}')
    what = f'action {i} ({a["card"]} / {a["name"]})'
    rec = {'c': card_ref(a['card'], what), 'k': KIND[a['kind']], 'n': a['name'], 'ds': a['description'],
           'min': a['minutes'], 'req': requirements(a['requires']), 'chg': change(a.get('card_change'), what),
           'out': [outcome(r, what) for r in a['results']],
           # cards named directly; cards that qualify through a tag come from tags[t].cards (SPEC § 3.3 size lever)
           'use': [card_ref(c, what) for c in a.get('use_with', []) if c not in tagged(a.get('use_with_tags'))],
           'useTags': a.get('use_with_tags'),
           'both': a.get('both_ways') or None, 'unreach': a.get('unreachable') or None,
           'ex': a.get('exploration'), 'finds': a.get('finds_per_use'), 'at': a.get('at'), 'when': a.get('when'),
           'open': a.get('automatic_on_open') or None, 'back': a.get('travel_back') or None}
    actions.append({k: v for k, v in rec.items() if v not in (None, '', [], {})})

# ---- areas ----------------------------------------------------------------------------------------------------
ORIGIN = [(re.compile(r'default$'), lambda m: 's'), (re.compile(r'arrival via (\w+)$'), lambda m: 'r'),
          (re.compile(r'exploration_result@([\d.]+) of '), lambda m: f'x:{round(float(m.group(1)) * 100)}'),
          (re.compile(r'explore of '), lambda m: 'f'),
          (re.compile(r'(?:dismantle|interaction|durability) of (\w+)\.'), lambda m: f'p:{m.group(1)}'),
          (re.compile(r'transform of (\w+)\.'), lambda m: f't:{m.group(1)}'),
          (re.compile(r'self-triggered event$'), lambda m: 'e')]


def origin(h, what):
    for rx, fn in ORIGIN:
        m = rx.match(h)
        if m:
            return fn(m)
    errors.append(f'{what}: unknown origin {h!r}')
    return h


def ranked(pool):
    """{item: {best_chance, actions}} -> {item: [actionId]} with items by best chance, actions by chance"""
    out = {}
    for it, v in sorted(pool.items(), key=lambda kv: -kv[1]['best_chance']):
        card_ref(it, 'area resource')
        out[it] = [x['action'] for x in sorted(v['actions'], key=lambda x: -x['chance']['base'])]
    return out


by_name = defaultdict(list)
for k, ar in areas_x.items():
    by_name[ar['name']].append(k)
# SPEC § 6.2: an area sharing its name is labelled by the card that leads into it ("High Chamber · Crystal Chamber"),
# when that card names something other than the area itself or a generic way in (Exit, Shaft, "... Path"); most
# common such card wins
GENERIC_WAY_IN = {'Exit', 'Shaft'}
entry_names = defaultdict(lambda: defaultdict(int))
for k, ar in areas_x.items():
    for x in ar['connections']:
        nm = (cards_x.get(x['via']) or {}).get('name', '')
        if x['to'] in areas_x and nm and nm not in GENERIC_WAY_IN and not nm.endswith(' Path') and nm != areas_x[x['to']]['name']:
            entry_names[x['to']][nm] += 1


def fallback_n2(reach):
    if reach.get('from') == 'built' and reach.get('hops') == 0:
        return 'built'
    return f'from {areas_x[reach["prev"]]["name"]}' if reach.get('prev') in areas_x else None


n2_of = {}
for name, ks in by_name.items():
    if len(ks) < 2:
        continue
    for k in ks:
        e = entry_names.get(k)
        n2_of[k] = max(e, key=lambda nm: (e[nm], nm)) if e else None
    bare = [k for k in ks if not n2_of[k]]
    if len(bare) > 1:  # one area may keep the plain name; the rest fall back to where you reach them from
        for k in bare:
            n2_of[k] = fallback_n2(areas_x[k]['reach'] or {})
areas = {}
for k, ar in areas_x.items():
    what = f'area {k}'
    reach = ar['reach'] or {}
    n2 = n2_of.get(k)  # unique display names checked below
    rec = {'n': ar['name'], 'n2': n2, 'img': cards.get(k, {}).get('img'), 'ex': ar['explorable'], 'dark': ar['dark'] or None,
           'hot': ar['hot'] or None, 'inst': ar['instanced'] or None,
           'cards': [{'c': card_ref(x['card'], what), 'how': sorted({origin(h, what) for h in x['how']})}
                     for x in ar['cards']],
           'acts': ar['actions'], 'res': ranked(ar['resources']), 'haz': ranked(ar['hazards']),
           'links': [{'to': x['to'], 'via': x['via'], 'a': x['action'], 'p': x['chance'], 'min': x['minutes']}
                     for x in ar['connections']],
           'imp': ar['improvements'], 'dmg': ar['damages'], 'hops': reach.get('hops'),
           'built': (reach.get('from') == 'built') or None}
    for x in rec['links']:
        if x['to'] != 'previous' and x['to'] not in areas_x:
            errors.append(f'{what}: link to unknown area {x["to"]}')
    areas[k] = {kk: v for kk, v in rec.items() if v not in (None, '', [], {})}
for name, ks in by_name.items():
    labels = [areas[k].get('n2') for k in ks]
    if len(ks) > 1 and len(set(labels)) != len(labels):
        errors.append(f'areas named {name}: display names not unique {labels}')

# ---- crafting -------------------------------------------------------------------------------------------------
bps = {}
for b in bps_x:
    what = f'blueprint {b["id"]}'
    rec = {'n': b['name'], 'img': cards.get(b['id'], {}).get('img'), 'unlock': b['unlock_text'], 'res_h': b['research_hours'],
           'min': b['minutes_per_stage'],
           'st': [[{k: v for k, v in {'cs': [card_ref(c, what) for c in e['cards']], 'g': e['group'],
                                      'q': e['quantity'], 'keep': e['kept'] or None}.items() if v is not None}
                   for e in st] for st in b['stages']],
           'out': [{'c': card_ref(r['card'], what), 'q': r['quantity']} for r in b['result']],
           'where': [{k: v for k, v in x.items() if v is not None} for x in b['start_needs']]}
    bps[b['id']] = {k: v for k, v in rec.items() if v not in (None, '', [])}
recipes = [{'ck': card_ref(r['cooker'], 'recipe'), 'n': r['name'], 'in': r['inputs'], 'min': r['minutes'],
            'out': r['outputs']} for r in recipes_x]
recipe_idx = defaultdict(list)
for i, r in enumerate(recipes_x):
    recipe_idx[(r['cooker'], r['name'])].append(i)


def ref(x, cid, side):
    if 'blueprint' in x:
        out = {'bp': x['blueprint']}
        if side == 'used':
            out['st'] = x['stage']
            if x['kept']:
                out['keep'] = True
        return out
    hits = recipe_idx.get((x['cooker'], x['recipe']), [])
    key = 'out' if side == 'made' else 'inputs'
    hits = [i for i in hits if cid in (recipes_x[i]['outputs'] if side == 'made' else recipes_x[i]['inputs'])]
    if not hits:
        errors.append(f'{side} ref for {cid}: no recipe {x["cooker"]} / {x["recipe"]} ({key})')
        return None
    return {'rc': hits[0]}


idx = {'src': {cid: sorted({s['action'] for s in v}) for cid, v in sources_x.items()},
       'made': {cid: [r for r in (ref(x, cid, 'made') for x in v) if r] for cid, v in made_x.items()},
       'used': {cid: [r for r in (ref(x, cid, 'used') for x in v) if r] for cid, v in used_x.items()},
       'area_of': defaultdict(list)}
for k, ar in areas.items():
    for x in ar.get('cards', []):
        idx['area_of'][x['c']].append(k)

# ---- UI kit and fonts (06_ui.md) ------------------------------------------------------------------------------
UI = ['PageFrameTextureAlphaSquareLighter @1324', 'PageFrameTextureAlphaSquareLighterRounded @284',
      'RoundedRect @776', 'RoundedRectNoMargins @397', 'RoundedFrame @493', 'SmallRoundedRect @1053',
      'SmallRoundedRect_Line @779', 'StackKnob @334', 'PaperTexture @68', 'Blueprints_Icon @1340',
      'BigArrow_Right @0', 'Spoilage @375', 'Durability @825', 'Fuel @516', 'Weight @0', 'Cooking @0']
ui = {}
for key in UI:
    name, pid = key.split(' @')
    hits = [f for (n, p), fs in SPRITES.items() if n == name and (pid == '0' or p == int(pid)) for f in fs]
    if len(hits) != 1:
        errors.append(f'ui sprite {key}: {len(hits)} files {hits[:3]}')
        continue
    ui[name] = sh.ver(sh.ship(f'images/Sprite/{hits[0]}', 'ui', name=name))

KEEP = ''.join(chr(c) for c in range(0x20, 0x7f)) + '–—‘’“”…×·°%€£ÀÁÂÄÇÈÉÊËÍÎÏÑÓÔÖÚÛÜàáâäçèéêëíîïñóôöúûü'


def font(src, name):
    """subset to Latin + punctuation, woff2 (fontTools); provenance -> the original font file"""
    from fontTools import subset
    full = os.path.join(SRC, 'fonts', src)
    rel = f'assets/fonts/{name}.woff2'
    if not os.path.isfile(full):
        errors.append(f'missing font {src}')
        return None
    out = os.path.join(APP, rel)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    if sh.force or not os.path.isfile(out) or os.path.getmtime(out) < os.path.getmtime(full):
        opts = subset.Options()
        opts.flavor = 'woff2'
        opts.layout_features = ['*']
        f = subset.load_font(full, opts)
        s = subset.Subsetter(opts)
        s.populate(text=KEEP)
        s.subset(f)
        subset.save_font(f, out, opts)
    sh.prov[rel] = f'fonts/{src}'
    return sh.ver(rel)


fonts = {'body': font('LiberationSans.ttf', 'LiberationSans'), 'head': font('Lezerno DEMO.otf', 'Lezerno')}

out = {'cards': cards, 'areas': areas, 'actions': actions, 'bps': bps, 'recipes': recipes, 'stats': stats_x,
       'tags': {k: {'n': v['name'], 'cards': v['cards']} for k, v in tags_x.items() if v['cards']},
       'mods': mod_table, 'idx': idx, 'art': art_map, 'ui': ui, 'fonts': fonts}


def walk(o):
    if isinstance(o, dict):
        for v in o.values():
            yield from walk(v)
    elif isinstance(o, list):
        for v in o:
            yield from walk(v)
    elif isinstance(o, str) and o.startswith('assets/'):
        yield o


sh.check(walk(out))
body = json.dumps(out, ensure_ascii=False, separators=(',', ':'))
out_v = hashlib.md5(body.encode('utf-8')).hexdigest()[:8]
js = f'window.CST={{"v":"{out_v}",' + body[1:] + ';\n'
if len(js.encode('utf-8')) > BUDGET:
    errors.append(f'data.js {len(js.encode("utf-8")):,} bytes over budget {BUDGET:,} (SPEC § 3.3)')
for e in errors[:40]:
    print('ERROR', e)
if len(errors) > 40:
    print(f'... {len(errors) - 40} more errors')
if errors and STRICT:
    sys.exit(1)
os.makedirs(os.path.join(APP, 'data'), exist_ok=True)
with open(os.path.join(APP, 'data', 'data.js'), 'w', encoding='utf-8', newline='\n') as f:
    f.write(js)

# Installable app (PWA tier 2): the game's Survival Guide notebook icon on the parchment panel colour (06_ui.md § 4).
ICON = 'images/Sprite/SurvivalGuide_Icon @1337.png'
man = {'name': 'Card Survival Companion', 'short_name': 'CST Companion',
       'description': 'Areas, resources and actions of Card Survival: Tropical Island.',
       'start_url': './', 'scope': './', 'display': 'standalone', 'orientation': 'any',
       'background_color': '#e2d7c4', 'theme_color': '#352f26'}
pwa.write_install(APP, os.path.join(SRC, ICON), man, pixel=0, field=(0xe2, 0xd7, 0xc4))
for fn in ('icon-192.png', 'icon-512.png', 'icon-512-maskable.png', 'apple-touch-icon.png'):
    sh.prov[f'assets/app/{fn}'] = ICON

# Offline (sw.js): every URL the app can fetch beyond the shell, exactly as requested (with ?v=).
urls = sorted(set(walk(out)) | {f'data/data.js?v={hashlib.md5(js.encode("utf-8")).hexdigest()[:8]}'})
with open(os.path.join(APP, 'precache-list.json'), 'w', encoding='utf-8', newline='\n') as f:
    json.dump({'v': hashlib.md5('\n'.join(urls).encode()).hexdigest()[:8], 'urls': urls}, f, indent=0)
    f.write('\n')
sh.write_provenance()
n_art = sum(1 for a in art_map.values() if a)
print(f'cards {len(cards)} | areas {len(areas)} | actions {len(actions)} | blueprints {len(bps)} | '
      f'recipes {len(recipes)} | art files {n_art} | assets {len(sh.prov)} | errors {len(errors)}')
print(f'data.js {len(js.encode("utf-8")):,} bytes (budget {BUDGET:,})')
stamp = os.path.join(WS, 'tools', 'app', 'stamp_cache.py')
if os.path.isfile(stamp) and os.path.isfile(os.path.join(APP, 'index.html')):
    os.system(f'python "{stamp}" "{APP}"')
