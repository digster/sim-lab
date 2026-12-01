import json
import os
import struct
import time

import numpy as np
import pytest

import simlab


def read_frame(path, buffer):
    with open(path, "rb") as f:
        data = f.read()
    magic, version, width, height, buffers, fmt = struct.unpack_from("<4sIIIII", data)
    size = width * height * 4
    start = 32 + buffer * size
    return (magic, version, width, height, buffers, fmt), data[start : start + size]


def test_header_matches_the_documented_layout(tmp_path):
    assert simlab.HEADER.size == 32
    frames = simlab.FrameFile(str(tmp_path / "f"), 3, 2)
    frames.close()
    header, _ = read_frame(tmp_path / "f", 0)
    assert header == (b"SLFR", 1, 3, 2, 2, 1)
    assert os.path.getsize(tmp_path / "f") == 32 + 2 * 3 * 2 * 4


def test_frames_alternate_buffers_and_announce_them(tmp_path, capsys):
    frames = simlab.FrameFile(str(tmp_path / "f"), 2, 1)
    rgb = np.array([[[255, 0, 0], [0, 255, 0]]], np.uint8)
    assert frames.write(rgb) == 0
    assert frames.write(bytes([9] * 8)) == 1
    lines = capsys.readouterr().out.splitlines()
    assert [json.loads(l) for l in lines] == [{"type": "frame", "buffer": 0}, {"type": "frame", "buffer": 1}]
    _, first = read_frame(tmp_path / "f", 0)
    assert first == bytes([255, 0, 0, 255, 0, 255, 0, 255]), "RGB gains an opaque alpha"
    _, second = read_frame(tmp_path / "f", 1)
    assert second == bytes([9] * 8)


def test_wrong_frames_are_rejected(tmp_path):
    frames = simlab.FrameFile(str(tmp_path / "f"), 2, 2)
    with pytest.raises(ValueError):
        frames.write(np.zeros((3, 2, 3), np.uint8))
    with pytest.raises(TypeError):
        frames.write(np.zeros((2, 2, 3), np.float32))
    with pytest.raises(ValueError):
        frames.write(b"short")


def test_connect_reads_env_and_stdin_messages():
    lines = [
        '{"type":"params","values":{"windSpeed":12}}\n',
        "not json\n",
        '{"type":"pointer","kind":"down","x":3.5,"y":4,"buttons":1}\n',
        '{"type":"pause","paused":true}\n',
    ]
    lab = simlab.connect(stdin=iter(lines), environ={"SIMLAB_PARAMS": '{"windSpeed": 5}', "SIMLAB_WIDTH": "640"})
    assert lab.param("windSpeed") == 5
    assert lab.size == (640, 800)
    deadline = time.time() + 2
    events = []
    while lab.running and time.time() < deadline:
        events += lab.poll()
        time.sleep(0.01)
    assert lab.param("windSpeed") == 12
    assert lab.paused
    assert not lab.running, "stdin ending means quit"
    pointer = [e for e in events if isinstance(e, simlab.PointerEvent)]
    assert pointer == [simlab.PointerEvent("down", 3.5, 4.0, 1, None)]


def test_frames_need_the_env_var(monkeypatch):
    monkeypatch.delenv("SIMLAB_FRAMES", raising=False)
    lab = simlab.connect(stdin=iter([]), environ={})
    with pytest.raises(RuntimeError):
        lab.frames(4, 4)


def test_keys_are_tracked_while_held():
    lines = [
        json.dumps({"type": "key", "kind": "down", "key": "w", "code": "KeyW"}) + "\n",
        json.dumps({"type": "key", "kind": "down", "key": "ArrowLeft", "code": "ArrowLeft", "shift": True}) + "\n",
        json.dumps({"type": "key", "kind": "up", "key": "w", "code": "KeyW"}) + "\n",
    ]
    lab = simlab.connect(stdin=iter(lines), environ={})
    deadline = time.time() + 2
    events = []
    while lab.running and time.time() < deadline:
        events += [e for e in lab.poll() if isinstance(e, simlab.KeyEvent)]
        time.sleep(0.01)
    assert [(e.kind, e.code) for e in events] == [("down", "KeyW"), ("down", "ArrowLeft"), ("up", "KeyW")]
    assert events[1].shift and not events[0].shift
    assert lab.key_down("ArrowLeft") and not lab.key_down("KeyW")


@pytest.mark.skipif(not __import__("shutil").which("ffmpeg"), reason="ffmpeg not installed")
def test_video_clips_appear_only_when_complete(tmp_path, monkeypatch):
    import subprocess

    monkeypatch.setenv("SIMLAB_OUT", str(tmp_path))
    lab = simlab.connect(stdin=iter([]), environ={})
    with lab.video(64, 48, fps=12) as clip:
        for i in range(12):
            clip.write(np.full((48, 64, 3), i * 20, np.uint8))
            assert not (tmp_path / "clip.mp4").exists(), "not before it is complete"
    assert sorted(p.name for p in tmp_path.iterdir()) == ["clip.mp4"]
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_frames"]
        + ["-show_entries", "stream=width,height,nb_read_frames", "-of", "csv=p=0", str(tmp_path / "clip.mp4")],
        capture_output=True,
        text=True,
    )
    assert probe.stdout.strip() == "64,48,12"


def test_video_sizes_must_be_even(tmp_path):
    with pytest.raises(ValueError):
        simlab.VideoWriter(str(tmp_path / "c.mp4"), 63, 48)
