from typing import Any, Dict, List
import numpy as np
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    precision_recall_fscore_support,
)


def compute_classification_metrics(
    y_true: np.ndarray,
    y_pred: np.ndarray,
    class_labels: List[str],
    averaging_method: str = "weighted",
) -> Dict[str, Any]:
    """
    Compute genuine Scikit-learn classification metrics (Accuracy, Precision, Recall, F1,
    per-class metrics, and Confusion Matrix) from true and predicted labels.
    """
    if averaging_method not in {"weighted", "macro", "micro"}:
        averaging_method = "weighted"

    label_indices = list(range(len(class_labels)))
    accuracy = float(accuracy_score(y_true, y_pred))
    precision, recall, f1, _ = precision_recall_fscore_support(
        y_true,
        y_pred,
        average=averaging_method,
        zero_division=0,
    )

    p_cls, r_cls, f1_cls, support_cls = precision_recall_fscore_support(
        y_true,
        y_pred,
        labels=label_indices,
        average=None,
        zero_division=0,
    )
    cm = confusion_matrix(y_true, y_pred, labels=label_indices)

    per_class: Dict[str, Dict[str, Any]] = {}
    for idx, label in enumerate(class_labels):
        per_class[label] = {
            "precision": round(float(p_cls[idx]), 4),
            "recall": round(float(r_cls[idx]), 4),
            "f1_score": round(float(f1_cls[idx]), 4),
            "support": int(support_cls[idx]),
        }

    return {
        "accuracy": round(accuracy, 4),
        "precision": round(float(precision), 4),
        "recall": round(float(recall), 4),
        "f1_score": round(float(f1), 4),
        "averaging_method": averaging_method,
        "per_class_metrics": per_class,
        "confusion_matrix": cm.tolist(),
        "class_labels": list(class_labels),
    }
