"""Cut the game's sound effects out of the downloaded recordings in sounds-src/
(Freesound previews, see assets/sfx/CREDITS.txt) into small mono MP3s in
assets/sfx/. Run after replacing a source:

    python tools/sfx.py

Needs ffmpeg and numpy. Each effect is found automatically (the loudest stretch,
single hits found by their onset), so a re-download gives the same cuts.
"""
import os, shutil, subprocess, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.normpath(os.path.join(HERE, "..", "sounds-src"))
OUT = os.path.normpath(os.path.join(HERE, "..", "assets", "sfx"))
SR = 44100


def ffmpeg():
    hit = shutil.which("ffmpeg")
    if hit:
        return hit
    import glob
    hits = sorted(glob.glob(os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg*\*\bin\ffmpeg.exe")))
    if not hits:
        sys.exit("ffmpeg not found")
    return hits[-1]


FF = ffmpeg()


def load(name):
    raw = subprocess.run([FF, "-v", "error", "-i", os.path.join(SRC, name), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         check=True, capture_output=True).stdout
    return np.frombuffer(raw, np.float32).copy()


def save(name, x, kbps=64):
    x = x / max(1e-6, np.abs(x).max()) * 0.89          # peak-normalise
    subprocess.run([FF, "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-b:a", f"{kbps}k",
                    os.path.join(OUT, name + ".mp3")], input=x.astype(np.float32).tobytes(), check=True)
    print(f"{name}.mp3  {len(x) / SR:.2f} s  {os.path.getsize(os.path.join(OUT, name + '.mp3')) // 1024} KB")


def envelope(x, win=0.05):
    n = max(1, int(SR * win))
    return np.sqrt(np.convolve(x * x, np.ones(n) / n, mode="same"))


def loudest(x, seconds):
    """start sample of the loudest window of this length"""
    n = int(SR * seconds)
    if len(x) <= n:
        return 0
    e = np.cumsum(x.astype(np.float64) ** 2)
    sums = e[n:] - e[:-n]
    return int(np.argmax(sums))


def fades(x, fin=0.02, fout=0.3):
    x = x.copy()
    a, b = int(SR * fin), int(SR * fout)
    if a:
        x[:a] *= np.linspace(0, 1, a)
    if b:
        x[-b:] *= np.linspace(1, 0, b) ** 1.5
    return x


def onsets(x, thresh=0.35, gap=0.12):
    """sample indices where a hit starts"""
    e = envelope(x, 0.005)
    e = e / max(1e-9, e.max())
    out, last = [], -10 ** 9
    for i in range(1, len(e)):
        if e[i] >= thresh and e[i - 1] < thresh and i - last > SR * gap:
            out.append(max(0, i - int(SR * 0.004)))
            last = i
    return out


def hit(x, start, length):
    seg = x[start:start + int(SR * length)]
    return fades(seg, 0.002, length * 0.6)


def steadiest(x, seconds):
    """start of the window whose loudness changes least (a bed with no big moments)"""
    sec = [float(np.sqrt(np.mean(x[i:i + SR] ** 2))) for i in range(0, len(x) - SR, SR)]
    w = int(seconds)
    best, start = None, 0
    for i in range(0, len(sec) - w):
        part = np.array(sec[i:i + w])
        score = part.std() / max(1e-9, part.mean()) - 0.2 * part.mean() / max(1e-9, max(sec))
        if best is None or score < best:
            best, start = score, i
    return start * SR


def seamless_loop(x, seconds, xfade=2.0):
    """a loop of `seconds`: the stretch after it crossfades into its start"""
    n, f = int(SR * seconds), int(SR * xfade)
    s = steadiest(x, seconds + xfade) if len(x) > n + f else 0
    seg = x[s:s + n + f]
    body, tail = seg[:n].copy(), seg[n:n + f]
    ramp = np.linspace(0, 1, len(tail))
    body[:len(tail)] = body[:len(tail)] * ramp + tail * (1 - ramp)
    return body


def load_stereo(name):
    raw = subprocess.run([FF, "-v", "error", "-i", os.path.join(SRC, name), "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"],
                         check=True, capture_output=True).stdout
    return np.frombuffer(raw, np.float32).copy().reshape(-1, 2)


def save_stereo(name, x, kbps=96):
    x = x / max(1e-6, np.abs(x).max()) * 0.89
    subprocess.run([FF, "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-b:a", f"{kbps}k",
                    os.path.join(OUT, name + ".mp3")], input=x.astype(np.float32).tobytes(), check=True)
    print(f"{name}.mp3  {len(x) / SR:.2f} s stereo  {os.path.getsize(os.path.join(OUT, name + '.mp3')) // 1024} KB")


def crowd_bed(x, seconds=60, xfade=3.0):
    """the steadiest minute with no whistle in it, crossfaded into a seamless loop"""
    mono = x.mean(axis=1)
    sec = []
    for i in range(0, len(mono) - SR, SR):
        w = mono[i:i + SR]
        spec = np.abs(np.fft.rfft(w * np.hanning(len(w))))
        f = np.fft.rfftfreq(len(w), 1 / SR)
        band = spec[(f > 2600) & (f < 4200)]
        whistle = band.max() / max(1e-9, np.median(band))         # a pure tone stands far above its band
        sec.append((float(np.sqrt(np.mean(w ** 2))), whistle))
    rms = np.array([r for r, _ in sec]); wh = np.array([w for _, w in sec])
    n = int(seconds + xfade)
    best, start = None, 0
    for i in range(0, len(sec) - n):
        part, tones = rms[i:i + n], wh[i:i + n]
        score = part.std() / part.mean() + (0.5 if tones.max() > 60 else 0) - 0.1 * part.mean() / rms.max()
        if best is None or score < best:
            best, start = score, i
    print(f"crowd bed from {start} s (steadiness {best:.3f}, loudest tone ratio {wh[start:start + n].max():.0f})")
    seg = x[start * SR:(start + n) * SR].copy()
    # level it: a slow automatic gain (2 s windows) so the crowd hums along at
    # one level instead of swelling and dropping away
    m = seg.mean(axis=1)
    win = 2 * SR
    env = np.sqrt(np.convolve(m * m, np.ones(win) / win, mode="same")) + 1e-6
    target = np.median(env)
    gain = np.clip((target / env) ** 0.8, 0.5, 2.5)
    seg *= gain[:, None]
    body, tail = seg[:seconds * SR].copy(), seg[seconds * SR:]
    ramp = np.linspace(0, 1, len(tail))[:, None]
    body[:len(tail)] = body[:len(tail)] * ramp + tail * (1 - ramp)
    lev = np.array([np.sqrt(np.mean(body[i:i + SR].mean(axis=1) ** 2)) for i in range(0, len(body) - SR, SR)])
    print(f"levelled: second-to-second variation {lev.std() / lev.mean():.3f}")
    return body


def main():
    os.makedirs(OUT, exist_ok=True)
    # the crowd: a 40 s football-stadium bed that loops
    save_stereo("crowd_bed", crowd_bed(load_stereo("crowd_tv.mp3"), 60))
    # a six: the goal roar, whole
    roar = load("roar.mp3")
    save("crowd_roar", fades(roar, 0.01, 1.2))
    # a four / a wicket (played quieter): the loudest 7 s of the cheer
    ch = load("cheer.mp3")
    s = loudest(ch, 7)
    save("crowd_cheer", fades(ch[s:s + 7 * SR], 0.05, 2.0))
    # "ooh": the loudest 3.5 s of the 60k-crowd huuu
    oh = load("ooh.mp3")
    s = loudest(oh, 3.5)
    save("crowd_ooh", fades(oh[max(0, s - int(0.3 * SR)):s + int(3.5 * SR)], 0.15, 1.2))
    # a groan: the loudest 3 s of the sigh
    sg = load("sigh.mp3")
    s = loudest(sg, 3)
    save("crowd_groan", fades(sg[max(0, s - int(0.2 * SR)):s + 3 * SR], 0.1, 1.0))
    # four different dry footfalls on grass (the run-up takes them in turn, so no
    # step sounds the same as the last); typical ones, not the loudest
    st = load("run_grass.mp3")
    on = onsets(st, 0.3, 0.2)
    peaks = sorted(on, key=lambda i: np.abs(st[i:i + int(0.15 * SR)]).max())
    mid = peaks[len(peaks) // 3: len(peaks) * 2 // 3] or peaks
    pick = sorted(mid[:: max(1, len(mid) // 4)][:4])
    for n, i in enumerate(pick, 1):
        save(f"step_{n}", hit(st, i, 0.18))
    # a wicket: a stadium's reaction, from just before it erupts
    wr = load("wicket_reaction.mp3")
    s = loudest(wr, 5)
    save("crowd_wicket", fades(wr[max(0, s - SR):s + 5 * SR], 0.25, 2.0))
    # the bat: the strongest single hit
    bt = load("bat.mp3")
    on = onsets(bt, 0.4, 0.15)
    if on:
        strongest = max(on, key=lambda i: np.abs(bt[i:i + int(0.1 * SR)]).max())
        save("bat_willow", hit(bt, strongest, 0.45), kbps=96)
    # an edge: a lighter knock from the ball bouncing on a bat
    bo = load("bounce.mp3")
    on = onsets(bo, 0.3, 0.1)
    if on:
        save("bat_edge", hit(bo, on[len(on) // 2], 0.25), kbps=96)
    # the stumps: one wooden knock, layered several times in the game
    save("wood_knock", fades(load("stick.mp3"), 0.001, 0.08), kbps=96)


if __name__ == "__main__":
    main()
