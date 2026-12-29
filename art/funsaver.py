"""Draws the FunSaver: a disposable camera, which is a plastic shell in a printed cardboard sleeve.

python3 art/funsaver.py out.png [width] [samples]
"""
import sys

from studio import *

shell = material("shell", (0.012, 0.012, 0.013), 0, 0.42)
card = material("card", (0.88, 0.33, 0.0), 0, 0.34, coat=0.35)
red = material("red", (0.62, 0.015, 0.012), 0, 0.34, coat=0.35)
cream = material("cream", (0.9, 0.84, 0.68), 0, 0.4)
slab((0, 0, 0), (11.6, 2.9, 5.9), shell, 0.9, 0.3)
# The sleeve goes around the shell, and leaves the ends and the top corners bare.
box((0.1, 0, -0.12), (10.2, 3.06, 5.8), card, 0.12)
box((0.1, 0, -2.2), (10.23, 3.09, 1.3), red, 0.1)
box((0.1, 0, -1.47), (10.24, 3.1, 0.14), cream, 0.03)
# The lens sits in a round window of the sleeve
disc((0.35, -1.56, -0.15), 1.75, 0.16, shell, round_=0.06)
ring((0.35, -1.64, -0.15), 1.72, 0.05, black)
disc((0.35, -1.78, -0.15), 1.3, 0.36, shell, round_=0.1)
for i in range(4):
    ring((0.35, -1.97, -0.15), 1.05 - i * 0.14, 0.035, black)
disc((0.35, -1.96, -0.15), 0.56, 0.05, black, round_=0.02)
coated_glass((0.35, -2.0, -0.15), 0.42)
# The flash: a wide ribbed window with a bright tube behind it
box((3.55, -1.56, 1.35), (2.7, 0.2, 1.75), shell, 0.12)
box((3.55, -1.66, 1.35), (2.36, 0.1, 1.4), material("flash", (0.86, 0.88, 0.9), 0.1, 0.22, coat=1, glow=(1, 1, 1, 0.16)), 0.06)
for i in range(13):
    box((2.5 + i * 0.175, -1.72, 1.35), (0.035, 0.03, 1.34), bright, 0.01)
# The finder, and the button that charges the flash
box((0.35, -1.56, 2.18), (1.5, 0.16, 0.95), shell, 0.09)
box((0.35, -1.64, 2.18), (1.15, 0.06, 0.64), glass, 0.05)
disc((3.55, -1.6, -0.35), 0.42, 0.16, shell, round_=0.05)
disc((3.55, -1.68, -0.35), 0.3, 0.1, red, round_=0.05)
# A band of cream and red beside the lens, where a sleeve has its name
box((-3.1, -1.55, 1.55), (3.0, 0.04, 0.95), red, 0.015)
box((-3.1, -1.55, 0.78), (3.0, 0.04, 0.2), cream, 0.01)
# On top: the shutter button and the wheel that winds the film
box((-3.6, -0.2, 3.0), (1.5, 1.1, 0.16), shell, 0.06)
disc((-3.6, -0.2, 3.12), 0.4, 0.16, material("button", (0.3, 0.3, 0.31), 0, 0.35), "z", 0.06)
disc((4.6, 0.75, 2.95), 0.95, 0.34, shell, "z", 0.05)
for i in range(44):
    a = i * math.pi / 22
    box((4.6 + math.sin(a) * 0.95, 0.75 + math.cos(a) * 0.95, 2.95), (0.05, 0.05, 0.3), black, 0.01)
shoot(sys.argv[1], int((sys.argv[2:] or [1536])[0]), int((sys.argv[3:] or [160])[0]), look_at=(0.1, 0, 0.05), lens=82)
