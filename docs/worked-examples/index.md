# Worked security examples

**Who this is for:** engineers who write or operate a service and want a small, working fix to copy and test. You should be comfortable reading Python and Bash.

Each example shows a common mistake, corrected code, a check, its limits and a source. The code is this guide's own. The linked organisations are credited for the advice only. All data in the examples is synthetic or a published test value. Run each check on your own platform and versions before you rely on it.

**Application code**

1. [Verify a webhook signature on the raw body](#verify-a-webhook-signature-on-the-raw-body)
2. [Send to a user-supplied URL without reaching the internal network](#send-to-a-user-supplied-url-without-reaching-the-internal-network)
3. [Store an upload under a name the server chose](#store-an-upload-under-a-name-the-server-chose)
4. [Write log events as JSON so input cannot forge an entry](#write-log-events-as-json-so-input-cannot-forge-an-entry)
5. [Stop a value from being read as a command option](#stop-a-value-from-being-read-as-a-command-option)
6. [Make a password reset token single use](#make-a-password-reset-token-single-use)
7. [Fix the accepted algorithm when you verify a JWT](#fix-the-accepted-algorithm-when-you-verify-a-jwt)

**Operations**

8. [Alert on any use of a decoy service account](#alert-on-any-use-of-a-decoy-service-account)
9. [Publish a security.txt and fail the build before it expires](#publish-a-securitytxt-and-fail-the-build-before-it-expires)
10. [Read workflow changes that no longer show in the current files](#read-workflow-changes-that-no-longer-show-in-the-current-files)

## Verify a webhook signature on the raw body

The handler parses the JSON first and signs the re-serialised copy, compares with `==`, or accepts a request that has no signature header. Genuine deliveries then fail at random, or forged ones get in.

File `verify_webhook.py`:

```python
# verify_webhook.py (Python 3.11+, standard library)
import hashlib
import hmac


def is_genuine(secret: bytes, raw_body: bytes, header: str | None) -> bool:
    """Check X-Hub-Signature-256 against the exact bytes received."""
    if not secret:
        raise ValueError("webhook secret is not configured")
    if not header:
        return False
    expected = "sha256=" + hmac.new(secret, raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected.encode(), header.encode("utf-8", "replace"))


# GitHub's published test vector, not a real secret.
SECRET = b"It's a Secret to Everybody"
GOOD = "sha256=757107ea0eb2509fc211221cce984b8a37570b6d7586c22c46f4379c8b043e17"
assert is_genuine(SECRET, b"Hello, World!", GOOD)
assert not is_genuine(SECRET, b"Hello, World! ", GOOD)  # one byte changed
assert not is_genuine(SECRET, b"Hello, World!", None)  # header missing
print("OK")
```

**Check it:** run `python3 verify_webhook.py` and expect `OK`. Then, on a test endpoint, send one delivery without the signature header and expect status 401. The function returns `False`; your handler must turn that into the 401.

**Limits:** GitHub signs only the body, so a valid signature does not stop a replay. The `X-GitHub-Delivery` header is not signed either. Make the action behind the webhook idempotent, which means a repeated delivery changes nothing the second time.

**Source:** GitHub Docs, [Validating webhook deliveries](https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries), for the comparison advice and the test values. OWASP Cheat Sheet Series, [Webhook Security](https://cheatsheetseries.owasp.org/cheatsheets/Webhook_Security_Cheat_Sheet.html), for verifying the raw body and rejecting a missing signature.

## Send to a user-supplied URL without reaching the internal network

The code resolves the host, sees a public address, then hands the original URL to an HTTP client. The client resolves the name again and may get an internal address, or it follows a redirect to one.

File `safe_fetch.py`:

```python
# safe_fetch.py (Python 3.11+, standard library)
import http.client
import ipaddress
import socket
import ssl
from urllib.parse import urlsplit

GLOBAL_V6 = ipaddress.ip_network("2000::/3")
SIX_TO_FOUR = ipaddress.ip_network("2002::/16")


def is_public(text: str) -> bool:
    ip = ipaddress.ip_address(text)
    if ip.version == 6:
        if ip.ipv4_mapped:
            ip = ip.ipv4_mapped
        elif ip not in GLOBAL_V6 or ip in SIX_TO_FOUR:
            return False  # also drops NAT64 and link-local forms
    return ip.is_global and not ip.is_multicast


def public_address(host: str) -> str:
    found = {row[4][0] for row in socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)}
    if not found or not all(is_public(ip) for ip in found):
        raise ValueError("destination is not a public address")
    return min(found)


class PinnedHTTPS(http.client.HTTPSConnection):
    """Connect to the address that was checked; keep the name for TLS and Host."""

    def __init__(self, host: str, address: str) -> None:
        self._tls = ssl.create_default_context()
        self._address = address
        super().__init__(host, 443, timeout=5, context=self._tls)

    def connect(self) -> None:
        raw = socket.create_connection((self._address, 443), self.timeout)
        self.sock = self._tls.wrap_socket(raw, server_hostname=self.host)


def deliver(url: str, body: bytes) -> int:
    parts = urlsplit(url)
    if parts.scheme != "https" or not parts.hostname or parts.port not in (None, 443):
        raise ValueError("only https on port 443 is allowed")
    if parts.username is not None or parts.password is not None:
        raise ValueError("credentials in the URL are not allowed")
    conn = PinnedHTTPS(parts.hostname, public_address(parts.hostname))
    try:
        path = (parts.path or "/") + (f"?{parts.query}" if parts.query else "")
        conn.request("POST", path, body, {"Content-Type": "application/json"})
        return conn.getresponse().status  # http.client never follows a redirect
    finally:
        conn.close()
```

**Check it:** save the test below beside the module and run `python3 test_safe_fetch.py`. Expect 3 tests to pass. No network is needed.

File `test_safe_fetch.py`:

```python
import socket
import unittest
from unittest import mock

import safe_fetch


class SafeFetchTest(unittest.TestCase):
    def test_blocked_addresses(self) -> None:
        for ip in (
            "127.0.0.1",
            "10.0.0.5",
            "169.254.169.254",
            "224.0.0.1",
            "::1",
            "fd00:ec2::254",
            "::ffff:169.254.169.254",
            "64:ff9b::a9fe:a9fe",
        ):
            with self.subTest(ip=ip):
                self.assertFalse(safe_fetch.is_public(ip))
        self.assertTrue(safe_fetch.is_public("8.8.8.8"))

    def test_one_private_answer_blocks_the_name(self) -> None:
        rows = [
            (socket.AF_INET, socket.SOCK_STREAM, 6, "", (ip, 443)) for ip in ("8.8.8.8", "10.0.0.5")
        ]
        with (
            mock.patch("socket.getaddrinfo", return_value=rows),
            mock.patch("socket.create_connection") as connect,
        ):
            with self.assertRaises(ValueError):
                safe_fetch.deliver("https://hooks.example.org/x", b"{}")
            connect.assert_not_called()

    def test_plain_http_is_refused(self) -> None:
        with self.assertRaises(ValueError):
            safe_fetch.deliver("http://hooks.example.org/", b"{}")


if __name__ == "__main__":
    unittest.main()
```

**Limits:** use an allow-list of hosts when the destinations are known. Keep an egress rule at the network as a second control. This client connects directly and ignores proxy settings. The timeout applies to each socket operation, not to the whole request. The [address checks table](/skills/security-review/class-checks/) lists what to ask in a code review.

**Source:** OWASP Cheat Sheet Series, [Server-Side Request Forgery Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html).

## Store an upload under a name the server chose

The upload handler trusts the client's file name and `Content-Type` and writes into a directory the web server serves. A crafted name or type can overwrite a file or be served as active content.

File `store_upload.py`:

```python
# store_upload.py (Python 3.11+, standard library)
import os
import uuid
from pathlib import Path
from typing import BinaryIO

MAX_BYTES = 5 * 1024 * 1024
SIGNATURES = {b"\x89PNG\r\n\x1a\n": ".png", b"%PDF-": ".pdf"}


def store_upload(stream: BinaryIO, root: Path) -> Path:
    """Save an allowed upload under a name the server chose."""
    data = stream.read(MAX_BYTES + 1)  # never trust Content-Length
    if len(data) > MAX_BYTES:
        raise ValueError("file is too large")
    suffix = next((s for magic, s in SIGNATURES.items() if data.startswith(magic)), None)
    if suffix is None:
        raise ValueError("file type is not allowed")
    target = root / f"{uuid.uuid4().hex}{suffix}"
    fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "wb") as out:
        out.write(data)
    return target


if __name__ == "__main__":
    import io
    import tempfile

    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        saved = store_upload(io.BytesIO(b"\x89PNG\r\n\x1a\nsample"), root)
        assert saved.parent == root and saved.suffix == ".png"
        for bad in (b"plain text", b"%PDF-" + b"0" * MAX_BYTES):
            try:
                store_upload(io.BytesIO(bad), root)
            except ValueError:
                continue
            raise AssertionError("a bad upload was accepted")
        assert list(root.iterdir()) == [saved]
    print("OK")
```

**Check it:** run `python3 store_upload.py` and expect `OK`. It accepts one sample, refuses a wrong type and an oversized file, and confirms that nothing else was written. In the real service, confirm that `root` is outside the web root and that a download goes through a handler that checks access.

**Limits:** the first bytes do not prove that a file is harmless. Scan it, or re-encode images, before other people open it. When you serve a stored file, send the content type the server chose, `X-Content-Type-Options: nosniff` and `Content-Disposition: attachment`, and prefer a separate host name for user files.

**Source:** OWASP Cheat Sheet Series, [File Upload](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html).

## Write log events as JSON so input cannot forge an entry

User input is put into a plain-text log line. A line break in the user name then creates a second entry that looks real, and responders trust it. The same habit often writes tokens to the log.

File `json_log.py`:

```python
# json_log.py (Python 3.11+, standard library)
import io
import json
import logging

FIELDS = ("user", "outcome", "request_id")  # allow-list: other extra fields are dropped


class JsonLines(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        event = {
            "time": self.formatTime(record),
            "level": record.levelname,
            "event": record.getMessage(),
        }
        event.update({k: str(getattr(record, k)) for k in FIELDS if hasattr(record, k)})
        return json.dumps(event)  # escapes CR, LF and other control characters


buffer = io.StringIO()
handler = logging.StreamHandler(buffer)
handler.setFormatter(JsonLines())
log = logging.getLogger("auth")
log.addHandler(handler)
log.propagate = False

# The user name tries to add a second, fake log entry.
name = "alice\n2026-01-01 INFO login ok user=admin"
log.warning("login_failed", extra={"user": name, "outcome": "denied", "token": "sample"})

lines = buffer.getvalue().splitlines()
assert len(lines) == 1
event = json.loads(lines[0])
assert event["user"] == name and "token" not in event
print("OK")
```

**Check it:** run `python3 json_log.py` and expect `OK`. Then send the same user name to a test login page and confirm that the log platform shows one event.

**Limits:** the allow-list covers only the extra fields. Keep the message a fixed event name, because a secret inside the message text would still be written. This short formatter also leaves out exception details. See [Secrets](/secrets/) for keeping credentials out of code and logs.

**Source:** OWASP Cheat Sheet Series, [Logging](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html).

## Stop a value from being read as a command option

The code avoids the shell and is assumed to be safe. The program still reads a value that starts with a hyphen as an option, which can change what the command does.

File `search_term.py`:

```python
# search_term.py (Python 3.11+, needs grep)
import subprocess
import tempfile
from pathlib import Path


def count_matches(term: str, path: Path) -> int:
    """Count lines that contain term. The caller must not choose path."""
    if not term or len(term) > 100 or "\n" in term or "\0" in term:
        raise ValueError("invalid search term")
    done = subprocess.run(
        ["grep", "-c", "-F", "-e", term, "--", str(path.resolve())],
        capture_output=True,
        text=True,
        timeout=5,
        check=False,
    )
    if done.returncode > 1:  # 0 is a match, 1 is no match, 2 is an error
        raise RuntimeError("search failed")
    return int(done.stdout)


with tempfile.TemporaryDirectory() as tmp:
    notes = Path(tmp) / "notes.txt"
    notes.write_text("run it with --version\nplain line\n", encoding="utf-8")

    # No shell is used, yet grep still reads the value as an option.
    unsafe = subprocess.run(
        ["grep", "-c", "--version", str(notes)], capture_output=True, text=True, check=False
    )
    assert unsafe.stdout.strip() != "1"

    assert count_matches("--version", notes) == 1
    assert count_matches("; id", notes) == 0
print("OK")
```

**Check it:** run `python3 search_term.py` and expect `OK`. The unsafe call prints grep's version instead of a count, while the safe call finds the text. For your own command, add a test that passes a harmless option such as `--version` as the value and expects it to be treated as data.

**Limits:** here `-e` makes grep read the term as a pattern, and `--` ends option parsing before the path. Both are conventions, not guarantees, so check each program's manual. Prefer a library call when one exists. The [injection checks](/skills/security-review/class-checks/) cover this in a code review.

**Source:** OWASP Cheat Sheet Series, [OS Command Injection Defense](https://cheatsheetseries.owasp.org/cheatsheets/OS_Command_Injection_Defense_Cheat_Sheet.html).

## Make a password reset token single use

The reset token is stored in plain text, works more than once, or is checked in one query and marked as used in another. A database leak or two parallel requests can then reset an account.

File `reset_token.py`:

```python
# reset_token.py (Python 3.11+, SQLite 3.35+ for RETURNING)
import hashlib
import secrets
import sqlite3
import time

TTL_SECONDS = 15 * 60


def digest(token: str) -> str:
    # A fast hash is enough here only because the token is 256 random bits.
    return hashlib.sha256(token.encode()).hexdigest()


def issue(db: sqlite3.Connection, user_id: int, now: float) -> str:
    token = secrets.token_urlsafe(32)
    with db:
        db.execute("DELETE FROM reset WHERE user_id = ?", (user_id,))
        db.execute(
            "INSERT INTO reset VALUES (?, ?, ?)", (digest(token), user_id, now + TTL_SECONDS)
        )
    return token  # goes into the email only, never into a log


def redeem(db: sqlite3.Connection, token: str, now: float) -> int | None:
    """Return the user ID once. DELETE makes a second or parallel use fail."""
    with db:
        row = db.execute(
            "DELETE FROM reset WHERE digest = ? AND expires > ? RETURNING user_id",
            (digest(token), now),
        ).fetchone()
    return row[0] if row else None


db = sqlite3.connect(":memory:")
db.execute("CREATE TABLE reset (digest TEXT PRIMARY KEY, user_id INTEGER, expires REAL)")
now = time.time()
first = issue(db, 7, now)
second = issue(db, 7, now)
assert redeem(db, first, now) is None  # replaced by the newer token
assert db.execute("SELECT digest FROM reset").fetchone()[0] != second
assert redeem(db, second, now) == 7
assert redeem(db, second, now) is None  # single use
late = issue(db, 7, now)
assert redeem(db, late, now + TTL_SECONDS + 1) is None  # expired
print("OK")
```

**Check it:** run `python3 reset_token.py` and expect `OK`. Then, in a test environment, request a reset for a known and an unknown address and compare the status, body and response time. They should not reveal which account exists. The code does not end sessions. End them in your service after a successful reset, then confirm that an old session no longer works. Build the link from a configured host name, never from the `Host` header.

**Limits:** the 15-minute lifetime is an example value, not an OWASP figure. SHA-256 is this guide's choice for a token made of 256 random bits. Never use a fast hash like this for passwords or short codes.

**Source:** OWASP Cheat Sheet Series, [Forgot Password](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html), for random, stored securely, single use and expiring tokens, consistent messages and the `Host` header.

## Fix the accepted algorithm when you verify a JWT

The verifier accepts whatever algorithm the token header names, or checks the signature but not the audience and expiry. A token made for another service, or signed another way, can then be accepted.

File `verify_token.py`:

```python
# verify_token.py (Python 3.11+; tested with PyJWT 2.15.0 and cryptography 50.0.1)
import datetime as dt

import jwt  # PyJWT with the "crypto" extra
from cryptography.hazmat.primitives.asymmetric import ec

ISSUER = "https://id.example.org"
AUDIENCE = "orders-api"


def verify(token: str, public_key: ec.EllipticCurvePublicKey) -> dict:
    return jwt.decode(
        token,
        public_key,
        algorithms=["ES256"],  # fixed in code, never read from the token header
        issuer=ISSUER,
        audience=AUDIENCE,
        options={"require": ["exp", "iss", "aud", "sub"]},
    )


key = ec.generate_private_key(ec.SECP256R1())
exp = dt.datetime.now(dt.timezone.utc) + dt.timedelta(minutes=5)
claims = {"iss": ISSUER, "aud": AUDIENCE, "sub": "user-1", "exp": exp}
assert verify(jwt.encode(claims, key, algorithm="ES256"), key.public_key())["sub"] == "user-1"

rejected = {
    "other algorithm": jwt.encode(claims, "0" * 64, algorithm="HS256"),
    "unsigned": jwt.encode(claims, None, algorithm="none"),
    "other audience": jwt.encode(claims | {"aud": "billing-api"}, key, algorithm="ES256"),
    "no expiry": jwt.encode(
        {k: v for k, v in claims.items() if k != "exp"}, key, algorithm="ES256"
    ),
}
for name, token in rejected.items():
    try:
        verify(token, key.public_key())
    except jwt.InvalidTokenError:
        continue
    raise AssertionError(f"accepted: {name}")
print("OK")
```

**Check it:** in a virtual environment, install `PyJWT[crypto]` from your pinned requirements, run `python3 verify_token.py` and expect `OK`. Keep the four rejected cases as regression tests in your service. The key is generated for the test and never stored.

**Limits:** this proves who issued the token and for whom. The service still has to decide what that user may do. Load the public key from configuration or from the issuer's published key set at a fixed address, never from a URL or key inside the token. A valid token stays valid until it expires, so keep lifetimes short. See [API authorization and tenant isolation](/labs/api-authorization/) for that step and [CI identity claims](/labs/ci-identity/) for claims in CI tokens.

**Source:** OWASP Cheat Sheet Series, [JSON Web Token](https://cheatsheetseries.owasp.org/cheatsheets/JSON_Web_Token_Cheat_Sheet.html), for fixing the accepted algorithm and refusing unsigned tokens. The required issuer, audience and expiry checks are this guide's addition.

## Alert on any use of a decoy service account

A decoy service account is one that no real workload uses, so any use of it is a warning. It goes wrong when the decoy holds a real role and becomes a risk itself, or when the alert matches only successful calls made by the account and misses denied calls and attempts to impersonate it.

File `decoy_alert.py`:

```python
# decoy_alert.py (Python 3.11+). Reads one JSON audit event per line.
import json
import sys

DECOY_EMAIL = "backup-export@example-project.iam.gserviceaccount.com"
DECOY_ID = "100000000000000000001"  # the account's numeric unique ID


def touches_decoy(event: dict) -> bool:
    """True when the decoy is the caller or the target, whether allowed or denied."""
    text = json.dumps(event).lower()
    return DECOY_EMAIL in text or DECOY_ID in text


def main() -> int:
    hits = [e for e in (json.loads(line) for line in sys.stdin if line.strip()) if touches_decoy(e)]
    for event in hits:
        print("PAGE decoy used:", event.get("insertId", "unknown"))
    return 1 if hits else 0


if __name__ == "__main__":
    sys.exit(main())
```

File `decoy_roles.sh` (needs Bash and `jq`, read-only). Run `chmod +x decoy_roles.sh`, then pipe the project IAM policy into it as the usage line shows.

```bash
#!/usr/bin/env bash
set -Eeuo pipefail
# Usage: gcloud projects get-iam-policy PROJECT_ID --format=json | ./decoy_roles.sh DECOY_EMAIL
member="serviceAccount:${1:?usage: decoy_roles.sh DECOY_EMAIL}"
roles="$(jq -er --arg m "$member" \
  'if (.bindings | type) == "array" then [.bindings[] | select(.members | index($m)) | .role] | join(",") else error("no bindings in input") end')"
if [[ -n "$roles" ]]; then
  printf 'FAIL: decoy holds %s\n' "$roles" >&2
  exit 1
fi
echo "OK: no direct project role"
```

Before use, change `DECOY_EMAIL` to your decoy's address and `DECOY_ID` to its numeric unique ID.

**Check it:** save these synthetic events and run `python3 decoy_alert.py < events.jsonl` with the sample values unchanged. Expect `a2` and `a3` to page, `a1` to stay quiet, and exit code 1.

File `events.jsonl`:

```json
{"insertId":"a1","protoPayload":{"authenticationInfo":{"principalEmail":"deploy@example-project.iam.gserviceaccount.com"},"resourceName":"projects/example-project"}}
{"insertId":"a2","protoPayload":{"status":{"code":7},"authenticationInfo":{"principalEmail":"backup-export@example-project.iam.gserviceaccount.com"},"resourceName":"projects/example-project"}}
{"insertId":"a3","protoPayload":{"authenticationInfo":{"principalEmail":"user@example.org"},"resourceName":"projects/-/serviceAccounts/100000000000000000001"}}
```

Then, in a sandbox project, make one authorised attempt to use the decoy and confirm that the alert reaches the on-call queue. Do not grant it a role to make the test pass.

**Limits:** the sample events are simplified. Google Cloud's [service account audit log examples](https://docs.cloud.google.com/iam/docs/audit-logging/examples-service-accounts) show the account's email address, and some events also use its numeric unique ID, for example in `resourceName`. Keep both values in case a real event carries only one. Confirm the shape of a denied call with a real one before you rely on the match. `decoy_roles.sh` sees only direct roles in the project policy. It does not see group, folder or organisation grants, roles granted on a single resource such as a bucket, or grants to broad principals such as all authenticated users. Data Access logs are off by default for most Google Cloud services. Token creation is a Data Access event. The [Service Account Credentials audit logging page](https://docs.cloud.google.com/iam/docs/audit-logging/audit-logging-iamcreds) says these logs are on by default for methods such as `GenerateAccessToken`, while the examples page says you must enable them. Do not rely on either statement. Include an attempt to create a token for the decoy in the sandbox test above, and confirm that it reaches your alert. The matcher also fires on administration of the decoy itself, such as creating it. See [logging and detection](/gcp/#logging-and-detection) and the [detection engineering](/skills/detection-engineering/) skill.

**Source:** CISA, [advisory AA24-057A](https://www.cisa.gov/news-events/cybersecurity-advisories/aa24-057a), for creating canary service accounts and watching for their use. The code is this guide's own.

## Publish a security.txt and fail the build before it expires

A `security.txt` file tells a researcher how to report a problem. A team publishes it once and forgets it. The `Expires` date passes, or a subdomain never had a copy, and the researcher has no trusted contact.

File `.well-known/security.txt`, served at `https://example.org/.well-known/security.txt`. Replace the `example.org` addresses with your own and set your own `Expires` date.

```text
Contact: mailto:security@example.org
Contact: https://example.org/security/report
Policy: https://example.org/security/policy
Preferred-Languages: en
Expires: 2027-06-30T23:59:00Z
```

File `check_security_txt.py`, which checks an unsigned file:

```python
# check_security_txt.py (Python 3.11+, standard library)
import datetime as dt
import sys
from pathlib import Path

WARN_DAYS = 30


def problems(text: str, now: dt.datetime) -> list[str]:
    """Check an unsigned security.txt file."""
    fields: dict[str, list[str]] = {}
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        name, sep, value = line.partition(":")
        if not sep:
            return [f"malformed line: {raw!r}"]
        fields.setdefault(name.strip().lower(), []).append(value.strip())
    found = []
    contacts = fields.get("contact", [])
    if not contacts or not all(c.startswith(("mailto:", "https://", "tel:")) for c in contacts):
        found.append("Contact must be present and use mailto:, https:// or tel:")
    if len(fields.get("expires", [])) != 1:
        return found + ["exactly one Expires field is required"]
    try:
        expires = dt.datetime.fromisoformat(fields["expires"][0])
    except ValueError:
        return found + ["Expires is not a valid date and time"]
    if expires.tzinfo is None:
        return found + ["Expires needs a time zone, for example Z"]
    if expires <= now + dt.timedelta(days=WARN_DAYS):
        found.append(f"Expires has passed or is less than {WARN_DAYS} days away")
    return found


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("usage: check_security_txt.py FILE")
    issues = problems(
        Path(sys.argv[1]).read_text(encoding="utf-8"), dt.datetime.now(dt.timezone.utc)
    )
    print("\n".join(issues) or "OK")
    sys.exit(1 if issues else 0)
```

**Check it:** run `python3 check_security_txt.py .well-known/security.txt` and expect `OK`. Change the year in a copy to 2025 and expect exit code 1. After a deploy, run `curl -fsS https://example.org/.well-known/security.txt -o security.txt` with your own host name, check the downloaded copy, and repeat for each public host name. Run the check on a schedule as well, because the date can pass without a commit. Send a test message to the contact address to prove that someone reads it.

**Limits:** the 30-day warning is this guide's choice. The script covers only the `Contact` and `Expires` fields and is not a full validator. [RFC 9116](https://www.rfc-editor.org/rfc/rfc9116.html), which defines the format, requires at least one `Contact` and exactly one `Expires`, and requires web addresses to use `https://`. It also recommends an `Expires` date less than a year ahead, which the script does not check. The script accepts only `mailto:`, `https://` and `tel:` contacts, which is stricter than the RFC.

**Source:** CISA, [security.txt: A Simple File with Big Value](https://www.cisa.gov/news-events/news/securitytxt-simple-file-big-value).

## Read workflow changes that no longer show in the current files

After a suspected CI compromise, the team reads only the current workflow files. An injected step that was later reverted leaves no difference there. A search with `--since` can also miss it, because the person who makes a commit chooses its dates.

File `workflow_history.sh` (needs Bash and Git 2.31 or later, read-only):

```bash
#!/usr/bin/env bash
# workflow_history.sh (Bash and Git 2.31 or later, read-only)
set -Eeuo pipefail
# List changes under .github/workflows and .github/actions that KNOWN_GOOD
# does not contain, on every ref in this clone.
base="$(git rev-parse --verify --end-of-options "${1:?usage: workflow_history.sh KNOWN_GOOD_COMMIT}^{commit}")"
if [[ "$(git rev-parse --is-shallow-repository)" == "true" ]]; then
  echo "shallow clone: history is incomplete" >&2
  exit 2
fi
git --no-pager log --all --full-history --diff-merges=first-parent --patch \
  --format='%n== %H%nauthor    %an <%ae> %aI%ncommitter %cn <%ce> %cI%nsubject   %s' \
  --not "$base" -- .github/workflows .github/actions
```

**Check it:** in a throwaway repository, commit a workflow file and note the commit as `KNOWN_GOOD`. Add a comment line to the workflow and commit it with the author and committer dates set to 2020, then revert that commit. `git diff KNOWN_GOOD HEAD` is empty, and `git log --since='1 day ago' -- .github/workflows` does not show the backdated commit. After `chmod +x workflow_history.sh`, run the script by its path from inside that repository with `KNOWN_GOOD` as the argument. It shows both commits with their changes.

**Limits:** choose a commit you trust from before the suspected window. Names and dates in a commit are claims, so compare them with the platform audit log and the merge record. A deleted branch or a force-pushed commit may be missing from your clone. The script reads only `.github/workflows` and `.github/actions`. It does not show changes to scripts, build files or package manifests that a workflow runs, or to reusable workflows and actions kept in other repositories. Pull request refs are not in a normal clone either. Empty output is not proof that CI was untouched. Confirm the minimum Git version for `--diff-merges=first-parent` in the Git documentation if your Git is old. See [GitHub Actions](/github/) for prevention and [leak response](/skills/secret-rotation/leak-response/) for the credentials a workflow could reach.

**Source:** CISA, [Supply Chain Compromises Impact Nx Console and GitHub Repositories](https://www.cisa.gov/news-events/alerts/2026/05/28/supply-chain-compromises-impact-nx-console-and-github-repositories), for auditing workflow files and contributor activity. The Git method is this guide's own.

## What to do first

1. Find the places where your service accepts webhooks, user-supplied URLs, uploads or tokens. Pick the one an outsider can reach.
2. Copy its example, run the check, then add the rejected cases to your own tests.
3. Publish `security.txt` for each public host name and schedule the check.
4. Before an incident, record a known good commit and try the workflow history script on your repository.
5. Create a decoy account in a sandbox first, and give it no roles.

## What this page does not cover

These are ten narrow fixes, not a review of a whole service. The page leaves out authorisation design, session management, rate limiting, dependency and container scanning, and incident response. The code is a starting point: it has no framework wiring, deployment configuration or monitoring. Use [pipeline security gates](/pipeline-security/) to run checks on every change and [red, blue, and purple teams](/teams/) to plan exercises.
