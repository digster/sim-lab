"""Sim Lab helper for Python programs.

A Python algorithm with ``runtime = "native"`` and ``output = "frames"``
uses it like this::

    import numpy as np
    import simlab

    lab = simlab.connect()
    frames = lab.frames(640, 400)
    while lab.running:
        lab.poll()                      # params, pointer, pause, quit
        image = np.zeros((400, 640, 3), np.uint8)
        frames.write(image)             # shows it in the output pane

The contract is in ``docs/native-programs.md``: parameters arrive in
``SIMLAB_PARAMS`` and as JSON lines on stdin, frames go into the file at
``SIMLAB_FRAMES`` (a 32-byte header and two RGBA8 buffers), and a
``{"type":"frame","buffer":N}`` line on stdout says which buffer is ready.
"""

from __future__ import annotations

import json
import mmap
import os
import queue
import shutil
import struct
import subprocess
import sys
import threading
from dataclasses import dataclass, field
from typing import Any, Iterable, Iterator

__all__ = [
    "Program",
    "FrameFile",
    "VideoWriter",
    "PointerEvent",
    "KeyEvent",
    "connect",
    "encode_png",
    "decode_png",
    "load_png",
    "HEADER",
    "MAGIC",
]

MAGIC = b"SLFR"
VERSION = 1
BUFFERS = 2
FORMAT_RGBA8 = 1
#: magic, version, width, height, buffers, format, 8 reserved bytes
HEADER = struct.Struct("<4sIIIII8x")


def _emit(message: dict[str, Any]) -> None:
    """Writes one protocol line to stdout and flushes it."""
    sys.stdout.write(json.dumps(message, separators=(",", ":")) + "\n")
    sys.stdout.flush()


@dataclass
class KeyEvent:
    """A key going down or up while the output pane has focus.

    ``key`` is the character or key name (``"a"``, ``"A"``, ``"ArrowLeft"``);
    ``code`` the physical key whatever the keyboard layout (``"KeyA"``,
    ``"ArrowLeft"``, ``"Space"``), which is what to use for controls.
    """

    kind: str  # down | up
    key: str
    code: str
    repeat: bool = False
    shift: bool = False
    ctrl: bool = False
    alt: bool = False
    meta: bool = False


@dataclass
class PointerEvent:
    """Pointer input in frame pixels (top-left origin)."""

    kind: str  # down | move | up | leave | wheel
    x: float
    y: float
    buttons: int = 0
    delta: float | None = None


class FrameFile:
    """The double-buffered frame file the app reads frames from."""

    def __init__(self, path: str, width: int, height: int) -> None:
        if width <= 0 or height <= 0:
            raise ValueError(f"frame size must be positive, got {width}x{height}")
        self.width, self.height = width, height
        self._bytes = width * height * 4
        size = HEADER.size + self._bytes * BUFFERS
        fd = os.open(path, os.O_RDWR | os.O_CREAT, 0o600)
        try:
            os.ftruncate(fd, size)
            self._map = mmap.mmap(fd, size)
        finally:
            os.close(fd)
        self._map[: HEADER.size] = HEADER.pack(MAGIC, VERSION, width, height, BUFFERS, FORMAT_RGBA8)
        self._next = 0

    def write(self, image: Any) -> int:
        """Writes one frame and tells the app. Returns the buffer used.

        ``image`` is a ``(height, width, 4)`` or ``(height, width, 3)`` uint8
        array (NumPy or anything with ``tobytes``), or ``width * height * 4``
        bytes of RGBA. Values are display-ready (sRGB-encoded).
        """
        data = _rgba_bytes(image, self.width, self.height)
        buffer = self._next
        start = HEADER.size + buffer * self._bytes
        self._map[start : start + self._bytes] = data
        self._next = (self._next + 1) % BUFFERS
        _emit({"type": "frame", "buffer": buffer})
        return buffer

    def close(self) -> None:
        self._map.close()


class VideoWriter:
    """Writes frames into a clip that Sim Lab plays on a loop (``output = "video"``).

    For simulations too slow to watch live: render every frame first, as long
    as that takes, and the app plays the result. Frames are the same as for
    :meth:`FrameFile.write`. The clip is written to ``<path>.partial`` and
    renamed on :meth:`close`, so the app never plays half a file; a newer
    clip (a re-render) replaces the one playing. Needs ffmpeg.

    Use it as a context manager::

        with lab.video(640, 360, fps=30) as clip:
            for i in range(120):
                clip.write(render(i))
    """

    def __init__(self, path: str, width: int, height: int, fps: float = 30.0) -> None:
        if width <= 0 or height <= 0 or width % 2 or height % 2:
            raise ValueError(f"video size must be positive and even, got {width}x{height}")
        ffmpeg = shutil.which("ffmpeg")
        if not ffmpeg:
            raise RuntimeError("ffmpeg is needed to write video output (brew install ffmpeg)")
        self.width, self.height, self.frames = width, height, 0
        self._path, self._partial = path, path + ".partial"
        encoders = subprocess.run([ffmpeg, "-hide_banner", "-encoders"], capture_output=True, text=True).stdout
        codec = ["-c:v", "libx264", "-crf", "18"] if " libx264 " in encoders else ["-c:v", "mpeg4", "-q:v", "2"]
        self._proc = subprocess.Popen(
            [ffmpeg, "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba"]
            + ["-video_size", f"{width}x{height}", "-framerate", str(fps), "-i", "-"]
            # sRGB frames, converted and tagged as HD video so players show the same colours.
            + ["-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p"]
            + ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"]
            + codec
            + ["-movflags", "+faststart", "-f", "mp4", self._partial],
            stdin=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )

    def write(self, image: Any) -> None:
        """Appends one frame: ``(height, width, 3 or 4)`` uint8, or RGBA bytes."""
        assert self._proc.stdin is not None
        self._proc.stdin.write(_rgba_bytes(image, self.width, self.height))
        self.frames += 1

    def close(self) -> None:
        """Finishes the clip and hands it to the app."""
        assert self._proc.stdin is not None
        self._proc.stdin.close()
        errors = self._proc.stderr.read().decode(errors="replace") if self._proc.stderr else ""
        if self._proc.wait() != 0 or self.frames == 0:
            if os.path.exists(self._partial):
                os.remove(self._partial)
            raise RuntimeError(f"the clip was not written: {errors.strip() or 'no frames'}")
        os.replace(self._partial, self._path)

    def __enter__(self) -> "VideoWriter":
        return self

    def __exit__(self, kind: Any, error: Any, trace: Any) -> None:
        if kind is None:
            self.close()
        else:
            self._proc.kill()
            self._proc.wait()
            if os.path.exists(self._partial):
                os.remove(self._partial)


def encode_png(image: Any, width: int | None = None, height: int | None = None) -> bytes:
    """An RGBA PNG of ``image``: a ``(height, width, 3 or 4)`` uint8 array, or
    RGBA bytes with ``width`` and ``height``. Needs only the standard library
    (zlib), so programs need not depend on Pillow."""
    import struct as _struct
    import zlib

    shape = getattr(image, "shape", None)
    if shape is not None:
        height, width = int(shape[0]), int(shape[1])
    if not width or not height:
        raise ValueError("give the size of raw RGBA bytes")
    data = bytes(_rgba_bytes(image, width, height))
    stride = width * 4
    # Each row starts with filter type 0 (none).
    raw = b"".join(b"\x00" + data[y * stride : (y + 1) * stride] for y in range(height))

    def chunk(kind: bytes, body: bytes) -> bytes:
        return _struct.pack(">I", len(body)) + kind + body + _struct.pack(">I", zlib.crc32(kind + body) & 0xFFFFFFFF)

    header = _struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b"")


_PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
# PNG colour type -> channels, for the 8-bit layouts decode_png reads.
_PNG_CHANNELS = {0: 1, 4: 2, 2: 3, 6: 4}


def decode_png(data: bytes) -> Any:
    """A ``(height, width, 4)`` uint8 RGBA NumPy array from PNG bytes.

    Reads 8-bit greyscale, grey with alpha, RGB and RGBA images that are not
    interlaced: what image editors and Sim Lab itself write. Like
    :func:`encode_png` it needs only the standard library (zlib) and NumPy.
    Rows filtered with "none", "sub" or "up" are undone with NumPy; "average"
    and "Paeth" rows byte by byte, which takes about a second per megapixel.
    """
    import zlib

    import numpy as np

    if data[:8] != _PNG_SIGNATURE:
        raise ValueError("not a PNG file")
    header = None
    compressed = []
    pos = 8
    while pos + 8 <= len(data):
        (length,) = struct.unpack(">I", data[pos : pos + 4])
        kind = data[pos + 4 : pos + 8]
        body = data[pos + 8 : pos + 8 + length]
        if kind == b"IHDR":
            header = struct.unpack(">IIBBBBB", body)
        elif kind == b"IDAT":
            compressed.append(body)
        elif kind == b"IEND":
            break
        pos += 12 + length
    if header is None:
        raise ValueError("PNG has no IHDR chunk")
    width, height, depth, color, _, _, interlace = header
    channels = _PNG_CHANNELS.get(color)
    if depth != 8 or channels is None or interlace:
        raise ValueError(f"unsupported PNG layout (bit depth {depth}, colour type {color}, interlace {interlace})")

    stride = width * channels
    raw = np.frombuffer(zlib.decompress(b"".join(compressed)), np.uint8).reshape(height, stride + 1)
    out = np.empty((height, stride), np.uint8)
    previous = np.zeros(stride, np.uint8)
    for y in range(height):
        kind, line = int(raw[y, 0]), raw[y, 1:]
        if kind == 0:  # none
            row = line.copy()
        elif kind == 1:  # sub: each byte adds the one a pixel to its left
            sums = np.cumsum(line.reshape(width, channels), axis=0, dtype=np.uint32)
            row = (sums & 255).astype(np.uint8).reshape(stride)
        elif kind == 2:  # up: adds the byte above (uint8 wraps like the spec)
            row = line + previous
        elif kind in (3, 4):
            row = _unfilter_bytewise(kind, line, previous, channels)
        else:
            raise ValueError(f"unknown PNG filter type {kind} in row {y}")
        out[y] = row
        previous = row

    image = out.reshape(height, width, channels)
    if channels == 4:
        return image
    alpha = image[:, :, 1:2] if channels == 2 else np.full((height, width, 1), 255, np.uint8)
    rgb = image[:, :, :3] if channels == 3 else np.repeat(image[:, :, :1], 3, axis=2)
    return np.concatenate([rgb, alpha], axis=2)


def _unfilter_bytewise(kind: int, line: Any, previous: Any, bpp: int) -> Any:
    """Undoes the "average" (3) or "Paeth" (4) filter of one row: each byte
    depends on the one just decoded to its left, so this runs byte by byte."""
    import numpy as np

    cur = bytearray(line.tobytes())
    up = previous.tobytes()
    for i in range(len(cur)):
        a = cur[i - bpp] if i >= bpp else 0
        b = up[i]
        if kind == 3:
            cur[i] = (cur[i] + ((a + b) >> 1)) & 255
        else:
            c = up[i - bpp] if i >= bpp else 0
            p = a + b - c
            pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
            predictor = a if pa <= pb and pa <= pc else (b if pb <= pc else c)
            cur[i] = (cur[i] + predictor) & 255
    return np.frombuffer(bytes(cur), np.uint8)


def load_png(path: str | os.PathLike[str]) -> Any:
    """Reads a PNG file into a ``(height, width, 4)`` uint8 array (see
    :func:`decode_png`): a picture the experiment shares, for example
    ``simlab.load_png("../shared/street.png")``."""
    with open(path, "rb") as f:
        return decode_png(f.read())


def _rgba_bytes(image: Any, width: int, height: int) -> bytes | memoryview:
    shape = getattr(image, "shape", None)
    if shape is not None:
        import numpy as np  # Only needed for arrays.

        array = np.asarray(image)
        if array.dtype != np.uint8:
            raise TypeError(f"frames must be uint8, got {array.dtype}")
        if array.shape[:2] != (height, width):
            raise ValueError(f"frame is {array.shape[1]}x{array.shape[0]}, expected {width}x{height}")
        if array.ndim == 3 and array.shape[2] == 3:
            alpha = np.full((height, width, 1), 255, np.uint8)
            array = np.concatenate([array, alpha], axis=2)
        elif not (array.ndim == 3 and array.shape[2] == 4):
            raise ValueError(f"frames must have 3 or 4 channels, got shape {array.shape}")
        return np.ascontiguousarray(array).tobytes()
    data = memoryview(image).cast("B")
    if len(data) != width * height * 4:
        raise ValueError(f"expected {width * height * 4} bytes of RGBA, got {len(data)}")
    return data


@dataclass
class Program:
    """The running program's view of Sim Lab."""

    params: dict[str, Any] = field(default_factory=dict)
    size: tuple[int, int] = (1280, 800)
    paused: bool = False
    running: bool = True
    #: Physical keys (``KeyEvent.code``) held down.
    keys: set[str] = field(default_factory=set)
    _inbox: "queue.Queue[dict[str, Any]]" = field(default_factory=queue.Queue, repr=False)

    def frames(self, width: int, height: int) -> FrameFile:
        """The frame file, sized ``width`` x ``height``."""
        path = os.environ.get("SIMLAB_FRAMES")
        if not path:
            raise RuntimeError("SIMLAB_FRAMES is not set: run this program from Sim Lab")
        return FrameFile(path, width, height)

    def video(self, width: int, height: int, fps: float = 30.0, name: str = "clip.mp4") -> VideoWriter:
        """A clip in ``$SIMLAB_OUT`` the app plays on a loop (``output = "video"``)."""
        out = os.environ.get("SIMLAB_OUT")
        if not out:
            raise RuntimeError("SIMLAB_OUT is not set: run this program from Sim Lab")
        return VideoWriter(os.path.join(out, name), width, height, fps)

    def image(self, image: Any, name: str = "image.png") -> str:
        """Shows a still (``output = "image"``): writes ``image`` (as for
        ``FrameFile.write``) as a PNG into ``$SIMLAB_OUT``. The file is
        written under another name and renamed, so the app never reads half
        of it; writing the same name again replaces the picture (a program
        that refines an image can call this as often as it likes). Returns
        the path."""
        out = os.environ.get("SIMLAB_OUT")
        if not out:
            raise RuntimeError("SIMLAB_OUT is not set: run this program from Sim Lab")
        path = os.path.join(out, name)
        partial = path + ".partial"
        with open(partial, "wb") as f:
            f.write(encode_png(image))
        os.replace(partial, path)
        return path

    def param(self, name: str, default: Any = None) -> Any:
        return self.params.get(name, default)

    def key_down(self, code: str) -> bool:
        """Whether the physical key ``code`` (``"KeyW"``, ``"ArrowLeft"``) is held."""
        return code in self.keys

    def poll(self) -> list[Any]:
        """Messages since the last call, without blocking.

        Updates ``params``, ``size``, ``paused`` and ``running`` first, and
        returns pointer input as :class:`PointerEvent` (other messages as
        dicts).
        """
        events: list[Any] = []
        while True:
            try:
                message = self._inbox.get_nowait()
            except queue.Empty:
                return events
            events.append(self._apply(message))

    def _apply(self, message: dict[str, Any]) -> Any:
        kind = message.get("type")
        if kind == "params":
            self.params = dict(message.get("values", {}))
        elif kind == "pause":
            self.paused = bool(message.get("paused"))
        elif kind == "surface":
            self.size = (int(message["width"]), int(message["height"]))
        elif kind == "quit":
            self.running = False
        elif kind == "key":
            event = KeyEvent(
                kind=message["kind"],
                key=message.get("key", ""),
                code=message.get("code", ""),
                repeat=bool(message.get("repeat", False)),
                shift=bool(message.get("shift", False)),
                ctrl=bool(message.get("ctrl", False)),
                alt=bool(message.get("alt", False)),
                meta=bool(message.get("meta", False)),
            )
            if event.kind == "down":
                self.keys.add(event.code)
            else:
                self.keys.discard(event.code)
            return event
        elif kind == "pointer":
            return PointerEvent(
                kind=message["kind"],
                x=float(message["x"]),
                y=float(message["y"]),
                buttons=int(message.get("buttons", 0)),
                delta=message.get("delta"),
            )
        return message


def read_messages(lines: Iterable[str]) -> Iterator[dict[str, Any]]:
    """Parses control lines; malformed ones are reported and skipped."""
    for line in lines:
        line = line.strip()
        if not line:
            continue
        try:
            message = json.loads(line)
        except json.JSONDecodeError as error:
            print(f"simlab: ignoring control line ({error}): {line}", file=sys.stderr)
            continue
        if isinstance(message, dict):
            yield message


def connect(stdin: Iterable[str] | None = None, environ: dict[str, str] | None = None) -> Program:
    """Reads the environment and starts listening for messages on stdin.

    ``stdin`` and ``environ`` exist for tests.
    """
    env = os.environ if environ is None else environ
    try:
        params = json.loads(env.get("SIMLAB_PARAMS", "{}"))
    except json.JSONDecodeError:
        params = {}
    size = (int(env.get("SIMLAB_WIDTH", 1280)), int(env.get("SIMLAB_HEIGHT", 800)))
    program = Program(params=params if isinstance(params, dict) else {}, size=size)

    def pump() -> None:
        for message in read_messages(sys.stdin if stdin is None else stdin):
            program._inbox.put(message)
        # Stdin closed: the app is gone, or wants us to stop.
        program._inbox.put({"type": "quit"})

    threading.Thread(target=pump, name="simlab-stdin", daemon=True).start()
    return program
