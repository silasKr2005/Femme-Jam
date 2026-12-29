"""GIF -> transparentes WebM. Braucht ffmpeg.
  python make_webm.py loop.gif                 (GIF ist schon transparent)
  python make_webm.py loop.gif --key 00ff00    (einfarbigen Hintergrund entfernen)
"""
import argparse, subprocess

p = argparse.ArgumentParser()
p.add_argument("gif")
p.add_argument("--key", help="Hintergrundfarbe als Hex, z.B. ffffff")
p.add_argument("--tolerance", type=float, default=0.1)
p.add_argument("-o", "--out", default="femme.webm")
a = p.parse_args()

filters = ["format=rgba"]
if a.key:
    filters.append(f"colorkey=0x{a.key}:{a.tolerance}:0.05")
filters.append("scale=trunc(iw/2)*2:trunc(ih/2)*2")
filters.append("format=yuva420p")

subprocess.run(["ffmpeg", "-y", "-i", a.gif, "-vf", ",".join(filters),
                "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-auto-alt-ref", "0",
                "-b:v", "0", "-crf", "30", "-an", a.out], check=True)
print("Fertig:", a.out)
