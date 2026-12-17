import json
from pathlib import Path
from typing import List, Optional, Tuple
import numpy as np
import pandas as pd

from ml.feature_extraction.pose_features import ACTIVITIES, pad_or_trim_sequence


def find_user_datasets(dataset_dir: Path) -> List[Path]:
    """Find user-provided labeled pose sequence datasets (.npz or .csv) in ml/datasets/."""
    if not dataset_dir.exists():
        return []
    files = sorted(list(dataset_dir.glob("*.npz")) + list(dataset_dir.glob("*.csv")))
    return files


def load_dataset_file(path: Path, seq_len: int = 15) -> Tuple[np.ndarray, np.ndarray, List[str], str]:
    """
    Load a labeled pose sequence dataset from .npz or .csv.
    Expected .npz keys:
      - 'sequences': shape (N, T, 33, 4)
      - 'labels': integer indices (N,) or string activity names
    Expected .csv columns:
      - 'sequence_id', 'frame_index', 'activity', and landmark columns 'lm_0_x', 'lm_0_y', 'lm_0_z', 'lm_0_v' ... 'lm_32_v'
        (or JSON-encoded 'landmarks' column).
    Returns (sequences, integer_labels, class_names, dataset_name).
    """
    if not path.exists():
        raise FileNotFoundError(f"Dataset file not found: {path}")

    label_to_idx = {name: i for i, name in enumerate(ACTIVITIES)}

    if path.suffix.lower() == ".npz":
        data = np.load(path, allow_pickle=True)
        sequences = data["sequences"].astype(np.float32)
        raw_labels = data["labels"]
        if raw_labels.dtype.kind in {"U", "S", "O"}:
            y = np.array([label_to_idx[str(lbl)] for lbl in raw_labels], dtype=np.int64)
        else:
            y = raw_labels.astype(np.int64)
        padded = np.stack([pad_or_trim_sequence(s, seq_len) for s in sequences], axis=0)
        return padded, y, list(ACTIVITIES), path.name

    if path.suffix.lower() == ".csv":
        df = pd.read_csv(path)
        required = {"sequence_id", "activity"}
        if not required.issubset(df.columns):
            raise ValueError(f"CSV dataset must contain columns {required}")

        sequences_list = []
        labels_list = []
        for _, group in df.groupby("sequence_id"):
            if "frame_index" in group.columns:
                group = group.sort_values("frame_index")
            act = str(group["activity"].iloc[0]).strip()
            if act not in label_to_idx:
                continue

            if "landmarks" in group.columns:
                frames = [np.array(json.loads(val), dtype=np.float32) for val in group["landmarks"]]
                seq = np.stack(frames, axis=0)
            else:
                cols = []
                for idx in range(33):
                    for axis in ["x", "y", "z", "v"]:
                        cols.append(f"lm_{idx}_{axis}")
                missing = [c for c in cols if c not in group.columns]
                if missing:
                    raise ValueError(f"CSV missing landmark columns such as {missing[:4]}")
                seq = group[cols].to_numpy(dtype=np.float32).reshape(-1, 33, 4)

            sequences_list.append(pad_or_trim_sequence(seq, seq_len))
            labels_list.append(label_to_idx[act])

        if not sequences_list:
            raise ValueError("No valid activity sequences found in CSV dataset")

        return (
            np.stack(sequences_list, axis=0).astype(np.float32),
            np.array(labels_list, dtype=np.int64),
            list(ACTIVITIES),
            path.name,
        )

    raise ValueError(f"Unsupported dataset format: {path.suffix}")


def save_labeled_sequence_npz(
    output_path: Path,
    sequences: np.ndarray,
    labels: np.ndarray,
) -> Path:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(output_path, sequences=sequences, labels=labels)
    return output_path
