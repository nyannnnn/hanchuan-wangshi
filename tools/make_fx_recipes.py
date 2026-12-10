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

for sid, rec in R.items():
    rec = {"id": sid, **{k: v for k, v in rec.items() if k != "id"}}
    (OUT / f"{sid}.json").write_text(json.dumps(rec, ensure_ascii=False, indent=1) + "\n")
print("wrote", len(R), "recipes")
