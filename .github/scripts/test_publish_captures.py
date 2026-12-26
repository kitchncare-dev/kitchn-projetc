"""Publication des captures : vrai push vers un dépôt local, faux « gh »."""
import os
import subprocess
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).with_name("publish-captures.sh")
PNG = b"\x89PNG\r\n\x1a\n"

# Rend l'identifiant du commentaire existant s'il y en a un, et note chaque écriture
FAKE_GH = """#!/usr/bin/env bash
case "$*" in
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

    def test_unexpected_files_are_ignored(self) -> None:
        self.add('"><script>.png')
        self.add("texte.png", b"pas une image")
        self.assertEqual(self.publish(), "")


if __name__ == "__main__":
    unittest.main()
