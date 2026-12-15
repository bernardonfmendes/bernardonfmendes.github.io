"""Prepara as fotografias das peças de sushi (Higgsfield, PNG sem fundo) para a chuva da demo do Focus.

Para cada PNG: corta a margem transparente, reduz para 448 px no lado maior (com alfa pré-multiplicado,
para não ficar halo escuro à volta) e grava em WebP com transparência em focus/img/sushi/<nome>.webp.

Uso: python3 ferramentas/focus-sushi/preparar.py <pasta-com-pngs>
Os PNG têm de ter o nome final (por exemplo nigiri-salmao.png), igual à lista PECAS de focus/js/chuva.js.
"""
import sys
from pathlib import Path
from PIL import Image

LADO = 448
destino = Path(__file__).resolve().parents[2] / 'focus' / 'img' / 'sushi'
destino.mkdir(parents=True, exist_ok=True)

for png in sorted(Path(sys.argv[1]).glob('*.png')):
    im = Image.open(png).convert('RGBA')
    alfa = im.getchannel('A')
    if alfa.getextrema()[0] > 250:
        print('sem fundo transparente, fica de fora:', png.name)
        continue
    # ignora restos quase invisíveis ao calcular o recorte
    caixa = alfa.point(lambda a: 255 if a > 12 else 0).getbbox()
    if not caixa:
        print('sem conteúdo:', png.name)
        continue
    x0, y0, x1, y1 = caixa
    m = int(max(x1 - x0, y1 - y0) * 0.03)
    im = im.crop((max(0, x0 - m), max(0, y0 - m), min(im.width, x1 + m), min(im.height, y1 + m)))
    k = LADO / max(im.size)
    if k < 1:
        im = im.convert('RGBa').resize((round(im.width * k), round(im.height * k)), Image.LANCZOS).convert('RGBA')
    saida = destino / (png.stem + '.webp')
    im.save(saida, 'WEBP', quality=82, method=6)
    print(f'{png.name} -> {saida.name} {im.size} {saida.stat().st_size // 1024} KB')
