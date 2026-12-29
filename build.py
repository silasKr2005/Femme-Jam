"""Baut femme-jam.js aus src/ und den Videos in assets/."""
import base64, pathlib

root = pathlib.Path(__file__).parent
code = (root / "src/femme-jam.src.js").read_text(encoding="utf-8")
for name in ("vibe", "idle", "jam", "dance"):
    data = (root / f"assets/{name}.webm").read_bytes()
    code = code.replace(f"__{name.upper()}__", base64.b64encode(data).decode())
(root / "femme-jam.js").write_text(code, encoding="utf-8")
print("femme-jam.js gebaut")
