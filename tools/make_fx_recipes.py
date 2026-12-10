#!/usr/bin/env python3
"""Writes the data/fx/*.json recipes of the S20 绝技 (generated so the shared pieces stay consistent). Edit here, then run: python3 tools/make_fx_recipes.py"""
import json
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "data/fx"


def clip(name, at, t=0.0, **kw):
    return {"op": "clip", "name": name, "at": at, "t": t, **kw}


def sfx(name, t=0.0):
    return {"op": "sfx", "name": name, "t": t}


GUN_CAST = lambda wind: [  # the long telegraph: dim already running, laser sightlines, reticles, a cocking click
    sfx("gun_cock", 0.1),
    {"op": "line", "at": "eachEnemy", "t": 0.15, "color": "red", "thick": 1, "draw": 0.35, "life": wind, "dashed": True, "fromDx": 14, "fromDy": -4, "end": "lock_on_reticle", "endLife": wind - 0.2, "endScale": 1},
    {"op": "ring", "at": "casterFoot", "t": 0.1, "color": "red", "ground": True, "life": 0.6},
]


def gun_attack(wind):  # muzzle flash, smoke, shell casings the moment it fires
    return [
        {"op": "flash", "t": wind - 0.02, "color": "white", "alpha": 0.7, "dur": 0.1, "invert": True},
        clip("small_explosion", "caster", wind, dx=26, dy=-6, speed=2.2, additive=True),
        clip("gunpowder_smoke", "caster", wind + 0.05, dx=22, dy=-4, speed=1.0, alpha=0.85),
        {"op": "burst", "t": wind, "at": "caster", "count": 6, "colors": ["gold", "amber", "cream"], "speed": [70, 150], "angle": [-150, -40], "gravity": 520, "life": [0.5, 0.9], "size": [2, 3], "floor": True, "bounce": 0.45, "mirror": True},
        {"op": "burst", "t": wind, "at": "caster", "dx": 20, "count": 14, "colors": ["white", "cream", "amber"], "speed": [120, 300], "angle": [-30, 30], "life": [0.1, 0.25], "additive": True, "drag": 3, "mirror": True},
        {"op": "shake", "t": wind, "amp": 8, "dur": 0.4},
        {"op": "hitstop", "t": wind, "ms": 90},
        sfx("gun_boom", wind),
        {"op": "speedlines", "t": wind, "at": "caster", "count": 10, "color": "white", "life": 0.25},
    ]


R = {}

# 会计: coin rain + bounty mark (the mark itself is drawn from the 'mark_target' event)
R["zhongjin_xuanshang"] = {
    "timing": {"walk": 0.0, "windup": 0.75, "recover": 0.4, "stay": True},
    "cast": [
        {"op": "flash", "color": "gold", "alpha": 0.22, "dur": 0.25},
        sfx("coin_rain", 0.05),
        {"op": "rain", "t": 0.1, "kind": "coin", "dur": 2.0, "rate": 26},
        {"op": "ring", "at": "casterFoot", "color": "gold", "ground": True, "scale": 2, "life": 0.5},
        clip("treasure_glint", "eachEnemy", 0.15, dy=-26, life=1.3, loopFps=14, additive=True, extra=True),
        {"op": "burst", "at": "caster", "count": 18, "colors": ["gold", "cream", "amber"], "speed": [60, 190], "angle": [-170, -10], "gravity": 260, "life": [0.4, 0.9], "additive": True},
        {"op": "aura", "t": 0.5, "at": "eachAlly", "kind": "crit", "color": "gold", "dur": 5, "stagger": 0.08},
    ],
    "hit": [
        clip("firework_burst", "target", 0.0, dy=-12, speed=1.8, additive=True),
        {"op": "burst", "at": "target", "count": 10, "colors": ["gold", "cream", "amber"], "speed": [80, 230], "gravity": 380, "life": [0.3, 0.7], "additive": True},
        {"op": "shake", "amp": 3, "dur": 0.15},
    ],
}
R["zhongjin_xuanshang_plus"] = {**R["zhongjin_xuanshang"], "id": "zhongjin_xuanshang_plus"}

# 参谋: the battle plan; arrows to allies, dashed lines to enemies, a beat of slow motion
R["yunchou_weiwo"] = {
    "cast": [
        {"op": "flash", "color": "ice", "alpha": 0.2, "dur": 0.2},
        {"op": "slowmo", "t": 0.1, "dur": 0.55},
        sfx("plan", 0.05),
        {"op": "grid", "sweep": 0.7, "color": "ice"},
        {"op": "line", "at": "eachEnemy", "t": 0.2, "color": "gold", "thick": 2, "draw": 0.3, "life": 1.3, "dashed": True, "fromDy": -4, "end": "lock_on_reticle", "endLife": 1.0},
        {"op": "line", "at": "eachAlly", "t": 0.5, "color": "ice", "thick": 2, "draw": 0.25, "life": 1.1, "fromDy": -4, "end": "buff_arrow", "endScale": 1},
        {"op": "aura", "t": 0.6, "at": "eachAlly", "kind": "attack", "color": "gold", "dur": "skill", "stagger": 0.08},
        {"op": "glint", "t": 0.7, "at": "eachAlly", "tone": "gold", "stagger": 0.08, "dy": -10, "scale": 2},
        clip("aoe_cross_warn", "enemies", 0.3, speed=1.1, additive=True, alpha=0.7, scale=2, extra=True),
    ],
}
R["yunchou_weiwo_plus"] = {**R["yunchou_weiwo"], "id": "yunchou_weiwo_plus"}

# 胖子
R["paishan_daohai"] = {
    "timing": {"walk": 0.0, "windup": 0.5, "recover": 0.4, "stay": True},
    "cast": [
        {"op": "flash", "color": "white", "alpha": 0.15, "dur": 0.15},
        clip("aoe_line_warn", "caster", 0.1, dx=10, dy=-8, speed=1.2, additive=True, alpha=0.8, extra=True),
        {"op": "ring", "at": "casterFoot", "color": "ice", "ground": True, "scale": 2, "life": 0.5},
        {"op": "speedlines", "t": 0.2, "at": "caster", "count": 10, "color": "white", "life": 0.35, "reverse": True},
    ],
    "attack": [
        clip("boss_roar_wave", "caster", 0.48, dx=36, dy=10, speed=1.8, additive=True, alpha=0.9),
        {"op": "shockwave", "t": 0.5, "at": "caster", "strength": 1.2},
        {"op": "shake", "t": 0.5, "amp": 7, "dur": 0.35},
        {"op": "hitstop", "t": 0.5, "ms": 80},
        sfx("bass_hit", 0.5),
    ],
    "hit": [
        clip("shockwave_ring", "targetFoot", 0.0, speed=2.0, ground=True),
        {"op": "debris", "at": "targetFoot", "count": 8},
        {"op": "stars", "at": "target", "dur": 0.9},
    ],
}
R["tieshan_fanzhen"] = {
    "cast": [
        {"op": "flash", "color": "ice", "alpha": 0.2, "dur": 0.2},
        {"op": "ring", "at": "casterFoot", "color": "steel", "ground": True, "scale": 2, "life": 0.55},
        clip("metal_clang", "caster", 0.05, dy=-16, speed=1.4, additive=True),
        clip("ground_slam", "casterFoot", 0.0, speed=1.6, ground=True),
        {"op": "shake", "amp": 5, "dur": 0.3},
        {"op": "burst", "at": "caster", "count": 14, "colors": ["white", "ice", "steel"], "speed": [80, 200], "life": [0.2, 0.45], "additive": True, "drag": 3},
        {"op": "aura", "t": 0.2, "at": "caster", "kind": "attack", "color": "ice", "dur": "skill"},
    ],
}
# 打手
R["guanzi_jianhong"] = {
    "timing": {"walk": 0.2, "windup": 0.3, "recover": 0.45},
    "attack": [
        {"op": "puff", "t": 0.02, "at": "casterFoot", "count": 2, "spread": 8},
        {"op": "burst", "t": 0.22, "at": "caster", "count": 10, "colors": ["white", "cream", "amber"], "speed": [40, 100], "life": [0.2, 0.35], "additive": True, "drag": 3},
        {"op": "swing", "t": 0.28, "dur": 0.24},
    ],
    "hit": [
        {"op": "star", "at": "target", "tone": "gold", "scale": 3, "life": 0.26},
        clip("blood_splat", "target", 0.0, dy=-8, speed=1.6),
        {"op": "shake", "amp": 5, "dur": 0.25},
        {"op": "hitstop", "ms": 80},
        {"op": "debris", "at": "targetFoot", "count": 8},
    ],
}
R["tuqiang_hongtian"] = {
    "timing": {"walk": 0.0, "windup": 1.0, "recover": 0.6, "stay": True},
    "cast": GUN_CAST(1.0) + [clip("aoe_cross_warn", "enemies", 0.2, speed=0.9, additive=True, alpha=0.7, scale=2, extra=True)],
    "attack": gun_attack(1.0),
    "hit": [
        clip("shrapnel_blast", "target", 0.0, dy=-6, speed=2.0, additive=True),
        {"op": "burst", "at": "target", "count": 14, "colors": ["white", "amber", "ember"], "speed": [100, 320], "gravity": 400, "life": [0.2, 0.5], "additive": True},
        {"op": "shake", "amp": 6, "dur": 0.25},
        clip("small_explosion", "targetFoot", 0.05, speed=2.0),
        {"op": "debris", "at": "targetFoot", "count": 10},
    ],
}
# 快刀
R["feidao_yu"] = {
    "timing": {"walk": 0.0, "windup": 0.55, "recover": 0.35, "stay": True},
    "cast": [
        {"op": "flash", "color": "ice", "alpha": 0.15, "dur": 0.15},
        {"op": "afterimage", "at": "caster", "count": 3, "gap": 10, "life": 0.4, "color": "ice"},
        {"op": "speedlines", "at": "caster", "count": 10, "color": "ice", "life": 0.35},
        sfx("whoosh", 0.05),
    ],
    "attack": [
        clip("shuriken_flight", "caster", 0.1, dx=16, dy=-8, speed=2.4, additive=True),
        {"op": "burst", "t": 0.35, "at": "caster", "count": 12, "colors": ["white", "ice"], "speed": [140, 300], "angle": [-30, 30], "life": [0.15, 0.3], "additive": True, "mirror": True},
    ],
    "hit": [
        clip("shuriken_impact", "target", 0.0, speed=1.8, additive=True),
        {"op": "slash", "at": "target", "angle": 25, "tone": "ice", "scale": 2, "jitter": 20},
        {"op": "shake", "amp": 3, "dur": 0.15},
    ],
}
R["duanhun_yiqiang"] = {
    "timing": {"walk": 0.0, "windup": 1.0, "recover": 0.6, "stay": True},
    "cast": GUN_CAST(1.0),
    "attack": gun_attack(1.0),
    "hit": [
        clip("big_explosion", "target", 0.0, dy=-10, speed=2.2, additive=True, scale=1),
        {"op": "star", "at": "target", "tone": "gold", "scale": 4, "life": 0.3},
        {"op": "shake", "amp": 8, "dur": 0.35},
        {"op": "hitstop", "ms": 80},
        {"op": "debris", "at": "targetFoot", "count": 12},
        clip("blood_splat", "target", 0.0, dy=-8, speed=1.6),
    ],
}
# 参谋 2 and 3
R["mihun_zhen"] = {
    "cast": [
        {"op": "flash", "color": "violet", "alpha": 0.2, "dur": 0.25},
        clip("smoke_screen", "enemies", 0.0, speed=1.2, alpha=0.8, scale=2, extra=True),
        {"op": "grid", "sweep": 0.6, "color": "violet"},
        clip("confused", "eachEnemy", 0.25, dy=-30, speed=1.0, additive=True),
        {"op": "ring", "t": 0.2, "at": "eachEnemy", "color": "violet", "ground": True, "life": 0.5},
        sfx("plan", 0.1),
    ],
}
R["bianpao_qiming"] = {
    "timing": {"walk": 0.0, "windup": 0.6, "recover": 0.35, "stay": True},
    "cast": [
        {"op": "flash", "color": "amber", "alpha": 0.15, "dur": 0.15},
        {"op": "burst", "at": "caster", "count": 12, "colors": ["red", "orange", "amber"], "speed": [60, 160], "angle": [-120, -60], "gravity": 400, "life": [0.3, 0.6], "additive": True},
        sfx("crackle", 0.4),
    ],
    "hit": [
        clip("firework_burst", "target", 0.0, dy=-18, speed=1.7, additive=True),
        clip("small_explosion", "targetFoot", 0.08, speed=2.0),
        {"op": "burst", "at": "target", "count": 12, "colors": ["red", "orange", "cream", "gold"], "speed": [90, 240], "gravity": 380, "life": [0.25, 0.6], "additive": True},
        {"op": "shake", "amp": 3, "dur": 0.15},
        {"op": "stars", "at": "target", "dur": 0.6},
    ],
}
# 会计 2 and 3
R["fenhong"] = {
    "cast": [
        {"op": "flash", "color": "green", "alpha": 0.15, "dur": 0.2},
        sfx("heal", 0.05),
        sfx("coin_rain", 0.25),
        {"op": "rain", "kind": "coin", "dur": 1.0, "rate": 14},
        {"op": "ring", "at": "casterFoot", "color": "lime", "ground": True, "scale": 2, "life": 0.55},
        {"op": "glint", "t": 0.3, "at": "eachAlly", "tone": "gold", "stagger": 0.08, "dy": -14, "scale": 2},
    ],
}
R["suanpan_yixiang"] = {
    "timing": {"walk": 0.0, "windup": 0.5, "recover": 0.35, "stay": True},
    "cast": [
        {"op": "flash", "color": "gold", "alpha": 0.2, "dur": 0.2},
        clip("metal_clang", "caster", 0.3, dy=-16, speed=1.4, additive=True),
        sfx("coin_rain", 0.1),
        {"op": "ring", "at": "casterFoot", "color": "gold", "ground": True, "scale": 3, "life": 0.6},
    ],
    "hit": [
        clip("treasure_glint", "target", 0.0, dy=-22, life=0.7, loopFps=14, additive=True),
        {"op": "burst", "at": "target", "count": 8, "colors": ["gold", "cream"], "speed": [60, 180], "gravity": 300, "life": [0.3, 0.6], "additive": True},
        {"op": "stars", "at": "target", "dur": 1.2},
    ],
}
# legends
R["sig_guandonghu"] = {
    "timing": {"walk": 0.0, "windup": 0.6, "recover": 0.5, "stay": True},
    "cast": [
        {"op": "flash", "color": "red", "alpha": 0.22, "dur": 0.25},
        {"op": "speedlines", "at": "caster", "count": 16, "color": "red", "life": 0.5, "reverse": True},
        {"op": "ring", "at": "casterFoot", "color": "red", "ground": True, "scale": 3, "life": 0.6},
    ],
    "attack": [
        clip("boss_roar_wave", "caster", 0.55, dx=40, dy=10, speed=1.6, additive=True, scale=2),
        {"op": "shockwave", "t": 0.55, "at": "caster", "strength": 1.6},
        {"op": "shake", "t": 0.55, "amp": 9, "dur": 0.45},
        {"op": "hitstop", "t": 0.55, "ms": 90},
        sfx("bass_hit", 0.55),
    ],
    "hit": [
        {"op": "star", "at": "target", "tone": "gold", "scale": 3, "life": 0.26},
        clip("ground_crack_warn", "targetFoot", 0.0, speed=1.8, ground=True),
        {"op": "stars", "at": "target", "dur": 1.3},
        {"op": "debris", "at": "targetFoot", "count": 10},
    ],
}
R["sig_guosanfeng"] = {
    "timing": {"walk": 0.0, "windup": 1.1, "recover": 0.6, "stay": True},
    "cast": GUN_CAST(1.1) + [{"op": "afterimage", "at": "caster", "count": 3, "gap": 12, "life": 0.5, "color": "red"}],
    "attack": gun_attack(1.1),
    "hit": [
        clip("shrapnel_blast", "target", 0.0, dy=-6, speed=2.0, additive=True),
        {"op": "star", "at": "target", "tone": "gold", "scale": 4, "life": 0.3},
        {"op": "shake", "amp": 7, "dur": 0.3},
        {"op": "hitstop", "ms": 70},
        clip("blood_splat", "target", 0.0, dy=-8, speed=1.6),
    ],
}
R["sig_tiesuanpan"] = {
    "timing": {"walk": 0.0, "windup": 0.9, "recover": 0.5, "stay": True},
    "cast": [
        {"op": "flash", "color": "gold", "alpha": 0.3, "dur": 0.3},
        sfx("coin_rain", 0.05),
        {"op": "rain", "t": 0.05, "kind": "coin", "dur": 2.6, "rate": 34},
        {"op": "ring", "at": "casterFoot", "color": "gold", "ground": True, "scale": 3, "life": 0.6},
        clip("treasure_glint", "eachEnemy", 0.15, dy=-26, life=1.6, loopFps=14, additive=True, extra=True),
        {"op": "burst", "at": "caster", "count": 24, "colors": ["gold", "cream", "amber"], "speed": [60, 220], "angle": [-170, -10], "gravity": 260, "life": [0.4, 1.0], "additive": True},
    ],
    "hit": [
        clip("firework_burst", "target", 0.0, dy=-12, speed=1.6, additive=True),
        clip("big_explosion", "targetFoot", 0.1, speed=2.4, additive=True, extra=True),
        {"op": "burst", "at": "target", "count": 12, "colors": ["gold", "cream", "amber"], "speed": [80, 250], "gravity": 380, "life": [0.3, 0.8], "additive": True},
        {"op": "shake", "amp": 5, "dur": 0.2},
    ],
}

# --- S21 recruits ----------------------------------------------------------------------------------------------------
# 铁塔: jumps, comes down with the ground slam; crater, flying rocks, front row stunned
R["sig_tieta"] = {
    "timing": {"walk": 0.0, "windup": 0.55, "recover": 0.6, "stay": True},
    "cast": [
        {"op": "flash", "color": "gold", "alpha": 0.2, "dur": 0.25},
        {"op": "speedlines", "at": "caster", "count": 14, "color": "gold", "life": 0.5, "reverse": True},
        {"op": "ring", "at": "casterFoot", "color": "gold", "ground": True, "scale": 3, "life": 0.6},
        {"op": "aura", "t": 0.1, "at": "caster", "kind": "attack", "color": "gold", "dur": "skill"},
    ],
    "attack": [
        {"op": "hop", "h": 34, "up": 0.24, "down": 0.12},
        sfx("whoosh", 0.05),
        clip("ground_slam", "casterFoot", 0.5, speed=1.5, ground=True, scale=2),
        clip("crater_impact", "casterFoot", 0.5, dx=6, speed=1.4, ground=True, scale=2),
        {"op": "shockwave", "t": 0.5, "at": "casterFoot", "strength": 2.2},
        {"op": "shake", "t": 0.5, "amp": 13, "dur": 0.6},
        {"op": "hitstop", "t": 0.5, "ms": 120},
        sfx("slam_heavy", 0.5),
        {"op": "debris", "t": 0.5, "at": "casterFoot", "count": 18},
        {"op": "puff", "t": 0.5, "at": "casterFoot", "count": 5, "spread": 22},
        {"op": "burst", "t": 0.5, "at": "casterFoot", "count": 16, "colors": ["amber", "cream", "white"], "speed": [90, 240], "angle": [-170, -10], "gravity": 520, "life": [0.3, 0.7], "additive": True},
    ],
    "hit": [
        clip("rock_shatter", "targetFoot", 0.0, speed=1.6, scale=1),
        clip("shockwave_ring", "targetFoot", 0.0, speed=1.8, ground=True),
        {"op": "star", "at": "target", "tone": "gold", "scale": 3, "life": 0.26},
        {"op": "stars", "at": "target", "dur": 1.4},
        {"op": "debris", "at": "targetFoot", "count": 10},
        {"op": "shake", "amp": 6, "dur": 0.25},
    ],
}

# 独眼龙: a pistol in six staccato bursts: red lock-on flicker, then muzzle flash, tracer, casing and impact per shot
R["sig_duyanlong"] = {
    "timing": {"walk": 0.0, "windup": 0.95, "recover": 0.5, "stay": True},
    "cast": [
        sfx("gun_cock", 0.1),
        {"op": "line", "at": "eachEnemy", "t": 0.1, "color": "red", "thick": 1, "draw": 0.2, "life": 0.9, "dashed": True, "fromDx": 14, "fromDy": -4, "end": "lock_on_reticle", "endLife": 0.7, "endScale": 1, "stagger": 0.12},
        {"op": "ring", "at": "casterFoot", "t": 0.1, "color": "red", "ground": True, "life": 0.6},
        {"op": "slowmo", "t": 0.5, "dur": 0.4},
    ],
    "attack": [
        {"op": "gun", "art": "gun_pistol", "life": 1.0, "dx": 9, "dy": -3, "tilt": -3},
        sfx("gun_cock", 0.15),
        {"op": "aura", "at": "caster", "kind": "crit", "color": "red", "dur": "skill"},
        {"op": "flash", "t": 0.9, "color": "red", "alpha": 0.25, "dur": 0.12},
    ],
    "hit": [
        sfx("pistol_shot"),
        {"op": "gun", "art": "gun_pistol", "life": 0.11, "dx": 9, "dy": -3, "kickAt": 0.0, "recoil": 4, "tilt": -3},
        clip("muzzle_flash", "caster", 0.0, dx=21, dy=-3, speed=2.6, additive=True),
        {"op": "beam", "fromDx": 21, "fromDy": -3, "color": "gold", "layers": [[4, "gold", 0.4], [2, "orange", 0.7], [1, "white", 1]], "draw": 0.03, "life": 0.14},
        clip("bullet_impact", "target", 0.0, dy=-4, speed=2.2, additive=True),
        {"op": "burst", "at": "target", "count": 6, "colors": ["white", "gold", "amber"], "speed": [90, 220], "life": [0.1, 0.25], "additive": True, "drag": 3},
        {"op": "burst", "at": "caster", "dx": 8, "dy": -2, "count": 2, "colors": ["gold", "amber"], "speed": [60, 130], "angle": [-150, -60], "gravity": 560, "life": [0.5, 0.9], "size": [2, 2], "floor": True, "bounce": 0.45, "mirror": True},
        {"op": "burst", "t": 0.02, "at": "caster", "dx": 22, "dy": -4, "count": 3, "colors": ["white", "cream"], "speed": [20, 70], "angle": [-40, 10], "life": [0.2, 0.4], "size": [2, 3], "grow": 3, "mirror": True},
        sfx("shell_clink", 0.2),
        {"op": "shake", "amp": 3, "dur": 0.1},
        {"op": "hitstop", "ms": 35},
        clip("blood_splat", "target", 0.0, dy=-8, speed=2.0),
    ],
}

# 猎户: one long breath, a steady laser lane, then a single beam through everything in it and a trail that stays
R["sig_liehu"] = {
    "timing": {"walk": 0.0, "windup": 1.55, "recover": 0.8, "stay": True},
    "cast": [
        sfx("bolt_action", 0.15),
        {"op": "beam", "at": "target", "t": 0.3, "to": "edge", "fromDx": 33, "fromDy": -4, "layers": [[3, "red", 0.25], [1, "red", 1]], "draw": 0.7, "life": 1.9, "dashed": True},
        clip("lock_on_reticle", "target", 0.9, speed=0.9, additive=True, scale=2),
        {"op": "ring", "at": "casterFoot", "t": 0.1, "color": "red", "ground": True, "scale": 2, "life": 0.9},
        {"op": "slowmo", "t": 0.7, "dur": 0.55},
    ],
    "attack": [
        {"op": "gun", "art": "gun_rifle", "life": 1.9, "dx": 10, "dy": -4, "tilt": -4, "kickAt": 1.5, "recoil": 8},
        sfx("bolt_action", 0.05),
        {"op": "aura", "at": "caster", "kind": "crit", "color": "gold", "dur": "skill"},
        {"op": "beam", "at": "target", "t": 0.2, "to": "edge", "fromDx": 33, "fromDy": -4, "layers": [[3, "red", 0.3], [1, "red", 1]], "draw": 0.5, "life": 1.3},
        {"op": "flash", "t": 1.25, "color": "red", "alpha": 0.22, "dur": 0.3},
        {"op": "speedlines", "t": 1.2, "at": "caster", "count": 12, "color": "gold", "life": 0.35, "reverse": True},
        # the shot
        {"op": "flash", "t": 1.5, "color": "white", "alpha": 0.9, "dur": 0.14, "invert": True},
        sfx("rifle_boom", 1.5),
        {"op": "beam", "at": "target", "t": 1.5, "to": "edge", "fromDx": 33, "fromDy": -4, "layers": [[11, "orange", 0.3], [6, "gold", 0.55], [2, "white", 1]], "draw": 0.06, "life": 0.55},
        {"op": "beam", "at": "target", "t": 1.55, "to": "edge", "fromDx": 33, "fromDy": -4, "layers": [[1, "cream", 0.9]], "draw": 0.05, "life": 1.1},
        clip("railgun_shot", "caster", 1.5, dx=40, dy=-4, speed=1.5, additive=True, scale=2),
        clip("muzzle_flash", "caster", 1.5, dx=34, dy=-4, speed=1.6, additive=True, scale=2),
        clip("gunpowder_smoke", "caster", 1.55, dx=30, dy=-4, speed=0.8, alpha=0.9, scale=2),
        clip("shotgun_blast", "caster", 1.5, dx=34, dy=-4, speed=1.8, additive=True),
        {"op": "burst", "t": 1.5, "at": "caster", "dx": 10, "dy": -4, "count": 3, "colors": ["gold", "amber", "cream"], "speed": [70, 160], "angle": [-150, -50], "gravity": 520, "life": [0.7, 1.1], "size": [2, 3], "floor": True, "bounce": 0.45, "mirror": True},
        {"op": "burst", "t": 1.5, "at": "caster", "dx": 34, "dy": -4, "count": 22, "colors": ["white", "cream", "gold", "amber"], "speed": [160, 420], "angle": [-25, 25], "life": [0.1, 0.3], "additive": True, "drag": 3, "mirror": True},
        {"op": "shockwave", "t": 1.5, "at": "caster", "strength": 2.0},
        {"op": "shake", "t": 1.5, "amp": 12, "dur": 0.7},
        {"op": "hitstop", "t": 1.5, "ms": 130},
        sfx("shell_clink", 1.95),
    ],
    "hit": [
        clip("bullet_impact", "target", 0.0, dy=-4, speed=1.8, additive=True, scale=2),
        clip("shrapnel_blast", "target", 0.0, dy=-6, speed=2.0, additive=True),
        clip("blood_splat", "target", 0.0, dy=-8, speed=1.5),
        {"op": "star", "at": "target", "tone": "gold", "scale": 4, "life": 0.3},
        {"op": "speedlines", "at": "target", "count": 8, "color": "gold", "life": 0.3},
        {"op": "shake", "amp": 8, "dur": 0.3},
        {"op": "hitstop", "ms": 80},
    ],
}

# 夜猫子: vanishes, comes out behind the back row, claws through it, vanishes again
R["sig_yemaozi"] = {
    "timing": {"walk": 0.0, "windup": 0.6, "recover": 0.65, "stay": True},
    "cast": [
        {"op": "flash", "color": "indigo", "alpha": 0.3, "dur": 0.3},
        sfx("blink", 0.05),
        {"op": "ring", "at": "casterFoot", "color": "violet", "ground": True, "scale": 2, "life": 0.5},
        {"op": "aura", "at": "caster", "kind": "crit", "color": "violet", "dur": "skill"},
    ],
    "attack": [
        {"op": "afterimage", "at": "caster", "count": 4, "gap": 10, "life": 0.4, "color": "violet"},
        clip("shadow_step", "casterFoot", 0.0, speed=1.6, additive=True),
        {"op": "blink", "t": 0.04, "to": "behind", "hide": 0.1, "behind": 26},
        sfx("blink", 0.04),
        clip("shadow_step", "enemies", 0.16, dx=30, dy=20, speed=1.8, additive=True, scale=1),
        sfx("claw_slash", 0.3),
        sfx("claw_slash", 0.42),
        {"op": "flash", "t": 0.58, "color": "white", "alpha": 0.35, "dur": 0.1},
        {"op": "shake", "t": 0.6, "amp": 6, "dur": 0.3},
        {"op": "hitstop", "t": 0.6, "ms": 80},
        clip("shadow_step", "caster", 1.05, dy=-4, speed=1.8, additive=True),
        {"op": "blink", "t": 1.08, "to": "home", "hide": 0.07},
    ],
    "hit": [
        clip("shadow_claw", "target", 0.0, dy=-8, jx=6, jy=6, speed=1.8, additive=True, scale=2),
        clip("blood_slash", "target", 0.05, dy=-6, speed=1.7),
        clip("blood_splat", "target", 0.1, dy=-8, speed=1.6),
        {"op": "star", "at": "target", "tone": "red", "scale": 3, "life": 0.26},
        {"op": "burst", "at": "target", "count": 10, "colors": ["red", "blood", "violet"], "speed": [70, 200], "gravity": 340, "life": [0.2, 0.5]},
        sfx("claw_slash"),
    ],
}

# 大金链: a fistful of gold over the whole enemy line, coin shafts of light, energy drained
R["sig_dajinlian"] = {
    "timing": {"walk": 0.0, "windup": 0.8, "recover": 0.5, "stay": True},
    "cast": [
        {"op": "flash", "color": "gold", "alpha": 0.28, "dur": 0.3},
        sfx("coin_rain", 0.05),
        {"op": "rain", "t": 0.1, "kind": "coin", "dur": 2.0, "rate": 30},
        {"op": "ring", "at": "casterFoot", "color": "gold", "ground": True, "scale": 3, "life": 0.6},
        {"op": "burst", "at": "caster", "count": 22, "colors": ["gold", "cream", "amber"], "speed": [60, 220], "angle": [-170, -10], "gravity": 260, "life": [0.4, 1.0], "additive": True},
    ],
    "attack": [
        {"op": "swing", "t": 0.3, "dur": 0.25},
        {"op": "burst", "t": 0.5, "at": "caster", "dx": 16, "dy": -10, "count": 20, "colors": ["gold", "cream", "amber"], "speed": [120, 300], "angle": [-35, 15], "gravity": 200, "life": [0.4, 0.8], "additive": True, "mirror": True},
        clip("loot_beam", "eachEnemy", 0.6, dy=24, speed=1.0, additive=True, life=1.4, loopFps=14),
        sfx("coin_rain", 0.55),
    ],
    "hit": [
        clip("firework_burst", "target", 0.0, dy=-12, speed=1.8, additive=True),
        clip("treasure_glint", "target", 0.0, dy=-22, life=0.9, loopFps=14, additive=True),
        {"op": "burst", "at": "target", "count": 12, "colors": ["gold", "cream", "amber"], "speed": [80, 240], "gravity": 380, "life": [0.3, 0.8], "additive": True},
        {"op": "shake", "amp": 3, "dur": 0.15},
    ],
}

# 疯狗: lunges and tears, five bites a beat apart, every one lands somewhere new
R["sig_fenggou"] = {
    "timing": {"walk": 0.22, "windup": 0.05, "recover": 0.5},
    "cast": [
        {"op": "flash", "color": "red", "alpha": 0.22, "dur": 0.2},
        {"op": "speedlines", "at": "caster", "count": 14, "color": "red", "life": 0.45, "reverse": True},
        {"op": "aura", "at": "caster", "kind": "rage", "color": "red", "dur": "skill"},
    ],
    "attack": [
        {"op": "puff", "t": 0.02, "at": "casterFoot", "count": 2, "spread": 8},
        {"op": "trail", "at": "caster", "dur": 0.25, "every": 0.03, "color": "red"},
        sfx("whoosh", 0.02),
    ],
    "hit": [
        clip("shadow_claw", "target", 0.0, dy=-8, jx=9, jy=12, speed=2.0, additive=True, scale=2),
        clip("blood_splat", "target", 0.0, dy=-8, jx=8, jy=10, speed=1.8),
        {"op": "burst", "at": "target", "count": 8, "colors": ["red", "blood", "white"], "speed": [70, 190], "gravity": 340, "life": [0.2, 0.45], "additive": True},
        {"op": "shake", "amp": 3, "dur": 0.12},
        {"op": "hitstop", "ms": 40},
        sfx("claw_slash"),
    ],
}

# 石碾子: rolls through the front row like a roller, shoves it back, plants his feet
R["sig_shinianzi"] = {
    "timing": {"walk": 0.4, "windup": 0.08, "recover": 0.6},
    "cast": [
        {"op": "flash", "color": "ice", "alpha": 0.2, "dur": 0.2},
        {"op": "ring", "at": "casterFoot", "color": "steel", "ground": True, "scale": 2, "life": 0.55},
        {"op": "speedlines", "at": "caster", "count": 10, "color": "white", "life": 0.4, "reverse": True},
    ],
    "attack": [
        {"op": "trail", "at": "caster", "dur": 0.4, "every": 0.04, "color": "steel"},
        {"op": "puff", "t": 0.05, "at": "casterFoot", "count": 3, "spread": 10},
        {"op": "puff", "t": 0.2, "at": "casterFoot", "count": 3, "spread": 10},
        sfx("whoosh", 0.05),
        {"op": "shake", "t": 0.46, "amp": 8, "dur": 0.4},
        sfx("slam_heavy", 0.46),
        clip("ground_slam", "casterFoot", 0.46, dx=10, speed=1.6, ground=True),
    ],
    "hit": [
        clip("shield_bash", "target", 0.0, dx=-18, dy=-6, speed=1.7, additive=False),
        clip("shockwave_ring", "targetFoot", 0.0, speed=1.8, ground=True),
        {"op": "star", "at": "target", "tone": "white", "scale": 3, "life": 0.26},
        {"op": "debris", "at": "targetFoot", "count": 8},
        {"op": "shake", "amp": 5, "dur": 0.2},
        {"op": "hitstop", "ms": 60},
    ],
}

# 炮仗: lights the whole field, firecrackers going off everywhere, then the big one
R["sig_paozhang"] = {
    "timing": {"walk": 0.0, "windup": 0.85, "recover": 0.55, "stay": True},
    "cast": [
        {"op": "flash", "color": "red", "alpha": 0.25, "dur": 0.25},
        sfx("crack_big", 0.05),
        {"op": "ring", "at": "casterFoot", "color": "red", "ground": True, "scale": 3, "life": 0.6},
        {"op": "burst", "at": "caster", "count": 18, "colors": ["red", "orange", "gold", "cream"], "speed": [60, 220], "angle": [-170, -10], "gravity": 280, "life": [0.4, 0.9], "additive": True},
    ] + [clip("small_explosion", "field", 0.1 + i * 0.09, jx=150, jy=55, dy=20, speed=2.2, additive=True) for i in range(7)],
    "attack": [
        {"op": "swing", "t": 0.2, "dur": 0.3},
        {"op": "burst", "t": 0.4, "at": "caster", "dx": 14, "dy": -10, "count": 14, "colors": ["red", "orange", "gold"], "speed": [100, 260], "angle": [-60, 20], "gravity": 260, "life": [0.3, 0.7], "additive": True, "mirror": True},
        clip("cluster_bomb", "enemies", 0.8, dy=48, speed=1.4, additive=True, scale=2),
        clip("barrel_explosion", "enemies", 0.82, dy=40, speed=1.8, additive=True),
        {"op": "flash", "t": 0.82, "color": "white", "alpha": 0.7, "dur": 0.12, "invert": True},
        sfx("crack_big", 0.82),
        sfx("bass_hit", 0.85),
        {"op": "shake", "t": 0.82, "amp": 10, "dur": 0.55},
        {"op": "hitstop", "t": 0.82, "ms": 90},
    ] + [clip("firework_burst", "field", 0.86 + i * 0.07, jx=150, jy=60, dy=-10, speed=1.8, additive=True) for i in range(5)],
    "hit": [
        clip("small_explosion", "target", 0.0, dy=-8, speed=2.0, additive=True),
        clip("firework_burst", "target", 0.0, dy=-14, speed=2.0, additive=True),
        {"op": "burst", "at": "target", "count": 12, "colors": ["red", "orange", "gold", "cream"], "speed": [90, 260], "gravity": 380, "life": [0.3, 0.7], "additive": True},
        {"op": "stars", "at": "target", "dur": 1.0},
        {"op": "shake", "amp": 4, "dur": 0.2},
    ],
}

for sid, rec in R.items():
    rec = {"id": sid, **{k: v for k, v in rec.items() if k != "id"}}
    (OUT / f"{sid}.json").write_text(json.dumps(rec, ensure_ascii=False, indent=1) + "\n")
print("wrote", len(R), "recipes")
