"""Open-licence (SIL OFL) fonts for sign geometry -> .cache/raw/fonts/<Family>.ttf. Add a family here when you need one, and list it in docs/credits/landmarks.md."""

import os, subprocess

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
DIR = f'{ROOT}/.cache/raw/fonts'
FONTS = dict(
    Cinzel='cinzel/Cinzel%5Bwght%5D',
    Archivo='archivo/Archivo%5Bwdth%2Cwght%5D',
    LibreFranklin='librefranklin/LibreFranklin%5Bwght%5D',
    RobotoCondensed='robotocondensed/RobotoCondensed%5Bwght%5D',
    Oswald='oswald/Oswald%5Bwght%5D',
    PlayfairDisplay='playfairdisplay/PlayfairDisplay%5Bwght%5D',
)


def path(family):
    f = f'{DIR}/{family}.ttf'
    if not os.path.exists(f):
        os.makedirs(DIR, exist_ok=True)
        subprocess.check_call(
            [
                'curl',
                '-sfL',
                '-A',
                'reference-photo-fetch/0.1',
                '-o',
                f,
                f'https://raw.githubusercontent.com/google/fonts/main/ofl/{FONTS[family]}.ttf',
            ]
        )
    return f


if __name__ == '__main__':
    [print(path(f)) for f in FONTS]
