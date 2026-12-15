"""Run the cursor transactions against the exact AMD64 Synapse image in Docker Desktop."""

import json
import subprocess
import time
import uuid
from pathlib import Path

from plan_remaining import IMAGE

DIRECTORY = Path(__file__).resolve().parent
NETWORK = "cop-synapse-cursors-" + uuid.uuid4().hex[:12]
DB = NETWORK + "-db"
SYNAPSE = NETWORK + "-synapse"
PASSWORD = "fixture-only-postgres-password"
CONFIG = {
    "server_name": "matrix.fixture",
    "report_stats": False,
    "listeners": [{"port": 8008, "type": "http", "bind_addresses": ["127.0.0.1"], "resources": [{"names": ["client"]}]}],
    "database": {
        "name": "psycopg2",
        "args": {"host": DB, "port": 5432, "user": "fixture", "password": PASSWORD,
                 "database": "fixture", "cp_min": 1, "cp_max": 3},
    },
    "signing_key_path": "/tmp/cursor-fixture.key",
    "media_store_path": "/tmp/cursor-media",
    "enable_registration": True,
    "enable_registration_without_verification": True,
    "macaroon_secret_key": "fixture-only-do-not-use-in-production",
    "forget_rooms_on_leave": False,
    "background_updates": {"sleep_enabled": False},
    "suppress_key_server_warning": True,
}


def docker(*args, body=None, check=True):
    p = subprocess.run(["docker", *args], input=body, capture_output=True, text=True, timeout=30)
    if check and p.returncode:
        raise RuntimeError(f"Docker fixture command failed ({args[0]}, {p.returncode})")
    return p


def db_exec(code, body=None):
    p = docker(
        "run", "--rm", "-i", "--network", NETWORK, "--pull", "never", "--platform", "linux/amd64",
        "--cap-drop", "ALL", "--read-only", "--tmpfs", "/data", "--env", "PYTHONDONTWRITEBYTECODE=1",
        "--mount", f"type=bind,source={DIRECTORY},target=/fixture,readonly",
        "--entrypoint", "python", IMAGE, "-c", code, DB, PASSWORD, body=body,
    )
    return json.loads(p.stdout)


def sql(statement):
    p = docker("exec", DB, "psql", "-U", "fixture", "-d", "fixture", "-At", "-v", "ON_ERROR_STOP=1", "-c", statement)
    return p.stdout.strip()


def request(method, path, body=None, token=None):
    code = """
import json,sys,urllib.request
method,path,body,token=json.load(sys.stdin)
headers={"Content-Type":"application/json"}
if token:headers["Authorization"]="Bearer "+token
r=urllib.request.Request("http://127.0.0.1:8008"+path,data=json.dumps(body).encode() if body is not None else None,headers=headers,method=method)
with urllib.request.urlopen(r,timeout=3) as response:
 print(response.read().decode())
"""
    return json.loads(docker("exec", "-i", SYNAPSE, "python", "-c", code,
                             body=json.dumps([method, path, body, token])).stdout)


def wait_for(check, title, timeout=60):
    until = time.monotonic() + timeout
    while time.monotonic() < until:
        try:
            if check():
                return
        except RuntimeError:
            pass
        time.sleep(0.5)
    raise RuntimeError(title)


def start_synapse():
    docker("start", SYNAPSE)
    wait_for(lambda: request("GET", "/_matrix/client/versions").get("versions"), "Synapse fixture did not start")


DB_RECOVERY = """
import json, sys, psycopg2
sys.path.insert(0,"/fixture")
from restore_cursors import apply_empty_delayed_events_cursor, apply_stage, observe
stage=json.load(sys.stdin)
with psycopg2.connect(host=sys.argv[1],user="fixture",password=sys.argv[2],dbname="fixture") as conn:
 with conn.cursor() as cur:
  expected=observe(cur)
  if stage=="snapshot":
   print(json.dumps(expected))
  elif stage=="delayed-events":
   print(json.dumps(apply_empty_delayed_events_cursor(cur)))
  else:
   print(json.dumps(apply_stage(cur,stage,expected,forget_on_leave=False)))
"""


def run():
    docker("network", "create", "--internal", "--label", "cop.fixture=synapse-cursors", NETWORK)
    try:
        docker("run", "-d", "--name", DB, "--network", NETWORK, "--pull", "never",
               "--tmpfs", "/var/lib/postgresql", "--env", "POSTGRES_USER=fixture",
               "--env", "POSTGRES_DB=fixture", "--env", f"POSTGRES_PASSWORD={PASSWORD}",
               "--env", "POSTGRES_INITDB_ARGS=--locale=C --encoding=UTF8", "postgres:18.6-alpine")
        wait_for(lambda: docker("exec", DB, "pg_isready", "-U", "fixture", check=False).returncode == 0,
                 "PostgreSQL fixture did not start")
        docker("create", "--name", SYNAPSE, "--network", NETWORK, "--pull", "never",
               "--platform", "linux/amd64", "--tmpfs", "/data",
               "--env", "MATRIX_FIXTURE_CONFIG=" + json.dumps(CONFIG), "--entrypoint", "/bin/sh", IMAGE, "-ec",
               "printf '%s' \"$MATRIX_FIXTURE_CONFIG\" > /tmp/cursor-fixture.yaml; "
               "python -m synapse.app.homeserver -c /tmp/cursor-fixture.yaml --generate-keys; "
               "exec python -m synapse.app.homeserver -c /tmp/cursor-fixture.yaml")
        start_synapse()
        wait_for(lambda: sql("SELECT count(*) FROM background_updates") == "0", "Initial background updates did not drain")
        api = "/_matrix/client/v3"
        def register(name):
            return request("POST", api + "/register", {
                "username": name, "password": "fixture-only-password", "auth": {"type": "m.login.dummy"},
            })["access_token"]
        first = register("alice")
        second = register("bob")
        room = request("POST", api + "/createRoom", {
            "preset": "private_chat", "invite": ["@bob:matrix.fixture"]
        }, first)["room_id"]
        request("POST", f"{api}/rooms/{room}/join", {}, second)
        event = request("PUT", f"{api}/rooms/{room}/send/m.room.message/fixture-1",
                        {"msgtype": "m.text", "body": "synthetic"}, first)["event_id"]
        docker("stop", "--time", "5", SYNAPSE)
        sql("DELETE FROM event_push_summary_last_receipt_stream_id; DELETE FROM room_forgetter_stream_pos; "
            "DELETE FROM stats_incremental_position; DELETE FROM user_directory_stream_pos; "
            "DELETE FROM room_stats_current; DELETE FROM event_push_summary; DELETE FROM receipts_linearized;")
        initial = db_exec(DB_RECOVERY, json.dumps("snapshot"))
        for stage in ("receipt", "forgetter", "stats", "directory"):
            result = db_exec(DB_RECOVERY, json.dumps(stage))
            assert result["unchangedSourceCounts"], stage
            start_synapse()
            if stage == "stats":
                wait_for(lambda: sql("SELECT count(*) FROM background_updates") == "0",
                         "Native stats rebuild did not drain")
                assert sql("SELECT count(*) FROM room_stats_current") == "1"
            if stage == "directory":
                wait_for(lambda: sql("SELECT count(*) FROM background_updates") == "0",
                         "Native directory rebuild did not drain")
                assert sql("SELECT count(*) FROM user_directory_stream_pos WHERE stream_id IS NOT NULL") == "1"
            docker("stop", "--time", "5", SYNAPSE)
            print(json.dumps(result), flush=True)
        start_synapse()
        request("POST", f"{api}/rooms/{room}/receipt/m.read/{event}", {}, second)
        wait_for(lambda: int(sql("SELECT stream_id FROM event_push_summary_last_receipt_stream_id")) > 0,
                 "Native receipt worker did not handle the synthetic receipt")
        assert sql("SELECT count(*) FROM rooms") == str(initial["counts"]["rooms"])
        sql("DELETE FROM delayed_events_stream_pos")
        assert db_exec(DB_RECOVERY, json.dumps("delayed-events"))["delayedEvents"] == 0
        assert sql("SELECT count(*) FROM delayed_events_stream_pos") == "1"
        print(json.dumps({"actualSynapseImage": IMAGE, "nativeReceiptProcessed": True, "stagesPassed": 5}))
    finally:
        docker("rm", "-f", SYNAPSE, DB, check=False)
        docker("network", "rm", NETWORK, check=False)


if __name__ == "__main__":
    run()
