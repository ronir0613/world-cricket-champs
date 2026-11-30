"""Convert the recorded commentary in commentary/*.wav to small mono MP3s in
assets/commentary/ and write assets/commentary/catalog.json, which is what the
game loads (game/commentary.js plays the clips, game/match-director.js picks them).
Run after adding or replacing a clip:

    python tools/commentary.py            convert changed clips + write the catalogue
    python tools/commentary.py --all      re-convert every clip

Each recording is matched by its file name (see CLIPS below) to a clean slug and
its rules: category, trigger (the moment it belongs to), interruptible, priority.
The short alternates in "commentary/New folder" (zero-1, one-3, four-7 ...) become
variants of the matching ball call. A file that matches nothing is still converted
and listed with category "unknown", and a warning is printed, so name new clips
after the moment they belong to and add a row here.

Priorities (higher wins): ball calls 45-55, wicket calls 70, pace lines 60,
player lines 65, lengthy / rare conversations 80, intro / match over 90.
A clip that is not interruptible is never cut by another line (only stop/skip,
or cut(tag) for the Kohli lines when Kohli is out).
"""
import glob, json, os, re, shutil, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.normpath(os.path.join(HERE, "..", "commentary"))
OUT = os.path.normpath(os.path.join(HERE, "..", "assets", "commentary"))


def find_tool(name):
    hit = shutil.which(name)
    if hit:
        return hit
    pattern = os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg*\*\bin\%s.exe" % name)
    hits = sorted(glob.glob(pattern))
    return hits[-1] if hits else None


BALL = dict(category="ball", interruptible=True, priority=50)
WKT = dict(category="ball", interruptible=True, priority=70)
EXTRA = dict(category="ball", interruptible=True, priority=45)
PACE = dict(category="pace", interruptible=True, priority=60)
PLAYER = dict(category="player", interruptible=False, priority=65)
LONG = dict(category="lengthy", interruptible=False, priority=80)
RARE = dict(category="rare", interruptible=False, priority=80)
INTRO = dict(category="intro", interruptible=False, priority=90)
OVER = dict(category="matchOver", interruptible=False, priority=90)

# (regex on the lower-cased file name without extension, slug, rules)
CLIPS = [
    # ball calls
    (r"^0$", "0", dict(BALL, trigger="dot")),
    (r"^1$", "1", dict(BALL, trigger="runs:1")),
    (r"^2$", "2", dict(BALL, trigger="runs:2")),
    (r"^3$", "3", dict(BALL, trigger="runs:3")),
    (r"^4$", "4", dict(BALL, priority=55, trigger="boundary:4")),
    (r"^6$", "6", dict(BALL, priority=55, trigger="boundary:6")),
    (r"^miss and leave$", "miss-and-leave", dict(BALL, trigger="dot:leave")),
    (r"^catch$", "catch", dict(WKT, trigger="wicket:caught")),
    (r"^bowled$", "bowled", dict(WKT, trigger="wicket:bowled")),
    (r"^runout$", "runout", dict(WKT, trigger="wicket:run out")),
    (r"^wide ball$", "wide", dict(EXTRA, trigger="extra:wide")),
    (r"^no ?ball ?1$", "noball", dict(EXTRA, trigger="extra:noball")),
    (r"^no ?ball ?2$", "noball-2", dict(EXTRA, trigger="extra:noball", variantOf="noball")),
    (r"^no ?ball ?3$", "noball-3", dict(EXTRA, trigger="extra:noball", variantOf="noball")),
    (r"^byes$", "byes", dict(EXTRA, trigger="extra:byes")),
    # intro by time of day ("match intro" is the fallback)
    (r"^match intro$", "match-intro", dict(INTRO, trigger="intro")),
    (r"^match intro - morning$", "match-intro-morning", dict(INTRO, trigger="intro:morning")),
    (r"^match intro - afternoon$", "match-intro-afternoon", dict(INTRO, trigger="intro:afternoon")),
    (r"^match intro - evening$", "match-intro-evening", dict(INTRO, trigger="intro:evening")),
    (r"^match intro - night$", "match-intro-night", dict(INTRO, trigger="intro:night")),
    # match over
    (r"brilliant team effort", "over-team-effort", dict(OVER, trigger="end:teamEffort")),
    (r"close, hard-fought", "over-close", dict(OVER, trigger="end:close")),
    (r"disappointing defeat", "over-defeat", dict(OVER, trigger="end:defeat")),
    (r"dominant performance", "over-dominant", dict(OVER, trigger="end:dominant")),
    (r"changing fortunes", "over-fortunes", dict(OVER, trigger="end:fortunes")),
    (r"entertaining game", "over-entertaining", dict(OVER, trigger="end:entertaining")),
    (r"unexpected result", "over-upset", dict(OVER, trigger="end:upset")),
    (r"memorable occasion", "over-memorable", dict(OVER, trigger="end:memorable")),
    # pace-of-game lines (at over ends and dead balls)
    (r"^very high runrate$", "pace-high-rate", dict(PACE, trigger="rate:high")),
    (r"^very slow runrate$", "pace-slow-rate", dict(PACE, trigger="rate:slow")),
    (r"required runrate is going up", "pace-rrr-rising", dict(PACE, trigger="rate:requiredRising")),
    (r"too many wickets", "pace-collapse", dict(PACE, trigger="wickets:lowScore")),
    (r"batter dominates", "pace-dominates", dict(PACE, trigger="batter:dominates")),
    (r"partnership is frustrating", "pace-partnership", dict(PACE, trigger="partnership")),
    (r"making a comeback", "pace-comeback", dict(PACE, trigger="comeback")),
    (r"fielding is under pressure", "pace-fielding", dict(PACE, trigger="fielding:pressure")),
    (r"takes strike for the first time", "first-strike", dict(PACE, trigger="firstStrike")),
    # player lines: only while that player is involved
    (r"^virat$", "virat", dict(PLAYER, trigger="player:bat", player="Virat Kohli", tag="kohli")),
    (r"^smith$", "smith", dict(PLAYER, trigger="player:bat", player="Steve Smith")),
    (r"^starc$", "starc", dict(PLAYER, trigger="player:bowl", player="Mitchell Starc")),
    (r"^bumrah$", "bumrah", dict(PLAYER, trigger="player:bowl", player="Jasprit Bumrah")),
    (r"virat comes to bat in first innings", "kohli-in-first", dict(PLAYER, trigger="kohli:inFirst", player="Virat Kohli", tag="kohli")),
    (r"virat comes to chase", "kohli-in-chase", dict(PLAYER, trigger="kohli:inChase", player="Virat Kohli", tag="kohli")),
    (r"kohli finds r", "kohli-rhythm", dict(PLAYER, trigger="kohli:rhythm", player="Virat Kohli", tag="kohli")),
    (r"kohli scores fifty", "kohli-fifty", dict(PLAYER, trigger="kohli:50", player="Virat Kohli", tag="kohli")),
    (r"kohli hits century", "kohli-century", dict(PLAYER, trigger="kohli:100", player="Virat Kohli", tag="kohli")),
    # played after the wicket call, so it is not tagged (cut("kohli") must not stop it)
    (r"kohli goes out", "kohli-out", dict(PLAYER, trigger="kohli:out", player="Virat Kohli")),
    # lengthy conversations, each tied to its moment (never interrupted)
    (r"^lengthy conversation ?1$", "lengthy-01", dict(LONG, trigger="quiet", moment="a quiet spell in the middle overs")),
    (r"conversation ?2\b", "lengthy-02-chase", dict(LONG, trigger="chase", moment="a team is chasing")),
    (r"conversation ?3\b", "lengthy-03-fast-bowlers", dict(LONG, trigger="paceBowler", moment="a fast bowler is on")),
    (r"conversation ?4\b", "lengthy-04-pressure", dict(LONG, trigger="fieldChanged", moment="the field is changed")),
    (r"conversation ?5\b", "lengthy-05-modern-t20", dict(LONG, trigger="bowlerSideChanged", moment="the bowler changes sides")),
    (r"conversation ?6\b", "lengthy-06-cover-drive", dict(LONG, trigger="coverDrive", moment="a beautiful cover drive")),
    (r"conversation ?7\b", "lengthy-07-leadership", dict(LONG, trigger="legGap", moment="a field change leaves a gap on the leg side")),
    (r"conversation ?8\b", "lengthy-08-dropped", dict(LONG, trigger="dropped", moment="a dropped catch")),
    (r"conversation ?9\b", "lengthy-09-big-six", dict(LONG, trigger="six", moment="a big six")),
    (r"conversation ?10\b", "lengthy-10-difficult", dict(LONG, trigger="struggle", moment="a difficult batting situation")),
    # rare conversations (about one every 3-4 matches)
    (r"about the time", "rare-time", dict(RARE, trigger="rare")),
    (r"interrupted by the weather", "rare-weather", dict(RARE, trigger="rare", dayOnly=True)),
    (r"producer has had enough", "rare-producer", dict(RARE, trigger="rare")),
    (r"microphone problem", "rare-microphone", dict(RARE, trigger="rare")),
    (r"staff accidentally interrupt", "rare-staff", dict(RARE, trigger="rare")),
]
VARIANT_BASE = {"zero": "0", "one": "1", "two": "2", "three": "3", "four": "4", "six": "6"}


def slugify(text):
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def classify(stem):
    key = re.sub(r"\s+", " ", stem.strip().lower()).replace("lenghty", "lengthy")
    for pattern, slug, rules in CLIPS:
        if re.search(pattern, key):
            return slug, dict(rules)
    m = re.match(r"^(zero|one|two|three|four|six)-(\d+)$", key)
    if m:
        base = VARIANT_BASE[m.group(1)]
        rules = next(dict(r) for _, s, r in CLIPS if s == base)
        rules["variantOf"] = base
        return f"{base}-{m.group(2)}", rules
    return slugify(stem), dict(category="unknown", interruptible=True, priority=40, trigger=None)


def duration(ffprobe, path):
    out = subprocess.run([ffprobe, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
                         check=True, capture_output=True, text=True).stdout.strip()
    return round(float(out), 2)


def main():
    ffmpeg, ffprobe = find_tool("ffmpeg"), find_tool("ffprobe")
    if not ffmpeg or not ffprobe:
        sys.exit("ffmpeg/ffprobe not found on PATH or under WinGet's Gyan.FFmpeg package")
    redo = "--all" in sys.argv
    os.makedirs(OUT, exist_ok=True)
    sources = []
    for root, _dirs, files in os.walk(SRC):
        sources += [os.path.join(root, f) for f in files if f.lower().endswith(".wav")]
    clips, seen = {}, {}
    for path in sorted(sources):
        stem = os.path.splitext(os.path.basename(path))[0]
        slug, rules = classify(stem)
        if slug in seen:
            sys.exit(f"two recordings map to '{slug}': {seen[slug]} and {path}")
        seen[slug] = path
        if rules["category"] == "unknown":
            print(f"warning: no rule for '{os.path.relpath(path, SRC)}' - add it to CLIPS in tools/commentary.py")
        dst = os.path.join(OUT, slug + ".mp3")
        if redo or not os.path.exists(dst) or os.path.getmtime(dst) < os.path.getmtime(path):
            subprocess.run([ffmpeg, "-y", "-loglevel", "error", "-i", path, "-ac", "1", "-b:a", "64k", dst], check=True)
            print(f"{os.path.relpath(path, SRC)} -> assets/commentary/{slug}.mp3 ({os.path.getsize(dst) // 1024} KB)")
        clips[slug] = dict(slug=slug, file=slug + ".mp3", source=os.path.relpath(path, SRC).replace("\\", "/"),
                           duration=duration(ffprobe, dst), **rules)
    for clip in clips.values():
        base = clip.get("variantOf")
        if base in clips:
            clips[base].setdefault("variants", []).append(clip["slug"])
    order = ["intro", "ball", "pace", "player", "lengthy", "rare", "matchOver", "unknown"]
    listed = sorted(clips.values(), key=lambda c: (order.index(c["category"]), c["slug"]))
    with open(os.path.join(OUT, "catalog.json"), "w", encoding="utf-8") as f:
        json.dump({"version": 1, "clips": listed}, f, indent=1)
        f.write("\n")
    counts = {}
    for c in listed:
        counts[c["category"]] = counts.get(c["category"], 0) + 1
    print(f"catalog.json: {len(listed)} clips " + ", ".join(f"{k} {v}" for k, v in counts.items()))
    stale = [f for f in os.listdir(OUT) if f.endswith(".mp3") and f[:-4] not in clips]
    if stale:
        print("not in the catalogue any more (safe to delete): " + ", ".join(stale))


if __name__ == "__main__":
    main()
