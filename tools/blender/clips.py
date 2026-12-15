"""Every animation clip for the shared cricketer skeleton, written as keyframe tables.

A table is a list of (frame, {channel: value}). Channels are interpolated with
Catmull-Rom style curves; "_hold": True makes that key a still point. Values can be
numbers, vectors, or tuples of those (for example a foot is ((x, y, lift), yaw, heel)).

Clip spaces (Blender coordinates, metres; the game turns -Y into +Z):
    batting   batter at the origin, side-on, bowler towards -Y, off side -X (right-hander)
    bowling   bowler runs towards +Y, ball released near the origin
    others    in place at the origin, facing -Y
"""
import math
from mathutils import Vector, Matrix
import numpy as np

rad = math.radians
Z = Vector((0, 0, 1))
SWEET, GRIP_TO_TOE = 0.77, 0.92
STRAIGHT, COVER = (0.0, -1.0), (-0.45, -0.89)


# ---------------------------------------------------------------- tables
def _flat(name, val):
    if isinstance(val, (int, float)):
        yield name, (float(val),)
    elif all(isinstance(x, (int, float)) for x in val):
        yield name, tuple(float(x) for x in val)
    else:
        for i, sub in enumerate(val):
            yield from _flat("%s#%d" % (name, i), sub)


def hermite(keys, t):
    fr = [k[0] for k in keys]
    vals = [np.array(k[1], dtype=float) for k in keys]
    if t <= fr[0]:
        return vals[0]
    if t >= fr[-1]:
        return vals[-1]
    i = max(j for j in range(len(fr) - 1) if fr[j] <= t)

    def tan(j):
        if j == 0 or j == len(fr) - 1 or keys[j][2]:
            return vals[j] * 0
        return (vals[j + 1] - vals[j - 1]) / (fr[j + 1] - fr[j - 1])
    t0, t1 = fr[i], fr[i + 1]
    m0, m1 = tan(i) * (t1 - t0), tan(i + 1) * (t1 - t0)
    s = (t - t0) / (t1 - t0)
    s2, s3 = s * s, s * s * s
    return (2 * s3 - 3 * s2 + 1) * vals[i] + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * vals[i + 1] + (s3 - s2) * m1


class Table:
    def __init__(self, base, keys):
        self.ch = {}
        for k, d in [(0, base)] + keys:
            hold = bool(d.get("_hold"))
            for name, val in d.items():
                if name.startswith("_") or val is None:
                    continue
                for cname, cval in _flat(name, val):
                    lst = self.ch.setdefault(cname, [])
                    lst[:] = [x for x in lst if x[0] != k]
                    lst.append((k, cval, hold))
        for lst in self.ch.values():
            lst.sort(key=lambda x: x[0])

    def __call__(self, k):
        out = {}
        for cname, keys in self.ch.items():
            v = hermite(keys, k)
            parts = cname.split("#")
            val = float(v[0]) if len(v) == 1 else tuple(float(x) for x in v)
            node = out
            for p in parts[:-1]:
                node = node.setdefault(p, {})
            node[parts[-1]] = val
        return _tuplify(out)


def _tuplify(node):
    if isinstance(node, dict):
        if node and all(k.isdigit() for k in node):
            return tuple(_tuplify(node[k]) for k in sorted(node, key=int))
        return {k: _tuplify(v) for k, v in node.items()}
    return node


# ---------------------------------------------------------------- helpers
def V(*a):
    return Vector(a[0] if len(a) == 1 else a)


def swing(phi, s=STRAIGHT, lat=0.0):
    """Bat swinging in the vertical plane through s; phi 0 = toe straight down, + = toe back."""
    s = Vector((s[0], s[1], 0)).normalized()
    b, n = -s, Z.cross(s)
    d = (-Z * math.cos(rad(phi)) + b * math.sin(rad(phi)) + n * lat).normalized()
    f = d.cross(n)
    return d, (f - d * f.dot(d)).normalized()


def B(G, phi, s=STRAIGHT, lat=0.0):
    d, f = swing(phi, s, lat)
    return (tuple(G), tuple(d), tuple(f))


def BC(P, phi, s=STRAIGHT, lat=0.0):
    """Bat at contact: sweet spot on P."""
    d, f = swing(phi, s, lat)
    return (tuple(Vector(P) - d * SWEET), tuple(d), tuple(f))


def BV(G, d, f):
    return (tuple(G), tuple(Vector(d).normalized()), tuple(Vector(f).normalized()))


def BH(G, ang, tilt=0.0):
    """Horizontal-ish bat for pulls: blade towards angle ang (deg from +X), face leading the swing."""
    a = rad(ang)
    return BV(G, (math.cos(a), math.sin(a), tilt), (-math.sin(a), math.cos(a), 0.0))


def wm(alpha, f=0.05, r=0.55):
    """Bowling-arm hand on a circle around the right shoulder, in body space (left, forward, up).
    alpha 0 = straight up, positive = towards the batter (the body's left when side-on)."""
    return (-0.18 + r * math.sin(rad(alpha)), f, 0.50 + r * math.cos(rad(alpha)))


def steps(plants, k, swing_h=0.2, high=None):
    """Foot on the ground between (on, off); arcs between plants. plants: (on, off, (x, y), yaw)."""
    for on, off, xy, yaw in plants:
        if on <= k <= off:
            return ((xy[0], xy[1], 0.0), yaw, 30 * smooth01((k - (off - 3)) / 3.0) if k > off - 3 else 0.0)
    prev = max((p for p in plants if p[1] < k), key=lambda p: p[1], default=None)
    nxt = min((p for p in plants if p[0] > k), key=lambda p: p[0], default=None)
    if prev is None or nxt is None:
        p = prev or nxt
        return ((p[2][0], p[2][1], 0.0), p[3], 0.0)
    t = (k - prev[1]) / (nxt[0] - prev[1])
    s = smooth01(t)
    h = high if (high and nxt[0] - prev[1] > 12) else swing_h
    x = prev[2][0] + (nxt[2][0] - prev[2][0]) * s
    y = prev[2][1] + (nxt[2][1] - prev[2][1]) * s
    return ((x, y, h * math.sin(math.pi * t)), prev[3] + (nxt[3] - prev[3]) * s, 25 * (1 - t) - 10 * t)


def smooth01(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def cycle_feet(phase, stride, duty, lift, width, kick=0.0):
    """In-place gait facing -Y: each foot slides back under the body, then swings forward.
    Swing: the heel peels up behind (toe pointing down), the knee drives the foot through
    high, then the foot reaches forward heel-first. kick > 0 lifts the heel towards the
    seat early in the swing, as in running."""
    out = {}
    for S, sx, off in (("L", 1, 0.0), ("R", -1, 0.5)):
        ph = (phase + off) % 1.0
        if ph < duty:
            t = ph / duty
            fwd, h = stride / 2 - stride * t, 0.0
            heel = 40 * smooth01((t - 0.55) / 0.45) - 8 * (1 - smooth01(t / 0.15))
        else:
            t = (ph - duty) / (1 - duty)
            fwd = -stride / 2 + stride * (0.5 - 0.5 * math.cos(math.pi * t))
            h = lift * math.sin(math.pi * t) ** 0.5 + kick * math.sin(math.pi * min(1.0, t / 0.6)) * (1 - t)
            # behind the body fwd is negative: the heel folds up towards the seat
            fwd -= kick * 0.25 * math.sin(math.pi * min(1.0, t / 0.6)) * (1 - t)
            heel = 55 * (1 - smooth01(t / 0.55)) - 12 * smooth01((t - 0.6) / 0.4)
        # body space (left, forward, lift): feet="body" turns this into world space with the hips' yaw
        out[S] = ((width * sx, fwd, h), 0.0, heel)
    return out


def gait_arms(ph, kind):
    """Arms swing against the legs: left arm forward while the right foot is forward."""
    a = math.cos(2 * math.pi * ph)
    if kind == "run":     # elbows near 90 degrees, hands from hip to chest
        L = (0.17, 0.08 - 0.26 * a, 0.10 + 0.14 * max(0.0, -a) - 0.02 * max(0.0, a))
        R = (-0.17, 0.08 + 0.26 * a, 0.10 + 0.14 * max(0.0, a) - 0.02 * max(0.0, -a))
    else:                 # loose arms brushing the hips
        L = (0.21, 0.03 - 0.16 * a, -0.03 + 0.03 * abs(a))
        R = (-0.21, 0.03 + 0.16 * a, -0.03 + 0.03 * abs(a))
    return L, R


# ---------------------------------------------------------------- clip container
class Clip:
    def __init__(self, name, group, frames, table, flags=None, post=None, loop=False, events=None, outfit="batter", notes=""):
        self.name, self.group, self.frames, self.table = name, group, frames, table
        self.flags, self.post, self.loop = flags or {}, post, loop
        self.events, self.outfit, self.notes = events or {}, outfit, notes

    def pose(self, k):
        e = self.table(k)
        if self.post:
            self.post(k, e)
        return finalize(e, self.flags)


def finalize(e, fl):
    hips = Vector(e["hips"])
    yaw = e["yaw"]
    Rz = Matrix.Rotation(rad(yaw), 3, 'Z')
    Lx, Fw = Rz @ Vector((1, 0, 0)), Rz @ Vector((0, -1, 0))

    def brel(v):
        return hips + Lx * v[0] + Fw * v[1] + Z * v[2]
    P = dict(hips=hips, yaw=yaw, pitch=e.get("pitch", 0.0), roll=e.get("roll", 0.0),
             spine=tuple(e.get("spine", (0, 0, 0))), chest=tuple(e.get("chest", (0, 0, 0))))
    feet = {}
    for S in ("L", "R"):
        pos, fy, heel = e["foot" + S]
        if fl.get("feet") == "body":
            p = Vector((hips.x, hips.y, 0)) + Lx * pos[0] + Fw * pos[1]
            p.z = pos[2]
            fy = yaw + fy
        else:
            p = Vector(pos)
        feet[S] = (p, fy, heel)
    P["feet"] = feet
    mode = fl.get("mode", "free")
    if mode in ("bat", "bat1"):
        G, d, f = (Vector(x) for x in e["bat"])
        if fl.get("bat_space") == "body":
            G = brel(G)
            d = Lx * d[0] + Fw * d[1] + Z * d[2]
            f = Lx * f[0] + Fw * f[1] + Z * f[2]
        d.normalize()
        f = (f - d * f.dot(d)).normalized()
        P[mode] = (G, d, f)
        P["bat_hand"] = fl.get("bat_hand", "R")
    P["hands"] = {S: brel(e["hand" + S]) for S in ("L", "R") if ("hand" + S) in e}
    poles = {}
    for S, sx in (("L", 1), ("R", -1)):
        v = e.get("pole" + S)
        if v is None:
            poles[S] = brel((0.35 * sx, -0.55, 0.2))
        elif fl.get("poles") == "world":
            poles[S] = hips + Vector(v)
        else:
            poles[S] = brel(v)
    P["poles"] = poles
    P["look"] = Vector(e["look"]) if "look" in e else brel((0, 10, 0.55))
    # (index curl, other fingers curl) in degrees; 0 is the relaxed hand
    P["fingers"] = {S: tuple(e.get("fing" + S, (0.0, 0.0))) for S in ("L", "R")}
    return P


# ================================================================ batting
TOE_ST = Vector((-0.14, 0.12, 0.0))
_d = Vector((0.08, -0.17, 0.0))
_d.z = math.sqrt(GRIP_TO_TOE ** 2 - _d.length_squared)
G_ST = TOE_ST + _d
_dd = -_d.normalized()
PHI_ST = math.degrees(math.atan2(_dd.y, -_dd.z))
LAT_ST = _dd.x
BAT_ST = B(G_ST, PHI_ST, STRAIGHT, LAT_ST)
FOOT_L_ST, FOOT_R_ST = ((0.0, -0.21, 0.0), -78.0, 0.0), ((0.0, 0.17, 0.0), -90.0, 0.0)
BOWLER_EYE = (0, -20, 1.55)
BAT_BASE = dict(hips=(0.10, -0.02, 0.86), yaw=-90, pitch=6, roll=0, spine=(10, 0, 0), chest=(8, 8, 0),
                look=BOWLER_EYE, footL=FOOT_L_ST, footR=FOOT_R_ST, bat=BAT_ST,
                poleL=(-0.15, -0.75, 0.30), poleR=(-0.10, 0.65, -0.15))
BAT_FLAGS = dict(mode="bat", poles="world")
STANCE_KEY = dict(BAT_BASE)


def stance_post(k, e):
    t = k / 30.0
    br = math.sin(2 * math.pi * t / 2.0)
    tap = smooth01((k - 14) / 7) * (1 - smooth01((k - 23) / 7))
    x, y, z = e["hips"]
    e["hips"] = (x, y, z + 0.004 * br)
    p, yw, r = e["chest"]
    e["chest"] = (p + 0.8 * br, yw, r)
    G, d, f = e["bat"]
    nb = B(Vector(G) + Vector((0, 0, 0.045 * tap)), PHI_ST - 4 * tap, STRAIGHT, LAT_ST)
    e["bat"] = nb


def drive(name, s_dir, front, P, follow_G, follow_phi, contact_hips, follow_yaw, frames=49, contact_phi=8):
    """Front-foot drive: backlift, stride, contact at frame 27 (0.9 s), high finish."""
    mix = lambda w: (STRAIGHT[0] * (1 - w) + s_dir[0] * w, STRAIGHT[1] * (1 - w) + s_dir[1] * w)
    keys = [
        (6, dict(bat=B((-0.10, -0.02, 0.95), 35))),
        (8, dict(hips=(0.12, 0.01, 0.86), yaw=-92)),
        (11, dict(bat=B((-0.22, 0.10, 1.06), 100))),
        (12, dict(footL=FOOT_L_ST)),
        (14, dict(hips=(0.08, -0.10, 0.855), yaw=-90, pitch=7, spine=(10, 0, 0))),
        (15, dict(bat=B((-0.30, 0.16, 1.15), 150), footL=((front[0] * 0.35, -0.45, 0.09), -70, 12))),
        (17, dict(chest=(10, -5, 0))),
        (20, dict(bat=B((-0.42, -0.04, 1.15), 158, mix(0.75)))),
        (21, dict(hips=(contact_hips[0] + 0.04, contact_hips[1] + 0.08, 0.81), yaw=-82, pitch=10,
                  footL=((front[0], front[1], 0.0), front[2], 0.0))),
        (24, dict(bat=B((-0.50, -0.48, 1.00), 100, s_dir))),
        (27, dict(bat=BC(P, contact_phi, s_dir), hips=contact_hips, yaw=-78, pitch=12, spine=(22, 0, 0), chest=(16, 5, 0), look=P,
                  poleL=(-0.35, -0.85, 0.55), poleR=(-0.20, 0.50, -0.25))),
        (31, dict(bat=B((-0.55, -1.05, 1.04), -60, s_dir))),
        (33, dict(hips=(contact_hips[0] - 0.02, contact_hips[1] - 0.03, 0.775), yaw=(follow_yaw - 78) / 2 - 10,
                  chest=(14, 18, 0), look=tuple(Vector(P) + Vector((s_dir[0] * 0.9, s_dir[1] * 0.9, 0))))),
        (26, dict(footR=FOOT_R_ST)),
        (36, dict(bat=B(tuple(Vector(follow_G) + Vector((-0.1, -0.1, -0.2))), -140, s_dir))),
        (41, dict(hips=(contact_hips[0] - 0.02, contact_hips[1] - 0.05, 0.80), yaw=follow_yaw, pitch=6, spine=(12, 0, 0),
                  chest=(6, 32, 0), footR=((-0.03, 0.12, 0.0), -68, 38), look=(s_dir[0] * 12, s_dir[1] * 12, 0.6),
                  poleL=(0.05, -0.75, 1.0), poleR=(-0.65, -0.35, 0.35))),
        (42, dict(bat=B(follow_G, follow_phi, s_dir), _hold=True)),
        (frames, dict(bat=B(tuple(Vector(follow_G) + Vector((0.01, 0.01, 0))), follow_phi - 3, s_dir),
                      hips=(contact_hips[0] - 0.02, contact_hips[1] - 0.05, 0.80), yaw=follow_yaw + 2)),
    ]
    return Clip(name, "batting", frames, Table(STANCE_KEY, keys), BAT_FLAGS, events={"contact": 27})


def defence(name, back, P, phi, frames, hold_to):
    """Forward defence: a long stride to the pitch of the ball, head over the front knee, the
    back heel up and the bat angled down beside the front pad; soft hands give a little at
    contact and he holds the shape. Back defence: up on his toes, back and across, the bat
    straight under his eyes with the top elbow high, the ball dropped at his feet."""
    if back:
        move = [(4, dict(bat=B((-0.12, 0.02, 1.02), 42))),
                (7, dict(footR=((-0.10, 0.27, 0.07), -96, 0))), (10, dict(footR=((-0.12, 0.32, 0.0), -96, 0))),
                (11, dict(footL=((-0.06, 0.0, 0.06), -86, 0), bat=B((-0.16, 0.06, 1.08), 60))),
                (14, dict(footL=((-0.06, 0.04, 0.0), -86, 10))),
                (14, dict(hips=(0.0, 0.16, 0.93), yaw=-90, pitch=2, spine=(4, 0, 0), chest=(4, 4, 0)))]
        stay = dict(hips=(-0.01, 0.14, 0.935), pitch=6, spine=(10, 0, 0), chest=(10, 6, 0), look=P,
                    poleL=(-0.30, -0.55, 0.95), poleR=(-0.15, 0.45, -0.25),
                    footR=((-0.12, 0.32, 0.0), -96, 18), footL=((-0.06, 0.04, 0.0), -86, 14))
        give = (0.0, 0.035, -0.01)
    else:
        move = [(4, dict(bat=B((-0.12, 0.0, 1.0), 40))),
                (8, dict(footL=((-0.05, -0.38, 0.10), -70, 0), hips=(0.04, -0.10, 0.84), bat=B((-0.14, 0.03, 1.04), 55))),
                (13, dict(footL=((-0.10, -0.74, 0.0), -62, 0))),
                (14, dict(hips=(-0.01, -0.36, 0.77), yaw=-84, pitch=15, spine=(22, 0, 0)))]
        # the weight right over the bent front knee, head over the ball, back heel up
        stay = dict(hips=(-0.03, -0.45, 0.735), pitch=18, spine=(30, 0, 0), chest=(17, 2, 0), look=P,
                    poleL=(-0.25, -0.85, 0.75), poleR=(-0.10, 0.50, -0.20),
                    footL=((-0.10, -0.74, 0.0), -62, 0), footR=(FOOT_R_ST[0], -88, 40))
        give = (0.0, 0.03, -0.015)
    contact = dict(stay, bat=BC(P, phi))
    soft = dict(stay, bat=BC(tuple(Vector(P) + Vector(give)), phi + 3), _hold=True)
    keys = move + [(19, contact), (23, soft), (hold_to, dict(soft)),
                   (hold_to + 8, dict(stay, bat=B((-0.14, 0.0, 1.0), 40), look=BOWLER_EYE)), (frames, dict(STANCE_KEY))]
    return Clip(name, "batting", frames, Table(STANCE_KEY, keys), BAT_FLAGS, events={"contact": 19})


def pull():
    keys = [
        (6, dict(bat=B((-0.10, -0.02, 0.96), 35))),
        (10, dict(footR=((-0.10, 0.30, 0.06), -85, 0), hips=(0.04, 0.10, 0.88), yaw=-75)),
        (12, dict(bat=B((-0.20, 0.12, 1.18), 140), footR=((-0.10, 0.30, 0.0), -85, 0))),
        (14, dict(footL=((0.08, -0.10, 0.05), -45, 0))),
        (17, dict(footL=((0.14, -0.06, 0.0), -30, 0), hips=(0.02, 0.14, 0.89), yaw=-45, pitch=6, chest=(6, -10, 0),
                  bat=BV((-0.05, 0.10, 1.30), (-0.2, 0.7, 0.68), (-0.9, 0.0, 0.2)), look=(-0.2, -4, 1.2))),
        (21, dict(bat=BH((0.15, 0.02, 1.18), 130, 0.1))),
        # contact at waist height, where short balls usually reach a batter in the nets
        (23, dict(bat=BH((0.35, -0.18, 1.02), 175, -0.12))),
        (25, dict(bat=BH((0.42, -0.30, 0.96), 204, -0.22), hips=(0.02, 0.12, 0.84), yaw=-20, pitch=10, chest=(10, 10, 0),
                  look=(-0.27, -0.61, 0.80), poleL=(0.10, -0.70, 0.30), poleR=(-0.20, 0.30, -0.30))),
        (28, dict(bat=BH((0.45, -0.35, 1.02), 255, -0.12))),
        (32, dict(bat=BH((0.45, -0.20, 1.20), 320, 0.2), yaw=0, chest=(6, 25, 0), footR=((-0.10, 0.30, 0.0), -70, 30),
                  look=(6, -6, 1.0))),
        (38, dict(bat=BH((0.35, 0.05, 1.30), 420, 0.6), yaw=10, chest=(4, 35, 0),
                  poleL=(0.30, -0.30, 0.60), poleR=(-0.30, -0.30, -0.20), _hold=True)),
        (48, dict(bat=BH((0.34, 0.06, 1.30), 422, 0.6), yaw=11)),
    ]
    return Clip("pull", "batting", 48, Table(STANCE_KEY, keys), BAT_FLAGS, events={"contact": 25})


def cut():
    keys = [
        (6, dict(bat=B((-0.12, 0.0, 0.98), 45))),
        (8, dict(footR=((-0.12, 0.22, 0.06), -100, 0))),
        (12, dict(footR=((-0.22, 0.24, 0.0), -100, 0), hips=(-0.04, 0.06, 0.87), yaw=-95,
                  bat=BV((-0.15, 0.12, 1.25), (0, 0.4, 0.92), (-1, 0, 0)))),
        (14, dict(footL=((-0.15, -0.15, 0.05), -95, 0))),
        (17, dict(footL=((-0.18, -0.12, 0.0), -95, 0))),
        (18, dict(bat=BV((-0.32, 0.15, 1.28), (-0.15, -0.25, 0.95), (-0.95, 0, 0.2)))),
        (21, dict(bat=BV((-0.48, 0.15, 1.15), (-0.2, -0.85, 0.45), (-0.9, 0.1, -0.3)))),
        (23, dict(bat=BV((-0.57, 0.15, 1.07), (-0.1, -0.95, -0.3), (-0.9, 0.1, -0.3)), hips=(-0.12, 0.04, 0.84), yaw=-100,
                  pitch=12, chest=(14, -5, 0), look=(-0.65, -0.58, 0.84), poleL=(-0.40, -0.60, 0.40), poleR=(-0.30, 0.40, -0.20))),
        (27, dict(bat=BV((-0.50, -0.10, 0.90), (0.2, -0.75, -0.65), (-0.6, 0.4, 0.2)))),
        (33, dict(bat=BV((-0.35, -0.30, 0.88), (0.6, -0.5, -0.6), (-0.4, -0.6, 0.2)), chest=(12, 10, 0),
                  look=(-8, -2, 0.5), _hold=True)),
        (46, dict(bat=BV((-0.35, -0.31, 0.88), (0.6, -0.5, -0.6), (-0.4, -0.6, 0.2)))),
    ]
    return Clip("cut", "batting", 46, Table(STANCE_KEY, keys), BAT_FLAGS, events={"contact": 23})


def leave():
    """Shoulder arms on the front foot: a short press down the line, the weight going
    onto the front knee, the bat lifted high over the back shoulder with the elbows up
    and the hands clear of the off stump line, the head still and turning to watch the
    ball through to the keeper; then he lets the bat down and walks back into his stance."""
    up = BV((-0.02, 0.10, 1.40), (0.12, 0.48, 0.87), (-0.9, 0, 0.1))
    stay = dict(footL=((-0.05, -0.46, 0.0), -72, 0), hips=(0.05, -0.20, 0.83), yaw=-88, pitch=10,
                spine=(14, 0, 0), chest=(10, 4, 0), footR=(FOOT_R_ST[0], -90, 16))
    keys = [
        (4, dict(bat=B((-0.16, 0.06, 1.08), 70))),
        (6, dict(footL=((-0.04, -0.30, 0.08), -74, 0), hips=(0.08, -0.08, 0.85))),
        (10, dict(stay, bat=up, poleL=(-0.10, -0.55, 0.75), poleR=(-0.15, 0.55, 0.30), look=(-0.4, -3, 0.9))),
        (13, dict(hips=(0.05, -0.22, 0.825))),
        (18, dict(look=(-0.5, -1.0, 0.85), chest=(9, 2, 0))),
        (26, dict(look=(-0.45, 2.5, 0.75), chest=(8, -6, 0))),
        (38, dict(stay, bat=up, look=(-0.35, 3.0, 0.8), chest=(8, -6, 0), _hold=True)),
        (48, dict(bat=B((-0.16, 0.04, 1.02), 60), poleL=BAT_BASE["poleL"], poleR=BAT_BASE["poleR"], look=BOWLER_EYE, chest=(8, 8, 0))),
        (54, dict(footL=FOOT_L_ST, footR=FOOT_R_ST, hips=BAT_BASE["hips"], yaw=-90, pitch=6, spine=(10, 0, 0), bat=BAT_ST)),
        (60, dict(STANCE_KEY)),
    ]
    return Clip("leave", "batting", 60, Table(STANCE_KEY, keys), BAT_FLAGS)


def leave_back():
    """Letting a short one go off the back foot: back and across, up on his toes, the bat
    lifted straight up with both hands by his chin and the chest turned away from the line,
    eyes on the ball as it passes; then down and back into the stance."""
    up = BV((-0.07, 0.16, 1.50), (0.04, 0.18, 0.98), (-1.0, 0.0, 0.05))
    tall = dict(hips=(-0.02, 0.17, 0.95), yaw=-96, pitch=1, spine=(2, 0, 0), chest=(1, -10, 0),
                footR=((-0.14, 0.33, 0.0), -98, 20), footL=((-0.06, 0.06, 0.0), -86, 22),
                poleL=(-0.20, -0.45, 1.05), poleR=(-0.25, 0.45, 0.70))
    keys = [
        (3, dict(bat=B((-0.14, 0.06, 1.06), 70))),
        (5, dict(footR=((-0.12, 0.30, 0.07), -96, 0), hips=(0.03, 0.08, 0.88))),
        (8, dict(footR=((-0.14, 0.33, 0.0), -97, 0), hips=(0.0, 0.14, 0.91), bat=BV((-0.10, 0.14, 1.32), (0.05, 0.30, 0.95), (-1, 0, 0)))),
        (10, dict(footL=((-0.06, 0.05, 0.05), -85, 0))),
        (13, dict(tall, bat=up, look=(-0.3, -2.5, 1.35))),
        (20, dict(look=(-0.35, -0.6, 1.3))),
        (27, dict(look=(-0.3, 2.5, 1.2), chest=(2, -14, 0))),
        (36, dict(tall, bat=up, look=(-0.3, 3.0, 1.15), chest=(2, -14, 0), _hold=True)),
        (46, dict(bat=B((-0.16, 0.06, 1.04), 60), poleL=BAT_BASE["poleL"], poleR=BAT_BASE["poleR"], look=BOWLER_EYE, chest=(6, 4, 0),
                  hips=(0.04, 0.10, 0.88), footR=((-0.14, 0.33, 0.0), -96, 0), footL=((-0.06, 0.06, 0.0), -86, 0))),
        (50, dict(footR=((-0.04, 0.22, 0.06), -92, 0))),
        (53, dict(footR=FOOT_R_ST, footL=FOOT_L_ST, hips=BAT_BASE["hips"], yaw=-90, pitch=6, spine=(10, 0, 0), bat=BAT_ST)),
        (58, dict(STANCE_KEY)),
    ]
    return Clip("leave_back", "batting", 58, Table(STANCE_KEY, keys), BAT_FLAGS)


# ---------------------------------------------------------------- footwork
# The feet go first: as the ball comes he commits to the front foot (a stride down the
# line, the weight onto the bent front knee, the head over it, the bat at the top of the
# backlift) or the back foot (back and across, tall). The game plays one of these from the
# trigger's 'set' pose and holds it; the stroke then takes over from its own planted
# frame, so only the bat has to come down in the last moment and the step carries the
# body's weight into the ball instead of being rushed through with the swing.
SET = dict(STANCE_KEY, footR=((-0.07, 0.25, 0.0), -94, 0), footL=((-0.07, -0.19, 0.0), -80, 0),
           hips=(0.04, 0.03, 0.845), yaw=-91, chest=(9, 6, 0), bat=B((-0.20, 0.08, 1.08), 100))
STRIDE_FRONT = Clip("stride_front", "batting", 16, Table(SET, [
    (4, dict(footL=((-0.06, -0.40, 0.10), -70, 0), hips=(0.06, -0.12, 0.845), bat=B((-0.26, 0.12, 1.12), 130))),
    (8, dict(footL=((-0.08, -0.70, 0.0), -64, 0), hips=(0.03, -0.30, 0.81), yaw=-86, pitch=10, spine=(13, 0, 0), chest=(10, -4, 0),
             bat=B((-0.34, 0.12, 1.15), 150), footR=((-0.07, 0.25, 0.0), -92, 14))),
    (11, dict(hips=(0.02, -0.38, 0.79), pitch=12, spine=(16, 0, 0), chest=(12, -5, 0), bat=B((-0.40, 0.02, 1.15), 156),
              footR=((-0.07, 0.25, 0.0), -90, 22), _hold=True)),
    (16, dict(hips=(0.02, -0.385, 0.79), bat=B((-0.40, 0.02, 1.152), 156.5), footL=((-0.08, -0.70, 0.0), -64, 0), footR=((-0.07, 0.25, 0.0), -90, 22))),
]), BAT_FLAGS, events={"set": 11}, notes="from the trigger's set pose; hold at 'set' until the stroke takes over")
STRIDE_BACK = Clip("stride_back", "batting", 16, Table(SET, [
    (4, dict(footR=((-0.08, 0.30, 0.07), -95, 0), bat=B((-0.22, 0.12, 1.14), 120))),
    (7, dict(footR=((-0.10, 0.32, 0.0), -96, 0), hips=(0.02, 0.12, 0.89), yaw=-90)),
    (9, dict(footL=((-0.05, 0.02, 0.05), -86, 0))),
    (11, dict(footL=((-0.05, 0.04, 0.0), -86, 8), hips=(0.01, 0.15, 0.92), pitch=4, spine=(6, 0, 0), chest=(6, -2, 0),
              bat=B((-0.24, 0.14, 1.18), 128), footR=((-0.10, 0.32, 0.0), -96, 10), _hold=True)),
    (16, dict(hips=(0.01, 0.152, 0.92), bat=B((-0.24, 0.14, 1.182), 128.5), footL=((-0.05, 0.04, 0.0), -86, 8), footR=((-0.10, 0.32, 0.0), -96, 10))),
]), BAT_FLAGS, events={"set": 11}, notes="from the trigger's set pose; hold at 'set' until the stroke takes over")


# ---------------------------------------------------------------- more strokes
# Each has one contact event; the game shifts and turns the batter a little so the
# sweet spot meets the ball, so contact points only need to be roughly right.
ON = (0.42, -0.91)          # mid-on
MIDWICKET = (0.85, -0.53)
COW = (0.75, -0.66)


def back_drive(name, s_dir, P, follow_G, follow_phi, frames=50):
    """Back-foot punch: back and across, bat comes down straight, short high finish."""
    keys = [(5, dict(bat=B((-0.10, 0.0, 1.00), 45))),
            (8, dict(footR=((-0.08, 0.28, 0.06), -95, 0))), (11, dict(footR=((-0.08, 0.30, 0.0), -95, 0), bat=B((-0.22, 0.10, 1.12), 120))),
            (12, dict(footL=((-0.04, 0.0, 0.05), -85, 0))), (15, dict(footL=((-0.03, 0.03, 0.0), -85, 0))),
            (15, dict(hips=(0.02, 0.14, 0.92), yaw=-90, pitch=3, spine=(6, 0, 0), chest=(6, -4, 0))),
            (19, dict(bat=BC(P, 6, s_dir), hips=(0.0, 0.12, 0.91), yaw=-84, pitch=8, spine=(10, 0, 0), chest=(10, 4, 0), look=P,
                      poleL=(-0.20, -0.60, 0.70), poleR=(-0.15, 0.45, -0.20), footR=((-0.08, 0.30, 0.0), -95, 0), footL=((-0.03, 0.03, 0.0), -85, 0))),
            (23, dict(bat=B(tuple(Vector(P) + Vector((s_dir[0] * 0.2, s_dir[1] * 0.25, 0.45))), -70, s_dir))),
            (28, dict(bat=B(follow_G, follow_phi, s_dir), yaw=-78, chest=(8, 14, 0), look=(s_dir[0] * 10, s_dir[1] * 10, 0.6), _hold=True)),
            (frames, dict(bat=B(tuple(Vector(follow_G) + Vector((0.0, 0.01, -0.01))), follow_phi + 2, s_dir), yaw=-77))]
    return Clip(name, "batting", frames, Table(STANCE_KEY, keys), BAT_FLAGS, events={"contact": 19})


def glance(name, back, P, s_face, finish_dir, frames=48):
    """Glance / tuck off the pads: bat comes down, the wrists turn the face to leg."""
    move = ([(8, dict(footR=((-0.06, 0.26, 0.06), -95, 0))), (11, dict(footR=((-0.06, 0.28, 0.0), -95, 0))),
             (13, dict(footL=((0.02, -0.02, 0.05), -80, 0))), (16, dict(footL=((0.03, 0.0, 0.0), -80, 0))),
             (16, dict(hips=(0.04, 0.12, 0.91), yaw=-86, pitch=4))] if back else
            [(10, dict(footL=((0.0, -0.40, 0.08), -72, 0))), (15, dict(footL=((0.02, -0.60, 0.0), -70, 0))),
             (15, dict(hips=(0.03, -0.30, 0.81), yaw=-84, pitch=11))])
    stay = (dict(hips=(0.04, 0.10, 0.90), pitch=6, spine=(8, 0, 0), chest=(8, 10, 0)) if back else
            dict(hips=(0.03, -0.30, 0.82), pitch=9, spine=(12, 0, 0), chest=(8, 10, 0)))
    keys = [(6, dict(bat=B((-0.10, -0.02, 1.00), 45))), (11, dict(bat=B((-0.18, 0.06, 1.08), 95)))] + move + [
        (19, dict(stay, bat=BC(P, 4, s_face), look=P, poleL=(-0.10, -0.70, 0.50), poleR=(-0.05, 0.45, -0.20))),
        (24, dict(bat=BC(tuple(Vector(P) + Vector((0.10, 0.04, 0.04))), 2, finish_dir), chest=(8, 18, 0),
                  look=(finish_dir[0] * 8, finish_dir[1] * 8, 0.3))),
        (30, dict(bat=BC(tuple(Vector(P) + Vector((0.14, 0.06, 0.06))), 0, finish_dir), _hold=True)),
        (frames, dict(bat=BC(tuple(Vector(P) + Vector((0.14, 0.07, 0.06))), -1, finish_dir)))]
    return Clip(name, "batting", frames, Table(STANCE_KEY, keys), BAT_FLAGS, events={"contact": 19})


def pull_like(name, contact_G, contact_ang, contact_tilt, finish_G, finish_ang, finish_tilt, hips_up=0.0, look_up=0.0):
    """Pull (waist high) or hook (head high): back foot, open the hips, bat swings flat round."""
    keys = [
        (6, dict(bat=B((-0.10, -0.02, 0.96), 35))),
        (10, dict(footR=((-0.10, 0.30, 0.06), -85, 0), hips=(0.04, 0.10, 0.88 + hips_up * 0.5), yaw=-75)),
        (12, dict(bat=B((-0.20, 0.12, 1.22), 145), footR=((-0.10, 0.30, 0.0), -85, 0))),
        (14, dict(footL=((0.08, -0.10, 0.05), -45, 0))),
        (17, dict(footL=((0.14, -0.06, 0.0), -30, 0), hips=(0.02, 0.14, 0.89 + hips_up), yaw=-45, pitch=4, chest=(2, -12, 0),
                  bat=BV((-0.05, 0.10, 1.38 + look_up * 0.2), (-0.2, 0.7, 0.68), (-0.9, 0.0, 0.2)), look=(-0.2, -4, 1.2 + look_up))),
        (21, dict(bat=BH((0.15, 0.02, contact_G[2] + 0.12), 130, contact_tilt + 0.25))),
        (23, dict(bat=BH(tuple(Vector(contact_G) + Vector((-0.08, 0.12, 0.04))), contact_ang - 30, contact_tilt + 0.08))),
        (25, dict(bat=BH(contact_G, contact_ang, contact_tilt), hips=(0.02, 0.12, 0.84 + hips_up), yaw=-20, pitch=6 - look_up * 8,
                  chest=(6 - look_up * 10, 10, 0), look=(-0.27, -0.61, 0.80 + look_up),
                  poleL=(0.10, -0.70, 0.30), poleR=(-0.20, 0.30, -0.30))),
        (28, dict(bat=BH(tuple(Vector(contact_G) + Vector((0.03, -0.05, 0.06))), contact_ang + 50, contact_tilt + 0.1))),
        (32, dict(bat=BH(tuple((Vector(contact_G) + Vector(finish_G)) / 2), (contact_ang + finish_ang) / 2 + 40, (contact_tilt + finish_tilt) / 2),
                  yaw=0, chest=(4, 25, 0), footR=((-0.10, 0.30, 0.0), -70, 30), look=(6, -6, 1.0 + look_up))),
        (38, dict(bat=BH(finish_G, finish_ang, finish_tilt), yaw=10, chest=(2, 35, 0),
                  poleL=(0.30, -0.30, 0.60), poleR=(-0.30, -0.30, -0.20), _hold=True)),
        (48, dict(bat=BH(tuple(Vector(finish_G) + Vector((-0.01, 0.01, 0))), finish_ang + 2, finish_tilt), yaw=11)),
    ]
    return Clip(name, "batting", 48, Table(STANCE_KEY, keys), BAT_FLAGS, events={"contact": 25})


def cut_like(name, contact, after, finish, hips_c=(-0.12, 0.04, 0.84), frames=46):
    """Cut family (late cut, upper cut): back and across, bat comes from high over the off side."""
    keys = [
        (6, dict(bat=B((-0.12, 0.0, 0.98), 45))),
        (8, dict(footR=((-0.12, 0.22, 0.06), -100, 0))),
        (12, dict(footR=((-0.22, 0.26, 0.0), -100, 0), hips=(-0.04, 0.08, 0.87), yaw=-95,
                  bat=BV((-0.15, 0.12, 1.25), (0, 0.4, 0.92), (-1, 0, 0)))),
        (14, dict(footL=((-0.15, -0.12, 0.05), -95, 0))),
        (17, dict(footL=((-0.18, -0.08, 0.0), -95, 0))),
        (18, dict(bat=BV((-0.32, 0.15, 1.30), (-0.15, -0.25, 0.95), (-0.95, 0, 0.2)))),
        (21, dict(bat=BV(*after))),
        (23, dict(bat=BV(*contact), hips=hips_c, yaw=-100, pitch=12, chest=(14, -5, 0), look=tuple(Vector(contact[0]) + Vector((-0.1, -0.2, -0.2))),
                  poleL=(-0.40, -0.60, 0.40), poleR=(-0.30, 0.40, -0.20))),
        (29, dict(bat=BV(*finish), chest=(10, -12, 0), look=(-6, 4, 0.6), _hold=True)),
        (frames, dict(bat=BV(tuple(Vector(finish[0]) + Vector((0, 0.01, 0))), finish[1], finish[2]))),
    ]
    return Clip(name, "batting", frames, Table(STANCE_KEY, keys), BAT_FLAGS, events={"contact": 23})


# kneeling strokes: a long stride down the line, the front knee bent over the pad, the back
# knee down on the turf behind and the head low over the ball
KNEEL = dict(hips=(0.03, -0.30, 0.47), yaw=-78, pitch=26, spine=(22, 0, 0), chest=(14, 0, 0),
             footL=((-0.04, -0.84, 0.0), -48, 0), footR=((0.08, 0.20, 0.0), -10, 75),
             poleL=(-0.05, -1.0, 0.35), poleR=(0.0, -1.0, -0.6))


def kneel_stroke(name, before, contact, after, finish, look, frames=50):
    """The sweep family: the bat goes up high over the off side as the front foot strides out,
    the back knee drops, the bat comes down and round across the front pad (contact at frame
    22), and the wrists roll it on round to finish over the front shoulder."""
    keys = [
        (5, dict(bat=B((-0.12, 0.0, 1.05), 70))),
        (8, dict(footL=((-0.03, -0.50, 0.09), -62, 0), hips=(0.06, -0.14, 0.76), pitch=14, bat=B((-0.24, 0.08, 1.16), 130))),
        (13, dict(footL=((-0.04, -0.82, 0.0), -50, 0))),
        (15, dict(KNEEL, bat=BV(*before))),
        (22, dict(KNEEL, bat=BV(*contact), look=look)),
        (27, dict(bat=BV(*after), chest=(12, 14, 0))),
        (33, dict(bat=BV(*finish), chest=(8, 22, 0), look=(look[0] * 6 + 4, look[1] * 2, 0.4), _hold=True)),
        (frames, dict(KNEEL, bat=BV(tuple(Vector(finish[0]) + Vector((0, 0.01, 0))), finish[1], finish[2]), chest=(8, 22, 0))),
    ]
    return Clip(name, "batting", frames, Table(STANCE_KEY, keys), BAT_FLAGS, events={"contact": 22})


OFF = (-0.22, -0.97)        # mid-off
POINT = (-0.85, -0.53)      # point
BACK_COVER = (-0.55, -0.83)

MORE_STROKES = [
    drive("off_drive", OFF, (-0.12, -0.78, -60), (-0.28, -0.86, 0.13), (-0.10, -0.80, 1.65), -212, (-0.04, -0.45, 0.765), -60),
    # square drive: reaching out to a wide one, the front foot towards point, the face opening late
    drive("square_drive", POINT, (-0.30, -0.70, -45), (-0.55, -0.66, 0.18), (-0.24, -0.72, 1.55), -200, (-0.12, -0.42, 0.775), -38),
    # inside-out: making room, then lofting over extra cover with the face open
    drive("inside_out", COVER, (-0.02, -0.80, -62), (-0.36, -0.92, 0.24), (-0.08, -0.72, 1.74), -228, (0.00, -0.48, 0.765), -52,
          contact_phi=-14),
    back_drive("back_cover_punch", BACK_COVER, (-0.40, -0.18, 0.66), (-0.42, -0.48, 1.30), -120),
    drive("on_drive", ON, (0.02, -0.72, -75), (-0.04, -0.88, 0.14), (0.00, -0.74, 1.62), -205, (0.02, -0.44, 0.78), -45),
    drive("lofted_drive", STRAIGHT, (-0.05, -0.84, -65), (-0.18, -0.98, 0.22), (-0.06, -0.72, 1.74), -228, (-0.02, -0.50, 0.77), -60,
          contact_phi=-14),
    drive("slog", COW, (0.10, -0.62, -40), (-0.02, -0.82, 0.26), (0.10, -0.55, 1.62), -222, (0.04, -0.40, 0.79), -18, contact_phi=-10),
    drive("flick", MIDWICKET, (0.0, -0.66, -70), (0.0, -0.80, 0.15), (0.14, -0.58, 1.30), -150, (0.0, -0.42, 0.79), -40),
    glance("leg_glance", False, (0.04, -0.62, 0.18), (0.85, 0.30), (0.90, 0.44)),
    back_drive("back_punch", (-0.20, -0.98), (-0.28, -0.20, 0.62), (-0.30, -0.55, 1.36), -125),
    cut_like("late_cut",
             contact=((-0.42, 0.32, 0.98), (-0.40, 0.10, -0.91), (-0.55, 0.83, 0.0)),
             after=((-0.40, 0.20, 1.12), (-0.30, -0.45, 0.84), (-0.70, 0.70, 0.0)),
             finish=((-0.30, 0.34, 0.92), (-0.05, 0.40, -0.92), (-0.80, 0.55, 0.15)), hips_c=(-0.10, 0.10, 0.85)),
    cut_like("upper_cut",
             contact=((-0.48, 0.02, 1.42), (-0.30, -0.93, 0.20), (-0.55, 0.0, 0.84)),
             after=((-0.40, 0.15, 1.15), (-0.25, -0.75, -0.62), (-0.85, 0.2, -0.3)),
             finish=((-0.24, 0.18, 1.70), (-0.15, 0.45, 0.88), (-0.95, 0.2, 0.0)), hips_c=(-0.10, 0.06, 0.90)),
    pull_like("hook", (0.38, -0.22, 1.38), 200, 0.05, (0.30, 0.10, 1.55), 425, 0.8, hips_up=0.03, look_up=0.45),
    # the sweep: blade pointing back down the pitch and swinging round to leg, face square
    kneel_stroke("sweep",
                 before=((-0.20, -0.32, 0.95), (-0.55, 0.10, 0.83), (0.15, -0.99, 0.0)),
                 contact=((0.06, -0.48, 0.46), (-0.33, -0.86, -0.40), (0.93, -0.36, 0.0)),
                 after=((0.32, -0.42, 0.55), (0.50, -0.78, -0.30), (0.85, 0.52, 0.0)),
                 finish=((0.30, -0.12, 1.02), (-0.25, 0.70, 0.66), (0.92, 0.38, 0.0)), look=(-0.20, -1.10, 0.15)),
    # slog sweep: from higher, the face open to the sky, a full swing over the front shoulder
    kneel_stroke("slog_sweep",
                 before=((-0.22, -0.20, 1.15), (-0.45, 0.25, 0.86), (0.20, -0.97, 0.0)),
                 contact=((0.04, -0.50, 0.55), (-0.30, -0.88, -0.30), (0.90, -0.30, 0.30)),
                 after=((0.36, -0.36, 0.72), (0.55, -0.70, 0.05), (0.80, 0.60, 0.20)),
                 finish=((0.28, 0.05, 1.25), (-0.35, 0.55, 0.75), (0.90, 0.30, 0.30)), look=(-0.20, -1.10, 0.25)),
    # paddle: a short dab, the face turned to fine leg, the bat hardly goes past the pad
    kneel_stroke("paddle_sweep",
                 before=((-0.05, -0.45, 0.80), (-0.40, -0.55, -0.73), (0.85, -0.50, 0.0)),
                 contact=((0.06, -0.55, 0.45), (-0.20, -0.85, -0.48), (0.75, 0.40, -0.40)),
                 after=((0.12, -0.50, 0.48), (-0.05, -0.85, -0.52), (0.70, 0.55, -0.45)),
                 finish=((0.16, -0.44, 0.56), (0.05, -0.80, -0.55), (0.70, 0.55, -0.40)), look=(-0.15, -1.0, 0.15)),
    kneel_stroke("reverse_sweep",
                 before=((0.20, -0.40, 0.95), (0.55, -0.45, -0.70), (-0.40, -0.92, 0.0)),
                 contact=((-0.08, -0.74, 0.48), (0.65, -0.70, -0.30), (-0.73, -0.68, 0.0)),
                 after=((-0.34, -0.50, 0.62), (0.30, 0.90, -0.30), (-0.95, 0.30, 0.0)),
                 finish=((-0.34, -0.20, 1.00), (0.35, 0.70, 0.62), (-0.93, 0.36, 0.0)), look=(-0.20, -0.95, 0.30)),
    kneel_stroke("scoop",
                 before=((-0.10, -0.35, 1.00), (-0.10, -0.40, -0.91), (0.0, -0.92, 0.40)),
                 contact=((-0.08, -0.56, 0.86), (0.0, -0.75, -0.66), (0.0, -0.66, 0.75)),
                 after=((-0.06, -0.40, 1.15), (0.0, -0.30, 0.95), (0.0, -0.95, -0.30)),
                 finish=((-0.04, -0.20, 1.45), (0.0, 0.35, 0.94), (0.0, -0.94, 0.35)), look=(-0.1, -0.9, 0.9)),
]


# batter with the bat in the right hand (running, resting between balls)
def bat_hand_post(gait):
    def post(k, e):
        if gait:
            ph = (k / 20.0) % 1.0
            gait_post(k, e, 20, "run", arms=False)
            L, R = gait_arms(ph, "run")
            e["handL"] = L
            # bat carried low in the right hand, pumping a little less than a free arm
            e["bat"] = ((-0.20, 0.10 + 0.6 * (R[1] - 0.08), 0.06 + 0.5 * (R[2] - 0.10)), (0.05, 0.6, -0.8), (-1, 0, 0))
        else:
            br = math.sin(2 * math.pi * k / 60.0)
            x, y, z = e["hips"]
            e["hips"] = (x + 0.012 * br, y, z + 0.003 * br)
    return post


FREE_STAND = dict(hips=(0, 0, 0.915), yaw=0, pitch=2, roll=0, spine=(2, 0, 0), chest=(2, 0, 0),
                  footL=((0.11, 0.0, 0.0), 6, 0), footR=((-0.11, 0.0, 0.0), -6, 0),
                  handL=(0.21, 0.02, -0.02), handR=(-0.21, 0.02, -0.02))
RUN_BASE = dict(FREE_STAND, hips=(0, 0, 0.92), pitch=12, spine=(6, 0, 0), chest=(2, 0, 0),
                handL=(0.17, 0.05, 0.12), handR=(-0.17, 0.05, 0.12), poleL=(0.30, -0.7, -0.25), poleR=(-0.30, -0.7, -0.25))

# trigger: as the bowler gathers, a small press back and across (back foot, then the front
# foot following) with the bat lifting into the backlift; it holds at 'set' until the shot
TRIGGER = Clip("trigger", "batting", 18, Table(STANCE_KEY, [
    (4, dict(footR=((-0.03, 0.20, 0.05), -92, 0))),
    (7, dict(footR=((-0.07, 0.25, 0.0), -94, 0), hips=(0.06, 0.03, 0.85), yaw=-91)),
    (9, dict(footL=((-0.05, -0.17, 0.04), -80, 0))),
    (12, dict(footL=((-0.07, -0.19, 0.0), -80, 0))),
    (14, dict(bat=B((-0.20, 0.08, 1.08), 100), hips=(0.04, 0.03, 0.845), chest=(9, 6, 0), look=BOWLER_EYE, _hold=True)),
    (18, dict(bat=B((-0.20, 0.08, 1.085), 101), hips=(0.04, 0.03, 0.845))),
]), BAT_FLAGS, events={"set": 14}, notes="hold at 'set' until the stroke takes over")

# guard_tap: between balls, upright, he taps the bat in his guard mark on the crease three
# times, scratches the back foot into place, looks round the field (off side, leg side),
# then settles down into his stance facing the bowler
UPRIGHT = dict(STANCE_KEY, hips=(0.08, -0.01, 0.895), pitch=3, spine=(5, 0, 0), chest=(4, 4, 0), look=(-0.14, -0.05, 0.0))


def _tap(up):
    return B(G_ST + Vector((0.0, 0.0, up)), PHI_ST - 40 * up)


GUARD_TAP = Clip("guard_tap", "batting", 96, Table(STANCE_KEY, [
    (8, dict(UPRIGHT, bat=_tap(0.07))),
    (13, dict(bat=_tap(0.0))), (18, dict(bat=_tap(0.07))), (23, dict(bat=_tap(0.0))), (28, dict(bat=_tap(0.07))),
    (33, dict(bat=_tap(0.0), _hold=True)),
    (36, dict(footR=((0.01, 0.18, 0.04), -88, 0))), (40, dict(footR=((-0.01, 0.17, 0.0), -90, 0))),
    (44, dict(look=(-0.14, -0.05, 0.0))),
    (52, dict(UPRIGHT, look=(-8, -3, 1.2), chest=(3, -6, 0), bat=_tap(0.02))),
    (62, dict(look=(-2, -9, 1.2), chest=(3, 2, 0))),
    (70, dict(UPRIGHT, look=(8, -2, 1.2), chest=(3, 10, 0), bat=_tap(0.02))),
    (78, dict(look=BOWLER_EYE, chest=(5, 5, 0))),
    (96, dict(STANCE_KEY)),
]), BAT_FLAGS, notes="between balls; ends in the stance")

BATTING = [
    Clip("stance", "batting", 60, Table(STANCE_KEY, [(60, dict(STANCE_KEY))]), BAT_FLAGS, post=stance_post, loop=True),
    # high finish: hands end above the front (left) shoulder, bat pointing up and back over it
    drive("cover_drive", COVER, (-0.20, -0.76, -55), (-0.38, -0.82, 0.14), (-0.13, -0.80, 1.64), -212, (-0.06, -0.44, 0.77), -56),
    drive("straight_drive", STRAIGHT, (-0.06, -0.76, -65), (-0.20, -0.86, 0.13), (-0.08, -0.80, 1.66), -212, (-0.02, -0.44, 0.77), -62),
    defence("forward_defence", False, (-0.28, -0.74, 0.13), 22, 62, 40),
    defence("back_defence", True, (-0.27, -0.08, 0.62), 4, 58, 36),
    TRIGGER, GUARD_TAP,
    pull(), cut(), leave(), leave_back(), STRIDE_FRONT, STRIDE_BACK, *MORE_STROKES,
    Clip("bat_idle", "batting", 60,
         Table(dict(FREE_STAND, bat=((-0.24, 0.10, -0.015), (-0.12, 0.10, -1.0), (0, 1, 0))), [
             (60, dict(FREE_STAND, bat=((-0.24, 0.10, -0.015), (-0.12, 0.10, -1.0), (0, 1, 0))))]),
         dict(mode="bat1", bat_space="body"), post=bat_hand_post(False), loop=True, notes="rest between balls"),
    Clip("batter_run", "batting", 20,
         Table(dict(RUN_BASE, bat=((-0.21, 0.12, 0.10), (0.05, 0.55, -0.83), (-1, 0, 0))), [(20, dict(RUN_BASE))]),
         dict(mode="bat1", bat_space="body", feet="body"), post=bat_hand_post(True), loop=True,
         notes="in place; move the root at about 3.2 m/s"),
    # diving to make his ground: a last running stride, launch off the left
    # foot, then flat out on his front with the bat stretched along the grass
    # ahead of him. The hips travel 0.6 m forward inside the clip; the game
    # keeps moving the root along the run.
    Clip("batter_dive", "batting", 26, Table(dict(RUN_BASE, bat=((-0.21, 0.12, 0.10), (0.05, 0.55, -0.83), (-1, 0, 0))), [
        (5, dict(hips=(0, -0.10, 0.84), pitch=30, spine=(10, 0, 0), handL=(0.16, 0.35, 0.05), handR=(-0.16, 0.35, 0.05),
                 bat=((-0.18, 0.40, 0.02), (0.0, 0.80, -0.60), (-1, 0, 0)),
                 footL=((0.10, 0.05, 0.0), 0, 0), footR=((-0.10, -0.45, 0.18), 0, 40))),
        (10, dict(hips=(0, -0.30, 0.62), pitch=58, spine=(12, 0, 0), handL=(0.14, 0.62, 0.0), handR=(-0.14, 0.62, 0.0),
                  bat=((-0.16, 0.66, -0.02), (0.0, 0.92, -0.38), (-1, 0, 0)),
                  footL=((0.12, -0.55, 0.22), 0, 50), footR=((-0.12, -0.75, 0.30), 0, 55))),
        (15, dict(hips=(0, -0.50, 0.28), pitch=78, spine=(8, 0, 0), handL=(0.14, 0.78, -0.12), handR=(-0.14, 0.80, -0.12),
                  bat=((-0.14, 0.82, -0.14), (0.0, 0.99, -0.12), (-1, 0, 0)), look=(0, -6, 0.4),
                  footL=((0.13, -0.95, 0.06), 0, 70), footR=((-0.13, -1.00, 0.08), 0, 70))),
        (19, dict(hips=(0, -0.60, 0.22), pitch=82, spine=(6, 0, 0), handL=(0.14, 0.82, -0.14), handR=(-0.14, 0.84, -0.14),
                  bat=((-0.14, 0.86, -0.16), (0.0, 1.0, -0.06), (-1, 0, 0)), look=(0, -6, 0.4),
                  footL=((0.14, -1.00, 0.05), 0, 75), footR=((-0.14, -1.04, 0.06), 0, 75), _hold=True)),
        (26, dict(hips=(0, -0.60, 0.22), pitch=82, look=(0, -6, 0.4))),
    ]), dict(mode="bat1", bat_space="body", feet="body"), events={"grounded": 15},
         notes="once, not looped; the bat grounds at the 'grounded' event"),
]


# ================================================================ bowling
def bowl(name, plantsL, plantsR, keys, base, frames, release, high):
    def post(k, e):
        e["footL"] = steps(plantsL, k, 0.2, high)
        e["footR"] = steps(plantsR, k, 0.2, high)
    return Clip(name, "bowling", frames, Table(base, keys), dict(mode="free"), post=post,
                events={"release": release}, outfit="bowler",
                notes="root motion: runs towards +Y (three.js -Z); release near the origin")


ARM_FWD_L, ARM_BACK_L = (0.17, 0.32, 0.38), (0.19, -0.22, 0.02)
ARM_FWD_R, ARM_BACK_R = (-0.17, 0.32, 0.38), (-0.19, -0.22, 0.02)
BOWL_BASE = dict(hips=(0.0, -3.70, 0.96), yaw=180, pitch=14, roll=0, spine=(6, 0, 0), chest=(4, 0, 0),
                 footL=((0, 0, 0), 180, 0), footR=((0, 0, 0), 180, 0), look=(0.3, 20, 0.5),
                 handL=ARM_FWD_L, handR=ARM_BACK_R, poleL=(0.30, -0.7, -0.2), poleR=(-0.30, -0.7, -0.2))


def wm_s(alpha, sling=0.0, f=0.05, r=0.55):
    """wm() with the arm circle turned out to the bowler's right by up to 40 degrees: a
    round-arm, slingy action releases from wide of the head instead of over it."""
    a = rad(alpha - 40 * sling)
    return (-0.18 - 0.05 * sling + r * math.sin(a), f, 0.50 + r * math.cos(a))


def pace_action(name, leap=1.30, sling=0.0, chest_on=0.0):
    """A pace bowler's last strides, bound, delivery and follow-through.
    The approach ends in a real leap: he loads onto the left leg (frame 10), jumps off it
    (13), is in the air with the knees driving and both hands up by his chin (16), lands on
    the back foot (20) and plants the front foot (26) for the release at 29.
    leap: hips height at the top of the bound. sling: a round-arm action. chest_on: how far
    the hips stay open to the batter at back-foot landing (0 side-on, 1 chest-on)."""
    W = lambda a: wm_s(a, sling)
    side = 95 + 35 * chest_on
    plantsL = [(0, 4, (-0.08, -3.40), 180), (10, 13, (-0.03, -2.30), 178), (26, 33, (-0.02, 0.30), 168),
               (45, 50, (-0.45, 2.40), 205)]
    plantsR = [(-6, -2, (0.06, -4.25), 180), (5, 7, (0.07, -2.95), 180), (20, 25, (0.02, -0.95), side - 3),
               (37, 42, (-0.15, 1.45), 200), (53, 56, (-0.80, 3.25), 205)]
    keys = [
        (4, dict(handL=ARM_BACK_L, handR=ARM_FWD_R)),
        (6, dict(hips=(0.03, -2.85, 0.95), yaw=178, pitch=14)),
        (8, dict(handL=ARM_FWD_L, handR=ARM_BACK_R)),
        (10, dict(hips=(0.03, -2.42, 0.89), yaw=176, pitch=16, spine=(8, 0, 0))),
        (12, dict(handL=(0.05, 0.30, 0.45), handR=(-0.05, 0.30, 0.45))),
        (13, dict(hips=(0.03, -2.12, 1.04), yaw=168, pitch=6, spine=(4, 0, 0), poleL=(0.35, -0.6, 0.1), poleR=(-0.4, -0.6, 0.2))),
        (16, dict(hips=(0.02, -1.62, leap), yaw=95 + (side - 95) * 0.5 + 35, pitch=0, chest=(0, -15, 0),
                  handL=(0.10, 0.30, 0.70), handR=(-0.05, 0.28, 0.58))),
        (18, dict(hips=(0.01, -1.28, leap - 0.14), handR=W(-170))),
        (20, dict(hips=(0.0, -1.0, 0.95), yaw=side, pitch=-10, spine=(-5, -5, 0), chest=(-6, -15 + 8 * chest_on, 0), handL=(0.55, 0.15, 0.85))),
        (21, dict(handR=W(-140))), (24, dict(handR=W(-95))),
        (26, dict(hips=(-0.02, -0.22, 0.90), yaw=side + 5, pitch=-6, chest=(-4, -10, 0), handR=W(-55), handL=(0.55, 0.10, 0.80))),
        (28, dict(handR=W(-10))),
        (29, dict(hips=(-0.05, 0.02, 0.93), yaw=150, pitch=12, spine=(8, 10, 0), chest=(8, 25, -8 - 14 * sling), handR=W(15),
                  handL=(0.30, -0.15, 0.25))),
        (30, dict(handR=W(45))), (32, dict(handR=W(100))),
        (33, dict(hips=(-0.10, 0.55, 0.86), yaw=185, pitch=30, spine=(15, 5, 0), chest=(18, 20, -5), handL=(0.15, -0.30, 0.05))),
        (34, dict(handR=W(150))),
        (37, dict(hips=(-0.17, 1.28, 0.90), yaw=205, pitch=20, spine=(12, 0, 0))),
        (38, dict(handR=(0.25, 0.25, -0.05))),
        (40, dict(chest=(8, 5, 0), handL=(0.2, -0.1, 0.0))),
        (45, dict(hips=(-0.42, 2.20, 0.94), yaw=205, pitch=14)),
        (46, dict(handR=(-0.15, 0.15, 0.0), handL=(0.2, 0.2, 0.1))),
        (56, dict(hips=(-0.82, 3.35, 0.95), yaw=205, pitch=10, spine=(4, 0, 0), chest=(4, 0, 0),
                  handR=(-0.2, 0.1, 0.0), handL=(0.2, 0.0, 0.0))),
    ]
    return bowl(name, plantsL, plantsR, keys, base=BOWL_BASE, frames=56, release=29, high=0.42)


FAST = pace_action("bowl_fast", leap=1.30)
SLING = pace_action("bowl_sling", leap=1.22, sling=1.0)
MEDIUM = pace_action("bowl_medium", leap=1.10, chest_on=0.7)
# express: the biggest bound, a high arm a touch round from the vertical, side-on
EXPRESS = pace_action("bowl_express", leap=1.42, sling=0.2)
# skiddy: a low, flat bound and a chest-on, slightly round-arm action that skids it on
SKIDDY = pace_action("bowl_skiddy", leap=1.0, sling=0.55, chest_on=1.0)

SPIN_BASE = dict(BOWL_BASE, hips=(0.02, -2.0, 0.95), pitch=6, handL=(0.2, 0.1, 0.15), handR=(-0.2, 0.1, 0.15))


def spin_action(name, wrist=False):
    """Spinner: a few walking strides, a hop and a high arm. A wrist-spinner (wrist=True)
    is more side-on, turns his shoulders further and the hand flicks over across his body."""
    W = (lambda a: wm(a, f=0.08, r=0.53)) if wrist else wm
    side = 92 if wrist else 105
    keys = [
        (9, dict(hips=(0.0, -1.30, 0.96), yaw=178, handL=(0.1, 0.3, 0.40), handR=(-0.1, 0.3, 0.40))),
        (14, dict(hips=(0.0, -1.0, 1.08 if wrist else 1.05), yaw=135, handL=(0.05, 0.25, 0.50), handR=(-0.05, 0.25, 0.50))),
        (18, dict(hips=(0.0, -0.62, 0.94), yaw=side, pitch=-4, chest=(-4, -16 if wrist else -12, 0), handR=W(-150), handL=(0.5, 0.1, 0.75))),
        (21, dict(handR=W(-90))),
        (23, dict(hips=(-0.02, -0.05, 0.90), yaw=side + 10, pitch=0, handL=(0.5, 0.05, 0.70))),
        (24, dict(handR=W(-30))),
        (26, dict(hips=(-0.05, 0.10, 0.92), yaw=160, pitch=12, chest=(8, 30 if wrist else 20, -5), handR=W(10), handL=(0.30, -0.15, 0.25))),
        (28, dict(handR=W(60))),
        (30, dict(hips=(-0.08, 0.40, 0.88), yaw=195, pitch=22, chest=(12, 12, 0), handL=(0.15, -0.25, 0.05))),
        (31, dict(handR=W(130) if not wrist else (0.30, 0.30, 0.20))),
        (35, dict(handR=(0.25, 0.25, 0.0) if not wrist else (0.38, 0.18, -0.08))),
        (36, dict(hips=(-0.15, 0.95, 0.92), yaw=205, pitch=10, chest=(4, 0, 0))),
        (46, dict(hips=(-0.35, 1.65, 0.94), yaw=205, pitch=8, handR=(-0.2, 0.05, 0.0), handL=(0.2, 0.05, 0.0))),
    ]
    return bowl(name,
                plantsL=[(9, 13, (-0.06, -1.55), 180), (23, 31, (0.0, 0.15), 170), (41, 46, (-0.35, 1.70), 205)],
                plantsR=[(0, 4, (0.05, -2.30), 180), (18, 24, (0.02, -0.70), side), (33, 37, (-0.10, 0.95), 195)],
                keys=keys, base=SPIN_BASE, frames=46, release=26, high=0.3)


SPIN = spin_action("bowl_spin")
LEGSPIN = spin_action("bowl_legspin", wrist=True)
# run-up loop facing the batter (+Y here, -Z in three.js), so it hands straight into a delivery
BOWLER_RUN_BASE = dict(RUN_BASE, yaw=180, pitch=14)
BOWLER_RUN = Clip("bowler_run", "bowling", 20, Table(BOWLER_RUN_BASE, [(20, dict(BOWLER_RUN_BASE))]),
                  dict(mode="free", feet="body"), post=None, loop=True, outfit="bowler",
                  notes="in place, facing the batter; left foot lands at the start of the loop, like bowl_fast frame 0")
# bowler_ready: at the top of his mark before he sets off. He shines the ball on his right
# thigh, brings it up into both hands with his eyes on the batter, rocks back and leans into
# his first stride (the run-up loop takes over at 'go')
READY_BASE = dict(FREE_STAND, yaw=180, pitch=4, look=(0.0, 20, 1.0),
                  footL=((0.11, 0.02, 0.0), 6, 0), footR=((-0.11, -0.06, 0.0), -6, 0))
BOWLER_READY = Clip("bowler_ready", "bowling", 40, Table(READY_BASE, [
    (6, dict(handR=(-0.22, 0.06, 0.04))),
    (10, dict(handR=(-0.21, 0.07, -0.09))), (14, dict(handR=(-0.22, 0.06, 0.04))), (18, dict(handR=(-0.21, 0.07, -0.09))),
    (24, dict(handR=(-0.06, 0.22, 0.32), handL=(0.06, 0.22, 0.30), pitch=6, poleR=(-0.40, -0.3, -0.3), poleL=(0.40, -0.3, -0.3))),
    (30, dict(hips=(0.0, -0.05, 0.90), pitch=0)),
    (36, dict(hips=(0.0, 0.04, 0.91), pitch=12, spine=(5, 0, 0), handL=(0.17, 0.05, 0.12), handR=(-0.17, 0.05, 0.12))),
    (40, dict(hips=(0.0, 0.06, 0.92), pitch=14, spine=(6, 0, 0), handL=(0.17, 0.05, 0.12), handR=(-0.17, 0.05, 0.12))),
]), dict(mode="free", feet="body"), outfit="bowler", events={"go": 36},
    notes="in place at the top of the mark, facing the batter (+Y here, -Z in three.js)")
BOWLING = [FAST, SLING, MEDIUM, EXPRESS, SKIDDY, SPIN, LEGSPIN, BOWLER_RUN, BOWLER_READY]


# ================================================================ fielding, keeping, umpiring
GAITS = {  # stride, duty, lift, width, kick, bob, sway
    "run": (0.72, 0.38, 0.22, 0.085, 0.30, 0.035, 0.0),
    "walk": (0.66, 0.62, 0.09, 0.10, 0.0, 0.018, 0.018)}


def gait_post(k, e, n, kind, arms=True):
    ph = (k / n) % 1.0
    stride, duty, lift, width, kick, bob, sway = GAITS[kind]
    for S, v in cycle_feet(ph, stride, duty, lift, width, kick).items():
        e["foot" + S] = v
    x, y, z = e["hips"]
    # lowest at each mid-stance (left at duty/2, right half a cycle later), weight over the stance foot
    e["hips"] = (x + sway * math.cos(2 * math.pi * (ph - duty / 2)), y, z - bob * math.cos(4 * math.pi * (ph - duty / 2)))
    swing = math.sin(2 * math.pi * (ph - duty / 2))
    e["yaw"] = e["yaw"] + (6 if kind == "run" else 4) * swing          # pelvis turns with the forward leg
    p, yw, r = e["chest"]
    e["chest"] = (p, yw - (12 if kind == "run" else 7) * swing, r)    # shoulders turn the other way
    if arms:
        e["handL"], e["handR"] = gait_arms(ph, kind)


def loop_post(kind, n):
    def post(k, e):
        ph = (k / n) % 1.0
        x, y, z = e["hips"]
        if kind in ("run", "walk"):
            gait_post(k, e, n, kind)
        else:
            br = math.sin(2 * math.pi * ph)
            amp = {"idle": (0.012, 0.004), "ready": (0.0, 0.015), "keeper": (0.0, 0.01), "umpire": (0.005, 0.003)}[kind]
            e["hips"] = (x + amp[0] * br, y, z + amp[1] * br)
    return post


FIELD_FLAGS = dict(mode="free")
READY = dict(FREE_STAND, hips=(0, 0.04, 0.72), pitch=28, spine=(14, 0, 0), chest=(6, 0, 0),
             footL=((0.26, 0.0, 0.0), 12, 8), footR=((-0.26, 0.0, 0.0), -12, 8),
             handL=(0.20, 0.33, -0.20), handR=(-0.20, 0.33, -0.20), poleL=(0.55, -0.3, 0.0), poleR=(-0.55, -0.3, 0.0),
             look=(0, -12, 0.4))
SIDE_ON = dict(hips=(0.0, -0.05, 0.90), yaw=-90, pitch=2, chest=(0, -15, 0), handR=(-0.55, -0.20, 0.55),
               handL=(0.55, 0.10, 0.55), footL=((0.0, -0.30, 0.0), -70, 0), footR=((0.0, 0.15, 0.0), -90, 0),
               poleR=(-0.5, -0.3, -0.3), poleL=(0.4, -0.3, -0.2))


def throw_keys(t0):
    return [
        (t0, dict(SIDE_ON)),
        (t0 + 3, dict(footL=((0.02, -0.45, 0.08), -60, 0))),
        (t0 + 5, dict(footL=((0.0, -0.58, 0.0), -55, 0), hips=(0.0, -0.20, 0.88), yaw=-60, chest=(4, 5, 0),
                      handR=(-0.10, 0.10, 0.95))),
        (t0 + 7, dict(hips=(0.0, -0.28, 0.87), yaw=-25, pitch=12, chest=(10, 25, 0), handR=(0.25, 0.40, 0.55),
                      handL=(0.35, -0.15, 0.20))),
        (t0 + 11, dict(yaw=0, pitch=22, handR=(0.25, 0.35, -0.10), handL=(0.20, -0.20, 0.0),
                       footR=((0.0, 0.15, 0.0), -70, 40))),
        (t0 + 22, dict(READY, hips=(0.0, -0.30, 0.82), footL=((0.18, -0.55, 0.0), 10, 0), footR=((-0.18, -0.30, 0.0), -10, 0))),
    ]


PICKUP = Clip("pickup_throw", "fielding", 44, Table(READY, [
    (8, dict(hips=(0, -0.15, 0.62), pitch=55, spine=(25, 0, 0), footL=((0.20, -0.10, 0.0), 10, 0),
             footR=((-0.18, 0.05, 0.0), -10, 10), handR=(-0.10, 0.45, -0.55), handL=(0.15, 0.35, -0.35), _hold=True)),
    (12, dict(hips=(0, -0.15, 0.62), pitch=55, handR=(-0.10, 0.45, -0.55))),
    (18, dict(hips=(0, -0.05, 0.85), yaw=-60, pitch=10, spine=(6, 0, 0), handR=(-0.35, -0.05, 0.40), handL=(0.4, 0.2, 0.4))),
] + throw_keys(22)), FIELD_FLAGS, events={"pickup": 12, "release": 29}, outfit="fielder")

def shifted(keys, dy):
    """Keys moved dy along Y (the clip's forward is -Y): hips and planted feet."""
    out = []
    for f, d in keys:
        d = dict(d)
        if "hips" in d:
            x, y, z = d["hips"]
            d["hips"] = (x, y + dy, z)
        for S in ("footL", "footR"):
            if S in d:
                (x, y, z), a, h = d[S]
                d[S] = ((x, y + dy, z), a, h)
        out.append((f, d))
    return out


# slide_throw: sprinting in, he drops onto his left hip and slides feet first,
# the right hand gathers the ball beside him, he gets up and throws. Pickup at
# 12 and release at 29, the same as pickup_throw; the hand gathers about 0.75 m
# ahead of the root (the game puts the root that much short of the ball).
SLIDE_RUN = dict(RUN_BASE)
SLIDE = Clip("slide_throw", "fielding", 52, Table(SLIDE_RUN, [
    (4, dict(hips=(0.0, -0.25, 0.72), pitch=2, roll=12, spine=(0, 0, 0), handR=(-0.25, 0.45, -0.40), handL=(0.35, 0.0, -0.40),
             footR=((-0.10, -0.75, 0.10), -6, 0), footL=((0.15, -0.20, 0.0), 20, 40), look=(0, -4, 0.2))),
    (8, dict(hips=(0.05, -0.55, 0.30), pitch=-30, roll=22, handR=(-0.30, 0.45, -0.22), handL=(0.40, -0.10, -0.26),
             footR=((-0.10, -1.25, 0.05), -6, 0), footL=((0.20, -0.70, 0.0), 40, 60))),
    (12, dict(hips=(0.05, -0.72, 0.28), pitch=-26, roll=20, handR=(-0.30, 0.50, -0.24), handL=(0.40, -0.10, -0.26),
              footR=((-0.10, -1.40, 0.05), -6, 0), footL=((0.20, -0.88, 0.0), 40, 60), look=(-0.3, -1.3, 0.0))),
    (17, dict(hips=(0.02, -0.85, 0.62), pitch=24, roll=4, spine=(14, 0, 0), handR=(-0.30, 0.20, 0.10), handL=(0.30, 0.30, -0.10),
              footR=((-0.18, -1.30, 0.0), -40, 0), footL=((0.18, -0.95, 0.0), 30, 50))),
] + shifted(throw_keys(22), -0.75)), FIELD_FLAGS, events={"pickup": 12, "release": 29}, outfit="fielder",
    notes="sliding stop: hand at the ball about 0.75 m ahead of the root at 'pickup'")

THROW = Clip("throw", "fielding", 30, Table(READY, throw_keys(7)), FIELD_FLAGS, events={"release": 14}, outfit="fielder")

CATCH = Clip("catch_high", "fielding", 40, Table(READY, [
    (8, dict(hips=(0, 0, 0.90), pitch=0, spine=(-4, 0, 0), handL=(0.10, 0.20, 0.75), handR=(-0.10, 0.20, 0.75), look=(0, -3, 4))),
    (14, dict(handL=(0.06, 0.25, 0.98), handR=(-0.06, 0.25, 0.98), look=(0, -0.4, 2.0), poleL=(0.4, -0.2, -0.2), poleR=(-0.4, -0.2, -0.2))),
    (22, dict(handL=(0.06, 0.25, 0.55), handR=(-0.06, 0.25, 0.55), look=(0, -0.5, 1.2))),
    (30, dict(handL=(0.06, 0.25, 0.30), handR=(-0.06, 0.25, 0.30), pitch=6, spine=(6, 0, 0), look=(0, -10, 1.2), _hold=True)),
    (40, dict(handL=(0.06, 0.25, 0.30), handR=(-0.06, 0.25, 0.30))),
]), FIELD_FLAGS, events={"catch": 14}, outfit="fielder")

DIVE = Clip("dive_left", "fielding", 50, Table(READY, [
    (5, dict(hips=(0.15, 0, 0.70), roll=-10, pitch=15)),
    (10, dict(hips=(0.55, -0.05, 0.78), roll=-45, pitch=10, handL=(0.75, 0.20, 0.35), handR=(0.65, 0.30, 0.25),
              footR=((-0.20, 0.0, 0.0), -10, 45), footL=((0.35, 0.0, 0.15), 20, 0))),
    (15, dict(hips=(1.05, -0.08, 0.55), roll=-80, pitch=5, handL=(1.0, 0.0, 0.10), handR=(1.0, 0.10, 0.10),
              footL=((0.35, -0.12, 0.30), 0, 20), footR=((0.25, 0.10, 0.48), 0, 30))),
    (19, dict(hips=(1.30, -0.10, 0.20), roll=-90, pitch=0, handL=(1.05, -0.02, 0.0), handR=(1.05, 0.05, 0.0),
              footL=((0.55, -0.20, 0.08), 0, 25), footR=((0.62, 0.10, 0.26), 0, 25))),
    (26, dict(hips=(1.45, -0.10, 0.17), footL=((0.70, -0.20, 0.08), 0, 25), footR=((0.77, 0.10, 0.26), 0, 25), _hold=True)),
    (50, dict(hips=(1.46, -0.10, 0.17), footL=((0.71, -0.20, 0.08), 0, 25), footR=((0.78, 0.10, 0.26), 0, 25))),
]), FIELD_FLAGS, events={"catch": 18}, outfit="fielder", notes="dive_right = play mirrored")

# catch_low: knees bent, hands cupped low in front (knee to waist height, the
# height between a dive and a chest catch), then gathered into the stomach
CATCH_LOW = Clip("catch_low", "fielding", 36, Table(READY, [
    (6, dict(hips=(0, -0.05, 0.66), pitch=34, spine=(18, 0, 0), handL=(0.08, 0.40, 0.10), handR=(-0.08, 0.40, 0.10),
             look=(0, -2.0, 0.6))),
    (12, dict(hips=(0, -0.06, 0.62), pitch=38, handL=(0.06, 0.40, 0.0), handR=(-0.06, 0.40, 0.0), look=(0, -1.0, 0.5))),
    (16, dict(hips=(0, -0.05, 0.60), pitch=36, handL=(0.06, 0.34, -0.08), handR=(-0.06, 0.34, -0.08))),
    (22, dict(hips=(0, 0, 0.74), pitch=22, spine=(12, 0, 0), handL=(0.07, 0.22, 0.05), handR=(-0.07, 0.22, 0.05),
              look=(0, -3, 0.8), _hold=True)),
    (30, dict(hips=(0, 0, 0.82), pitch=12, handL=(0.08, 0.20, 0.20), handR=(-0.08, 0.20, 0.20), look=(0, -8, 1.3))),
    (36, dict(hips=(0, 0, 0.85), pitch=10, spine=(6, 0, 0), handL=(0.08, 0.20, 0.22), handR=(-0.08, 0.20, 0.22))),
]), FIELD_FLAGS, events={"catch": 12}, outfit="fielder", notes="hands about 0.75 m high at 6, 0.62 m at the catch, giving to 0.5 m")

# take_break: standing over the stumps (they are just in front of him), he
# takes the throw at chest height and sweeps both gloves down through the
# bails. Used by the keeper and by the bowler at his end.
TAKE_STAND = dict(FREE_STAND, hips=(0, 0, 0.80), pitch=18, spine=(10, 0, 0), chest=(4, 0, 0),
                  footL=((0.22, 0.0, 0.0), 12, 0), footR=((-0.22, 0.0, 0.0), -12, 0),
                  handL=(0.08, 0.36, 0.10), handR=(-0.08, 0.36, 0.10), poleL=(0.6, -0.2, -0.2), poleR=(-0.6, -0.2, -0.2),
                  look=(0, -8, 1.0))
TAKE_BREAK = Clip("take_break", "fielding", 40, Table(TAKE_STAND, [
    (8, dict(handL=(0.07, 0.42, 0.40), handR=(-0.07, 0.42, 0.40), look=(0, -4, 1.3))),
    (12, dict(handL=(0.06, 0.36, 0.32), handR=(-0.06, 0.36, 0.32), look=(0, -2, 1.2))),
    (16, dict(hips=(0, 0.02, 0.80), pitch=14, handL=(0.06, 0.24, 0.30), handR=(-0.06, 0.24, 0.30), look=(0, -0.8, 0.7))),
    (20, dict(hips=(0, -0.08, 0.70), pitch=36, spine=(20, 0, 0), handL=(0.04, 0.62, -0.02), handR=(-0.06, 0.62, -0.04),
              look=(0, -0.8, 0.6))),
    (24, dict(hips=(0, -0.08, 0.68), pitch=40, handL=(0.10, 0.58, -0.22), handR=(-0.16, 0.56, -0.24))),
    (30, dict(hips=(0, -0.04, 0.76), pitch=24, handL=(0.12, 0.40, 0.0), handR=(-0.14, 0.40, 0.0), look=(0, -1.0, 0.6), _hold=True)),
    (40, dict(hips=(0, 0, 0.84), pitch=14, handL=(0.10, 0.30, 0.08), handR=(-0.10, 0.30, 0.08), look=(0, -6, 0.9))),
]), FIELD_FLAGS, events={"catch": 12, "break": 20}, outfit="keeper",
    notes="stumps about 0.7 m in front; gloves through the bails at 'break'")

KEEP = dict(FREE_STAND, hips=(0, 0, 0.48), pitch=25, spine=(15, 0, 0), chest=(5, 0, 0),
            footL=((0.24, 0.0, 0.0), 25, 18), footR=((-0.24, 0.0, 0.0), -25, 18),
            handL=(0.06, 0.42, -0.12), handR=(-0.06, 0.42, -0.12), poleL=(0.6, 0.0, -0.3), poleR=(-0.6, 0.0, -0.3))
# keeper_dive: from the crouch, a full-length dive to his left, gloves out at
# about knee height 1.7 m to the side; lands on his side and sits up with the
# ball held up. Mirrored for the right. 'catch' at 12, like keeper_take.
KEEPER_DIVE = Clip("keeper_dive", "fielding", 44, Table(KEEP, [
    (4, dict(hips=(0.20, 0.0, 0.55), roll=-20, pitch=20, handL=(0.45, 0.40, 0.05), handR=(0.30, 0.42, 0.0),
             footL=((0.30, 0.0, 0.0), 25, 0), footR=((-0.08, 0.0, 0.06), -25, 35))),
    (8, dict(hips=(0.68, -0.02, 0.58), roll=-58, pitch=10, spine=(8, 0, 0), handL=(0.85, 0.25, 0.10), handR=(0.80, 0.32, 0.05),
             footL=((0.45, 0.0, 0.15), 20, 20), footR=((0.15, 0.02, 0.30), 0, 30), look=(2.5, -3, 0.5))),
    (12, dict(hips=(1.00, -0.03, 0.45), roll=-80, pitch=5, handL=(0.76, 0.22, 0.05), handR=(0.72, 0.30, 0.0),
              footL=((0.55, 0.0, 0.25), 0, 20), footR=((0.40, 0.02, 0.40), 0, 25))),
    (16, dict(hips=(1.15, -0.04, 0.20), roll=-90, pitch=0, handL=(0.70, 0.20, -0.05), handR=(0.68, 0.28, -0.08),
              footL=((0.55, -0.10, 0.08), 0, 25), footR=((0.62, 0.10, 0.26), 0, 25), _hold=True)),
    (22, dict(hips=(1.16, -0.04, 0.20), roll=-90, handL=(0.70, 0.20, -0.05), handR=(0.68, 0.28, -0.08))),
    (30, dict(hips=(1.12, -0.02, 0.28), roll=-55, pitch=10, spine=(6, 0, 0), handL=(0.30, 0.22, 0.38), handR=(0.24, 0.28, 0.44),
              look=(0.0, -6, 1.2), _hold=True)),
    (44, dict(hips=(1.12, -0.02, 0.28), roll=-55, pitch=10, handL=(0.30, 0.22, 0.40), handR=(0.24, 0.28, 0.46))),
]), FIELD_FLAGS, events={"catch": 12}, outfit="keeper", notes="dive to his left; mirror for the right")

KEEPER_TAKE = Clip("keeper_take", "fielding", 36, Table(KEEP, [
    (8, dict(hips=(0, 0, 0.70), pitch=15, handL=(0.06, 0.40, 0.15), handR=(-0.06, 0.40, 0.15))),
    (12, dict(handL=(0.06, 0.38, 0.40), handR=(-0.06, 0.38, 0.40))),
    (18, dict(hips=(0, 0.05, 0.80), handL=(0.06, 0.18, 0.30), handR=(-0.06, 0.18, 0.30), footL=((0.22, 0.0, 0.0), 15, 0),
              footR=((-0.22, 0.0, 0.0), -15, 0))),
    (28, dict(hips=(0, 0, 0.90), pitch=5, spine=(4, 0, 0), handL=(0.10, 0.20, 0.15), handR=(-0.10, 0.20, 0.15), _hold=True)),
    (36, dict(hips=(0, 0, 0.90))),
]), FIELD_FLAGS, events={"catch": 12}, outfit="keeper")

UMP = dict(FREE_STAND, hips=(0, 0, 0.90), pitch=10, spine=(6, 0, 0), footL=((0.16, 0.0, 0.0), 8, 0),
           footR=((-0.16, 0.0, 0.0), -8, 0), handL=(0.05, 0.22, 0.0), handR=(-0.05, 0.22, 0.0),
           poleL=(0.45, -0.3, 0.0), poleR=(-0.45, -0.3, 0.0), fingL=(0.0, 0.0), fingR=(0.0, 0.0))
UP = dict(pitch=2, spine=(2, 0, 0))
POINT = (-22.0, 95.0)          # fist, index finger straight


def signal(name, frames, keys, hold):
    a, b = hold
    seq = [(8, dict(UP)), (a, dict(keys, **UP, _hold=True)), (b, dict(keys, **UP)), (frames, dict(UMP))]
    return Clip(name, "umpire", frames, Table(UMP, seq), FIELD_FLAGS, outfit="umpire")


FOUR = [(8, dict(UP, handR=(-0.60, 0.30, 0.50))), (16, dict(handR=(0.25, 0.45, 0.50))), (24, dict(handR=(-0.60, 0.30, 0.50))),
        (32, dict(handR=(0.25, 0.45, 0.50))), (40, dict(handR=(-0.60, 0.30, 0.50))), (52, dict(UMP)), (60, dict(UMP))]
OTHERS = [
    Clip("field_idle", "fielding", 60, Table(FREE_STAND, [(60, dict(FREE_STAND))]), FIELD_FLAGS,
         post=loop_post("idle", 60), loop=True, outfit="fielder"),
    Clip("field_ready", "fielding", 30, Table(READY, [(30, dict(READY))]), FIELD_FLAGS, post=loop_post("ready", 30),
         loop=True, outfit="fielder"),
    Clip("walk", "fielding", 32, Table(dict(FREE_STAND, pitch=3), [(32, dict(FREE_STAND, pitch=3))]), dict(mode="free", feet="body"),
         post=loop_post("walk", 32), loop=True, outfit="fielder", notes="in place; move the root at about 1.2 m/s"),
    Clip("run", "fielding", 20, Table(RUN_BASE, [(20, dict(RUN_BASE))]), dict(mode="free", feet="body"),
         post=loop_post("run", 20), loop=True, outfit="fielder", notes="in place; move the root at about 3.2 m/s"),
    PICKUP, SLIDE, THROW, CATCH, CATCH_LOW, DIVE, TAKE_BREAK,
    Clip("keeper_crouch", "fielding", 60, Table(KEEP, [(60, dict(KEEP))]), FIELD_FLAGS, post=loop_post("keeper", 60),
         loop=True, outfit="keeper"),
    KEEPER_TAKE, KEEPER_DIVE,
    Clip("umpire_idle", "umpire", 60, Table(UMP, [(60, dict(UMP))]), FIELD_FLAGS, post=loop_post("umpire", 60),
         loop=True, outfit="umpire"),
    # out: the right arm straight up, a fist with the index finger pointing to the sky
    signal("umpire_out", 60, dict(handR=(-0.12, 0.12, 1.03), poleR=(-0.5, 0.0, 0.3), fingR=POINT), (12, 44)),
    Clip("umpire_four", "umpire", 60, Table(UMP, FOUR), FIELD_FLAGS, outfit="umpire"),
    signal("umpire_six", 54, dict(handL=(0.16, 0.10, 1.03), handR=(-0.16, 0.10, 1.03)), (12, 40)),
    signal("umpire_wide", 54, dict(handL=(0.73, 0.05, 0.50), handR=(-0.73, 0.05, 0.50), poleL=(0.5, -0.3, 0.0),
                                   poleR=(-0.5, -0.3, 0.0)), (12, 40)),
    signal("umpire_noball", 50, dict(handR=(-0.73, 0.05, 0.50), poleR=(-0.5, -0.3, 0.0)), (12, 36)),
    # bye: an open palm raised high
    signal("umpire_bye", 54, dict(handR=(-0.10, 0.12, 1.03), poleR=(-0.5, 0.0, 0.3), fingR=(0.0, 0.0)), (12, 40)),
    # leg bye: the right knee lifted and touched with the right hand
    signal("umpire_legbye", 54, dict(hips=(0.05, 0, 0.90), footR=((-0.12, -0.22, 0.46), -8, 0), poleR=(-0.40, -0.9, 0.0),
                                     handR=(-0.13, 0.30, -0.02), pitch=10, spine=(10, 0, 0)), (12, 40)),
    # not out: hands stay low, a slow shake of the head
    Clip("umpire_not_out", "umpire", 60, Table(UMP, [
        (6, dict(UP)),
        # look targets are absolute in clip space; the umpire faces -Y (eye height about 1.45 m)
        (14, dict(UP, look=(-3.2, -10, 1.4))), (22, dict(UP, look=(3.2, -10, 1.4))),
        (30, dict(UP, look=(-2.6, -10, 1.4))), (38, dict(UP, look=(2.2, -10, 1.4))),
        (48, dict(UP, look=(0.0, -10, 1.4))), (60, dict(UMP)),
    ]), FIELD_FLAGS, outfit="umpire", notes="head shake 14-38"),
    # referral to the third umpire: both index fingers draw a TV screen in the air
    Clip("umpire_tv", "umpire", 66, Table(UMP, [
        (8, dict(UP, handL=(0.05, 0.36, 0.46), handR=(-0.05, 0.36, 0.46), poleL=(0.6, -0.2, 0.1), poleR=(-0.6, -0.2, 0.1), fingL=POINT, fingR=POINT)),
        (20, dict(UP, handL=(0.32, 0.34, 0.46), handR=(-0.32, 0.34, 0.46), fingL=POINT, fingR=POINT, _hold=True)),
        (32, dict(UP, handL=(0.32, 0.34, 0.16), handR=(-0.32, 0.34, 0.16), fingL=POINT, fingR=POINT, _hold=True)),
        (44, dict(UP, handL=(0.05, 0.36, 0.16), handR=(-0.05, 0.36, 0.16), fingL=POINT, fingR=POINT, _hold=True)),
        (54, dict(UP, handL=(0.05, 0.30, 0.10), handR=(-0.05, 0.30, 0.10))),
        (66, dict(UMP)),
    ]), FIELD_FLAGS, outfit="umpire", notes="draws the TV box 8-44"),
]

BOWLER_RUN.post = loop_post("run", 20)      # loop_post is defined after the bowling section


# ================================================================ photo poses
# Stills for the broadcast slideshows (game/player-photos.js). All in place at the
# origin and ending facing -Y (three.js +Z), so a camera in front sees the face.
PHOTO = dict(FREE_STAND, hips=(0.02, 0, 0.912), roll=1.5, chest=(2, 4, 0), look=(0.1, -10, 1.62),
             footL=((0.12, 0.02, 0.0), 10, 0), footR=((-0.10, -0.03, 0.0), -14, 0),
             handL=(0.21, 0.07, -0.02), handR=(-0.21, 0.06, -0.01), poleL=(0.45, -0.6, 0.0), poleR=(-0.45, -0.6, 0.0))


def breathe(n, amp=0.004, sway=0.006):
    def post(k, e):
        br = math.sin(2 * math.pi * k / n)
        x, y, z = e["hips"]
        e["hips"] = (x + sway * br, y, z + amp * br)
        p, yw, r = e["chest"]
        e["chest"] = (p + 0.8 * br, yw, r)
    return post


# raise_bat: the top (left) hand lifts the bat high, face to the crowd, helmet up
BAT_DOWN_L = ((0.24, 0.10, -0.015), (0.12, 0.10, -1.0), (0, 1, 0))
BAT_SIDE_L = ((0.36, 0.14, 0.45), (0.95, 0.15, 0.30), (0, 1, 0))
BAT_UP_L = ((0.27, 0.13, 1.02), (0.22, 0.10, 0.97), (0.0, 1.0, -0.1))
RAISE = dict(PHOTO, bat=BAT_DOWN_L)
RAISE_UP = dict(bat=BAT_UP_L, pitch=-2, spine=(-2, 0, 0), chest=(-4, 6, 0), handR=(-0.30, 0.10, 0.06),
                poleL=(0.65, -0.2, -0.3), look=(0.4, -10, 3.2))
RAISE_BAT = Clip("raise_bat", "batting", 70, Table(RAISE, [
    (8, dict(bat=BAT_SIDE_L, look=(0.2, -10, 2.2))),
    (16, dict(RAISE_UP, _hold=True)),
    (34, dict(RAISE_UP, yaw=-14, chest=(-4, -6, 0), look=(-3.0, -9, 3.0))),
    (52, dict(RAISE_UP, yaw=12, chest=(-4, 14, 0), look=(3.5, -9, 3.0))),
    (64, dict(RAISE_UP, _hold=True)),
    (70, dict(RAISE_UP)),
]), dict(mode="bat1", bat_space="body", bat_hand="L"), outfit="batter",
    notes="photo pose: bat high in the top hand at 16-64 (acknowledging a fifty or hundred)")


# walk_off: dismissed, head down, bat pinned under the right arm (handle forward), both hands
# in front working at the glove straps
WALK_OFF_BAT = ((-0.225, 0.34, 0.25), (0.02, -1.0, -0.20), (-1, 0, 0))
WALK_OFF_BASE = dict(FREE_STAND, pitch=6, spine=(8, 0, 0), chest=(12, 0, 0), bat=WALK_OFF_BAT,
                     handL=(0.03, 0.26, 0.16), handR=(-0.07, 0.25, 0.13), poleL=(0.5, -0.3, -0.3), poleR=(-0.6, -0.15, -0.4),
                     look=(0.0, -1.6, 0.0))


def walk_off_post(k, e):
    gait_post(k, e, 36, "walk", arms=False)
    x, y, z = e["hips"]
    e["hips"] = (x, y, z - 0.01)
    tug = 0.015 * math.sin(2 * math.pi * k / 18.0)     # tugging at the glove
    hx, hy, hz = e["handL"]
    e["handL"] = (hx + tug, hy, hz + 0.5 * tug)


WALK_OFF = Clip("walk_off", "batting", 36, Table(WALK_OFF_BASE, [(36, dict(WALK_OFF_BASE))]),
                dict(mode="bat1", bat_space="body", bat_hand="none", feet="body"), post=walk_off_post, loop=True, outfit="batter",
                notes="in place, facing -Y; move the root at about 1.0 m/s")


# bowler_celebrate: arms thrown up in a V, then a fist pump
CEL_V = dict(handL=(0.42, 0.06, 1.00), handR=(-0.42, 0.06, 1.00), pitch=-4, spine=(-4, 0, 0), chest=(-6, 0, 0),
             poleL=(0.7, -0.3, 0.2), poleR=(-0.7, -0.3, 0.2), look=(0, -10, 4.0),
             footL=((0.16, 0.04, 0.0), 12, 0), footR=((-0.16, -0.04, 0.0), -12, 0))
CEL_PUMP = dict(handR=(-0.38, 0.14, 0.40), handL=(0.26, 0.12, 0.02), hips=(0.02, 0, 0.86), pitch=10, spine=(8, 0, 0),
                chest=(10, -10, 0), poleR=(-0.9, -0.1, -0.5), poleL=(0.5, -0.5, -0.1), look=(0, -6, 1.2),
                footL=((0.20, 0.06, 0.0), 14, 0), footR=((-0.20, -0.06, 0.0), -14, 0))
CELEBRATE = Clip("bowler_celebrate", "bowling", 64, Table(PHOTO, [
    (5, dict(hips=(0.02, 0, 0.86), pitch=8, handL=(0.22, 0.20, 0.25), handR=(-0.22, 0.20, 0.25))),
    (12, dict(CEL_V, hips=(0.0, 0, 0.93), _hold=True)),
    (28, dict(CEL_V, hips=(0.0, 0, 0.93))),
    (36, dict(CEL_PUMP, handR=(-0.36, 0.16, 0.66))),
    (40, dict(CEL_PUMP, _hold=True)),
    (46, dict(CEL_PUMP, handR=(-0.36, 0.16, 0.60))),
    (50, dict(CEL_PUMP, _hold=True)),
    (64, dict(CEL_PUMP)),
]), FIELD_FLAGS, outfit="bowler", notes="photo pose: arms up 12-28, fist pump 40-64; in place facing -Y")


# appeal: from the follow-through (facing the batter, +Y) the bowler spins round to the umpire
# (-Y), both arms up, leaning back, mouth to the sky
APPEAL_UP = dict(hips=(0.0, 0.0, 0.89), yaw=12, pitch=-5, spine=(-6, 0, 0), chest=(-6, 8, 0),
                 handL=(0.52, 0.18, 0.78), handR=(-0.30, 0.16, 1.03), poleL=(0.8, -0.3, -0.2), poleR=(-0.7, -0.3, 0.2),
                 footL=((0.24, -0.10, 0.0), 22, 0), footR=((-0.10, 0.18, 0.0), -10, 35), look=(0.6, -6, 2.6))
APPEAL = Clip("appeal", "bowling", 50, Table(dict(PHOTO, yaw=180, pitch=10, look=(0, 10, 1.2)), [
    (4, dict(yaw=170, hips=(0, 0, 0.86), pitch=12, handL=(0.20, 0.25, 0.15), handR=(-0.20, 0.25, 0.15))),
    (8, dict(yaw=110, hips=(0, 0, 0.94), footL=((0.14, 0.0, 0.10), 10, 0), footR=((-0.14, 0.0, 0.10), -10, 0))),
    (13, dict(APPEAL_UP, handL=(0.42, 0.22, 0.60), handR=(-0.26, 0.24, 0.80))),
    (17, dict(APPEAL_UP, _hold=True)),
    (40, dict(APPEAL_UP, chest=(-10, 4, 0), _hold=True)),
    (50, dict(APPEAL_UP, chest=(-10, 4, 0))),
]), dict(mode="free", feet="body"), outfit="bowler",
    notes="photo pose: turns from facing the batter (+Y) to the umpire (-Y); full appeal 17-50")


# portrait_idle: relaxed, weight on one leg, looking into the camera
PORTRAIT = Clip("portrait_idle", "fielding", 90, Table(PHOTO, [(90, dict(PHOTO))]), FIELD_FLAGS,
                post=breathe(90), loop=True, outfit="fielder", notes="photo pose: head-and-shoulders portraits, any outfit")

# ================================================================ dugout
# The batting side in the dugout: sitting on the bench (seat top 0.45 m, the
# player sits at the origin facing -Y), clapping sitting and standing, and the
# next batter walking out. All in place.
SIT = dict(FREE_STAND, hips=(0, 0.02, 0.53), pitch=-3, spine=(4, 0, 0), chest=(6, 0, 0),
           footL=((0.15, -0.46, 0.0), 8, 0), footR=((-0.15, -0.46, 0.0), -8, 0),
           handL=(0.15, 0.30, 0.04), handR=(-0.15, 0.30, 0.04), poleL=(0.5, -0.4, -0.3), poleR=(-0.5, -0.4, -0.3),
           look=(0.0, -10, 1.0))


def clap_keys(base, n, z, period=10, open_w=0.19, y=0.30):
    """Hands meet in front of the chest and part again, `period` frames a clap."""
    keys = []
    for k in range(0, n + 1, period // 2):
        shut = (k // (period // 2)) % 2 == 1
        w = 0.075 if shut else open_w
        keys.append((k, dict(base, handL=(w, y, z + (0.02 if shut else 0)), handR=(-w, y + (0.0 if shut else 0.03), z),
                             poleL=(0.7, -0.2, -0.4), poleR=(-0.7, -0.2, -0.4))))
    return keys


SIT_CLAP = dict(SIT, pitch=4, spine=(6, 0, 0), look=(0.0, -10, 1.6))
STAND_CLAP = dict(PHOTO, look=(0.0, -10, 1.9))
# walk_in: the next batter out to the middle, helmet on, bat down in the top hand, head up
WALK_IN_BASE = dict(FREE_STAND, pitch=3, spine=(3, 0, 0), chest=(3, 0, 0), bat=BAT_DOWN_L,
                    handR=(-0.21, 0.05, -0.02), poleL=(0.45, -0.4, 0.0), poleR=(-0.45, -0.4, 0.0), look=(0.0, -10, 1.6))


def walk_in_post(k, e):
    gait_post(k, e, 32, "walk", arms=False)
    sw = math.sin(2 * math.pi * k / 32.0)
    hx, hy, hz = e["handR"]
    e["handR"] = (hx, hy + 0.10 * sw, hz + 0.02 * abs(sw))      # the free arm swings


DUGOUT = [
    Clip("sit_idle", "fielding", 90, Table(SIT, [(90, dict(SIT))]), FIELD_FLAGS, post=breathe(90, 0.003, 0.0), loop=True,
         outfit="fielder", notes="on a 0.45 m bench, in place facing -Y"),
    Clip("sit_clap", "fielding", 40, Table(SIT_CLAP, clap_keys(SIT_CLAP, 40, 0.30)), FIELD_FLAGS, loop=True,
         outfit="fielder", notes="sitting, clapping about 3 a second"),
    Clip("stand_clap", "fielding", 40, Table(STAND_CLAP, clap_keys(STAND_CLAP, 40, 0.36, y=0.28)), FIELD_FLAGS, loop=True,
         outfit="fielder", notes="standing ovation from the dugout"),
]
WALK_IN = Clip("walk_in", "batting", 32, Table(WALK_IN_BASE, [(32, dict(WALK_IN_BASE))]),
               dict(mode="bat1", bat_space="body", bat_hand="L", feet="body"), post=walk_in_post, loop=True, outfit="batter",
               notes="in place, facing -Y; move the root at about 1.2 m/s")

# ================================================================ reactions
# duck: a bouncer he lets go. Knees go, head drops and turns away to the off
# side, the bat is pulled down out of the line; he comes back up to his stance.
DUCK = Clip("duck", "batting", 40, Table(STANCE_KEY, [
    (3, dict(look=(-0.4, -6, 1.2))),
    (7, dict(hips=(0.12, 0.02, 0.60), pitch=34, spine=(26, 0, 0), chest=(20, -6, 0),
             bat=B((-0.14, 0.02, 0.56), 15), look=(-1.4, 0.4, 0.0),
             poleL=(-0.20, -0.80, 0.40), poleR=(-0.10, 0.60, 0.30))),
    (11, dict(hips=(0.12, 0.03, 0.56), pitch=38, spine=(28, 0, 0), chest=(22, -8, 0),
              bat=B((-0.14, 0.03, 0.52), 18), look=(-1.5, 0.6, -0.1), _hold=True)),
    (20, dict(hips=(0.12, 0.03, 0.56), pitch=38, spine=(28, 0, 0), chest=(22, -8, 0),
              bat=B((-0.14, 0.03, 0.52), 18), look=(-1.0, 2.5, 0.4))),
    (30, dict(hips=(0.10, -0.01, 0.80), pitch=12, spine=(12, 0, 0), chest=(10, 0, 0), bat=BAT_ST, look=(-0.6, 4.0, 0.8))),
    (40, dict(STANCE_KEY)),
]), BAT_FLAGS, notes="from the stance, under a bouncer; low 7-20, back in his stance at 40")

# bowled_look: beaten and bowled, he straightens, turns to look back at the
# broken stumps over his shoulder, and his head drops. Bat in the right hand.
BAT_IN_R = ((-0.24, 0.10, -0.015), (-0.12, 0.10, -1.0), (0, 1, 0))
LOOK_BASE = dict(FREE_STAND, hips=(0.10, -0.02, 0.88), yaw=-90, pitch=6, spine=(6, 0, 0), chest=(6, 0, 0),
                 footL=((0.0, -0.21, 0.0), -78, 0), footR=((0.0, 0.17, 0.0), -90, 0), bat=BAT_IN_R,
                 handL=(0.20, 0.10, 0.0), poleL=(0.45, -0.4, 0.0), poleR=(-0.45, -0.4, 0.0), look=BOWLER_EYE)
BOWLED_LOOK = Clip("bowled_look", "batting", 56, Table(LOOK_BASE, [
    (8, dict(hips=(0.10, 0.0, 0.92), yaw=-120, pitch=3, look=(-0.2, 1.2, 0.35), footL=((0.0, -0.21, 0.0), -78, 30))),
    (14, dict(yaw=-140, chest=(4, -18, 0), look=(-0.05, 1.25, 0.30), _hold=True)),
    (28, dict(yaw=-140, chest=(4, -18, 0), look=(-0.05, 1.25, 0.25))),
    (40, dict(yaw=-115, pitch=10, spine=(10, 0, 0), chest=(14, -6, 0), look=(-0.9, 0.2, -0.2),
              footL=((0.0, -0.21, 0.0), -78, 0), handL=(0.16, 0.18, 0.12), _hold=True)),
    (56, dict(yaw=-115, pitch=10, spine=(10, 0, 0), chest=(14, -6, 0), look=(-0.9, 0.2, -0.2), handL=(0.16, 0.18, 0.12))),
]), dict(mode="bat1", bat_space="body"), notes="after being bowled: looks back at the stumps 14-28, head down from 40")

BATTING += [RAISE_BAT, WALK_OFF, WALK_IN, DUCK, BOWLED_LOOK]
# hands_on_head: beaten the edge (or a catch went down). Facing the batter
# like the end of his follow-through, both hands go to his head, he looks to
# the sky, then lets them drop.
ON_HEAD = dict(handL=(0.09, 0.10, 0.74), handR=(-0.09, 0.10, 0.74), poleL=(0.75, -0.1, 0.35), poleR=(-0.75, -0.1, 0.35),
               pitch=-4, spine=(-6, 0, 0), chest=(-8, 0, 0), look=(0.0, 10, 3.0))
HANDS_ON_HEAD = Clip("hands_on_head", "bowling", 64, Table(dict(PHOTO, yaw=180, pitch=10, look=(0, 10, 1.2)), [
    (4, dict(hips=(0.02, 0, 0.88), pitch=12, handL=(0.22, 0.22, 0.20), handR=(-0.22, 0.22, 0.20))),
    (11, dict(ON_HEAD, hips=(0.02, 0, 0.90), _hold=True)),
    (26, dict(ON_HEAD, hips=(0.02, 0, 0.90), yaw=172, look=(-1.0, 10, 2.6))),
    (36, dict(ON_HEAD, hips=(0.02, 0, 0.90), yaw=176, look=(0.5, 10, 2.2), _hold=True)),
    (48, dict(hips=(0.02, 0, 0.90), pitch=8, spine=(6, 0, 0), chest=(8, 0, 0), handL=(0.22, 0.12, 0.10),
              handR=(-0.22, 0.12, 0.10), look=(0.2, 6, 0.0))),
    (64, dict(hips=(0.02, 0, 0.91), pitch=6, handL=(0.21, 0.07, -0.02), handR=(-0.21, 0.06, -0.01), look=(0.0, 10, 0.8))),
]), dict(mode="free", feet="body"), outfit="bowler",
    notes="facing the batter (+Y, like the appeal); hands on head 11-36")

BOWLING += [CELEBRATE, APPEAL, HANDS_ON_HEAD]
# field_celebrate: a wicket. A jump with both arms up, a fist pump, then
# clapping. In place, facing -Y (turn him to the bowler).
FC_UP = dict(handL=(0.40, 0.05, 0.95), handR=(-0.40, 0.05, 0.95), pitch=-4, spine=(-4, 0, 0), chest=(-6, 0, 0),
             poleL=(0.7, -0.3, 0.2), poleR=(-0.7, -0.3, 0.2), look=(0, -10, 3.5))
FIELD_CELEBRATE = Clip("field_celebrate", "fielding", 64, Table(PHOTO, [
    (4, dict(hips=(0.02, 0, 0.84), pitch=10, handL=(0.24, 0.20, 0.18), handR=(-0.24, 0.20, 0.18),
             footL=((0.12, 0.02, 0.0), 10, 0), footR=((-0.10, -0.03, 0.0), -14, 0))),
    (9, dict(FC_UP, hips=(0.0, 0, 1.06), footL=((0.12, 0.02, 0.14), 10, 20), footR=((-0.10, -0.03, 0.14), -14, 20))),
    (14, dict(FC_UP, hips=(0.0, 0, 0.88), footL=((0.13, 0.02, 0.0), 10, 0), footR=((-0.12, -0.03, 0.0), -14, 0))),
    (20, dict(FC_UP, hips=(0.0, 0, 0.92))),
    (27, dict(CEL_PUMP, hips=(0.02, 0, 0.86), handR=(-0.36, 0.16, 0.62))),
    (32, dict(CEL_PUMP, hips=(0.02, 0, 0.86))),
] + [(36 + k, d) for k, d in clap_keys(dict(STAND_CLAP, look=(0, -10, 1.6)), 28, 0.36, y=0.28)]),
    FIELD_FLAGS, outfit="fielder", notes="wicket: jump 4-14, fist pump 27-32, claps from 36")

OTHERS += [PORTRAIT, FIELD_CELEBRATE] + DUGOUT

# ================================================================ more moments
# Wicket celebrations for the bowler (all in place, facing -Y, like bowler_celebrate),
# sad moments for the dismissed batter, and other ways of walking out to bat.

# celebrate_aeroplane: away on a run with both arms out like wings, banking one way
# then the other. Move the root forward at about 3 m/s while it plays.
def aeroplane_post(k, e):
    gait_post(k, e, 20, "run", arms=False)
    bank = math.sin(2 * math.pi * k / 40.0)
    e["handL"] = (0.78, -0.02, 0.42 + 0.20 * bank)
    e["handR"] = (-0.78, -0.02, 0.42 - 0.20 * bank)
    p, yw, r = e["chest"]
    e["chest"] = (p, yw + 6 * bank, r)
    x, y, z = e["look"]
    e["look"] = (x - 2.0 * bank, y, z)


AERO = dict(RUN_BASE, pitch=6, spine=(0, 0, 0), chest=(-4, 0, 0), poleL=(0.4, 0.3, 0.6), poleR=(-0.4, 0.3, 0.6),
            look=(0, -10, 2.4))
AEROPLANE = Clip("celebrate_aeroplane", "bowling", 40, Table(AERO, [(40, dict(AERO))]), dict(mode="free", feet="body"),
                 post=aeroplane_post, loop=True, outfit="bowler",
                 notes="loop, in place facing -Y; move the root forward at about 3 m/s")

# celebrate_point_sky: both hands straight up pointing at the sky, eyes up, then a
# hand slapped on the badge over the heart
SKY = dict(handL=(0.12, 0.12, 1.06), handR=(-0.12, 0.12, 1.06), pitch=-6, spine=(-8, 0, 0), chest=(-10, 0, 0),
           poleL=(0.7, -0.2, 0.3), poleR=(-0.7, -0.2, 0.3), look=(0, -4, 9.0))
BADGE = dict(handR=(0.06, 0.20, 0.47), handL=(0.24, 0.10, 0.02), pitch=2, spine=(0, 0, 0), chest=(-4, -6, 0),
             poleR=(-0.8, -0.3, -0.4), poleL=(0.45, -0.5, 0.0), look=(0.6, -10, 2.0))
POINT_SKY = Clip("celebrate_point_sky", "bowling", 72, Table(PHOTO, [
    (6, dict(hips=(0.02, 0, 0.88), pitch=6, handL=(0.20, 0.18, 0.30), handR=(-0.20, 0.18, 0.30))),
    (14, dict(SKY, hips=(0.0, 0, 0.93), _hold=True)),
    (34, dict(SKY, hips=(0.0, 0, 0.93), look=(0.4, -4, 9.5))),
    (42, dict(BADGE, hips=(0.01, 0, 0.91))),
    (46, dict(BADGE, handR=(0.05, 0.22, 0.47), _hold=True)),
    (62, dict(BADGE, handR=(0.05, 0.22, 0.47))),
    (72, dict(PHOTO, look=(0.3, -10, 1.8))),
]), FIELD_FLAGS, outfit="bowler", notes="photo pose: pointing at the sky 14-34, hand on the badge 46-62")

# celebrate_roar: knees bent, fists clenched down by the hips, chest out and a roar,
# then two fists shaken
ROAR = dict(hips=(0.02, 0.02, 0.78), pitch=16, spine=(4, 0, 0), chest=(-12, 0, 0),
            handL=(0.40, 0.16, 0.10), handR=(-0.40, 0.16, 0.10), poleL=(0.9, -0.2, -0.4), poleR=(-0.9, -0.2, -0.4),
            footL=((0.24, 0.04, 0.0), 16, 0), footR=((-0.24, -0.04, 0.0), -16, 0), look=(0, -10, 2.2))
ROAR_SHAKE = dict(ROAR, handL=(0.34, 0.22, 0.30), handR=(-0.34, 0.22, 0.30))
ROAR_C = Clip("celebrate_roar", "bowling", 66, Table(PHOTO, [
    (6, dict(ROAR, hips=(0.02, 0.02, 0.84), handL=(0.30, 0.16, 0.14), handR=(-0.30, 0.16, 0.14))),
    (12, dict(ROAR, _hold=True)),
    (30, dict(ROAR, chest=(-14, 0, 0))),
    (35, dict(ROAR_SHAKE)),
    (39, dict(ROAR)),
    (43, dict(ROAR_SHAKE)),
    (47, dict(ROAR)),
    (56, dict(PHOTO, hips=(0.02, 0, 0.90), handL=(0.24, 0.10, 0.04), handR=(-0.24, 0.10, 0.04))),
    (66, dict(PHOTO)),
]), FIELD_FLAGS, outfit="bowler", notes="photo pose: the roar 12-30, fists shaken 35-47")

BOWLING += [AEROPLANE, POINT_SKY, ROAR_C]

# crouch_dejected: out. He sinks onto his haunches leaning on the bat like a stick,
# head bowed, stays there, then pushes himself up. Bat in the right hand.
CROUCH = dict(FREE_STAND, hips=(0.0, 0.10, 0.52), pitch=34, spine=(22, 0, 0), chest=(16, 0, 0),
              footL=((0.20, 0.02, 0.0), 14, 18), footR=((-0.20, -0.04, 0.0), -14, 18),
              bat=((-0.04, 0.44, 0.30), (0.02, 0.28, -0.96), (1, 0, 0)), handL=(0.24, 0.32, -0.06),
              poleL=(0.6, -0.6, 0.0), poleR=(-0.5, -0.6, 0.2), look=(0.0, -0.9, -0.1))
CROUCH_DEJECTED = Clip("crouch_dejected", "batting", 80, Table(dict(FREE_STAND, bat=BAT_IN_R, look=(0, -10, 1.4)), [
    (8, dict(hips=(0.0, 0.03, 0.84), pitch=10, spine=(8, 0, 0), look=(0, -3, 0.4))),
    (20, dict(CROUCH, _hold=True)),
    (52, dict(CROUCH, look=(0.15, -0.9, -0.05))),
    (64, dict(FREE_STAND, hips=(0.0, 0.04, 0.80), pitch=14, spine=(10, 0, 0), chest=(8, 0, 0), bat=BAT_IN_R,
              handL=(0.20, 0.12, 0.08), look=(0, -4, 0.6))),
    (80, dict(FREE_STAND, pitch=6, spine=(6, 0, 0), bat=BAT_IN_R, look=(0, -6, 1.0))),
]), dict(mode="bat1", bat_space="body", bat_hand="R", feet="body"), outfit="batter",
    notes="in place facing -Y: on his haunches 20-52, leaning on the bat; standing, bat in the right hand at 80")

# walk_off_shake: a slower trudge, the bat trailing from the right hand, the head shaking
WOS_BASE = dict(FREE_STAND, pitch=8, spine=(10, 0, 0), chest=(10, 0, 0), bat=BAT_IN_R,
                poleL=(0.45, -0.4, 0.0), poleR=(-0.45, -0.4, 0.0), look=(0.0, -2.0, 0.0))


def walk_off_shake_post(k, e):
    gait_post(k, e, 40, "walk", arms=False)
    sw = math.sin(2 * math.pi * k / 40.0)
    hx, hy, hz = e["handL"]
    e["handL"] = (hx, hy + 0.12 * sw, hz + 0.02 * abs(sw))
    x, y, z = e["look"]
    e["look"] = (x + 0.45 * math.sin(2 * math.pi * k / 20.0), y, z)


WALK_OFF_SHAKE = Clip("walk_off_shake", "batting", 40, Table(WOS_BASE, [(40, dict(WOS_BASE))]),
                      dict(mode="bat1", bat_space="body", bat_hand="R", feet="body"), post=walk_off_shake_post, loop=True,
                      outfit="batter", notes="in place, facing -Y; move the root at about 0.85 m/s")

# walkout_shoulder: out to bat with the bat over his right shoulder, blade behind,
# the left arm swinging, chin up
BAT_SHOULDER_R = ((-0.20, 0.16, 0.42), (-0.05, -0.55, 0.83), (1, 0, 0))
WOSH_BASE = dict(FREE_STAND, pitch=2, spine=(0, 0, 0), chest=(-2, 0, 0), bat=BAT_SHOULDER_R,
                 poleR=(-0.7, -0.2, -0.5), poleL=(0.45, -0.4, 0.0), look=(0.0, -10, 1.8))


def walkout_shoulder_post(k, e):
    gait_post(k, e, 32, "walk", arms=False)
    sw = math.sin(2 * math.pi * k / 32.0)
    hx, hy, hz = e["handL"]
    e["handL"] = (hx, hy + 0.14 * sw, hz + 0.03 * abs(sw))


WALKOUT_SHOULDER = Clip("walkout_shoulder", "batting", 32, Table(WOSH_BASE, [(32, dict(WOSH_BASE))]),
                        dict(mode="bat1", bat_space="body", bat_hand="R", feet="body"), post=walkout_shoulder_post, loop=True,
                        outfit="batter", notes="in place, facing -Y; move the root at about 1.25 m/s")

# walkout_helmet: out to bat, bat down in the top hand, the right hand up at the helmet
# straightening the grille, then down again
WOH_UP = dict(handR=(-0.06, 0.20, 0.76), poleR=(-0.8, -0.1, -0.2))


def walkout_helmet_post(k, e):
    gait_post(k, e, 32, "walk", arms=False)
    if 18 <= k <= 46:
        return
    ph = k / 32.0
    sw = math.sin(2 * math.pi * ph)
    hx, hy, hz = e["handR"]
    e["handR"] = (hx, hy + 0.10 * sw, hz + 0.02 * abs(sw))


WALKOUT_HELMET = Clip("walkout_helmet", "batting", 64, Table(WALK_IN_BASE, [
    (12, dict(WALK_IN_BASE)),
    (22, dict(WALK_IN_BASE, **WOH_UP, look=(0.0, -10, 2.4))),
    (30, dict(WALK_IN_BASE, handR=(-0.07, 0.21, 0.78), poleR=(-0.8, -0.1, -0.2), look=(0.3, -10, 2.2))),
    (40, dict(WALK_IN_BASE, **WOH_UP, look=(-0.3, -10, 1.9))),
    (52, dict(WALK_IN_BASE)),
    (64, dict(WALK_IN_BASE)),
]), dict(mode="bat1", bat_space="body", bat_hand="L", feet="body"), post=walkout_helmet_post, loop=True, outfit="batter",
    notes="in place, facing -Y; move the root at about 1.2 m/s; hand at the helmet 22-40")

BATTING += [CROUCH_DEJECTED, WALK_OFF_SHAKE, WALKOUT_SHOULDER, WALKOUT_HELMET]
CLIPS = BATTING + BOWLING + OTHERS
