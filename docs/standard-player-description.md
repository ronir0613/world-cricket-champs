# Standard cricket player: detailed description

A brief for the game's standard player. It follows the canon in `tools/blender/proportions.py`, so a model made from it (by ForgeGUI, another generator, or by hand) matches the existing squad.

## Overview

- An adult male cricketer, 1.80 m tall, built on 7.5 heads.
- Stylised realistic look: real adult proportions, with a simple, friendly stylised face.
- Rest pose is an **A-pose**: arms 45° down from horizontal, palms facing the thighs, feet hip-width apart and pointing forward.
- Elbows have a slight bend backward and knees a slight bend forward, so a rig knows which way each one folds.
- Faces −Y and stands on the ground at Z = 0 (Blender space, metres, Z up).

## Proportions (heights from the ground)

| Landmark | Height | Note |
|---|---|---|
| Top of head | 1.80 m | |
| Eyes | 1.69 m | halfway down the head |
| Chin | 1.56 m | head is 0.24 m tall |
| Base of neck | 1.485 m | between the collarbones |
| Shoulder joint | 1.465 m | square, athletic shoulders |
| Chest (nipple line) | 1.32 m | |
| Elbow | 1.12 m | arms hanging |
| Waist (navel) | 1.08 m | narrowest part of the torso |
| Hip joint | 0.93 m | |
| Crotch | 0.84 m | just under half height |
| Wrist | 0.86 m | arms hanging |
| Fingertips | 0.67 m | mid-thigh |
| Knee | 0.50 m | |
| Ankle | 0.085 m | |

**Widths:** 0.48 m across the shoulders (2 heads) · chest 0.34 m · waist 0.28 m · hips 0.35 m, narrower than the shoulders.

**Limb lengths:** upper arm 0.32 m · forearm 0.265 m · palm 0.10 m · fingers 0.09 m · thigh 0.43 m · shin 0.415 m · foot 0.265 m.

**Neck:** short and solid, about 12 cm of visible neck, 12.8 cm across. **It must not look long.** The head sits low between square shoulders.

**Build:** a fit athlete, not a bodybuilder. A V-shaped torso, slim waist, defined but not bulky arms, and strong thighs and calves.

## Head and face

- A plain stylised head: rounded cranium, round lower face, gentle chin, simple nose, simple ears.
- **Dark oval eyes** with no detailed iris, and soft brows.
- A simple mouth on a separate **jaw** that can open, for talking (lower face and beard move with it).
- Skin tone and head shape vary per player. The scalp is painted skin and the hair is a separate piece whose edge forms the hairline.
- **Hair:** short and neat by default. One of ten styles, or bald.
- **Beard:** optional, one of three styles, moving with the jaw.

## Kit (cricket whites)

The kit is real cloth, made as separate shells over the body, not painted on the skin.

- **Shirt:** cream-white, collared, buttons at the top of the placket, sleeves to the wrist or rolled to the forearm, tucked in, slightly loose with soft folds at the waist and elbows.
- **Trousers:** cream-white, straight-legged, a belt line at the waist, a light crease, gathering slightly over the shoes.
- **Shoes:** white cricket shoes with a low profile, a slightly thicker sole and small spikes underneath.
- **No logos, numbers, names or sponsor text.** Team colours and numbers are added in the game.
- **No equipment in the base model:** no bat, helmet, pads, gloves or cap. Those are separate add-ons, so one body works for batters, bowlers and fielders.

## Game-ready targets

- About 17.7k triangles at LOD0. Two more LODs cut from the body first and keep 55% and 20% of the head, so faces hold up on phones.
- A skeleton with pelvis, spine, chest, neck, head and jaw bones, plus full arms, hands and legs.
- One material each for skin, shirt, trousers, shoes and hair. Matte and slightly soft, no shine on the whites.
- Exported as GLB.

## Prompt version (for a 3D generator)

<!-- prompt:start -->
A single standard adult male cricket player for a stylised realistic sports video game, modelled as one clean, complete, game-ready 3D character, full body from head to toe, centred and facing straight forward. He is 1.80 metres tall and built on a classic 7.5-heads canon, with true adult male proportions that read correctly from a wide broadcast shot to a close-up interview.

Pose: a neutral, symmetrical A-pose. Both arms hang out to the sides at 45 degrees below horizontal, palms facing the thighs, fingers relaxed and together. Elbows and knees have a very slight natural bend. Feet are hip-width apart, flat on the ground and pointing straight ahead, with weight even on both feet. The head is level, the eyes look ahead and the mouth is closed, with a calm, neutral face.

Body: a fit, lean professional athlete, not a bodybuilder. Square, athletic shoulders about two heads wide, a gentle V-shaped torso, a flat stomach and a slim waist. The hips are narrower than the shoulders. Long, toned arms with fingertips reaching mid-thigh. Strong legs with solid thighs, defined calves and slim ankles. The neck is short, thick and solid, about twelve centimetres of visible neck, with the head sitting low between the shoulders. Absolutely no long or thin neck. Natural-sized hands with five separate fingers.

Head and face: a simple, friendly, stylised head in a clean cartoon-realistic style. A rounded cranium, a soft rounded lower face, a gentle chin, a simple rounded nose and simple ears at eye level. Dark glossy oval eyes with no detailed iris, set halfway down the head, under soft simple eyebrows. A small, simple, closed mouth, shaped so a jaw could open it for talking. Smooth skin in a warm medium tone, with no wrinkles, scars or tattoos. Short, neat, dark brown hair in a tidy short-back-and-sides cut, as a separate smooth hair shape with a clean hairline. Clean shaven.

Clothing: traditional cream-white cricket whites, modelled as real cloth layers over the body, not painted onto the skin. A collared, long-sleeved shirt with a short button placket, top button open, neat cuffs at the wrists, tucked in and slightly loose, with soft folds at the elbows and waist. Straight-legged cream-white trousers with a waistband, a subtle crease, and hems resting slightly on the shoes. White low-profile cricket shoes with a slightly thick sole, laces and small spikes underneath. No logos, badges, stripes, numbers, names, text or patterns.

Exclusions: no bat, ball, helmet, cap, sunglasses, pads, gloves, jewellery or watch. Both hands open and empty. No base, ground plane, background or other characters.

Technical: one clean, watertight character mesh with even topology suited to rigging, clear edge loops at the shoulders, elbows, wrists, hips, knees and mouth, and no floating or intersecting parts. Matte materials: natural skin, cream-white fabric with a gentle cloth texture and white shoes, with no gloss. Neutral lighting, no baked shadows, real-world scale, ready for export as a GLB game asset.
<!-- prompt:end -->
