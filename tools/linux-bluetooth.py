#!/usr/bin/env python3
"""Helps browsers on Linux to connect badges. Keep it running while you use the app, it needs no root.

Some badges damage their first answer after connecting, and Linux drops it. BlueZ needs exactly this
answer, so the connection never gets ready. This script then connects again and sends a request that
does not matter before BlueZ sends its own, so only the answer to that one gets lost.
"""

import ctypes
import json
import os
import re
import shutil
import subprocess
import sys
import time

NAMES = re.compile("LSLED|VBLAB|LED Badge Magic")
UPLOAD = "0000fee0-0000-1000-8000-00805f9b34fb"
DEVICE = "org.bluez.Device1"
AF_BLUETOOTH, SEQPACKET, L2CAP = 31, 5, 0
PUBLIC, RANDOM = 1, 2
# Badges refuse requests to this port, any answer will do.
UNUSED_PORT = 0xF5
WAIT, WAIT_AFTER_HELP = 3.5, 10

libc = ctypes.CDLL(None, use_errno=True)


class Address(ctypes.Structure):
    _fields_ = [
        ("family", ctypes.c_ushort),
        ("port", ctypes.c_ushort),
        ("mac", ctypes.c_uint8 * 6),
        ("channel", ctypes.c_ushort),
        ("kind", ctypes.c_uint8),
    ]


def bluez(path, interface, method):
    command = ["busctl", "--json=short", "call", "org.bluez", path, interface, method]
    done = subprocess.run(command, capture_output=True, text=True)
    return json.loads(done.stdout)["data"] if done.returncode == 0 and done.stdout.strip() else None


def badges():
    objects = bluez("/", "org.freedesktop.DBus.ObjectManager", "GetManagedObjects") or [{}]
    for path, parts in objects[0].items():
        facts = {name: value["data"] for name, value in parts.get(DEVICE, {}).items()}
        if UPLOAD in facts.get("UUIDs", []) or NAMES.match(facts.get("Name", "")):
            yield path, facts


def send_first_request(facts):
    mac = (ctypes.c_uint8 * 6)(*reversed(bytes.fromhex(facts["Address"].replace(":", ""))))
    kind = RANDOM if facts["AddressType"] == "random" else PUBLIC
    here = Address(AF_BLUETOOTH, 0, (ctypes.c_uint8 * 6)(), 0, PUBLIC)
    there = Address(AF_BLUETOOTH, UNUSED_PORT, mac, 0, kind)
    channel = libc.socket(AF_BLUETOOTH, SEQPACKET | os.O_NONBLOCK | os.O_CLOEXEC, L2CAP)
    libc.bind(channel, ctypes.byref(here), ctypes.sizeof(here))
    libc.connect(channel, ctypes.byref(there), ctypes.sizeof(there))
    return channel


def main():
    if not shutil.which("busctl"):
        sys.exit("This needs busctl, which is a part of systemd.")
    print("Ready. Connect the badge in the browser as usual. Ctrl+C ends this.", flush=True)
    waiting, helped = {}, {}
    while True:
        for path, facts in badges():
            name = facts.get("Name", "The badge")
            if not facts.get("Connected"):
                waiting.pop(path, None)
            elif facts.get("ServicesResolved"):
                waiting.pop(path, None)
                if path in helped:
                    os.close(helped.pop(path))
                    print(f"{name} is connected.", flush=True)
            else:
                began = waiting.setdefault(path, time.monotonic())
                if time.monotonic() - began < (WAIT_AFTER_HELP if path in helped else WAIT):
                    continue
                print(f"{name} does not answer, connecting it again ...", flush=True)
                waiting.pop(path)
                bluez(path, DEVICE, "Disconnect")
                if path in helped:
                    os.close(helped.pop(path))
                helped[path] = send_first_request(facts)
        time.sleep(0.4)


try:
    main()
except KeyboardInterrupt:
    print()
