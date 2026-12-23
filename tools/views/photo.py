"""Pictures for the solver: panorama crops, undistortion, overlays, zoomed crops with a pixel grid."""

import math
import cv2, numpy as np
import geom as G

COL = {
    0: (60, 60, 255),
    1: (60, 230, 60),
    2: (255, 170, 40),
    3: (230, 80, 230),
}  # BGR: skyline red, occlusion green, crease blue, wall foot magenta


class Pano:
    """An equirectangular frame, reduced to about the resolution of the crops (focal length f) and wrapped at the seam."""

    def __init__(s, img, f):
        w = round(math.pi * f) * 2
        img = cv2.resize(img, (w, w // 2), interpolation=cv2.INTER_AREA) if img.shape[1] > 1.15 * w else img
        s.h, s.w = img.shape[:2]
        s.src = cv2.copyMakeBorder(img, 0, 0, 8, 8, cv2.BORDER_WRAP)

    def crop(s, rel, f, w, h):
        """Pinhole picture. rel = camera to panorama frame (panorama centre looks along -z)."""
        x, y = np.meshgrid(
            ((np.arange(w) + 0.5 - w / 2) / f).astype(np.float32), ((np.arange(h) + 0.5 - h / 2) / f).astype(np.float32)
        )
        d = np.stack([x, -y, -np.ones_like(x)], -1) @ rel.T.astype(np.float32)
        u, v = (
            (np.arctan2(d[..., 0], -d[..., 2]) / (2 * math.pi) + 0.5) * s.w - 0.5,
            (0.5 - np.arctan2(d[..., 1], np.hypot(d[..., 0], d[..., 2])) / math.pi) * s.h - 0.5,
        )
        return cv2.remap(
            s.src, (u + 8).astype(np.float32), v.astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE
        )


def rig(pos, yaw, pitch=0.0, roll=0.0, n=8, hfov=52.0, vfov=84.0, tilt=16.0, f=700):
    """Eight upright crops around a panorama, looking slightly up to keep the skyline."""
    w, h = round(2 * f * math.tan(math.radians(hfov / 2))), round(2 * f * math.tan(math.radians(vfov / 2)))
    return [
        G.Cam(pos, yaw, pitch, roll, f, w, h, rel=G.rot(2 * math.pi * k / n, math.radians(tilt), 0)) for k in range(n)
    ]


def undistort(img, cam):
    """Remove the radial term so that the picture is a true pinhole."""
    if abs(cam.k1) < 1e-5:
        return img
    h, w = img.shape[:2]
    s = cam.scaled(w, h)
    x, y = np.meshgrid(np.arange(w) + 0.5 - s.cx, np.arange(h) + 0.5 - s.cy)
    r2 = (x * x + y * y) / (w / 2) ** 2
    d = 1 + cam.k1 * r2
    return cv2.remap(
        img,
        (x * d + s.cx - 0.5).astype(np.float32),
        (y * d + s.cy - 0.5).astype(np.float32),
        cv2.INTER_CUBIC,
        borderMode=cv2.BORDER_REPLICATE,
    )


def overlay(img, scene, cam, dim=0.75, thick=1, kinds=(0, 1, 2, 3)):
    """Massing edges over the photo, drawn at the photo's resolution."""
    h, w = img.shape[:2]
    c = cam.scaled(w, h)
    e = G.ModelEdges(scene, c.with_(k1=0.0))
    K = e.K
    p, _ = c.project(e.X)
    o = (img * dim).astype(np.uint8)
    for k in (3, 2, 1, 0):
        if k not in kinds:
            continue
        q = np.floor(p[K == k]).astype(int)
        q = q[(q[:, 0] >= 0) & (q[:, 1] >= 0) & (q[:, 0] < w) & (q[:, 1] < h)]
        m = np.zeros((h, w), np.uint8)
        m[q[:, 1], q[:, 0]] = 255
        if thick > 1:
            m = cv2.dilate(m, np.ones((thick, thick), np.uint8))
        o[m > 0] = COL[k]
    return o


def grid_crop(img, x, y, w, h, zoom=3, step=None):
    """Zoomed crop with a pixel grid in full-image coordinates, for reading positions by eye."""
    x, y = int(max(0, x)), int(max(0, y))
    c = img[y : y + h, x : x + w]
    o = cv2.resize(c, None, fx=zoom, fy=zoom, interpolation=cv2.INTER_CUBIC)
    step = step or max(10, int(round(w / 12 / 10) * 10))
    for a in range((x // step + 1) * step, x + c.shape[1], step):
        X = int((a - x) * zoom)
        o[:, X] = o[:, X] // 2 + np.array([0, 110, 110], np.uint8)
        cv2.putText(o, str(a), (X + 2, 11), 0, 0.4, (0, 0, 0), 3)
        cv2.putText(o, str(a), (X + 2, 11), 0, 0.4, (0, 255, 255), 1)
    for b in range((y // step + 1) * step, y + c.shape[0], step):
        Y = int((b - y) * zoom)
        o[Y] = o[Y] // 2 + np.array([0, 110, 110], np.uint8)
        cv2.putText(o, str(b), (2, Y - 2), 0, 0.4, (0, 0, 0), 3)
        cv2.putText(o, str(b), (2, Y - 2), 0, 0.4, (0, 255, 255), 1)
    return o
