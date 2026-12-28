"""Inspect synthetic evidence, then grade a rotation or incident decision offline."""

import argparse
import json
from pathlib import Path


def rotation(case):
    inventory = case["consumers"]
    observed = case["latest_attempt"]
    if not inventory:
        return "insufficient-evidence"
    missing = False
    for name in inventory:
        attempt = observed.get(name)
        if not attempt or not attempt["fresh"]:
            missing = True
        elif not attempt["success"] or attempt["credential"] != case["replacement"]:
            return "hold"
    return "insufficient-evidence" if missing else "ready"


def exposure(case):
    if case["unauthorized_successful_read"]:
        return "confirmed-access"
    if not case["scope_verified"]:
        return "unknown"
    if not case["reachable_by_exposed_identity"]:
        return "outside-scope"
    if not case["audit_window_complete"]:
        return "unknown"
    return "potential-exposure"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("lesson", choices=("rotation", "exposure"))
    parser.add_argument("case")
    parser.add_argument("--answer", help="Submit a decision to grade")
    args = parser.parse_args()
    path = Path(__file__).parent / "fixtures" / f"credential-{args.lesson}.json"
    cases = json.loads(path.read_text(encoding="utf-8"))
    if args.case not in cases:
        parser.error(f"choose a case from {', '.join(cases)}")
    case = cases[args.case]
    if args.answer is None:
        print(json.dumps(case, indent=2))
        return
    expected = rotation(case) if args.lesson == "rotation" else exposure(case)
    if args.answer != expected:
        parser.exit(1, f"Review the evidence. Expected decision: {expected}\n")
    print(json.dumps({"case": args.case, "decision": expected}))


if __name__ == "__main__":
    main()
