"""Forward-only recovery of the device list sequence on the pinned Synapse image."""

import argparse
import io
import json
import tarfile

import repair as runtime
from rollout_cursors import NETWORK, ROOT, docker

CLIENT = """
import hashlib,json,sys,tempfile,psycopg2
body=json.load(sys.stdin)
with tempfile.NamedTemporaryFile(mode="w",suffix=".crt") as ca:
 ca.write(body["ca"]);ca.flush()
 with psycopg2.connect(**body["args"],sslmode="verify-full",sslrootcert=ca.name,connect_timeout=5,
                       application_name="cop-synapse-device-list-recovery",
                       options="-c statement_timeout=5000 -c lock_timeout=3000") as connection:
  connection.set_session(readonly=body["action"] != "apply")
  with connection.cursor() as cur:
   def query(sql, params=None):
    cur.execute(sql,params)
    return cur.fetchall() if cur.description else []
   sources=("device_lists_stream","user_signature_stream","device_lists_outbound_pokes",
            "device_lists_changes_in_room","device_lists_remote_pending","device_lists_changes_converted_stream_position")
   if body["action"] == "apply":
    query("SELECT pg_advisory_xact_lock(hashtext('cop-device-list-sequence-recovery-v1'))")
    query("LOCK TABLE public.stream_positions," + ",".join("public."+t for t in sources) + " IN ACCESS EXCLUSIVE MODE")
   last,called=query("SELECT last_value,is_called FROM public.device_lists_sequence")[0]
   increment,cache,maximum,cycle,owned=query("SELECT increment_by,cache_size,max_value,cycle,sequenceowner=current_user "
         "FROM pg_sequences WHERE schemaname='public' AND sequencename='device_lists_sequence'")[0]
   durable=query("SELECT COALESCE(max(stream_id),0) FROM public.stream_positions WHERE stream_name='device_lists_stream'")[0][0]
   maxima={t:query("SELECT COALESCE(max(stream_id),0) FROM public."+t)[0][0] for t in sources}
   target=max(last,durable,*maxima.values())
   snapshot={"last":last,"called":called,"durable":durable,"maxima":maxima,"target":target,
             "increment":increment,"cache":cache,"cycles":cycle,"owner":owned}
   if body["action"] == "apply":
    if snapshot != body["expected"] or increment != 1 or cache != 1 or cycle or not owned or not 1 <= target < maximum:
     raise ValueError("SEQUENCE_STATE_CHANGED")
    if not durable > last - (not called):
     raise ValueError("SEQUENCE_DURABLE_DRIFT_ABSENT")
    query("SELECT pg_stat_clear_snapshot()")
    if query("SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid()") != [(0,)]:
     raise ValueError("SEQUENCE_OTHER_WRITERS")
    query("ALTER SEQUENCE public.device_lists_sequence RESTART WITH %s",(target+1,))
    if query("SELECT last_value,is_called FROM public.device_lists_sequence") != [(target+1,False)]:
     raise ValueError("SEQUENCE_READBACK")
    snapshot["nextValue"]=target+1
 print("COP_SEQUENCE_RECEIPT "+json.dumps({"applied":body["action"]=="apply","snapshot":snapshot}))
"""


def file_from_container(container, path):
    raw = docker("cp", container + ":" + path, "-")
    with tarfile.open(fileobj=io.BytesIO(raw)) as archive:
        files = archive.getmembers()
        runtime.need(len(files) == 1 and files[0].isfile() and files[0].size < 256 * 1024, "SEQUENCE_FILE_SCOPE")
        return archive.extractfile(files[0]).read().decode()


def inputs_offline():
    paths = ("/data/homeserver.yaml", "/opt/cop-private/modules.credential-reviewed.yaml")
    configs = [file_from_container(runtime.NAME, path) for path in paths]
    script = """
import json,sys,yaml
a,b=[yaml.safe_load(v) for v in json.load(sys.stdin)]
d={**a,**b}["database"]["args"]
print(json.dumps({"host":d["host"],"port":d.get("port",5432),"dbname":d.get("database",d.get("dbname")),
                  "user":d["user"],"password":d["password"]}))
"""
    args = json.loads(docker("run", "--rm", "-i", "--network", "none", "--read-only", "--cap-drop", "ALL",
                             "--tmpfs", "/data", "--pull", "never", "--entrypoint", "python",
                             runtime.IMAGE, "-c", script, body=runtime.encoded(configs)))
    env = dict(item.split("=", 1) for item in runtime.inspect("csm-messaging-api")["Config"]["Env"])
    ca = file_from_container("csm-messaging-api", env["CSM_ACCOUNT_SAFETY_GUARD_CA_FILE"])
    runtime.need(runtime.hashlib.sha256(ca.encode()).hexdigest() == env["CSM_ACCOUNT_SAFETY_GUARD_CA_SHA256"],
                 "SEQUENCE_CA_PIN")
    return {"args": args, "ca": ca}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--target", type=int)
    options = parser.parse_args()
    runtime.CLIENT = CLIENT
    runtime.CLIENT_NAME = "cop-synapse-device-list-client"
    initial = runtime.inspect(runtime.NAME)
    runtime.need(initial["Image"] == runtime.IMAGE and list(initial["NetworkSettings"]["Networks"]) == [NETWORK],
                 "SEQUENCE_IMAGE_NETWORK_SCOPE")
    body = inputs_offline()
    snapshot = runtime.client({**body, "action": "observe"}, NETWORK)["snapshot"]
    if options.target is None:
        print(json.dumps(snapshot))
        return
    runtime.need(snapshot["target"] == options.target and snapshot["durable"] > snapshot["last"] - (not snapshot["called"]),
                 "SEQUENCE_TARGET_CHANGED")
    backup = ROOT / "backups/matrix-cursors-20261215"
    proof = json.loads((backup / "verified-backup.json").read_text())
    with (backup / "matrix-before-cursor-repair.dump").open("rb") as file:
        runtime.need(proof["isolatedRestoreVerified"] and proof["sourceCountsMatched"]
                     and proof["sha256"] == runtime.hashlib.file_digest(file,"sha256").hexdigest(), "SEQUENCE_BACKUP_PROOF")
    with (backup / "device-list-sequence-attempt.json").open("x") as file:
        json.dump(snapshot, file)
    identifier = initial["Id"]
    docker("stop", "--time", "10", identifier)
    runtime.need(runtime.spec(runtime.inspect(runtime.NAME)) == runtime.spec(initial)
                 and not any(item["running"] for item in runtime.writers()), "SEQUENCE_WRITER_STOP_UNPROVEN")
    result = runtime.client({**body, "action": "apply", "expected": snapshot}, NETWORK)["snapshot"]
    observed = runtime.client({**body, "action": "observe"}, NETWORK)["snapshot"]
    runtime.need(observed == {**snapshot, "last": options.target + 1, "called": False, "target": options.target + 1}
                 and result["nextValue"] == options.target + 1, "SEQUENCE_COMMIT_READBACK")
    docker("start", identifier)
    print(json.dumps({"restoredSequenceNextValue": result["nextValue"], "sameContainerStarted": True}))


if __name__ == "__main__":
    import os
    os.umask(0o077)
    try:
        main()
    except Exception as error:
        print(json.dumps({"complete": False, "code": str(error) if str(error).startswith("SEQUENCE_") else type(error).__name__}))
        raise SystemExit(2)
