"""Verify a Synapse PostgreSQL backup, then repair one proven cursor at a time."""

import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import time

import repair as runtime
import restore_cursors as stages

ROOT = Path("/srv/csm-messaging")
DB_CLIENT = "sha256:9a8afca54e7861fd90fab5fdf4c42477a6b1cb7d293595148e674e0a3181de15"
NETWORK = "csm-messaging_default"

PG_DUMP = """
umask 077
IFS= read -r PGHOST
IFS= read -r PGPORT
IFS= read -r PGUSER
IFS= read -r PGDATABASE
IFS= read -r PGPASSWORD
cat > /tmp/ca.crt
export PGHOST PGPORT PGUSER PGDATABASE PGPASSWORD
export PGSSLMODE=verify-full PGSSLROOTCERT=/tmp/ca.crt PGCONNECT_TIMEOUT=5
exec pg_dump --no-password --format=custom --lock-wait-timeout=5s
"""

CLIENT_TAIL = """
import json,sys,tempfile,psycopg2
body=json.load(sys.stdin)
with tempfile.NamedTemporaryFile(mode="w",suffix=".crt") as ca:
 ca.write(body["ca"]);ca.flush()
 with psycopg2.connect(**body["args"],sslmode="verify-full",sslrootcert=ca.name,
                       connect_timeout=5,application_name="cop-synapse-cursors",
                       options="-c statement_timeout=5000 -c lock_timeout=3000") as connection:
  connection.set_session(readonly=body["action"] != "apply",isolation_level="REPEATABLE READ")
  with connection.cursor() as cur:
   if body["action"] == "apply":
    result=apply_stage(cur,body["stage"],body["expected"],forget_on_leave=body["forgetOnLeave"])
   else:
    result=observe(cur)
    result["dbBytes"]=query(cur,"SELECT pg_database_size(current_database())")[0][0]
 print("COP_SEQUENCE_RECEIPT "+json.dumps({"applied":body["action"] == "apply","result":result}))
"""


def docker(*args, body=None, timeout=25):
    p = subprocess.run(["docker", *args], input=body, capture_output=True, timeout=timeout)
    if p.returncode:
        raise RuntimeError(f"CURSOR_DOCKER_{args[0].upper()}_FAILED")
    return p.stdout


def configure_client():
    root = Path(__file__).resolve().parent
    plan = (root / "plan_remaining.py").read_text()
    helpers = (root / "restore_cursors.py").read_text()
    # Run only these exact repository functions in the existing image's Python.
    prefix = plan.split("if __name__==", 1)[0]
    helpers = helpers.replace("from plan_remaining import DIRECTORY_JOBS, STATS_JOBS", "", 1)
    runtime.CLIENT = prefix + "\n" + helpers + "\n" + CLIENT_TAIL
    runtime.LABEL = "cop.synapse.cursor-repair=v1"
    runtime.CLIENT_NAME = "cop-synapse-cursor-single-client"


def verify_runtime():
    observed = runtime.inspect(runtime.NAME)
    writers = runtime.writers()
    stages.require(observed["Image"] == runtime.IMAGE and [
        row["id"] for row in writers if row["running"]
    ] == [observed["Id"]], "CURSOR_RUNTIME_NOT_UNIQUE")
    stages.require(list(observed["NetworkSettings"]["Networks"]) == [NETWORK], "CURSOR_NETWORK_CHANGED")
    stages.require(all(row["running"] or row["restartPolicy"] == "no" for row in writers), "CURSOR_STOPPED_WRITER_UNSAFE")
    return observed, writers


def read_policy():
    script = """
import hashlib,json,yaml
paths=("/data/homeserver.yaml","/opt/cop-private/modules.credential-reviewed.yaml")
raw=[open(p,"rb").read() for p in paths]
effective={}
for item in raw:effective.update(yaml.safe_load(item))
print(json.dumps({"forgetOnLeave":effective.get("forget_rooms_on_leave",False),
                  "configDigest":hashlib.sha256(bytes([0]).join(raw)).hexdigest()}))
"""
    return json.loads(docker("exec", runtime.NAME, "python", "-c", script))


def backup(db, snapshot, directory):
    stages.require(snapshot["dbBytes"] < 256 * 1024**2 and shutil.disk_usage(directory).free > 2 * 1024**3,
                   "CURSOR_BACKUP_CAPACITY")
    values = [str(db["args"][key]) for key in ("host", "port", "user", "dbname", "password")]
    stages.require(all(value and not {"\r", "\n", "\x00"}.intersection(value) for value in values), "CURSOR_BACKUP_DB_ARGS")
    archive = directory / "matrix-before-cursor-repair.dump"
    with archive.open("xb") as file:
        result = subprocess.run([
            "docker", "run", "--rm", "-i", "--network", NETWORK, "--pull", "never",
            "--read-only", "--cap-drop", "ALL", "--memory", "128m", "--tmpfs", "/tmp",
            "--entrypoint", "/bin/sh", DB_CLIENT, "-ec", PG_DUMP,
        ], input=("\n".join(values) + "\n" + db["ca"]).encode(), stdout=file, stderr=subprocess.PIPE, timeout=60)
        stages.require(result.returncode == 0, "CURSOR_BACKUP_FAILED")
        file.flush()
        os.fsync(file.fileno())

    verification = "cop-synapse-backup-verify-" + directory.name.rsplit("-", 1)[-1]
    docker("run", "-d", "--rm", "--name", verification, "--label", "cop.fixture=cursor-backup-verify",
           "--network", "none", "--memory", "240m", "--pull", "never",
           "--tmpfs", "/var/lib/postgresql", "--env", "POSTGRES_USER=restore_fixture",
           "--env", "POSTGRES_DB=restore_fixture", "--env", "POSTGRES_HOST_AUTH_METHOD=trust",
           "--env", "POSTGRES_INITDB_ARGS=--locale=C --encoding=UTF8", DB_CLIENT)
    try:
        for _ in range(32):
            try:
                # TCP readiness excludes the temporary initdb server.
                docker("exec", verification, "pg_isready", "-h", "127.0.0.1", "-U", "restore_fixture")
                break
            except RuntimeError:
                time.sleep(0.5)
        else:
            raise RuntimeError("CURSOR_BACKUP_VERIFY_NOT_READY")
        with archive.open("rb") as file:
            result = subprocess.run([
                "docker", "exec", "-i", verification, "pg_restore", "--exit-on-error", "--no-owner", "--no-acl",
                "--username", "restore_fixture", "--dbname", "restore_fixture",
            ], stdin=file, capture_output=True, timeout=60)
        stages.require(result.returncode == 0, "CURSOR_BACKUP_RESTORE_FAILED")
        statements = " UNION ALL ".join(
            f"SELECT '{table}',count(*) FROM public.{table}" for table in stages.PRESERVE_COUNTS
        )
        observed = docker("exec", verification, "psql", "-U", "restore_fixture", "-d", "restore_fixture",
                          "-v", "ON_ERROR_STOP=1", "-At", "-c", statements)
        counts = {name: int(count) for name, count in (line.split("|") for line in observed.decode().splitlines())}
        stages.require(counts == snapshot["counts"], "CURSOR_BACKUP_COUNTS_CHANGED")
        with archive.open("rb") as file:
            digest = hashlib.file_digest(file, "sha256").hexdigest()
        return {"sha256": digest, "isolatedRestoreVerified": True, "sourceCountsMatched": True}
    finally:
        docker("stop", "--time", "3", verification)


def read(db, network=None):
    result = runtime.client({**db, "action": "observe"}, network)["result"]
    size = result.pop("dbBytes")
    return result, size


def apply_one(stage, db, policy):
    current, inventory = verify_runtime()
    stages.require(read_policy() == policy, "CURSOR_CONFIG_CHANGED")
    expected, _ = read(db)
    stages.require(not expected["cursors"][stage], "CURSOR_ALREADY_PRESENT")
    if stage == "receipt":
        stages.require(expected["counts"]["receipts_linearized"] == 0, "CURSOR_RECEIPTS_HAVE_ARRIVED")
    stages.require(not expected["jobs"], "CURSOR_NATIVE_UPDATES_STILL_RUNNING")
    ident = current["Id"]
    docker("stop", "--time", "10", ident)
    restart_safe = False
    try:
        stopped = runtime.inspect(runtime.NAME)
        stages.require(runtime.spec(current) == runtime.spec(stopped) and not stopped["State"]["Running"],
                       "CURSOR_STOP_STATE_CHANGED")
        stages.require(runtime.writers() == [{**row, "running": False} for row in inventory], "CURSOR_WRITER_NOT_PAUSED")
        try:
            receipt = runtime.client({**db, "action": "apply", "stage": stage, "expected": expected,
                                      "forgetOnLeave": policy["forgetOnLeave"]}, NETWORK)["result"]
            restart_safe = True
        except Exception:
            fresh, _ = read(db, NETWORK)
            # Never repeat a possibly committed operation. A proven unchanged
            # state also permits restarting the original container.
            restart_safe = fresh["cursors"] == expected["cursors"] and fresh["jobs"] == expected["jobs"]
            raise
        return receipt
    finally:
        if restart_safe:
            stages.require(runtime.spec(runtime.inspect(runtime.NAME)) == runtime.spec(current), "CURSOR_RESTART_CONFIG_CHANGED")
            docker("start", ident)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--backup", action="store_true")
    parser.add_argument("--apply", choices=stages.CURSORS.keys())
    parser.add_argument("--receipt-dir", type=Path, required=True)
    args = parser.parse_args()
    os.umask(0o077)
    directory = args.receipt_dir
    stages.require(directory.resolve() == directory and directory.parent == ROOT / "backups"
                   and directory.name.startswith("matrix-cursors-"), "CURSOR_BACKUP_PATH")
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    stages.require(directory.stat().st_uid == os.getuid() and directory.stat().st_mode & 0o077 == 0, "CURSOR_BACKUP_CUSTODY")
    with (directory.parent / ".matrix-cursors.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        configure_client()
        verify_runtime()
        db = runtime.inputs()
        policy = read_policy()
        if args.backup:
            snapshot, size = read(db)
            receipt = backup(db, {**snapshot, "dbBytes": size}, directory)
            receipt["configDigest"] = policy["configDigest"]
            with (directory / "verified-backup.json").open("x") as file:
                json.dump(receipt, file)
            print(json.dumps(receipt))
        elif args.apply:
            receipt = json.loads((directory / "verified-backup.json").read_text())
            with (directory / "matrix-before-cursor-repair.dump").open("rb") as file:
                digest = hashlib.file_digest(file, "sha256").hexdigest()
            stages.require(receipt == {"sha256": digest, "isolatedRestoreVerified": True,
                                       "sourceCountsMatched": True, "configDigest": policy["configDigest"]},
                           "CURSOR_RESTORE_RECEIPT_MISMATCH")
            print(json.dumps(apply_one(args.apply, db, policy)))
        else:
            snapshot, _ = read(db)
            print(json.dumps({"cursors": snapshot["cursors"], "jobs": snapshot["jobs"],
                              "forgetOnLeave": policy["forgetOnLeave"]}))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        code = str(error) if str(error).startswith(("CURSOR_", "SEQUENCE_")) else type(error).__name__
        print(json.dumps({"complete": False, "code": code}))
        raise SystemExit(2)
