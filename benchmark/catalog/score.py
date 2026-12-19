#!/usr/bin/env python3
"""Compare a prediction against an independent reference for the catalog fixture."""
import argparse
import csv
import json
from collections import Counter
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parent
GROUP = "native_commerce(checkout_eligibility:cart_eligibility)"
EVENTS = {"checkout_on", "checkout_off", "cart_on", "cart_off", "id_changed", "added", "removed"}
EXPLICIT = {
    "TRUE:TRUE": (True, True), "TRUE:FALSE": (True, False),
    "FALSE:TRUE": (False, True), "FALSE:FALSE": (False, False),
    "": (False, True)
}
REMINDER = ("A new native_commerce group replaces the whole old group. "
            "An absent checkout flag defaults to false, and an absent cart flag to true "
            "under these assumptions. A nonblank merchant_item_id takes priority over id.")


def read_products(filename, delimiter):
    """Only the complete composite headers and values used by this fixture."""
    products = {}
    with filename.open("r", encoding="utf-8-sig", newline="") as handle:
        rows = csv.reader(handle, delimiter=delimiter, strict=True)
        header = next(rows, [])
        fields = ("id", GROUP, "merchant_item_id")
        if any(header.count(k) != 1 for k in fields):
            raise ValueError("Expected exactly one of each required catalog column")
        positions = [header.index(k) for k in fields]
        for row in rows:
            if len(row) != len(header):
                raise ValueError(f"Inconsistent column count near line {rows.line_num}")
            key, group, mapping = (row[i] for i in positions)
            if not key or key in products or group not in EXPLICIT:
                raise ValueError(f"Invalid or duplicate product near line {rows.line_num}")
            checkout, cart = EXPLICIT[group]
            products[key] = (checkout, cart, mapping.strip() or key)
    return products


def reference(before, after):
    expected = {}
    for key in sorted(before.keys() | after.keys()):
        if key not in before:
            expected[key] = ["added"]
        elif key not in after:
            expected[key] = ["removed"]
        else:
            a, b = before[key], after[key]
            events = []
            for i, label in enumerate(("checkout", "cart")):
                if a[i] != b[i]:
                    events.append(label + ("_on" if b[i] else "_off"))
            if a[2] != b[2]:
                events.append("id_changed")
            if events:
                expected[key] = events
    return expected


def unique(pairs):
    obj = {}
    for key, val in pairs:
        if key in obj:
            raise ValueError("Duplicate JSON key")
        obj[key] = val
    return obj


def parse(text, cli=False):
    obj = json.loads(text, object_pairs_hook=unique)
    if cli:
        if not isinstance(obj, dict) or not isinstance(obj.get("changes"), list):
            raise ValueError("Expected a Feed Diff report with a changes array")
        try:
            obj = unique((change["id"], change["events"]) for change in obj["changes"])
        except (KeyError, TypeError) as exc:
            raise ValueError("Invalid Feed Diff change") from exc
    if not isinstance(obj, dict):
        raise ValueError("Expected JSON keyed by exact feed ID")
    for key, events in obj.items():
        if (not isinstance(key, str) or not key or not isinstance(events, list) or not events
                or not all(isinstance(event, str) and event in EVENTS for event in events)
                or len(events) != len(set(events))):
            raise ValueError("Use a nonempty array of unique known events for each reported ID")
    return obj


def evaluate(expected, prediction):
    missed = sorted(expected.keys() - prediction.keys())
    false = sorted(prediction.keys() - expected.keys())
    different = sorted(key for key in expected.keys() & prediction.keys()
                       if set(expected[key]) != set(prediction[key]))
    details = {}
    for key in sorted(missed + false + different):
        truth, guess = set(expected.get(key, [])), set(prediction.get(key, []))
        details[key] = {"missing": sorted(truth - guess), "extra": sorted(guess - truth)}
    return {
        "total": len(expected),
        "exact": len(expected) - len(missed) - len(different),
        "missed": len(missed),
        "partial_or_wrong": len(different),
        "false_positives": len(false),
        "missed_ids": missed,
        "partial_or_wrong_ids": different,
        "false_positive_ids": false,
        "missing_events": sum(len(v["missing"]) for v in details.values()),
        "extra_events": sum(len(v["extra"]) for v in details.values()),
        "event_differences": details,
    }


def write_json(name, value):
    (ROOT / name).write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8")


def passed(result):
    return result["exact"] == result["total"] and result["false_positives"] == 0


def build(before, after, expected):
    # Only the baseline calls Node. Neither the labels nor the scoring depend on it.
    baseline = subprocess.run(
        ["node", "../../cli.js", "before.tsv", "after.csv"], cwd=ROOT,
        encoding="utf-8", stdout=subprocess.PIPE, check=True
    )
    methods = {"feed_diff": evaluate(expected, parse(baseline.stdout, cli=True))}
    for name in ("without-reminder", "with-reminder"):
        prediction = parse((ROOT / (name + ".json")).read_text(encoding="utf-8"))
        methods[name.replace("-", "_")] = evaluate(expected, prediction)
    counts = Counter(event for events in expected.values() for event in events)
    results = {
        "version": 1,
        "source": "https://developers.google.com/merchant/ucp/guides/overview/merchant-center#cart-eligibility",
        "rules_checked": "2026-12-19",
        "scope": "Synthetic complete exports. Assume approved listings, eligible products and declared cart capability. Blank commerce group means both flags absent. No live uploads or merchant data.",
        "scoring": "One point per changed ID with the exact event set. Include additions and removals. Report false positive IDs separately.",
        "before": len(before), "after": len(after),
        "matched": len(before.keys() & after.keys()),
        "matched_changed": len(expected) - counts["added"] - counts["removed"],
        "unchanged": len(before.keys() | after.keys()) - len(expected),
        "total": len(expected),
        "event_counts": dict(sorted(counts.items())),
        "trials": {
            "design": "One isolated coding-agent trial in each condition, same assistant family. Access to task.txt, both exports and standard-library tools. Rescoring uses saved outputs. No population estimate.",
            "without_reminder": {"response": "without-reminder.json"},
            "with_reminder": {"response": "with-reminder.json", "additional_instruction": REMINDER}
        },
        "methods": methods,
    }
    write_json("expected.json", expected)
    write_json("results.json", results)
    for name, result in methods.items():
        print(f"{name}: {result['exact']}/{result['total']} exact, "
              f"{result['missed']} missed, {result['partial_or_wrong']} partial or wrong, "
              f"{result['false_positives']} false positive IDs")
    return 0 if passed(methods["feed_diff"]) else 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("prediction", nargs="?", help="JSON prediction file or - for stdin")
    parser.add_argument("--cli-json", action="store_true", help="read the Feed Diff CLI report shape")
    parser.add_argument("--build", action="store_true", help="rebuild the key and recorded results using Node.js")
    parser.add_argument("--before", type=Path, help="alternative before TSV in fixture format")
    parser.add_argument("--after", type=Path, help="alternative after CSV in fixture format")
    args = parser.parse_args()
    if args.build and any([args.prediction, args.cli_json, args.before, args.after]):
        parser.error("--build runs only on the bundled files")
    if not args.build and not args.prediction:
        parser.error("provide a prediction file or use --build")
    if bool(args.before) != bool(args.after):
        parser.error("supply both --before and --after")
    try:
        before = read_products(args.before or ROOT / "before.tsv", "\t")
        after = read_products(args.after or ROOT / "after.csv", ",")
        expected = reference(before, after)
        if args.build:
            return build(before, after, expected)
        text = (sys.stdin.read() if args.prediction == "-"
                else Path(args.prediction).read_text(encoding="utf-8-sig"))
        result = evaluate(expected, parse(text, args.cli_json))
        print(json.dumps(result, indent=2))
        return 0 if passed(result) else 1
    except (ValueError, OSError, csv.Error, subprocess.CalledProcessError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    sys.exit(main())
