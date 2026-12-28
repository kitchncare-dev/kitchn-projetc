"""Publication des captures et mise à jour de la référence : vrai push vers un dépôt local, faux « gh »."""
import os
import struct
import subprocess
import tempfile
import unittest
import zlib
from pathlib import Path

SCRIPT = Path(__file__).with_name("publish-captures.sh")
PNG = b"\x89PNG\r\n\x1a\n"



def image(marks: int = 0, filter_type: int = 0, size: int = 40) -> bytes:
    """Image grise, dont les `marks` premiers pixels sont noirs, encodée avec le filtre PNG demandé."""
    values = [0 if i < marks else 200 for i in range(size * size) for _ in range(3)]
    stride, packed = size * 3, bytearray()
    for row in range(size):
        packed.append(filter_type)
        for i in range(stride):
            at = row * stride + i
            left = values[at - 3] if i >= 3 else 0
            up = values[at - stride] if row else 0
            corner = values[at - stride - 3] if row and i >= 3 else 0
            paeth = min((left, up, corner), key=lambda value: abs(left + up - corner - value))
            packed.append((values[at] - (0, left, up, (left + up) // 2, paeth)[filter_type]) & 255)
    chunks = ((b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)), (b"IDAT", zlib.compress(bytes(packed))), (b"IEND", b""))
    return PNG + b"".join(struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body)) for kind, body in chunks)


# Rend l'identifiant du commentaire existant s'il y en a un, et note chaque écriture
FAKE_GH = """#!/usr/bin/env bash
case "$*" in
  */pulls*) printf '%s' "$MERGED" ;;
  *--jq*) printf '%s' "$EXISTING" ;;
  *) echo "$*" >> "$LOG"; for a in "$@"; do case "$a" in body=@*) cp "${a#body=@}" "$LOG.body" ;; esac; done ;;
esac
"""


class PublishCaptures(unittest.TestCase):
    def setUp(self) -> None:
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        (self.root / "captures").mkdir()
        (self.root / "bin").mkdir()
        gh = self.root / "bin/gh"
        gh.write_text(FAKE_GH, encoding="utf-8")
        gh.chmod(0o755)
        subprocess.run(["git", "init", "-q", "--bare", self.root / "remote.git"], check=True)

    def add(self, name: str, content: bytes = PNG) -> None:
        (self.root / "captures" / name).write_bytes(content)

    def publish(self, existing: str = "") -> str:
        """Lance le script et rend les écritures faites sur GitHub."""
        log = self.root / "gh.log"
        log.unlink(missing_ok=True)
        subprocess.run(["bash", SCRIPT], check=True, capture_output=True, env={
            "PATH": f"{self.root}/bin:{os.environ['PATH']}", "HOME": str(self.root), "LOG": str(log),
            "GH_TOKEN": "x", "REPO": "org/depot", "NUMBER": "12", "CAPTURES": str(self.root / "captures"),
            "SOURCE": "Commit abc", "RUN_URL": "https://example.com", "EXISTING": existing,
            "CAPTURES_REMOTE": str(self.root / "remote.git")})
        return log.read_text(encoding="utf-8") if log.exists() else ""

    def promote(self, number: str = "12") -> None:
        """Fusion de la PR : ses captures complètent la référence."""
        subprocess.run(["bash", SCRIPT.with_name("promote-captures.sh")], check=True, capture_output=True, env={
            "PATH": f"{self.root}/bin:{os.environ['PATH']}", "HOME": str(self.root), "MERGED": number,
            "GH_TOKEN": "x", "REPO": "org/depot", "COMMIT": "abc", "CAPTURES_REMOTE": str(self.root / "remote.git")})

    def names(self, ref: str) -> list[str]:
        return self.git("ls-tree", "--name-only", f"refs/captures/{ref}").split()

    def git(self, *args: str) -> str:
        return subprocess.run(["git", "-C", self.root / "remote.git", *args], check=True, capture_output=True,
                              text=True).stdout.strip()

    def test_images_are_pushed_outside_branches_and_shown(self) -> None:
        for name in ("1-connexion.png", "2-refus.png", "3-compte.png", "4-hors-ligne.png"):
            self.add(name)
        self.assertIn("repos/org/depot/issues/12/comments", self.publish())
        sha = self.git("rev-parse", "refs/captures/12")
        self.assertEqual(self.git("branch", "--list"), "")
        body = (self.root / "gh.log.body").read_text(encoding="utf-8")
        self.assertIn(f"https://github.com/org/depot/raw/{sha}/1-connexion.png", body)
        self.assertEqual((body.count("<tr>"), body.count("</tr>"), body.count("<img")), (2, 2, 4))

    def test_second_run_updates_the_comment_and_replaces_images(self) -> None:
        self.add("ancien.png")
        self.publish()
        (self.root / "captures/ancien.png").unlink()
        self.add("nouveau.png")
        self.assertIn("-X PATCH repos/org/depot/issues/comments/77", self.publish(existing="77"))
        self.assertEqual(self.git("ls-tree", "--name-only", "refs/captures/12"), "nouveau.png")

    def body(self) -> str:
        return (self.root / "gh.log.body").read_text(encoding="utf-8")

    def test_only_new_or_changed_screens_are_shown(self) -> None:
        for name in ("identique.png", "retouche.png", "modifie.png"):
            self.add(name, image())
        self.publish()
        self.promote()
        self.assertEqual(self.names("dev"), ["identique.png", "modifie.png", "retouche.png"])

        for kind in range(5):  # mêmes pixels, encodés autrement
            self.add("identique.png", image(filter_type=kind))
            self.add("retouche.png", image(marks=20, filter_type=kind))
            self.add("modifie.png", image(marks=400, filter_type=kind))
            self.add("ajoute.png", image())
            self.publish()
            self.assertEqual(self.names("12"), ["ajoute.png", "modifie.png"])
        self.assertIn("ajoute (nouveau)", self.body())
        self.assertIn("modifie (modifié)", self.body())
        self.assertIn("non affichés : 2.", self.body())

        # Fusionnées, elles complètent la référence : la PR suivante n'a plus rien à montrer
        self.promote()
        self.assertEqual(self.names("dev"), ["ajoute.png", "identique.png", "modifie.png", "retouche.png"])
        self.assertEqual(self.publish(), "", "aucun commentaire")

    def test_change_undone_before_the_merge(self) -> None:
        self.add("compte.png", image())
        self.publish()
        self.promote()
        self.add("compte.png", image(marks=400))
        self.publish()
        self.add("compte.png", image())
        self.assertIn("PATCH", self.publish(existing="77"), "l'ancien commentaire ne reste pas faux")
        self.assertNotIn("<table>", self.body())
        before = self.git("rev-parse", "refs/captures/dev")
        self.promote()
        self.assertEqual(self.git("rev-parse", "refs/captures/dev"), before, "capture abandonnée")

    def test_push_without_pull_request(self) -> None:
        self.promote(number="")
        self.assertEqual(self.git("for-each-ref"), "")

    def test_unexpected_files_are_ignored(self) -> None:
        self.add('"><script>.png')
        self.add("texte.png", b"pas une image")
        self.assertEqual(self.publish(), "")


if __name__ == "__main__":
    unittest.main()
