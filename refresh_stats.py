"""Public recap counters. Run once for a static build or with --watch beside the preview."""
import argparse
import datetime as dt
import json
import math
import os
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
import socket
import subprocess
import time

OUT = Path(__file__).resolve().with_name("stats.json")
ANALYTICS = "https://api.sogni.ai/v1/analytics/lifetime?keys=usignupAddress,jobCompleteWorker,uloginWorkerAddress"
TOKEN = "https://api.sogni.ai/v1/token/burn"


def read_public(url):
    body = subprocess.check_output(["/usr/bin/curl", "-q", "-fsS", "--max-time", "15", url])
    result = json.loads(body)
    if result["status"] != "success":
        raise ValueError("No current data")
    return result["data"]


def number(value):
    n = float(value)
    if not math.isfinite(n) or n < 0:
        raise ValueError("Invalid metric")
    return n


def network(data, stamp):
    values = {k: int(data[k]) for k in ("usignupAddress", "jobCompleteWorker", "uloginWorkerAddress")}
    if min(values.values()) <= 0:
        raise ValueError("Empty counters")
    return dict(values, asOf=stamp)


def burns(data, previous):
    if not data["available"] or not data["days"]:
        raise ValueError("Burn tracker unavailable")
    end = dt.datetime.fromisoformat(data["indexedThrough"].replace("Z", "+00:00"))
    start = dt.date.fromisoformat(data["startDate"])
    totals, supply = data["totals"], data["supply"]
    # The token feed has a rolling window. Keep earlier daily figures and replace overlaps.
    days = {row[0]: row for row in previous.get("days", [])}
    for row in data["days"]:
        day = dt.date.fromisoformat(row["day"])
        if start <= day <= end.date():
            days[row["day"]] = [row["day"], number(row["usd"]), number(row["burnedSogni"])]
    rows = [days[d] for d in sorted(days) if data["startDate"] <= d <= end.date().isoformat()]
    usd = number(totals["usd"])
    if (len(rows) != (end.date()-start).days+1 or abs(sum(x[1] for x in rows)-usd) > .01):
        raise ValueError("Incomplete daily history or inconsistent total")
    initial = number(supply["initial"])
    burned = number(supply["burnedTotal"])
    fees = number(supply["burnedByNetworkFees"])
    if not 0 < burned < initial or abs(burned-fees-number(totals["burnedSogni"])) > .05:
        raise ValueError("Inconsistent supply")
    return dict(asOf=data["indexedThrough"], days=rows, usd=usd, buys=int(number(totals["buys"])),
                burns=int(number(totals["burns"])), initial=initial, burned=burned, fees=fees)


def refresh():
    state = json.loads(OUT.read_text())
    for name, url in (("network", ANALYTICS), ("burn", TOKEN)):
        try:
            data = read_public(url)
            stamp = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
            fresh = network(data, stamp) if name == "network" else burns(data, state[name])
            if fresh["asOf"] >= state[name]["asOf"]:
                state[name] = fresh
        except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as error:
            print(name, "keeping last verified data:", error, flush=True)
    temp = OUT.with_suffix(f".{os.getpid()}.tmp")
    temp.write_text(json.dumps(state, separators=(",", ":"), allow_nan=False))
    temp.replace(OUT)
    print("Network", state["network"]["asOf"], "Burn", state["burn"]["asOf"], flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--watch", action="store_true", help="Refresh while the local preview is running")
    parser.add_argument("--serve", action="store_true", help="Start a local preview including automatic refresh")
    args = parser.parse_args()
    if args.serve:
        os.chdir(OUT.resolve().parent)
        with ThreadingHTTPServer(("127.0.0.1", 8770), SimpleHTTPRequestHandler) as server:
            def watch():
                while True:
                    refresh()
                    time.sleep(120)
            Thread(target=watch, daemon=True).start()
            print("Preview at http://127.0.0.1:8770/", flush=True)
            server.serve_forever()
        raise SystemExit

    while True:
        if args.watch:
            try:
                with socket.create_connection(("127.0.0.1", 8770), timeout=2):
                    pass
            except OSError:
                break
        refresh()
        if not args.watch:
            break
        time.sleep(120)
