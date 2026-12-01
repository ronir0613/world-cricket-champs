# Squad body proportions

Every player, umpire and fielder is built from one body canon in
[`tools/blender/proportions.py`](../tools/blender/proportions.py). The skeleton, body
mesh, outfits and the bat grip all read their numbers from there. Change the canon and
rebuild, and everything follows.

![Front, side and batter kit against the head grid](body-proportions.png)

## The canon

A stylised athlete, **7.5 heads tall (1.80 m, 1 head = 0.24 m)** on the canon grid. The
head is modelled at that size, then grown 5% about the crown and set 8 mm lower
(`HEAD_XF` in `cricket_lib.py`). A slightly larger head reads better at broadcast
distance and keeps the neck short. Faces keep simple features (eyes, brows, a mouth
line) on a properly structured head; see "Head and face" below.

| Landmark | Height | Heads from the top |
|---|---|---|
| Chin | 1.56 m (1.54 m after the head fit) | 1 |
| Shoulder joints | 1.465 m | squared athletic shoulders |
| Sternum notch (neck base) | 1.485 m | |
| Nipple line | 1.32 m | 2 |
| Navel / waist | 1.08 m | 3 |
| Crotch | 0.84 m | 4 |
| Fingertips (arms down) | 0.67 m | mid-thigh |
| Knee | 0.50 m | 5.4 |

| Width | Size | Rule |
|---|---|---|
| Shoulders (deltoids) | 0.48 m | 2 heads |
| Hips | 0.35 m | about 1.45 heads, narrower than the shoulders |
| Waist | 0.28 m | narrowest point of the torso |

| Segment | Length |
|---|---|
| Upper arm | 0.32 m |
| Forearm | 0.265 m |
| Hand (wrist to fingertip) | 0.19 m |
| Thigh | 0.43 m |
| Shin | 0.415 m |
| Foot | 0.265 m |

Limb girths taper from top to bottom, with bulges at the bicep, forearm and calf. They
are listed as profiles in `proportions.py`. The neck is 12.8 cm across (about 40 cm round),
an athlete's neck.

## Head and face

The head is one smooth surface, not a stack of shapes. `head_field` in `cricket_lib.py`
blends the big forms of a skull and face with smooth minimums: cranium, forehead, brow
ridge, shallow eye sockets, cheekbones, the cheeks down to the jaw, the muzzle over the
teeth, a jaw with a clear angle below the ear, and a squared chin. A dense sphere is then
projected onto that field. Hair is a thin shell lifted off the scalp, cut along a smooth
hairline curve.

## The kit is cloth

Shirt and trousers are separate shells that stand about 1.3 cm off the skin, with
4.5 mm of fabric thickness, straight hems and a crew collar with trim. The shirt hangs
straight from the chest and is worn untucked over the trouser waist. The trousers fall
straight from the knee and break over the shoe.

- The skin the kit covers is deleted, so it can never poke through.
- Each garment copies its skin weights from the body, then smooths them, so loose cloth
  moves softly.
- The trouser waistband rides mostly on the pelvis (`anchor_to`), and the shirt hem copies
  the trousers' weights under it (`follow_layer`), so the two layers move together when a
  knee comes up.

## Batting helmet

A modern helmet: a deep shell that comes down over the ears as ear flaps and over the back
of the head, with crown vents, ear holes and dark padding at the rim. A peak curves round
the front. The steel grille sits just under the peak, with no gap a ball could pass
through, and has uprights below the eye line. Neck guards hang behind, and a chin strap
runs under the chin.

## Holding the bat

- The handle crosses the palm **diagonally**, from the heel of the hand to the base of the
  index finger (`GRIP_ANGLE` = 32°). So the forearm meets the bat at about 120°, not 90°.
- Both thumbs point down the handle, towards the blade. The hands sit together, 9.2 cm
  apart (`HAND_GAP`).
- For every frame the rig turns each fist around the handle, and lets the elbow swivel
  up to 45° off its pole. It keeps the combination that bends the wrist least.
- The hands stay between 0.34 m (elbow bent to about 65°) and full reach from the
  shoulder, so the arms never crumple or overstretch.

## Bat

A standard men's bat: 965 mm long, blade 108 mm wide. The blade has a slightly bowed
face, 40 mm edges and a spine that rises to 64 mm at the sweet spot, then curves at the
shoulders into the handle. The rubber grip is about 34 mm across. The sweet spot is
0.77 m below the top-hand grip (the game uses this in `game/squad-nets.js`).

## Rebuilding

```
blender --background --factory-startup --python tools/blender/proportions_sheet.py   # this sheet
blender --background --factory-startup --python tools/blender/build_all.py           # whole squad
blender --background E:/blender/cricketer.blend --python tools/blender/probe.py -- cover_drive 0,27,42
blender --background E:/blender/cricketer.blend --python tools/blender/lookdev.py -- batter field_idle 0 E:/blender/previews/look_batter.png
blender --background --factory-startup --python tools/blender/head_test.py -- E:/blender/previews/head.png helmet
```

`lookdev.py` renders one lit player from four sides plus a close-up (`FOCUS=hips` swaps the
head close-up for the shirt hem). `head_test.py` builds only the head and head gear, for
quick face and helmet iterations.

`probe.py` prints elbow and wrist angles per frame. Keep wrists under about 60° outside
the fastest swing frames.
