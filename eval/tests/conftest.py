"""Builders for hand-made session logs, labels and datasets with known answers. No real people."""

from __future__ import annotations

import copy
import json
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Any

import pytest

from coach_eval.common import ROOT, config_hash

CONFIG = json.loads((ROOT / "public/config/targets.json").read_text(encoding="utf-8"))
SHA = "0123456789ab"

ANGLE_KEY = {"kneeExtension": "kneeFlexion", "sitToStand": "standProgress", "shoulderRaise": "shoulderElevation"}


def frames(t_end: int, angle=lambda t: 40.0, *, step: int = 100, unreliable=(), reps=(), extra=None, exercise="kneeExtension") -> list[dict[str, Any]]:
    """Frames every `step` ms from 0 to t_end. `unreliable`: (from, to) ms ranges with tracking lost.
    `reps`: frame times at which the repetition count goes up by one."""
    out, rep = [], 0
    for t in range(0, t_end + 1, step):
        ok = not any(a <= t <= b for a, b in unreliable)
        rep += sum(1 for r in reps if r == t)
        angles: dict[str, float | None] = {ANGLE_KEY[exercise]: angle(t) if ok else None}
        if extra and ok:
            angles.update({k: f(t) for k, f in extra.items()})
        elif extra:
            angles.update({k: None for k in extra})
        out.append({"t": float(t), "angles": angles, "state": "active", "trackingOk": ok, "conf": 0.9 if ok else 0.1, "cue": None, "rep": rep})
    return out


def attempt(index: int, t0: float, t1: float, counted: bool, issues=(), peak: float = 10.0) -> dict[str, Any]:
    return {"type": "attempt", "t": t1, "tStart": t0, "index": index, "counted": counted, "peak": peak, "issues": list(issues)}


def cue(rule: str, attempt_index: int | None, onset: float, confirm: float | None = None, shown: float | None = None) -> dict[str, Any]:
    confirm = onset if confirm is None else confirm
    return {"type": "cue", "ruleId": rule, "attemptIndex": attempt_index, "onsetT": onset, "confirmT": confirm, "shownAt": confirm if shown is None else shown}


def make_log(*, exercise="kneeExtension", side="left", frame_rows=None, events=(), clock="trace", git_sha=SHA, config=None) -> dict[str, Any]:
    cfg = copy.deepcopy(CONFIG if config is None else config)
    log: dict[str, Any] = {
        "schemaVersion": 2,
        "app": {"version": "0.0.0", "gitSha": git_sha},
        "config": {"hash": config_hash(cfg), "value": cfg},
        "exercise": exercise,
        "device": {"userAgent": "test", "camera": {"w": 640, "h": 480, "fps": 30}, "clock": clock},
        "model": {"variant": "full", "delegate": "CPU"},
        "calibration": {"t": 0, "baseline": {}},
        "frames": frame_rows if frame_rows is not None else frames(1000, exercise=exercise),
        "events": list(events),
        "observerNote": "",
    }
    if side is not None:
        log["side"] = side
    return log


def as_v3(log: dict[str, Any], *, recording: dict[str, Any] | None = None, spoken_after: float | None = None) -> dict[str, Any]:
    """The same log as the v2 app writes it (session log v3, SPEC R-V8): optional recording and spokenAt."""
    out = copy.deepcopy(log)
    out["schemaVersion"] = 3
    if recording is not None:
        out["recording"] = recording
    if spoken_after is not None:
        for e in out["events"]:
            if e["type"] == "cue":
                e["spokenAt"] = e["shownAt"] + spoken_after
    return out


def as_v4(log: dict[str, Any], *, routine: dict[str, Any] | None = None, **v3: Any) -> dict[str, Any]:
    """The same log as the v3 app writes it (session log v4, SPEC R-W10): an optional routine block."""
    out = as_v3(log, **v3)
    out["schemaVersion"] = 4
    if routine is not None:
        out["routine"] = routine
    return out


def make_labels(video_id: str, *, split="dev", exercise="kneeExtension", side="left", subject="subj-a", consent="consent-a",
                lighting="bright", camera="standard", manual=0, readings=(), attempts=(), assessed_by="therapist") -> dict[str, Any]:
    lab: dict[str, Any] = {
        "schemaVersion": 1, "videoId": video_id, "subjectId": subject, "consentId": consent, "split": split,
        "exercise": exercise, "lighting": lighting, "cameraPosition": camera, "manualRepCount": manual,
        "referenceAngles": [{"tVideo": t, "joint": j, "deg": d, "method": "goniometer"} for t, j, d in readings],
        "therapistAttempts": [{"index": i, "tStart": a, "tEnd": b, "issues": list(iss)} for i, (a, b, iss) in enumerate(attempts)],
    }
    if assessed_by is not None:
        lab["assessedBy"] = assessed_by
    if side is not None:
        lab["side"] = side
    return lab


class DatasetBuilder:
    def __init__(self, root: Path, consents=(("consent-a", "subj-a"), ("consent-b", "subj-b")), **manifest: Any):
        self.root = root
        root.mkdir(parents=True, exist_ok=True)
        self.manifest = {"schemaVersion": 1, "consents": [{"consentId": c, "subjectId": s} for c, s in consents], **manifest}
        self.write_manifest()

    def write_manifest(self) -> None:
        (self.root / "dataset.json").write_text(json.dumps(self.manifest), encoding="utf-8")

    def video(self, labels: dict[str, Any], log: dict[str, Any] | None = None, *, no_log: str | None = None, video_bytes: bytes | None = None) -> Path:
        folder = self.root / labels["split"] / labels["videoId"]
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "labels.json").write_text(json.dumps(labels), encoding="utf-8")
        (folder / "video.webm").write_bytes(video_bytes if video_bytes is not None else f"fake video {labels['videoId']}".encode())
        if log is not None:
            (folder / "log.json").write_text(json.dumps(log), encoding="utf-8")
        if no_log is not None:
            (folder / "no-log.txt").write_text(no_log + "\n", encoding="utf-8")
        return folder


@pytest.fixture
def dataset(tmp_path: Path) -> DatasetBuilder:
    return DatasetBuilder(tmp_path / "ds")


def write_lock(path: Path, *, config=None, git_sha=SHA, **over: Any) -> Path:
    cfg = CONFIG if config is None else config
    lock = {"schemaVersion": 1, "configVersion": cfg["configVersion"], "configHash": config_hash(cfg), "gitSha": git_sha, "tag": "eval-freeze-test", **over}
    path.write_text(json.dumps(lock), encoding="utf-8")
    return path


def node() -> str:
    exe = shutil.which("node")
    if exe is None:
        pytest.fail("node is needed for the cross-language checks (the app's core runs in Node)")
    return exe


def run_node(script: str, data: Any = None) -> str:
    """Runs a Node ES module script from the repository root and returns its stdout. `data`, if given,
    is written as JSON to a temporary file whose path the script gets as process.argv[1]."""
    with tempfile.TemporaryDirectory() as tmp:
        args = []
        if data is not None:
            path = Path(tmp) / "data.json"
            path.write_text(json.dumps(data), encoding="utf-8")
            args.append(str(path))
        r = subprocess.run([node(), "--input-type=module", "-e", script, *args], cwd=ROOT, capture_output=True, text=True, timeout=120)
    assert r.returncode == 0, r.stderr
    return r.stdout
