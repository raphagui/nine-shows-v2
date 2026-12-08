"""Compara as 28 capturas R1 de cada diretório, sem interromper na primeira diferença."""
import sys
from pathlib import Path
from PIL import Image, ImageChops
left, right = map(Path, sys.argv[1:])
identical = 0
for name in ('lista','recebimentos','pagamentos','fee','artistas','perfil','participacoes'):
    for width in (320,390,1024,1440):
        filename = f'r1-{name}-{width}.png'
        a,b = (Image.open(directory/filename).convert('RGB') for directory in (left,right))
        assert a.size == b.size
        diff = ImageChops.difference(a,b)
        bbox = diff.getbbox()
        red, green, blue = diff.split()
        mask = ImageChops.lighter(red, ImageChops.lighter(green, blue))
        count = a.width * a.height - mask.histogram()[0]
        identical += not count
        print(f'{filename} | pixels diferentes {count} | região {bbox}')
print(f'Imagens idênticas {identical}/28')
