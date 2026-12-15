"""Restore only the delayed-event cursor while its queue is empty."""

import hashlib
import json
from pathlib import Path
import sys

import rollout_cursors as rollout
from restore_cursors import require


def main():
    require(len(sys.argv) == 2, "CURSOR_BACKUP_PATH")
    directory = Path(sys.argv[1])
    require(directory.resolve() == directory and directory.parent == rollout.ROOT / "backups",
            "CURSOR_BACKUP_PATH")
    rollout.verify_runtime()
    policy = rollout.read_policy()
    proof = json.loads((directory / "verified-backup.json").read_text())
    with (directory / "matrix-before-cursor-repair.dump").open("rb") as file:
        require(proof["isolatedRestoreVerified"] and proof["sourceCountsMatched"]
                and proof["sha256"] == hashlib.file_digest(file, "sha256").hexdigest()
                and proof["configDigest"] == policy["configDigest"], "CURSOR_BACKUP_PROOF")
    rollout.configure_client()
    target = 'result=apply_stage(cur,body["stage"],body["expected"],forget_on_leave=body["forgetOnLeave"])'
    require(rollout.runtime.CLIENT.count(target) == 1, "CURSOR_CLIENT_ANCHOR")
    rollout.runtime.CLIENT = rollout.runtime.CLIENT.replace(target, "result=apply_empty_delayed_events_cursor(cur)")
    result = rollout.runtime.client({**rollout.runtime.inputs(), "action": "apply"})["result"]
    print(json.dumps({**result, "sameContainerRunning": True}))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        code = str(error) if str(error).startswith(("CURSOR_", "SEQUENCE_")) else type(error).__name__
        print(json.dumps({"complete": False, "code": code}))
        raise SystemExit(2)
