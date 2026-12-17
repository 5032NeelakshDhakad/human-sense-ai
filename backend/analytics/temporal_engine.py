from typing import Any, Dict, List


def build_temporal_timeline_and_transitions(
    events: List[Dict[str, Any]],
    min_segment_events: int = 2,
) -> Dict[str, Any]:
    """
    Build smoothed activity timeline segments and genuine activity transitions
    from timestamped prediction events. Applies minimum segment debounce to avoid
    noisy frame-to-frame switching.
    """
    if not events:
        return {
            "timeline_segments": [],
            "transitions": [],
            "activity_durations": {},
            "activity_counts": {},
            "activities_detected": [],
            "dominant_activity": None,
        }

    sorted_events = sorted(events, key=lambda e: (float(e.get("timestamp_sec", 0.0)), int(e.get("frame_index", 0))))

    # Group raw consecutive runs
    raw_runs: List[Dict[str, Any]] = []
    for ev in sorted_events:
        act = str(ev.get("activity", "Unknown / Uncertain"))
        ts = float(ev.get("timestamp_sec", 0.0))
        conf = float(ev.get("confidence", 0.0))
        pid = int(ev.get("person_id", 1))

        if not raw_runs or raw_runs[-1]["activity"] != act:
            raw_runs.append(
                {
                    "activity": act,
                    "start_time": ts,
                    "end_time": ts,
                    "confidences": [conf],
                    "person_ids": {pid},
                    "event_count": 1,
                }
            )
        else:
            run = raw_runs[-1]
            run["end_time"] = ts
            run["confidences"].append(conf)
            run["person_ids"].add(pid)
            run["event_count"] += 1

    # Debounce ultra-short noisy blips sandwiched between identical or longer segments
    filtered_runs: List[Dict[str, Any]] = []
    for run in raw_runs:
        if (
            len(raw_runs) > 2
            and run["event_count"] < min_segment_events
            and filtered_runs
        ):
            # Absorb brief 1-frame noise into preceding segment end_time
            filtered_runs[-1]["end_time"] = max(filtered_runs[-1]["end_time"], run["end_time"])
            continue

        if filtered_runs and filtered_runs[-1]["activity"] == run["activity"]:
            prev = filtered_runs[-1]
            prev["end_time"] = max(prev["end_time"], run["end_time"])
            prev["confidences"].extend(run["confidences"])
            prev["person_ids"].update(run["person_ids"])
            prev["event_count"] += run["event_count"]
        else:
            filtered_runs.append(run)

    # Estimate nominal per-frame step for single-event segments
    timestamps = [float(e.get("timestamp_sec", 0.0)) for e in sorted_events]
    dt_diffs = [b - a for a, b in zip(timestamps, timestamps[1:]) if b > a]
    median_dt = sorted(dt_diffs)[len(dt_diffs) // 2] if dt_diffs else 0.1

    timeline_segments: List[Dict[str, Any]] = []
    activity_durations: Dict[str, float] = {}
    activity_counts: Dict[str, int] = {}

    for idx, run in enumerate(filtered_runs):
        start_t = round(float(run["start_time"]), 3)
        end_t = round(float(run["end_time"]), 3)
        # Include one frame interval if start == end so durations reflect real presence
        dur = max(round(end_t - start_t, 3), round(median_dt, 3))
        end_adj = round(start_t + dur, 3) if end_t <= start_t else end_t
        avg_conf = round(sum(run["confidences"]) / max(1, len(run["confidences"])), 4)

        prev_act = filtered_runs[idx - 1]["activity"] if idx > 0 else None
        segment = {
            "id": idx + 1,
            "activity": run["activity"],
            "start_time": start_t,
            "end_time": end_adj,
            "duration": round(end_adj - start_t, 3),
            "avg_confidence": avg_conf,
            "event_count": run["event_count"],
            "person_ids": sorted(list(run["person_ids"])),
            "transition_from": prev_act,
        }
        timeline_segments.append(segment)

        act = run["activity"]
        activity_durations[act] = round(activity_durations.get(act, 0.0) + segment["duration"], 3)
        activity_counts[act] = activity_counts.get(act, 0) + run["event_count"]

    transitions: List[Dict[str, Any]] = []
    for idx in range(1, len(timeline_segments)):
        prev_seg = timeline_segments[idx - 1]
        curr_seg = timeline_segments[idx]
        if prev_seg["activity"] != curr_seg["activity"]:
            transitions.append(
                {
                    "id": len(transitions) + 1,
                    "from_activity": prev_seg["activity"],
                    "to_activity": curr_seg["activity"],
                    "label": f"{prev_seg['activity']} -> {curr_seg['activity']}",
                    "timestamp_sec": curr_seg["start_time"],
                    "confidence": curr_seg["avg_confidence"],
                }
            )

    known_durations = {k: v for k, v in activity_durations.items() if k != "Unknown / Uncertain"}
    dominant = None
    if known_durations:
        dominant = max(known_durations.items(), key=lambda item: item[1])[0]
    elif activity_durations:
        dominant = max(activity_durations.items(), key=lambda item: item[1])[0]

    return {
        "timeline_segments": timeline_segments,
        "transitions": transitions,
        "activity_durations": activity_durations,
        "activity_counts": activity_counts,
        "activities_detected": sorted(list(activity_durations.keys())),
        "dominant_activity": dominant,
    }
