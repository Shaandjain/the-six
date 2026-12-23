"""Every vehicle that is not a car. BUILD[name](lod) -> ([Mesh per module], info), used by build.py."""

from bikes import bike
from bus import bus
from streetcar import streetcar
from trucks import ambulance, boxtruck, garbage

BUILD = dict(
    streetcar=streetcar,
    bus=bus,
    bus_artic=lambda lod: bus(lod, True),
    boxtruck=boxtruck,
    garbage=garbage,
    ambulance=ambulance,
    cyclist=bike,
    courier=lambda lod: bike(lod, True),
)
