import argparse
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional, Tuple
import joblib
import numpy as np
import torch
import torch.nn as nn
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
from torch.utils.data import DataLoader, TensorDataset

from backend.core.config import settings
from ml.datasets.biomechanical_generator import generate_biomechanical_dataset
from ml.datasets.loader import find_user_datasets, load_dataset_file, save_labeled_sequence_npz
from ml.evaluation.evaluator import compute_classification_metrics
from ml.feature_extraction.pose_features import (
    ACTIVITIES,
    FRAME_FEATURE_DIM,
    extract_sequence_tensor,
    extract_temporal_tabular_features,
)
from ml.training.lstm_model import TemporalActivityLSTM


def _load_training_data(
    dataset_source: str = "auto",
    samples_per_class: int = 180,
    seq_len: int = 15,
) -> Tuple[np.ndarray, np.ndarray, str, str]:
    user_files = find_user_datasets(settings.DATASET_DIR)

    if dataset_source == "custom_dataset":
        if not user_files:
            raise FileNotFoundError(
                f"No labeled .npz or .csv dataset found in {settings.DATASET_DIR}. "
                "Place a labeled dataset file there or use dataset_source='synthetic_biomechanical'."
            )
        seq, y, _, name = load_dataset_file(user_files[0], seq_len=seq_len)
        return seq, y, name, "user_labeled_dataset"

    if dataset_source == "auto" and user_files:
        # Prefer non-baseline user datasets if any exist
        non_baseline = [f for f in user_files if not f.name.startswith("baseline_")]
        chosen = non_baseline[0] if non_baseline else user_files[0]
        seq, y, _, name = load_dataset_file(chosen, seq_len=seq_len)
        source_tag = "synthetic_biomechanical_baseline" if chosen.name.startswith("baseline_") else "user_labeled_dataset"
        return seq, y, name, source_tag

    # Generate reproducible biomechanical baseline dataset and also persist held-out test split
    X_seq, y, _ = generate_biomechanical_dataset(
        samples_per_class=samples_per_class,
        seq_len=seq_len,
        seed=42,
    )
    return X_seq, y, "Synthetic Biomechanical Kinematics Dataset (8 Activities)", "synthetic_biomechanical_baseline"


def train_models(
    dataset_source: str = "auto",
    model_type: str = "ensemble",
    epochs: int = 25,
    samples_per_class: int = 180,
    seq_len: int = 15,
) -> Dict[str, Any]:
    """
    Train Random Forest and/or PyTorch Temporal LSTM models on pose sequences,
    save model artifacts to ml/saved_models/, and save the held-out test split for evaluation.
    """
    settings.ensure_directories()
    X_seq_raw, y, dataset_name, source_tag = _load_training_data(
        dataset_source=dataset_source,
        samples_per_class=samples_per_class,
        seq_len=seq_len,
    )

    X_train_raw, X_test_raw, y_train, y_test = train_test_split(
        X_seq_raw,
        y,
        test_size=0.2,
        random_state=42,
        stratify=y,
    )

    # Save held-out test split so evaluation can be run explicitly on real unseen test samples
    test_split_path = settings.DATASET_DIR / "baseline_test_split.npz"
    save_labeled_sequence_npz(test_split_path, X_test_raw, y_test)

    # Prepare tabular features and sequence tensors
    X_train_tab = np.stack([extract_temporal_tabular_features(s, seq_len) for s in X_train_raw], axis=0)
    X_train_seq = np.stack([extract_sequence_tensor(s, seq_len) for s in X_train_raw], axis=0)

    rf_path = settings.MODEL_DIR / "rf_activity_model.joblib"
    lstm_path = settings.MODEL_DIR / "lstm_activity_model.pt"
    meta_path = settings.MODEL_DIR / "model_metadata.json"

    trained_components = []

    if model_type in {"random_forest", "ensemble"}:
        scaler = StandardScaler()
        X_train_scaled = scaler.fit_transform(X_train_tab)
        rf = RandomForestClassifier(
            n_estimators=220,
            max_depth=18,
            min_samples_leaf=2,
            random_state=42,
            n_jobs=-1,
        )
        rf.fit(X_train_scaled, y_train)
        joblib.dump({"scaler": scaler, "model": rf, "classes": ACTIVITIES}, rf_path)
        trained_components.append("RandomForest")

    if model_type in {"lstm", "ensemble"}:
        torch.manual_seed(42)
        device = torch.device("cpu")
        lstm = TemporalActivityLSTM(
            input_dim=FRAME_FEATURE_DIM,
            hidden_dim=64,
            num_layers=2,
            num_classes=len(ACTIVITIES),
        ).to(device)
        optimizer = torch.optim.AdamW(lstm.parameters(), lr=2e-3, weight_decay=1e-4)
        criterion = nn.CrossEntropyLoss()

        ds = TensorDataset(
            torch.from_numpy(X_train_seq).float(),
            torch.from_numpy(y_train).long(),
        )
        loader = DataLoader(ds, batch_size=32, shuffle=True)
        lstm.train()
        for _ in range(epochs):
            for bx, by in loader:
                optimizer.zero_grad()
                logits = lstm(bx.to(device))
                loss = criterion(logits, by.to(device))
                loss.backward()
                optimizer.step()

        torch.save(
            {
                "state_dict": lstm.state_dict(),
                "input_dim": FRAME_FEATURE_DIM,
                "hidden_dim": 64,
                "num_layers": 2,
                "num_classes": len(ACTIVITIES),
                "seq_len": seq_len,
                "classes": ACTIVITIES,
            },
            lstm_path,
        )
        trained_components.append("TemporalLSTM")

    version = datetime.now(timezone.utc).strftime("v1.%Y%m%d.%H%M")
    metadata = {
        "model_name": f"HumanSense-{'+'.join(trained_components)}",
        "model_version": version,
        "model_type": model_type,
        "trained_components": trained_components,
        "dataset_name": dataset_name,
        "dataset_source": source_tag,
        "train_samples": int(len(y_train)),
        "test_samples": int(len(y_test)),
        "seq_len": seq_len,
        "classes": ACTIVITIES,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "test_split_path": str(test_split_path),
    }
    meta_path.write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    return metadata


def evaluate_saved_models(
    dataset_path: Optional[Path] = None,
    averaging_method: str = "weighted",
    model_type: str = "ensemble",
) -> Dict[str, Any]:
    """
    Evaluate saved trained models against a real labeled test dataset using scikit-learn metrics.
    """
    meta_path = settings.MODEL_DIR / "model_metadata.json"
    if not meta_path.exists():
        raise FileNotFoundError("No trained model found. Train a model first using POST /api/model/train or ml/train.py.")

    metadata = json.loads(meta_path.read_text(encoding="utf-8"))
    seq_len = int(metadata.get("seq_len", 15))

    if dataset_path is None:
        candidate = settings.DATASET_DIR / "baseline_test_split.npz"
        user_files = [f for f in find_user_datasets(settings.DATASET_DIR) if f.name != "baseline_test_split.npz"]
        if user_files:
            dataset_path = user_files[0]
            dataset_source = "user_labeled_dataset"
        elif candidate.exists():
            dataset_path = candidate
            dataset_source = metadata.get("dataset_source", "synthetic_biomechanical_baseline")
        else:
            raise FileNotFoundError(
                f"No labeled evaluation dataset found in {settings.DATASET_DIR}. "
                "Provide a labeled .csv or .npz dataset to run evaluation."
            )
    else:
        dataset_source = "user_labeled_dataset"

    X_test_raw, y_test, class_labels, dataset_file_name = load_dataset_file(dataset_path, seq_len=seq_len)

    rf_path = settings.MODEL_DIR / "rf_activity_model.joblib"
    lstm_path = settings.MODEL_DIR / "lstm_activity_model.pt"

    probs_list = []
    used_models = []

    if model_type in {"random_forest", "ensemble"} and rf_path.exists():
        bundle = joblib.load(rf_path)
        X_tab = np.stack([extract_temporal_tabular_features(s, seq_len) for s in X_test_raw], axis=0)
        X_scaled = bundle["scaler"].transform(X_tab)
        probs_rf = bundle["model"].predict_proba(X_scaled)
        probs_list.append(probs_rf)
        used_models.append("RandomForest")

    if model_type in {"lstm", "ensemble"} and lstm_path.exists():
        ckpt = torch.load(lstm_path, map_location="cpu", weights_only=True)
        lstm = TemporalActivityLSTM(
            input_dim=ckpt["input_dim"],
            hidden_dim=ckpt["hidden_dim"],
            num_layers=ckpt["num_layers"],
            num_classes=ckpt["num_classes"],
        )
        lstm.load_state_dict(ckpt["state_dict"])
        lstm.eval()
        X_seq = np.stack([extract_sequence_tensor(s, seq_len) for s in X_test_raw], axis=0)
        with torch.no_grad():
            logits = lstm(torch.from_numpy(X_seq).float())
            probs_lstm = torch.softmax(logits, dim=-1).numpy()
        probs_list.append(probs_lstm)
        used_models.append("TemporalLSTM")

    if not probs_list:
        raise FileNotFoundError("Requested trained model artifact is missing on disk.")

    avg_probs = np.mean(probs_list, axis=0)
    y_pred = np.argmax(avg_probs, axis=1)

    metrics = compute_classification_metrics(
        y_true=y_test,
        y_pred=y_pred,
        class_labels=class_labels,
        averaging_method=averaging_method,
    )

    return {
        "model_name": f"HumanSense-{'+'.join(used_models)}",
        "model_version": metadata.get("model_version", "v1"),
        "dataset_name": dataset_file_name if dataset_source == "user_labeled_dataset" else metadata.get("dataset_name", dataset_file_name),
        "dataset_source": dataset_source,
        "train_samples": int(metadata.get("train_samples", 0)),
        "test_samples": int(len(y_test)),
        **metrics,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="HUMAN SENSE AI — Train & Evaluate Activity Classifier")
    parser.add_argument("--dataset-source", default="auto", choices=["auto", "synthetic_biomechanical", "custom_dataset"])
    parser.add_argument("--model-type", default="ensemble", choices=["random_forest", "lstm", "ensemble"])
    parser.add_argument("--epochs", type=int, default=25)
    parser.add_argument("--samples-per-class", type=int, default=180)
    parser.add_argument("--evaluate", action="store_true", help="Also run evaluation on test dataset after training")
    parser.add_argument("--averaging", default="weighted", choices=["weighted", "macro", "micro"])
    args = parser.parse_args()

    train_meta = train_models(
        dataset_source=args.dataset_source,
        model_type=args.model_type,
        epochs=args.epochs,
        samples_per_class=args.samples_per_class,
    )
    print("Training complete:")
    print(json.dumps(train_meta, indent=2))

    if args.evaluate:
        eval_res = evaluate_saved_models(averaging_method=args.averaging, model_type=args.model_type)
        print("\nEvaluation metrics:")
        print(json.dumps(eval_res, indent=2))
