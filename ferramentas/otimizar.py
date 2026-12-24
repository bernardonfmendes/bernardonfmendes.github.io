#!/usr/bin/env python3
"""Otimiza os demos de restaurantes deste repositório.

Para cada <pasta>/index.html:
  1. Tira as imagens e fontes metidas no HTML (data:...;base64) para ficheiros
     à parte: img/<hash>.webp e fonts/<hash>.woff2. O HTML fica ~10x mais leve.
  2. Reserva o espaço de cada imagem (--ar) para a página não saltar e o
     ScrollTrigger não calcular posições erradas quando as imagens chegam.
  3. Imagens abaixo do primeiro ecrã passam a carregar só quando são precisas.
  4. Pré-carrega a foto principal (as imagens escondidas ao abrir vão com prioridade baixa).
  5. Gera og.jpg (1200x630, < 280 KB) e as meta tags og:/twitter: para a
     pré-visualização no WhatsApp, Instagram, Facebook e LinkedIn.

Pode correr-se as vezes que for preciso: o que já está otimizado fica igual.

Uso:  python3 ferramentas/otimizar.py [pasta ...]      (sem argumentos = todas)
Precisa de: Pillow (com WebP) e Playwright com Chrome.
"""
import base64, hashlib, html, http.server, io, json, pathlib, re, sys, threading, functools

from PIL import Image
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from selo_xbase import selo_xbase
from estatisticas_xbase import estatisticas_xbase
from csp_pagina import csp_pagina

RAIZ = pathlib.Path(__file__).resolve().parent.parent
URL_BASE = "https://bernardonfmendes.github.io"
CHROME = "/usr/bin/google-chrome"
OG_W, OG_H, OG_MAX = 1200, 630, 280_000

DATA_URI = re.compile(r'data:(image/(?:jpeg|png|webp)|font/woff2);base64,([A-Za-z0-9+/=]+)')
SVG_URI = re.compile(r'data:image/svg\+xml;base64,([A-Za-z0-9+/=]{8000,})')  # logótipos em vetor grandes
IMG_TAG = re.compile(r'<img\b[^>]*>', re.S)
CSS_AR = '<style>:where(img){aspect-ratio:var(--ar,auto)}</style>'
MIN_IMG = 2048  # imagens mais pequenas (ícones) ficam no HTML


def attr(tag, nome):
    m = re.search(r'\s%s="([^"]*)"' % re.escape(nome), tag)
    return m.group(1) if m else None


# ---------- 1. imagens/fontes para ficheiros ----------
def extrair(site: pathlib.Path, s: str):
    dims, fontes, cache = {}, [], {}

    def troca(m):
        mime, b64 = m.group(1), m.group(2)
        bruto = base64.b64decode(b64)
        if mime.startswith('image/') and len(bruto) < MIN_IMG:
            return m.group(0)
        h = hashlib.sha1(bruto).hexdigest()[:10]
        if h in cache:
            return cache[h]
        if mime == 'font/woff2':
            rel = f'fonts/{h}.woff2'
            (site / 'fonts').mkdir(exist_ok=True)
            (site / rel).write_bytes(bruto)
            fontes.append(rel)
        else:
            im = Image.open(io.BytesIO(bruto))
            (site / 'img').mkdir(exist_ok=True)
            if mime == 'image/webp':
                rel, dados = f'img/{h}.webp', bruto
            else:
                buf = io.BytesIO()
                if im.mode not in ('RGB', 'RGBA'):
                    im = im.convert('RGBA' if 'transparency' in im.info or im.mode in ('LA', 'P') else 'RGB')
                im.save(buf, 'WEBP', quality=82, method=6)
                if buf.tell() < len(bruto):
                    rel, dados = f'img/{h}.webp', buf.getvalue()
                else:
                    ext = 'png' if mime == 'image/png' else 'jpg'
                    rel, dados = f'img/{h}.{ext}', bruto
            (site / rel).write_bytes(dados)
            dims[rel] = im.size
        cache[h] = rel
        return rel

    def troca_svg(m):
        bruto = base64.b64decode(m.group(1))
        rel = f'img/{hashlib.sha1(bruto).hexdigest()[:10]}.svg'
        (site / 'img').mkdir(exist_ok=True)
        (site / rel).write_bytes(bruto)
        return rel

    return SVG_URI.sub(troca_svg, DATA_URI.sub(troca, s)), dims, fontes


# ---------- 2/3. espaço reservado + carregamento diferido ----------
def imagens_no_primeiro_ecra(pagina: pathlib.Path):
    """Índices (ordem no HTML) das <img> visíveis ao abrir, em telemóvel ou computador."""
    from playwright.sync_api import sync_playwright
    n = [0]

    def marca(m):
        n[0] += 1
        return m.group(0)[:4] + f' data-oi="{n[0] - 1}"' + m.group(0)[4:]

    tmp = pagina.with_name('__medir.html')
    tmp.write_text(IMG_TAG.sub(marca, pagina.read_text(encoding='utf-8')), encoding='utf-8')
    eager, escondidas = set(), None
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(executable_path=CHROME)
            # O telemóvel decide o que carrega logo (é onde o cliente abre o link).
            for vw, vh in ((390, 844), (1440, 900)):
                pg = b.new_page(viewport={'width': vw, 'height': vh}, locale='pt-PT')
                pg.goto(tmp.as_uri(), wait_until='load')
                pg.wait_for_timeout(1200)
                r = pg.evaluate('''() => {
                    const out = {cima: [], oculta: []};
                    const invisivel = el => { let o = 1;
                        for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
                            const cs = getComputedStyle(e); o *= +cs.opacity;
                            if (cs.visibility === 'hidden') return true; }
                        return o < 0.05; };
                    for (const i of document.querySelectorAll('img[data-oi]')) {
                        const r = i.getBoundingClientRect(), n = +i.dataset.oi;
                        if (r.width === 0 || r.height === 0) { out.oculta.push(n); continue; }
                        if (r.top + scrollY < innerHeight * 1.25) {
                            if (invisivel(i)) out.oculta.push(n); else out.cima.push(n); }
                    }
                    return out;
                }''')
                if vw == 390:
                    eager = set(r['cima'])
                escondidas = set(r['oculta']) if escondidas is None else escondidas & set(r['oculta'])
                pg.close()
            b.close()
    finally:
        tmp.unlink(missing_ok=True)
    # Escondidas ao abrir, em telemóvel e computador (modo noite, separadores...):
    # carregam logo, mas com prioridade baixa, para não aparecerem em branco quando se mostram.
    return eager, escondidas or set()


def ajustar_imgs(s, dims, eager, escondidas):
    idx = [-1]

    def ajusta(m):
        idx[0] += 1
        tag = m.group(0)
        src = attr(tag, 'src') or ''
        if src not in dims:
            return tag
        w, h = dims[src]
        estilo = attr(tag, 'style')
        if estilo is None:
            tag = tag[:4] + f' style="--ar:{w}/{h}"' + tag[4:]
        elif '--ar' not in estilo:
            tag = tag.replace(f'style="{estilo}"', f'style="{estilo.rstrip(";")};--ar:{w}/{h}"', 1)
        if idx[0] in escondidas:
            tag = tag.replace(' loading="lazy"', '', 1)
            if attr(tag, 'fetchpriority') is None:
                tag = tag[:4] + ' fetchpriority="low"' + tag[4:]
        elif idx[0] not in eager and attr(tag, 'fetchpriority') != 'high':
            if attr(tag, 'loading') is None:
                tag = tag[:4] + ' loading="lazy"' + tag[4:]
            if attr(tag, 'decoding') is None:
                tag = tag[:4] + ' decoding="async"' + tag[4:]
        return tag

    return IMG_TAG.sub(ajusta, s)


def cabecalho(s, fontes):
    # As fontes não são pré-carregadas: o CSS está no próprio HTML, por isso o browser
    # pede-as logo; pré-carregá-las só roubava largura de banda à foto principal.
    extra = ''
    m = re.search(r'<img\b[^>]*fetchpriority="high"[^>]*>', s)
    if m and 'rel="preload" as="image"' not in s:
        src = attr(m.group(0), 'src')
        if src and not src.startswith('data:'):
            extra += f'<link rel="preload" as="image" href="{src}" fetchpriority="high">\n'
    if CSS_AR not in s:
        extra += CSS_AR + '\n'
    if not extra:
        return s
    i = s.find('<style')
    i = s.find('</head>') if i < 0 else i
    return s[:i] + extra + s[i:]


# ---------- 5. pré-visualização ----------
class _Silencioso(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def servidor():
    h = functools.partial(_Silencioso, directory=str(RAIZ))
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), h)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def gerar_og(site: pathlib.Path, porta: int):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME)
        pg = b.new_page(viewport={'width': OG_W, 'height': OG_H}, reduced_motion='reduce', locale='pt-PT')
        pg.goto(f'http://127.0.0.1:{porta}/{site.name}/', wait_until='load')
        # Na imagem: sem a faixa de "proposta de demonstração" (o site continua a mostrá-la)
        # e sem o estado "aberto/fechado", que ficaria congelado na pré-visualização.
        # O aviso de cookies também não entra na imagem.
        pg.add_style_tag(content='.demo-note,.aviso[role=note]{display:none!important}.hero{min-height:100vh!important}'
                                 '.status,[data-now]{visibility:hidden!important}'
                                 '#cookies,.cookies{display:none!important}')
        pg.wait_for_timeout(2500)
        png = pg.screenshot()
        b.close()
    im = Image.open(io.BytesIO(png)).convert('RGB')
    for q in (86, 80, 74, 68, 60):
        buf = io.BytesIO()
        im.save(buf, 'JPEG', quality=q, optimize=True, progressive=True)
        if buf.tell() <= OG_MAX:
            break
    (site / 'og.jpg').write_bytes(buf.getvalue())
    return buf.tell()


def meta_og(site: pathlib.Path, s: str):
    if 'property="og:image"' in s:
        return s
    titulo = html.unescape(re.search(r'<title>(.*?)</title>', s, re.S).group(1)).strip()
    nome = titulo.split(' · ')[0].strip()
    m = re.search(r'"@type":\s*"Restaurant",\s*"name":\s*"([^"]+)"', s)
    nome = m.group(1) if m else nome
    m = re.search(r'<meta name="description" content="([^"]*)"', s)
    desc = html.unescape(m.group(1)).strip() if m else ''
    if not desc:
        desc = titulo.split(' · ', 1)[-1].strip()
    url = f'{URL_BASE}/{site.name}/'
    e = lambda t: html.escape(t, quote=True)
    tags = (
        '<meta property="og:type" content="website">\n'
        f'<meta property="og:site_name" content="{e(nome)}">\n'
        f'<meta property="og:title" content="{e(nome)}">\n'
        f'<meta property="og:description" content="{e(desc)}">\n'
        f'<meta property="og:url" content="{url}">\n'
        f'<meta property="og:image" content="{url}og.jpg">\n'
        f'<meta property="og:image:type" content="image/jpeg">\n'
        f'<meta property="og:image:width" content="{OG_W}">\n'
        f'<meta property="og:image:height" content="{OG_H}">\n'
        f'<meta property="og:image:alt" content="{e(nome)}: página inicial do site">\n'
        '<meta property="og:locale" content="pt_PT">\n'
        '<meta name="twitter:card" content="summary_large_image">\n'
    )
    i = s.find('</title>') + len('</title>')
    return s[:i] + '\n' + tags + s[i:].lstrip('\n')


def limpar_orfaos(site: pathlib.Path, s: str):
    for pasta in ('img', 'fonts'):
        for f in (site / pasta).glob('*') if (site / pasta).exists() else []:
            if f'{pasta}/{f.name}' not in s:
                f.unlink()


def otimizar(site: pathlib.Path, porta: int):
    pagina = site / 'index.html'
    s0 = pagina.read_text(encoding='utf-8')
    eager, escondidas = imagens_no_primeiro_ecra(pagina) if DATA_URI.search(s0) else (set(), set())
    s, dims, fontes = extrair(site, s0)
    if dims:
        s = ajustar_imgs(s, dims, eager, escondidas)
    s = cabecalho(s, fontes) if (dims or fontes) else s
    s = meta_og(site, s)
    s = selo_xbase(s)
    s = estatisticas_xbase(s, site.name)
    limpar_orfaos(site, s)
    s = csp_pagina(s, site.name)                       # no fim: a impressão de cada script depende do texto final
    pagina.write_text(s, encoding='utf-8')
    og = gerar_og(site, porta) if not (site / 'og.jpg').exists() or s != s0 else (site / 'og.jpg').stat().st_size
    print(f'{site.name:12} {len(s0)//1024:5} KB -> {len(s)//1024:4} KB | {len(dims)} imagens, '
          f'{len(fontes)} fontes | og.jpg {og//1024} KB')


if __name__ == '__main__':
    pastas = [RAIZ / a for a in sys.argv[1:]] or sorted(p.parent for p in RAIZ.glob('*/index.html')
                                                         if p.parent.name != 'ferramentas')
    srv = servidor()
    try:
        for site in pastas:
            otimizar(site, srv.server_address[1])
    finally:
        srv.shutdown()
