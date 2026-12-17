import cv2
import numpy as np
from fastapi.testclient import TestClient

from backend.main import app


def test_health_and_dashboard_endpoints():
    with TestClient(app) as client:
        res = client.get("/api/health")
        assert res.status_code == 200
        data = res.json()
        assert data["app_name"] == "HUMAN SENSE AI"
        assert data["database_connected"] is True
        assert len(data["supported_activities"]) == 8

        dash = client.get("/api/dashboard/summary")
        assert dash.status_code == 200
        d_json = dash.json()
        assert "metrics" in d_json
        assert "charts" in d_json


def test_settings_roundtrip():
    with TestClient(app) as client:
        res = client.get("/api/settings")
        assert res.status_code == 200
        cfg = res.json()
        cfg["confidence_threshold"] = 0.65
        upd = client.put("/api/settings", json=cfg)
        assert upd.status_code == 200
        assert upd.json()["confidence_threshold"] == 0.65


def test_session_lifecycle_and_reports():
    with TestClient(app) as client:
        create_res = client.post(
            "/api/sessions",
            json={"title": "API Test Session", "session_type": "live_webcam"},
        )
        assert create_res.status_code == 200
        session_id = create_res.json()["id"]

        fin_res = client.post(
            f"/api/sessions/{session_id}/finalize",
            json={
                "duration_seconds": 3.0,
                "total_frames": 30,
                "processed_frames": 30,
                "avg_inference_ms": 12.5,
                "events": [
                    {
                        "person_id": 1,
                        "timestamp_sec": 0.0,
                        "frame_index": 0,
                        "activity": "Standing",
                        "confidence": 0.89,
                        "joint_angles": {"left_elbow": 165.0, "right_elbow": 167.0},
                        "body_center": {"x": 0.5, "y": 0.5},
                        "movement_intensity": 0.01,
                        "posture": "Upright",
                    },
                    {
                        "person_id": 1,
                        "timestamp_sec": 1.0,
                        "frame_index": 10,
                        "activity": "Standing",
                        "confidence": 0.91,
                        "joint_angles": {"left_elbow": 166.0, "right_elbow": 168.0},
                        "body_center": {"x": 0.5, "y": 0.5},
                        "movement_intensity": 0.01,
                        "posture": "Upright",
                    },
                    {
                        "person_id": 1,
                        "timestamp_sec": 2.0,
                        "frame_index": 20,
                        "activity": "Waving",
                        "confidence": 0.84,
                        "joint_angles": {"left_elbow": 92.0, "right_elbow": 165.0},
                        "body_center": {"x": 0.51, "y": 0.49},
                        "movement_intensity": 0.02,
                        "posture": "Upright",
                    },
                    {
                        "person_id": 1,
                        "timestamp_sec": 3.0,
                        "frame_index": 30,
                        "activity": "Waving",
                        "confidence": 0.86,
                        "joint_angles": {"left_elbow": 88.0, "right_elbow": 166.0},
                        "body_center": {"x": 0.51, "y": 0.49},
                        "movement_intensity": 0.02,
                        "posture": "Upright",
                    },
                ],
            },
        )
        assert fin_res.status_code == 200
        detail = fin_res.json()
        assert detail["transitions_count"] == 1

        # Verify PDF, CSV, JSON exports
        pdf_res = client.get(f"/api/reports/{session_id}/pdf")
        assert pdf_res.status_code == 200
        assert pdf_res.headers["content-type"] == "application/pdf"

        csv_res = client.get(f"/api/reports/{session_id}/csv")
        assert csv_res.status_code == 200
        assert "Standing" in csv_res.text

        json_res = client.get(f"/api/reports/{session_id}/json")
        assert json_res.status_code == 200
        assert session_id in json_res.text

        # Delete cleanup
        del_res = client.delete(f"/api/sessions/{session_id}")
        assert del_res.status_code == 200


def test_video_upload_validation(tmp_path):
    with TestClient(app) as client:
        # Reject invalid extension
        bad = client.post(
            "/api/video/upload",
            files={"file": ("not_a_video.txt", b"hello", "text/plain")},
        )
        assert bad.status_code == 400

        # Create a small valid MP4 using OpenCV
        vid_path = tmp_path / "sample.mp4"
        fourcc = cv2.VideoWriter_fourcc(*"mp4v")
        writer = cv2.VideoWriter(str(vid_path), fourcc, 10.0, (160, 120))
        for _ in range(10):
            frame = np.zeros((120, 160, 3), dtype=np.uint8)
            writer.write(frame)
        writer.release()

        with vid_path.open("rb") as f:
            up = client.post("/api/video/upload", files={"file": ("sample.mp4", f, "video/mp4")})
        assert up.status_code == 200
        up_json = up.json()
        assert up_json["video_metadata"]["width"] == 160
        assert up_json["video_metadata"]["height"] == 120
