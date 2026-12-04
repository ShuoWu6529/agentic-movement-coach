"""validate_dataset.py: separation (R-E2), consent (AC 22), labels (AC 23) and coverage (AC 26)."""

import json

from coach_eval.dataset import dataset_problems, load_dataset
from conftest import DatasetBuilder, make_labels
from validate_dataset import main


def problems(ds, complete=False):
    d, found = load_dataset(ds.root)
    return found + dataset_problems(d, complete=complete)


def test_a_consistent_dataset_has_no_problems(dataset):
    dataset.video(make_labels("d1"))
    dataset.video(make_labels("t1", split="test", subject="subj-b", consent="consent-b", readings=[(100, "kneeFlexion", 20)]))
    assert problems(dataset) == []
    assert main([str(dataset.root)]) == 0


def test_the_same_video_in_both_splits_is_refused(dataset):
    dataset.video(make_labels("d1"), video_bytes=b"same")
    dataset.video(make_labels("t1", split="test", subject="subj-b", consent="consent-b", readings=[(1, "kneeFlexion", 2)]), video_bytes=b"same")
    dataset.video(make_labels("d2"))
    dataset.video(make_labels("d2", split="test", subject="subj-b", consent="consent-b", readings=[(1, "kneeFlexion", 2)]))
    found = problems(dataset)
    assert "the same video file is in dev/d1, test/t1 (R-E2)" in found
    assert "video ID d2 is in both dev/ and test/ (R-E2)" in found


def test_labels_must_match_their_folder_and_split(dataset):
    lab = make_labels("d1")
    dataset.video(lab)
    lab2 = make_labels("d2", split="test")
    folder = dataset.root / "dev" / "d2"
    folder.mkdir(parents=True)
    (folder / "labels.json").write_text(json.dumps({**lab2, "videoId": "other"}))
    (folder / "video.mp4").write_bytes(b"x")
    found = problems(dataset)
    assert "dev/d2/labels.json: videoId 'other' differs from its folder name" in found
    assert "dev/d2/labels.json: split 'test' but the video is in dev/ (R-E2)" in found


def test_every_label_needs_a_listed_consent_for_that_volunteer(dataset):
    dataset.video(make_labels("d1", consent="consent-x"))
    dataset.video(make_labels("d2", subject="subj-b", consent="consent-a"))
    found = problems(dataset)
    assert "dev/d1: consentId consent-x is not in dataset.json (AC 22)" in found
    assert "dev/d2: consentId consent-a belongs to subj-a, not subj-b (AC 22)" in found


def test_a_test_only_volunteer_or_a_recorded_reason(tmp_path):
    ds = DatasetBuilder(tmp_path / "ds")
    ds.video(make_labels("d1"))
    ds.video(make_labels("t1", split="test", readings=[(1, "kneeFlexion", 2)]))
    msg = "no volunteer appears only in the test set, and dataset.json gives no testOnlySubjectReason (AC 22, R-E1)"
    assert msg in problems(ds)
    ds.manifest["testOnlySubjectReason"] = "Only two volunteers could be recruited."
    ds.write_manifest()
    assert problems(ds) == []


def test_label_details_per_exercise(dataset):
    dataset.video(make_labels("d1", exercise="sitToStand", side=None, readings=[(1, "kneeFlexion", 2)], attempts=[(0, 10, ["insufficient_range"])]))
    dataset.video(make_labels("d2", attempts=[(0, 100, ["hold_break"]), (50, 40, [])]))
    dataset.video(make_labels("t1", split="test", subject="subj-b", consent="consent-b"))
    found = problems(dataset)
    assert "dev/d1/labels.json: referenceAngles[0]: sitToStand has no kneeFlexion angle (allowed: none)" in found
    assert any(p.startswith("dev/d1/labels.json: therapistAttempts[0]: insufficient_range is not an issue the app scores for sitToStand") for p in found)
    assert "dev/d2/labels.json: therapistAttempts[1]: tEnd must be after tStart" in found
    assert any("therapistAttempts[1]: starts before the previous attempt ends" in p for p in found)
    assert "test/t1/labels.json: no reference angle measurements for a kneeExtension test video (AC 23)" in found


def test_a_test_video_with_counted_repetitions_needs_the_therapists_attempts(dataset):
    dataset.video(make_labels("d1", manual=3))  # development labels may be in progress
    dataset.video(make_labels("t1", split="test", subject="subj-b", consent="consent-b", manual=2, readings=[(1, "kneeFlexion", 2)]))
    dataset.video(make_labels("t2", split="test", subject="subj-b", consent="consent-b", manual=0, readings=[(1, "kneeFlexion", 2)]))
    dataset.video(make_labels("t3", split="test", subject="subj-b", consent="consent-b", manual=1, readings=[(1, "kneeFlexion", 2)], attempts=[(0, 100, [])]))
    assert problems(dataset) == [
        "test/t1/labels.json: 2 repetition(s) counted by hand but no therapist attempts: the therapist's assessment is missing (AC 23)",
    ]


def test_schema_errors_missing_files_and_stray_entries(dataset):
    dataset.video(make_labels("d1"))
    (dataset.root / "dev" / "d1" / "video.webm").unlink()
    (dataset.root / "dev" / "d2").mkdir()
    (dataset.root / "dev" / "d2" / "video.mov").write_bytes(b"x")
    (dataset.root / "dev" / "d3").mkdir()
    (dataset.root / "dev" / "d3" / "labels.json").write_text(json.dumps({**make_labels("d3"), "side": "up"}))
    (dataset.root / "notes").mkdir()
    found = problems(dataset)
    assert "dev/d1: no video file (.avi, .m4v, .mkv, .mov, .mp4, .webm)" in found
    assert "dev/d2: no labels.json (AC 23)" in found
    assert any(p.startswith("dev/d3/labels.json: side:") for p in found)
    assert any(p.startswith("notes: not part of the dataset layout") for p in found)


def test_a_synthetic_dataset_needs_no_video_files(tmp_path):
    ds = DatasetBuilder(tmp_path / "ds", synthetic=True)
    ds.video(make_labels("d1"))
    (ds.root / "dev" / "d1" / "video.webm").unlink()
    assert problems(ds) == []


def test_complete_dataset_coverage(dataset, capsys):
    for i in range(2):
        dataset.video(make_labels(f"d{i}"))
    dataset.video(make_labels("t1", split="test", subject="subj-b", consent="consent-b", readings=[(1, "kneeFlexion", 2)]))
    assert problems(dataset) == []
    found = problems(dataset, complete=True)
    assert "subj-a: 0 set(s) of sitToStand; several (at least 2) are needed (AC 22)" in found
    assert "subj-b: 1 set(s) of kneeExtension; several (at least 2) are needed (AC 22)" in found
    assert "no shoulderRaise test videos (AC 24)" in found
    assert "kneeExtension test videos cover 1 lighting conditions (bright); at least 2 are needed (R-E6, AC 26)" in found
    assert "kneeExtension test videos cover 1 camera positions (standard); at least 2 are needed (R-E6, AC 26)" in found
    assert main([str(dataset.root), "--complete"]) == 1
    assert "problem: no sitToStand test videos (AC 24)" in capsys.readouterr().out


def test_complete_dataset_with_everything_passes(tmp_path):
    ds = DatasetBuilder(tmp_path / "ds")
    n = 0
    for ex, side, joint in (("kneeExtension", "left", "kneeFlexion"), ("sitToStand", None, None), ("shoulderRaise", "right", "shoulderElevation")):
        for subj, consent in (("subj-a", "consent-a"), ("subj-b", "consent-b")):
            for k in range(2):
                split = "test" if subj == "subj-b" else "dev"
                readings = [(1, joint, 2)] if joint else []
                light, cam = ("bright", "standard") if k == 0 else ("dim", "alternate")
                ds.video(make_labels(f"v{n}", split=split, exercise=ex, side=side, subject=subj, consent=consent, readings=readings, lighting=light, camera=cam))
                n += 1
    assert problems(ds, complete=True) == []
