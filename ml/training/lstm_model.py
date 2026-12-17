import torch
import torch.nn as nn


class TemporalActivityLSTM(nn.Module):
    """
    Bidirectional 2-layer LSTM classifier over temporal sequences of 42-D normalized pose features.
    """

    def __init__(
        self,
        input_dim: int = 42,
        hidden_dim: int = 64,
        num_layers: int = 2,
        num_classes: int = 8,
        dropout: float = 0.25,
    ) -> None:
        super().__init__()
        self.norm = nn.LayerNorm(input_dim)
        self.lstm = nn.LSTM(
            input_size=input_dim,
            hidden_size=hidden_dim,
            num_layers=num_layers,
            batch_first=True,
            dropout=dropout if num_layers > 1 else 0.0,
            bidirectional=True,
        )
        feat_dim = hidden_dim * 2
        self.classifier = nn.Sequential(
            nn.Linear(feat_dim * 2, 64),
            nn.ReLU(),
            nn.Dropout(dropout),
            nn.Linear(64, num_classes),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        # x: (batch, seq_len, input_dim)
        x_norm = self.norm(x)
        out, _ = self.lstm(x_norm)
        mean_pool = torch.mean(out, dim=1)
        last_step = out[:, -1, :]
        combined = torch.cat([mean_pool, last_step], dim=1)
        return self.classifier(combined)
