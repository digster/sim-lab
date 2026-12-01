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
import struct
import sys
import threading
from dataclasses import dataclass, field
from typing import Any, Iterable, Iterator

__all__ = ["Program", "FrameFile", "PointerEvent", "KeyEvent", "connect", "HEADER", "MAGIC"]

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
