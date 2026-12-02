"""Evaluate fictional deployment proposals against a trusted single-use grant."""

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


if __name__ == "__main__":
    print(json.dumps(exercise(), indent=2))
