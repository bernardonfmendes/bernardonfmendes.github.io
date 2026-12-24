"""Política de segurança de conteúdo (CSP) em cada proposta: só correm os scripts que já vêm na página (cada um com a sua impressão
digital sha256) e o das estatísticas da xbase. Se alguém conseguisse meter um script no HTML, o navegador recusava-o.
Corre sozinho a partir do otimizar.py, no fim: qualquer mudança a um script muda a impressão.
Ficam como estão, com um aviso: as páginas com CSP própria (xbase/) e as que carregam coisas de fora (reservas da UMAI ou do Buk, Google
Tag Manager) ou têm onclick="" no HTML, porque esta política partia-as. Essas precisam de uma política escrita à medida."""
import base64
import hashlib
import re

from estatisticas_xbase import HOST_RECOLHA, HOST_SCRIPT

_MINHA = re.compile(r'\s*<!-- xbase-csp --><meta http-equiv="Content-Security-Policy"[^>]*>')
_SCRIPT = re.compile(r'<script(?![^>]*\ssrc=)(?![^>]*ld\+json)[^>]*>(.*?)</script>', re.S | re.I)
_CHARSET = re.compile(r'<meta charset=[^>]*>', re.I)
_DE_FORA = re.compile(r'<(?:script|iframe|img|video|audio|source|object|embed)\b[^>]*?\s(?:src|data)=["\']?(?:https?:)?//([^/"\'>\s]+)', re.I)
_FOLHA = re.compile(r'<link\b(?=[^>]*rel=["\']?(?:stylesheet|preload|modulepreload))[^>]*?\shref=["\']?(?:https?:)?//([^/"\'>\s]+)', re.I)
_ONCLICK = re.compile(r'<[a-z][^>]*\son[a-z]+\s*=\s*["\']', re.I)
# Endereços que aparecem dentro dos scripts mas são só ligações ou nomes, nada que a página carregue. Um que não esteja aqui faz a página ficar sem
# política até alguém confirmar o que é: mais vale isso do que partir umas reservas.
SO_LIGACOES = {'wa.me', 'www.w3.org', 'gsap.com', 'www.ubereats.com', 'www.instagram.com', 'www.google.com', 'maps.google.com', 'maps.app.goo.gl'}


def _porque_nao(s: str) -> str:
    fora = set(_DE_FORA.findall(s)) | set(_FOLHA.findall(s))
    for corpo in _SCRIPT.findall(s):
        fora |= set(re.findall(r'https?://([a-z0-9.-]+)', corpo, re.I)) - SO_LIGACOES
    fora -= {HOST_SCRIPT.split('//')[1], HOST_RECOLHA.split('//')[1]}
    if fora:
        return 'usa coisas de fora: ' + ', '.join(sorted(fora))
    sem_scripts = _SCRIPT.sub('', s)
    return 'tem onclick no HTML' if _ONCLICK.search(sem_scripts) else ''


def csp_pagina(s: str, nome: str = '') -> str:
    s = _MINHA.sub('', s)
    if 'http-equiv="Content-Security-Policy"' in s:
        return s
    porque = _porque_nao(s)
    if porque:
        print(f'{nome:12} sem política de segurança automática: {porque}')
        return s
    marcas = []
    for corpo in _SCRIPT.findall(s):
        h = "'sha256-" + base64.b64encode(hashlib.sha256(corpo.encode('utf-8')).digest()).decode() + "'"
        if h not in marcas:
            marcas.append(h)
    politica = '; '.join([
        "default-src 'none'",
        'script-src ' + ' '.join(marcas + [HOST_SCRIPT]),
        "style-src 'unsafe-inline'",
        "img-src 'self' data:",
        "font-src 'self'",
        'connect-src ' + HOST_RECOLHA,
        "base-uri 'none'",
        "form-action 'none'",
    ])
    meta = f'<!-- xbase-csp --><meta http-equiv="Content-Security-Policy" content="{politica}">'
    m = _CHARSET.search(s)
    return s[:m.end()] + '\n' + meta + s[m.end():] if m else s
