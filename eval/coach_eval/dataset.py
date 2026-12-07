"""The evaluation dataset on disk, and the checks validate_dataset.py and score.py run on it.

Layout (outside git, under data/ by convention; C-4):

    DATASET/
      dataset.json                  consents, and why no volunteer is test-only if none is
      dev/<videoId>/                development recordings (R-E2)
        video.webm|mp4|mov|mkv      the recording
        labels.json                 eval/schemas/labels.schema.json
        trace.json                  from extract
        log.json | no-log.txt       from replay: the session log, or why the set did not start
      test/<videoId>/               held-out test recordings, the same files
      live/                         optional: session logs from live sessions, for feedback delay (AC 21)
"""

from __future__ import annotations

import hashlib
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from .common import (
    APP_CAMERA_SIZE,
    DATASET_SCHEMA,
    LABELS_SCHEMA,
    REFERENCE_JOINTS,
    SIDED,
    EvalError,
    advice_categories,
    load_json,
    schema_problems,
)

SPLITS = ("dev", "test")
VIDEO_EXTENSIONS = {".webm", ".mp4", ".mov", ".mkv", ".m4v", ".avi"}
ALLOWED_TOP = {"dataset.json", "dev", "test", "live", "README.md"}
# "Several sets of each of the three exercises" (R-E1, AC 22), read as at least two.
MIN_SETS_PER_SUBJECT_AND_EXERCISE = 2
# The note the research team writes on provisional labels (docs/recording-protocol.md §6, SPEC O-4b).
# Test labels are the physical therapist's or, with no therapist (SPEC O-4b, decided 2026-12-07), the AI
# labeler's (R-E5, AC 23), so a test label carrying it is refused.
PROVISIONAL_NOTE = "Provisional labels by the research team"
# Who may write a test label's therapistAttempts (labels `assessedBy`; SPEC R-E5, AC 23, O-4b).
TEST_ASSESSORS = ("therapist", "ai")
# The second, independent labeling pass of a take, for label agreement (SPEC R-E5, O-4b). Optional.
SECOND_LABELS = "labels-second.json"
# Fields the second pass must share with the first: it labels the same take.
SAME_IN_SECOND = ("videoId", "subjectId", "consentId", "split", "exercise", "side", "lighting", "cameraPosition")
# R-E6, AC 26: camera positions per exercise in the test split. One lighting condition is enough (SPEC R-E6,
# amended 2026-12-06), and knee extension is tested at its standard side view only (amended 2026-12-07).
MIN_CAMERA_POSITIONS = {"kneeExtension": 1, "sitToStand": 2, "shoulderRaise": 2}
ONLY_CAMERA_POSITION = {"kneeExtension": "standard"}


@dataclass
class Video:
    split: str
    video_id: str
    folder: Path
    labels: dict[str, Any] | None = None
    second_labels: dict[str, Any] | None = None
    log: dict[str, Any] | None = None
    no_log_reason: str | None = None
    video_files: list[Path] = field(default_factory=list)

    @property
    def name(self) -> str:
        return f"{self.split}/{self.video_id}"


@dataclass
class Dataset:
    root: Path
    manifest: dict[str, Any]
    videos: list[Video]

    @property
    def synthetic(self) -> bool:
        return bool(self.manifest.get("synthetic"))

    def split(self, split: str) -> list[Video]:
        return [v for v in self.videos if v.split == split]


def load_dataset(root: Path) -> tuple[Dataset, list[str]]:
    """Reads the dataset. Returns it with the problems found while reading (unreadable or invalid files)."""
    root = Path(root)
    if not root.is_dir():
        raise EvalError(f"no dataset folder at {root}")
    problems: list[str] = []
    manifest: dict[str, Any] = {"schemaVersion": 1, "consents": []}
    mpath = root / "dataset.json"
    if not mpath.exists():
        problems.append("dataset.json is missing")
    else:
        try:
            raw = load_json(mpath, "dataset manifest")
            found = schema_problems(raw, DATASET_SCHEMA)
            problems += [f"dataset.json: {p}" for p in found]
            if not found:
                manifest = raw
        except EvalError as e:
            problems.append(str(e))

    for entry in sorted(root.iterdir()):
        if entry.name not in ALLOWED_TOP and not entry.name.startswith("."):
            problems.append(f"{entry.name}: not part of the dataset layout (expected dataset.json, dev/, test/, live/)")

    videos: list[Video] = []
    for split in SPLITS:
        sdir = root / split
        if not sdir.exists():
            continue
        for folder in sorted(p for p in sdir.iterdir() if not p.name.startswith(".")):
            if not folder.is_dir():
                problems.append(f"{split}/{folder.name}: expected a folder per video")
                continue
            v = Video(split=split, video_id=folder.name, folder=folder)
            v.video_files = sorted(p for p in folder.iterdir() if p.suffix.lower() in VIDEO_EXTENSIONS)
            lpath = folder / "labels.json"
            if lpath.exists():
                try:
                    raw = load_json(lpath, "labels")
                    found = schema_problems(raw, LABELS_SCHEMA)
                    problems += [f"{v.name}/labels.json: {p}" for p in found]
                    if not found:
                        v.labels = raw
                except EvalError as e:
                    problems.append(str(e))
            spath = folder / SECOND_LABELS
            if spath.exists():
                try:
                    raw = load_json(spath, "second labels")
                    found = schema_problems(raw, LABELS_SCHEMA)
                    problems += [f"{v.name}/{SECOND_LABELS}: {p}" for p in found]
                    if not found:
                        v.second_labels = raw
                except EvalError as e:
                    problems.append(str(e))
            log_path = folder / "log.json"
            if log_path.exists():
                try:
                    v.log = load_json(log_path, "session log")
                except EvalError as e:
                    problems.append(str(e))
            no_log = folder / "no-log.txt"
            if no_log.exists():
                v.no_log_reason = no_log.read_text(encoding="utf-8").strip() or "no reason given"
            videos.append(v)
    return Dataset(root=root, manifest=manifest, videos=videos), problems


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def trace_size_problems(v: Video) -> list[str]:
    """A trace must be no larger than the picture the live app asks the camera for (M7, owner decision
    2026-12-06): every take, in both splits, is extracted with `--fit 1280x720`, so the model sees the
    picture size the live app gets whatever size the camera app recorded. A video already that size or
    smaller is extracted as it is."""
    path = v.folder / "trace.json"
    if not path.exists():
        return []
    try:
        size = load_json(path, "pose trace").get("video") or {}
    except (EvalError, AttributeError) as e:
        return [f"{v.name}/trace.json: {e}"]
    w, h = size.get("width"), size.get("height")
    max_w, max_h = APP_CAMERA_SIZE
    if isinstance(w, int) and isinstance(h, int) and (w > max_w or h > max_h):
        return [f"{v.name}/trace.json: extracted at {w}x{h}, larger than the app's camera size {max_w}x{max_h}; extract it again with --fit {max_w}x{max_h} (docs/recording-protocol.md)"]
    return []


def _attempt_problems(lab: dict[str, Any]) -> list[str]:
    """Attempts in time order without overlap, unique indices, and only issues the exercise scores."""
    out: list[str] = []
    ex = lab["exercise"]
    allowed = advice_categories(ex)
    seen_index: set[int] = set()
    prev_end = float("-inf")
    for i, a in enumerate(lab["therapistAttempts"]):
        if a["index"] in seen_index:
            out.append(f"therapistAttempts[{i}]: index {a['index']} repeats")
        seen_index.add(a["index"])
        if a["tEnd"] <= a["tStart"]:
            out.append(f"therapistAttempts[{i}]: tEnd must be after tStart")
        if a["tStart"] < prev_end:
            out.append(f"therapistAttempts[{i}]: starts before the previous attempt ends (attempts are in time order, without overlap)")
        prev_end = max(prev_end, a["tEnd"])
        for c in a["issues"]:
            if c not in allowed:
                out.append(f"therapistAttempts[{i}]: {c} is not an issue the app scores for {ex} (allowed: {', '.join(sorted(allowed))})")
    joints = REFERENCE_JOINTS[ex]
    for i, r in enumerate(lab["referenceAngles"]):
        if r["joint"] not in joints:
            out.append(f"referenceAngles[{i}]: {ex} has no {r['joint']} angle (allowed: {', '.join(joints) or 'none'})")
    return out


def second_label_problems(v: Video) -> list[str]:
    """The second labeling pass labels the same take as labels.json, says who wrote it, and is itself valid."""
    sec, lab = v.second_labels, v.labels
    assert sec is not None and lab is not None
    out = [f"{f} {sec.get(f)!r} differs from labels.json ({lab.get(f)!r})" for f in SAME_IN_SECOND if sec.get(f) != lab.get(f)]
    if "assessedBy" not in sec:
        out.append("no assessedBy: say who wrote the second pass (SPEC O-4b)")
    out += _attempt_problems(sec)
    return [f"{v.name}/{SECOND_LABELS}: {p}" for p in out]


def label_problems(v: Video, synthetic: bool = False) -> list[str]:
    """Checks a label file beyond its schema: folder, exercise-specific joints and issues, attempt times."""
    lab = v.labels
    assert lab is not None
    out: list[str] = []
    ex = lab["exercise"]
    if lab["videoId"] != v.video_id:
        out.append(f"videoId {lab['videoId']!r} differs from its folder name")
    if lab["split"] != v.split:
        out.append(f"split {lab['split']!r} but the video is in {v.split}/ (R-E2)")
    joints = REFERENCE_JOINTS[ex]
    if v.split == "test" and joints and not lab["referenceAngles"]:
        out.append(f"no reference angle measurements for a {ex} test video (AC 23)")
    if v.split == "test" and PROVISIONAL_NOTE.lower() in lab.get("notes", "").lower():
        out.append("provisional research-team labels on a test take; test therapistAttempts must be the physical therapist's or the AI labeler's assessment (R-E5, AC 23, SPEC O-4b)")
    assessors = (*TEST_ASSESSORS, "synthetic") if synthetic else TEST_ASSESSORS
    if v.split == "test" and lab.get("assessedBy") not in assessors:
        found = lab.get("assessedBy")
        out.append(("no assessedBy" if found is None else f"assessedBy {found!r}") + f" on a test take: test therapistAttempts must be assessed by one of {', '.join(assessors)} (R-E5, AC 23, SPEC O-4b)")
    if lab.get("assessedBy") == "synthetic" and not synthetic:
        out.append("assessedBy 'synthetic' is only for a synthetic dataset (the dry run)")
    if v.split == "test" and lab["manualRepCount"] > 0 and not lab["therapistAttempts"]:
        out.append(f"{lab['manualRepCount']} repetition(s) counted by hand but no therapist attempts: the therapist's assessment is missing (AC 23)")
    out += _attempt_problems(lab)
    return [f"{v.name}/labels.json: {p}" for p in out]


def dataset_problems(ds: Dataset, complete: bool = False) -> list[str]:
    """Everything validate_dataset.py checks. `complete` adds the checks for the finished dataset (M8)."""
    out: list[str] = []
    consents = ds.manifest.get("consents", [])
    by_consent: dict[str, str] = {}
    for c in consents:
        if c["consentId"] in by_consent:
            out.append(f"dataset.json: consentId {c['consentId']} is listed twice")
        by_consent[c["consentId"]] = c["subjectId"]

    hashes: dict[str, list[str]] = defaultdict(list)
    ids: dict[str, list[str]] = defaultdict(list)
    for v in ds.videos:
        ids[v.video_id].append(v.split)
        if not v.video_files and not ds.synthetic:
            out.append(f"{v.name}: no video file ({', '.join(sorted(VIDEO_EXTENSIONS))})")
        if len(v.video_files) > 1:
            out.append(f"{v.name}: more than one video file")
        for f in v.video_files:
            hashes[_sha256(f)].append(v.name)
        out += trace_size_problems(v)
        if v.labels is None:
            if not (v.folder / "labels.json").exists():
                out.append(f"{v.name}: no labels.json (AC 23)")
            continue
        out += label_problems(v, ds.synthetic)
        if v.second_labels is not None:
            out += second_label_problems(v)
        subject, consent = v.labels["subjectId"], v.labels["consentId"]
        if consent not in by_consent:
            out.append(f"{v.name}: consentId {consent} is not in dataset.json (AC 22)")
        elif by_consent[consent] != subject:
            out.append(f"{v.name}: consentId {consent} belongs to {by_consent[consent]}, not {subject} (AC 22)")

    # R-E2: development and test recordings are separate.
    for vid, splits in ids.items():
        if len(splits) > 1:
            out.append(f"video ID {vid} is in both dev/ and test/ (R-E2)")
    for names in hashes.values():
        if len(names) > 1:
            out.append(f"the same video file is in {', '.join(names)} (R-E2)")

    labeled = [v for v in ds.videos if v.labels]
    subjects = {s: {v.labels["subjectId"] for v in labeled if v.split == s} for s in SPLITS}  # type: ignore[index]
    test_videos = [v for v in labeled if v.split == "test"]
    if test_videos:
        test_only = subjects["test"] - subjects["dev"]
        if not test_only and not ds.manifest.get("testOnlySubjectReason"):
            out.append("no volunteer appears only in the test set, and dataset.json gives no testOnlySubjectReason (AC 22, R-E1)")

    if complete:
        out += _completeness_problems(labeled, test_videos)
    return out


def _completeness_problems(labeled: list[Video], test_videos: list[Video]) -> list[str]:
    out: list[str] = []
    # No minimum number of volunteers: R-E1 and AC 22 (amended 2026-12-06) accept fewer than planned, with
    # the number in the report. Every volunteer still needs several sets of each exercise.
    all_subjects = {v.labels["subjectId"] for v in labeled}  # type: ignore[index]
    sets: dict[tuple[str, str], int] = defaultdict(int)
    for v in labeled:
        sets[(v.labels["subjectId"], v.labels["exercise"])] += 1  # type: ignore[index]
    for s in sorted(all_subjects):
        for ex in REFERENCE_JOINTS:
            if sets[(s, ex)] < MIN_SETS_PER_SUBJECT_AND_EXERCISE:
                out.append(f"{s}: {sets[(s, ex)]} set(s) of {ex}; several (at least {MIN_SETS_PER_SUBJECT_AND_EXERCISE}) are needed (AC 22)")
    for ex in REFERENCE_JOINTS:
        tv = [v for v in test_videos if v.labels["exercise"] == ex]  # type: ignore[index]
        if not tv:
            out.append(f"no {ex} test videos (AC 24)")
            continue
        positions = {v.labels["cameraPosition"] for v in tv}  # type: ignore[index]
        only = ONLY_CAMERA_POSITION.get(ex)
        if only is not None and positions != {only}:
            out.append(f"{ex} test videos must all be at the {only} camera position, found {', '.join(sorted(positions))} (R-E6, AC 26)")
        elif len(positions) < MIN_CAMERA_POSITIONS[ex]:
            out.append(f"{ex} test videos cover {len(positions)} camera positions ({', '.join(sorted(positions))}); at least {MIN_CAMERA_POSITIONS[ex]} are needed (R-E6, AC 26)")
    return out
