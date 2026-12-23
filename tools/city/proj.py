"""Shared projection for the whole project.

World space: right-handed, metres, Y up.
  +X = Toronto "east"  (along Queen St toward the Don)
  -Z = Toronto "north" (up Yonge St)
  +Z = Toronto "south" (toward the lake)
Toronto's street grid is rotated about 16.7 deg from true north, so the world
is rotated with it: most walls and streets are axis-aligned. That keeps the
height-clipmap used by the GI tracer crisp.
"""

import math
import numpy as np

LAT0, LON0 = 43.6524, -79.3816  # Bay & Queen, Old City Hall clock tower
GRID_DEG = 16.45  # clockwise rotation of grid-north from true north is -GRID_DEG
M_PER_LAT = 111_132.92 - 559.82 * math.cos(2 * math.radians(LAT0)) + 1.175 * math.cos(4 * math.radians(LAT0))
M_PER_LON = 111_412.84 * math.cos(math.radians(LAT0)) - 93.5 * math.cos(3 * math.radians(LAT0))
_A = math.radians(GRID_DEG)
_C, _S = math.cos(_A), math.sin(_A)


def ll2w(lat, lon):
    """lat/lon (deg, scalars or arrays) -> world x, z (metres)."""
    e = (np.asarray(lon, dtype=np.float64) - LON0) * M_PER_LON
    n = (np.asarray(lat, dtype=np.float64) - LAT0) * M_PER_LAT
    # rotate so that grid north (N GRID_DEG W) maps to -Z
    x = e * _C + n * _S
    north = -e * _S + n * _C
    return x, -north


def w2ll(x, z):
    x = np.asarray(x, dtype=np.float64)
    north = -np.asarray(z, dtype=np.float64)
    e = x * _C - north * _S
    n = x * _S + north * _C
    return n / M_PER_LAT + LAT0, e / M_PER_LON + LON0


def merc2ll(mx, my):
    R = 6378137.0
    lon = np.degrees(np.asarray(mx) / R)
    lat = np.degrees(2 * np.arctan(np.exp(np.asarray(my) / R)) - math.pi / 2)
    return lat, lon


# direction of TRUE north in world space (x, z), used by the sun model
TRUE_NORTH = (_S, -_C)
