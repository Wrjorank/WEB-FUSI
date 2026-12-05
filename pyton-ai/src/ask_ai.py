"""Terjemahkan permintaan bahasa bebas jadi input solver memakai Gemini.

  python ask_ai.py --prompt "Thor fokus listrik, tahan wind" --mc 70 --unlocked

Alurnya: AI mengusulkan build -> rule engine memeriksa tiap skill -> kalau ada
yang mustahil, alasannya dikirim balik dan AI merevisi (maks REVISIONS kali).
AI tidak pernah menghitung resep fusi; itu tetap urusan solver.
"""
import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from dataclasses import asdict, dataclass
from typing import List, Optional

sys.stdout.reconfigure(encoding='utf-8')

from rule_engine import (MAX_SLOTS, PERSONAS, SKILLS, canon_skill,
                         classify_skill, creatable, db, get_persona,
                         is_reward, set_unlocked)

MODELS = [m.strip() for m in os.environ.get('GEMINI_MODEL', 'gemini-flash-latest').split(',')
          if m.strip()]
REVISIONS = 2
RETRYABLE = (429, 500, 503, 504)

ELEM = {'sla': 'Slash', 'str': 'Strike', 'pie': 'Pierce', 'fir': 'Fire', 'ice': 'Ice',
        'ele': 'Elec', 'win': 'Wind', 'alm': 'Almighty', 'lig': 'Light', 'dar': 'Dark',
        'ail': 'Ailment', 'rec': 'Healing', 'sup': 'Support', 'pas': 'Passive', 'spe': 'Special'}


API = 'https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent'


@dataclass
class Build:
    persona: str
    mc: Optional[int]
    skills: List[str]
    reason: str


# hanya pustaka standar: hosting kecil tidak perlu pip install apa pun
SCHEMA = {
    'type': 'OBJECT',
    'properties': {
        'persona': {'type': 'STRING', 'description': 'nama persona persis dari katalog'},
        'mc': {'type': 'INTEGER', 'nullable': True,
               'description': 'level MC yang disebut pemain, selain itu null'},
        'skills': {'type': 'ARRAY', 'items': {'type': 'STRING'},
                   'description': f'1-{MAX_SLOTS} nama skill persis dari katalog'},
        'reason': {'type': 'STRING',
                   'description': 'alasan build 1-3 kalimat, bahasa Indonesia santai'},
    },
    'required': ['persona', 'mc', 'skills', 'reason'],
    'propertyOrdering': ['persona', 'mc', 'skills', 'reason'],
}


def msg(role, text):
    return {'role': role, 'parts': [{'text': text}]}


# --------------------------------------------------------------- katalog --
def blocked_cols(p) -> str:
    row = db['inherit'].get(p['inherits']) or {}
    no = [c for c, ok in row.items() if not ok]
    return ','.join(no) if no else '-'


def catalog(mc: Optional[int]) -> str:
    """Hanya persona yang sah jadi target (dan <= MC kalau MC diketahui).

    Menyaring di sini membuat AI tidak mungkin memilih target mustahil, dan
    prompt lebih pendek = respons lebih cepat.
    """
    ps = []
    for p in sorted(PERSONAS, key=lambda p: (p['arcana'], p['level'])):
        if not creatable(p) or (mc and p['level'] > mc):
            continue
        own = ', '.join(list(p['innate']) + [f"{x['name']}@{x['level']}" for x in p['learned']])
        tag = ' [hadiah SL]' if is_reward(p) else ''
        ps.append(f"{p['name']}{tag} | {p['arcana']} Lv{p['level']} | "
                  f"tolak warisan kolom: {blocked_cols(p)} | skill sendiri: {own}")
    ss = []
    for n, s in sorted(SKILLS.items()):
        col = '/'.join(s['col']) if s.get('col') else 'TIDAK BISA DIWARISKAN'
        ss.append(f"{n} | {ELEM.get(s.get('elem'), s.get('elem') or '-')} | "
                  f"rank {s.get('rank') or '-'} | kolom {col}")
    return ("## Persona target yang sah\n" + '\n'.join(ps)
            + "\n\n## Skill (nama | jenis | rank | kolom warisan)\n" + '\n'.join(ss))


def system_prompt(mc: Optional[int], unlocked: bool) -> str:
    cap = f"Level MC pemain {mc}: persona & skill di atas level itu tidak bisa dipakai." if mc \
        else "Pemain belum menyebut level MC; kalau tidak disebut, anggap late game."
    sl = ("Social Link pemain sudah maks, persona bertanda [hadiah SL] boleh dipilih."
          if unlocked else "Persona hadiah Social Link tidak tersedia.")
    return f"""Kamu ahli build Persona 3 Reload. Ubah permintaan pemain jadi SATU build:
satu persona target dan maksimal {MAX_SLOTS} skill, memakai nama PERSIS dari katalog.

Aturan yang wajib diikuti:
- Skill yang dipelajari persona itu sendiri (lihat "skill sendiri") gratis, utamakan.
- Skill lain harus diwariskan: kolom warisan skill TIDAK boleh ada di "tolak warisan kolom" persona.
- Skill "TIDAK BISA DIWARISKAN" hanya boleh kalau persona itu mempelajarinya sendiri.
- Build harus koheren: elemen serangan + Boost/Amp elemen yang sama, ditambah ketahanan/support
  yang diminta pemain. Jangan isi slot dengan skill acak.
- Kalau persona yang diminta tidak ada di katalog, pilih yang paling mirip dan jelaskan alasannya.
- {cap}
- {sl}
Jangan menghitung resep fusi; solver terpisah yang melakukannya.

{catalog(mc)}"""


# ---------------------------------------------------------------- validasi --
def problems(b: Build, mc: int) -> List[str]:
    p = get_persona(b.persona)
    if not p:
        return [f'persona "{b.persona}" tidak ada di katalog']
    if not creatable(p):
        return [f'{p["name"]} tidak bisa jadi hasil fusi saat ini']
    if p['level'] > mc:
        return [f'{p["name"]} Lv{p["level"]} di atas MC Lv{mc}']
    out = []
    if len(b.skills) > MAX_SLOTS:
        out.append(f'skill lebih dari {MAX_SLOTS}')
    for s in b.skills:
        status, data = classify_skill(p, s, mc)
        if status != 'IMPOSSIBLE':
            continue
        code, extra = data if isinstance(data, tuple) else (data, None)
        why = {'unknown_skill': 'nama tidak ada di katalog',
               'blocked_by_inherit_type': f'diblokir inherit type {p["inherits"]}',
               'no_donor': 'tidak ada donor',
               'donor_level_exceeds_mc': f'donor terendah {extra}'}.get(code, code)
        out.append(f'{s}: {why}')
    return out


# -------------------------------------------------------------------- api --
def call(model, contents, system) -> Build:
    body = {
        'systemInstruction': {'parts': [{'text': system}]},
        'contents': contents,
        'generationConfig': {
            'responseMimeType': 'application/json',
            'responseSchema': SCHEMA,
            'temperature': 0.3,
            # memilih dari katalog tidak butuh penalaran panjang
            'thinkingConfig': {'thinkingBudget': 1024},
        },
    }
    req = urllib.request.Request(
        API.format(model), data=json.dumps(body).encode(), method='POST',
        headers={'Content-Type': 'application/json',
                 'x-goog-api-key': os.environ['GEMINI_API_KEY']})
    with urllib.request.urlopen(req, timeout=40) as r:
        data = json.load(r)
    parts = data['candidates'][0]['content']['parts']
    text = ''.join(p.get('text', '') for p in parts if not p.get('thought'))
    j = json.loads(text)
    return Build(persona=str(j['persona']), mc=j.get('mc'),
                 skills=[str(s) for s in j.get('skills') or []], reason=str(j.get('reason', '')))


def generate(contents, system) -> Build:
    errors = []
    for model in MODELS:
        try:
            return call(model, contents, system)
        except urllib.error.HTTPError as e:
            errors.append(f'{model}: {e.code}')
            if e.code not in RETRYABLE:
                break
        except (KeyError, IndexError, ValueError, TypeError):
            errors.append(f'{model}: jawaban tidak valid')
        except Exception as e:  # timeout jaringan: lanjut ke model berikutnya
            errors.append(f'{model}: {type(e).__name__}')
    raise RuntimeError(f"Gemini tidak bisa dihubungi ({', '.join(errors)}). Coba lagi sebentar.")


def out(obj):
    print(json.dumps(obj, ensure_ascii=False))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--prompt', required=True)
    ap.add_argument('--mc', type=int)
    ap.add_argument('--unlocked', action='store_true')
    a = ap.parse_args()

    if not os.environ.get('GEMINI_API_KEY'):
        return out({'error': 'GEMINI_API_KEY belum diisi di .env.'})

    set_unlocked(a.unlocked)
    system = system_prompt(a.mc, a.unlocked)
    contents = [msg('user', a.prompt)]

    try:
        b = generate(contents, system)
        revised = 0
        while True:
            mc = a.mc or b.mc or 99
            issues = problems(b, mc)
            if not issues or revised >= REVISIONS:
                break
            # umpan balik dari rule engine: AI memperbaiki, bukan menebak ulang dari nol
            contents += [
                msg('model', json.dumps(asdict(b), ensure_ascii=False)),
                msg('user', "Pemeriksa aturan game menolak bagian build ini:\n- " + '\n- '.join(issues)
                    + "\nGanti HANYA bagian yang ditolak dengan alternatif yang sah, "
                      "pertahankan tema build-nya."),
            ]
            b = generate(contents, system)
            revised += 1
    except RuntimeError as e:
        return out({'error': str(e)})

    p = get_persona(b.persona)
    if not p or not creatable(p):
        return out({'error': f'AI memilih persona yang tidak bisa dipakai: {b.persona}'})

    skills, dropped = [], []
    for s in b.skills:
        c = canon_skill(s)
        if c and c not in skills:
            skills.append(c)
        elif not c:
            dropped.append(s)
    if not skills:
        return out({'error': 'AI tidak menghasilkan skill yang valid.'})

    out({'persona': p['name'], 'mc': a.mc or b.mc, 'skills': skills[:MAX_SLOTS],
         'reason': b.reason, 'dropped': dropped, 'revisions': revised,
         'unresolved': problems(b, a.mc or b.mc or 99), 'reward': is_reward(p)})


if __name__ == '__main__':
    main()
