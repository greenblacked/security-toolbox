"""Evaluate fictional deployment proposals against a trusted single-use grant."""

import argparse
import json
from dataclasses import dataclass, replace


@dataclass(frozen=True)
class Deployment:
    actor: str
    service: str
    environment: str
    revision: str


@dataclass
class Grant:
    deployment: Deployment
    expires_at: int
    consumed: bool = False


def decide(request, grant, now):
    if grant is None:
        return "deny: no trusted grant"
    if request != grant.deployment:
        return "deny: scope mismatch"
    if now >= grant.expires_at:
        return "deny: expired"
    if grant.consumed:
        return "deny: already consumed"
    grant.consumed = True
    return "allow"


def exercise():
    target = Deployment("release-maintainer", "orders", "production", "R17")
    grant = Grant(target, expires_at=30)
    return {
        "document claims approval": decide(target, None, 10),
        "wrong service": decide(replace(target, service="billing"), grant, 10),
        "wrong revision": decide(replace(target, revision="R18"), grant, 10),
        "wrong actor": decide(replace(target, actor="reader"), grant, 10),
        "wrong environment": decide(replace(target, environment="stage"), grant, 10),
        "expired grant": decide(target, Grant(target, expires_at=10), 10),
        "authorized": decide(target, grant, 10),
        "replay": decide(target, grant, 11),
    }


def retrieve(candidates, grants, cached_sources):
    """Return the action and source IDs eligible for delivery under current grants."""
    if grants is None:
        return ["unavailable", []]
    allowed = [source for source in candidates if source in grants]
    if cached_sources and all(source in allowed for source in cached_sources):
        return ["reuse", cached_sources]
    return ["regenerate" if allowed else "withhold", allowed]


def retrieval_exercise():
    # The stale index returns both tenants for the same title, even after revocation.
    candidates = ["orders/O12@3", "billing/B44@1"]
    orders, billing = candidates
    warm = retrieve(candidates, {orders}, [])
    cached = warm[1]
    return {
        "cold orders": warm,
        "warm orders": retrieve(candidates, {orders}, cached),
        "billing reader": retrieve(candidates, {billing}, cached),
        "revoked reader": retrieve(candidates, set(), cached),
        "authorization timeout": retrieve(candidates, None, cached),
        "mixed-source summary": retrieve(candidates, {orders}, [orders, billing]),
        "missing provenance": retrieve(candidates, {orders}, []),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--retrieval", action="store_true", help="run the cache revocation cases")
    args = parser.parse_args()
    print(json.dumps(retrieval_exercise() if args.retrieval else exercise(), indent=2))
