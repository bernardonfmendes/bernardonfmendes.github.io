"""Estatísticas da xbase (sem cookies) em cada proposta: põe o x.js antes do </body>, com o data-site
igual ao id da proposta na tabela xbase_sites da app xbase · Gestão (normalmente, o nome da pasta).
Se a página tiver CSP numa <meta>, junta o que o script precisa. Corre sozinho a partir do otimizar.py.
Uma proposta nova só conta visitas depois de ter a sua linha em xbase_sites (ver sql/dados-estatisticas.sql
no repositório xbase-gestao)."""
import re

HOST_SCRIPT = 'https://xbase-gestao.xbase.workers.dev'
HOST_RECOLHA = 'https://cckgrpmspyurgmbgtjdu.supabase.co'
IDS = {'barbeariateixeira': 'teixeira-demo'}          # pastas cujo id é diferente do nome
_MARCA = re.compile(r'<!-- xbase-estatisticas -->.*?<!-- /xbase-estatisticas -->', re.S)
_CSP = re.compile(r'(<meta http-equiv="Content-Security-Policy" content=")([^"]*)(")', re.I)


def _csp(politica: str) -> str:
    partes = [p.strip() for p in politica.split(';') if p.strip()]
    def junta(nome, valor):
        for i, p in enumerate(partes):
            fontes = p.split()
            if fontes[0] != nome:
                continue
            if valor not in fontes:
                partes[i] = f'{nome} {valor}' if fontes[1:] == ["'none'"] else f'{p} {valor}'
            return
        partes.append(f'{nome} {valor}')
    junta('script-src', HOST_SCRIPT)
    junta('connect-src', HOST_RECOLHA)
    return '; '.join(partes)


def estatisticas_xbase(s: str, pasta: str) -> str:
    site = IDS.get(pasta, pasta)
    if not re.fullmatch(r'[a-z0-9][a-z0-9-]{1,39}', site):
        return s
    tag = (f'<!-- xbase-estatisticas --><script src="{HOST_SCRIPT}/x.js" data-site="{site}" defer></script>'
           '<!-- /xbase-estatisticas -->')
    if _MARCA.search(s):
        s = _MARCA.sub(lambda m: tag, s, count=1)
    else:
        i = s.rfind('</body>')
        if i < 0:
            return s
        s = s[:i] + tag + '\n' + s[i:]
    return _CSP.sub(lambda m: m.group(1) + _csp(m.group(2)) + m.group(3), s, count=1)
