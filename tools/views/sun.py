"""Sun position in world axes: the same formula as src/render/env.ts (sunPosition), so that a shadow checked here is the shadow the game draws."""

import math

LAT, LON, GRID = math.radians(43.6524), -79.3816, math.radians(16.45)


def sun_dir(hour, doy):
    """Unit vector toward the sun (x grid-east, y up, z grid-south) for local clock time (DST from day 67 to 304) and day of year."""
    B = 2 * math.pi * (doy - 81) / 364
    eot = 9.87 * math.sin(2 * B) - 7.53 * math.cos(B) - 1.5 * math.sin(B)
    dst = 1 if 67 <= doy < 305 else 0
    H = math.radians((hour - dst + (4 * (LON + 75) + eot) / 60 - 12) * 15)
    dec = math.radians(23.44) * math.sin(2 * math.pi * (284 + doy) / 365)
    sl, cl, sd, cd = math.sin(LAT), math.cos(LAT), math.sin(dec), math.cos(dec)
    u, e, n = sl * sd + cl * cd * math.cos(H), -cd * math.sin(H), cl * sd - sl * cd * math.cos(H)
    return e * math.cos(GRID) + n * math.sin(GRID), u, -(-e * math.sin(GRID) + n * math.cos(GRID))


def elevation(hour, doy):
    return math.degrees(math.asin(sun_dir(hour, doy)[1]))
