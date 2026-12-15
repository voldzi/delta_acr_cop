"""Transactions for the four missing Synapse cursors on the reviewed schema.

The caller supplies the existing PostgreSQL connection. Use a fresh snapshot
before pausing Synapse and compare it again with all writers stopped.
"""

from plan_remaining import DIRECTORY_JOBS, STATS_JOBS

CURSORS = {
    "receipt": "event_push_summary_last_receipt_stream_id",
    "stats": "stats_incremental_position",
    "directory": "user_directory_stream_pos",
    "forgetter": "room_forgetter_stream_pos",
}
PRESERVE_COUNTS = (
    "events", "users", "rooms", "room_memberships", "current_state_events",
    "devices", "e2e_device_keys_json", "e2e_room_keys", "event_push_actions",
    "event_push_summary", "receipts_linearized",
)


def require(condition, code):
    if not condition:
        raise ValueError(code)


def query(cursor, statement, params=None):
    cursor.execute(statement, params)
    return cursor.fetchall() if cursor.description else None


def observe(cursor):
    counts = {
        table: query(cursor, f"SELECT count(*) FROM public.{table}")[0][0]
        for table in PRESERVE_COUNTS
    }
    return {
        "counts": counts,
        "eventBoundary": query(cursor, "SELECT COALESCE(max(stream_ordering),0) FROM public.events")[0][0],
        "deltaBoundary": query(cursor, "SELECT COALESCE(max(stream_id),0) FROM public.current_state_delta_stream")[0][0],
        "summary": [
            list(row) for row in query(
                cursor, "SELECT lock,stream_ordering FROM public.event_push_summary_stream_ordering ORDER BY lock"
            )
        ],
        "summaryMax": query(cursor, "SELECT COALESCE(max(stream_ordering),0) FROM public.event_push_summary")[0][0],
        "receiptSequenceExists": query(cursor, "SELECT to_regclass('public.receipts_sequence') IS NOT NULL")[0][0],
        "cursors": {
            stage: [list(row) for row in query(cursor, f"SELECT lock,stream_id FROM public.{table} ORDER BY lock")]
            for stage, table in CURSORS.items()
        },
        "jobs": [row[0] for row in query(cursor, "SELECT update_name FROM public.background_updates ORDER BY update_name")],
        "directoryStaging": [row[0] for row in query(
            cursor, "SELECT tablename FROM pg_tables WHERE schemaname='public' "
            "AND tablename IN ('_temp_populate_user_directory_rooms', '_temp_populate_user_directory_users', "
            "'_temp_populate_user_directory_position') ORDER BY tablename"
        )],
    }


def verify_cursor_schema(cursor, table, nullable):
    require(query(cursor, """
        SELECT attname, format_type(atttypid, atttypmod), attnotnull
          FROM pg_attribute
         WHERE attrelid=%s::regclass AND attnum > 0 AND NOT attisdropped
         ORDER BY attnum
    """, (f"public.{table}",)) == [
        ("lock", "character(1)", True), ("stream_id", "bigint", not nullable)
    ], "CURSOR_SCHEMA_CHANGED")
    constraints = query(cursor, """
        SELECT contype, pg_get_constraintdef(oid)
          FROM pg_constraint WHERE conrelid=%s::regclass
    """, (f"public.{table}",))
    require(("u", "UNIQUE (lock)") in constraints, "CURSOR_MISSING_UNIQUE_LOCK")
    require(("c", "CHECK ((lock = 'X'::bpchar))") in constraints, "CURSOR_LOCK_CONSTRAINT_CHANGED")
    require(query(cursor, """
        SELECT count(*) FROM pg_trigger WHERE tgrelid=%s::regclass AND NOT tgisinternal
    """, (f"public.{table}",)) == [(0,)], "CURSOR_UNEXPECTED_TRIGGER")


def apply_empty_delayed_events_cursor(cursor):
    """Use the native start boundary while the delayed event queue is empty."""
    query(cursor, "SET LOCAL lock_timeout='2s'")
    query(cursor, "SET LOCAL statement_timeout='5s'")
    query(cursor, "LOCK TABLE public.delayed_events, public.delayed_events_stream_pos IN ACCESS EXCLUSIVE MODE")
    verify_cursor_schema(cursor, "delayed_events_stream_pos", False)
    require(query(cursor, "SELECT count(*) FROM public.delayed_events") == [(0,)], "CURSOR_DELAYED_EVENTS_PRESENT")
    require(query(cursor, "SELECT count(*) FROM public.delayed_events_stream_pos") == [(0,)], "CURSOR_DELAYED_ALREADY_PRESENT")
    result = query(cursor, """
        INSERT INTO public.delayed_events_stream_pos (lock, stream_id)
        SELECT 'X', COALESCE(max(stream_ordering),0) FROM public.events
        RETURNING stream_id
    """)
    require(len(result) == 1 and result[0][0] >= 0, "CURSOR_DELAYED_INSERT_UNPROVEN")
    return {"stage": "delayed-events", "position": result[0][0], "delayedEvents": 0}


def apply_stage(cursor, stage, expected, *, forget_on_leave=None):
    require(stage in CURSORS, "CURSOR_UNKNOWN_STAGE")
    table = CURSORS[stage]
    query(cursor, "SET LOCAL lock_timeout='3s'")
    query(cursor, "SET LOCAL statement_timeout='5s'")
    query(cursor, "SELECT pg_advisory_xact_lock(hashtext('cop-synapse-cursors-v1'))")
    sources = "events,current_state_delta_stream,receipts_linearized,event_push_summary,event_push_summary_stream_ordering,background_updates"
    query(cursor, "LOCK TABLE " + ", ".join(f"public.{item}" for item in [table, *sources.split(",")]) + " IN ACCESS EXCLUSIVE MODE")
    query(cursor, "SELECT pg_stat_clear_snapshot()")
    require(query(cursor, """
        SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid()
    """) == [(0,)], "CURSOR_OTHER_DATABASE_SESSION")
    verify_cursor_schema(cursor, table, stage == "directory")
    before = observe(cursor)
    require(before == expected and not before["cursors"][stage], "CURSOR_STATE_CHANGED")
    require(len(before["summary"]) == 1 and before["summary"][0][0] == "X"
            and before["summary"][0][1] >= before["summaryMax"], "CURSOR_SUMMARY_UNPROVEN")
    require(0 <= before["deltaBoundary"] <= before["eventBoundary"], "CURSOR_INVALID_BOUNDARY")

    jobs = []
    position = before["eventBoundary"]
    if stage == "receipt":
        require(before["counts"]["receipts_linearized"] == 0 and before["receiptSequenceExists"], "CURSOR_RECEIPTS_NEED_REPLAY")
        require(before["counts"]["event_push_summary"] == 0, "CURSOR_NONEMPTY_SUMMARIES")
        position = 0
    elif stage == "forgetter":
        require(forget_on_leave is False, "CURSOR_FORGET_ON_LEAVE_UNPROVEN")
    else:
        require(not before["jobs"] and not before["directoryStaging"], "CURSOR_EXISTING_REBUILD")
        if stage == "stats":
            jobs = STATS_JOBS
        else:
            position, jobs = None, DIRECTORY_JOBS
        require(query(cursor, """
            SELECT count(*) FROM pg_trigger WHERE tgrelid='public.background_updates'::regclass AND NOT tgisinternal
        """) == [(0,)], "CURSOR_JOB_UNEXPECTED_TRIGGER")

    require(query(cursor, f"INSERT INTO public.{table} (lock,stream_id) VALUES ('X',%s) RETURNING lock,stream_id",
                  (position,)) == [("X", position)], "CURSOR_INSERT_FAILED")
    for name, dependency in jobs:
        query(cursor, "INSERT INTO public.background_updates (update_name,progress_json,depends_on,ordering) "
                      "VALUES (%s,'{}',%s,0)", (name, dependency))
    after = observe(cursor)
    expected_after = {
        **before, "cursors": {**before["cursors"], stage: [["X", position]]},
        "jobs": sorted(name for name, _ in jobs) if jobs else before["jobs"],
    }
    require(after == expected_after, "CURSOR_POSTCONDITION_FAILED")
    return {"stage": stage, "position": position, "jobsScheduled": len(jobs), "unchangedSourceCounts": True}
