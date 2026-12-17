import React, { useEffect, useRef, useState } from 'react';
import {
  Cpu,
  Play,
  RefreshCw,
  Upload,
  CheckCircle2,
  AlertCircle,
  Database,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
import type { ModelMetricsResponse } from '../types';
import { Badge } from '../components/ui/Badge';
import { StatCard } from '../components/ui/StatCard';

export const ModelPerformancePage: React.FC = () => {
  const { pushToast, refreshHealth } = useApp();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [data, setData] = useState<ModelMetricsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [training, setTraining] = useState(false);
  const [evaluating, setEvaluating] = useState(false);

  const [modelType, setModelType] = useState<'ensemble' | 'random_forest' | 'lstm'>('ensemble');
  const [datasetSource, setDatasetSource] = useState<'auto' | 'synthetic_biomechanical' | 'custom_dataset'>('auto');
  const [averaging, setAveraging] = useState<'weighted' | 'macro' | 'micro'>('weighted');
  const [selectedDataset, setSelectedDataset] = useState<string>('');

  const loadMetrics = async () => {
    try {
      const res = await api.getModelMetrics();
      setData(res);
      if (res.available_datasets.length > 0 && !selectedDataset) {
        setSelectedDataset(res.available_datasets[0]);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMetrics();
  }, []);

  const handleTrain = async () => {
    setTraining(true);
    try {
      await api.trainModel({
        dataset_source: datasetSource,
        model_type: modelType,
        epochs: 20,
        samples_per_class: 180,
      });
      await loadMetrics();
      await refreshHealth();
      pushToast({
        type: 'success',
        title: 'Model training completed',
        message: 'Weights saved to ml/saved_models/. Run evaluation to compute test metrics.',
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Training failed',
        message: err instanceof Error ? err.message : 'Unable to train model',
      });
    } finally {
      setTraining(false);
    }
  };

  const handleEvaluate = async () => {
    setEvaluating(true);
    try {
      await api.evaluateModel({
        dataset_path: selectedDataset || null,
        averaging_method: averaging,
        model_type: modelType,
      });
      await loadMetrics();
      await refreshHealth();
      pushToast({
        type: 'success',
        title: 'Scikit-learn evaluation complete',
        message: `Metrics computed using ${averaging} averaging.`,
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Evaluation failed',
        message: err instanceof Error ? err.message : 'Unable to evaluate model',
      });
    } finally {
      setEvaluating(false);
    }
  };

  const handleUploadDataset = async (file: File) => {
    try {
      const res = await api.uploadDataset(file);
      await loadMetrics();
      setSelectedDataset(res.filename);
      pushToast({
        type: 'success',
        title: 'Labeled dataset uploaded',
        message: `${res.filename} stored in ml/datasets/.`,
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Dataset upload failed',
        message: err instanceof Error ? err.message : 'Invalid dataset file',
      });
    }
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center text-xs text-slate-400">
        <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> Loading model telemetry...
      </div>
    );
  }

  const evalRes = data?.evaluation || null;
  const perClassChart = evalRes
    ? evalRes.class_labels.map((cls) => ({
        activity: cls,
        precision: Number(((evalRes.per_class_metrics[cls]?.precision || 0) * 100).toFixed(1)),
        recall: Number(((evalRes.per_class_metrics[cls]?.recall || 0) * 100).toFixed(1)),
        f1: Number(((evalRes.per_class_metrics[cls]?.f1_score || 0) * 100).toFixed(1)),
      }))
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Model Performance &amp; Scikit-Learn Evaluation
          </h2>
          <p className="text-xs text-slate-400">
            Train temporal Random Forest / PyTorch LSTM classifiers and evaluate strictly against labeled datasets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.npz"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleUploadDataset(f);
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#141822] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10"
          >
            <Upload className="h-3.5 w-3.5 text-cyan-400" />
            Load Labeled Dataset (.csv/.npz)
          </button>
        </div>
      </div>

      {/* Training & Evaluation Control Panel */}
      <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4 text-xs">
          <div>
            <label className="text-slate-400">Classifier Architecture</label>
            <select
              value={modelType}
              onChange={(e) =>
                setModelType(e.target.value as 'ensemble' | 'random_forest' | 'lstm')
              }
              className="mt-1 w-full rounded-md border border-white/10 bg-[#0B0D12] px-2.5 py-2 text-slate-200"
            >
              <option value="ensemble">Ensemble (Random Forest + PyTorch LSTM)</option>
              <option value="random_forest">Random Forest (Temporal Features)</option>
              <option value="lstm">PyTorch Bidirectional LSTM</option>
            </select>
          </div>

          <div>
            <label className="text-slate-400">Training Dataset Source</label>
            <select
              value={datasetSource}
              onChange={(e) =>
                setDatasetSource(
                  e.target.value as 'auto' | 'synthetic_biomechanical' | 'custom_dataset',
                )
              }
              className="mt-1 w-full rounded-md border border-white/10 bg-[#0B0D12] px-2.5 py-2 text-slate-200"
            >
              <option value="auto">Auto (User Dataset or Baseline)</option>
              <option value="synthetic_biomechanical">Biomechanical Baseline Generator</option>
              <option value="custom_dataset">User Labeled Dataset Only</option>
            </select>
          </div>

          <div>
            <label className="text-slate-400">Evaluation Test Dataset</label>
            <select
              value={selectedDataset}
              onChange={(e) => setSelectedDataset(e.target.value)}
              className="mt-1 w-full rounded-md border border-white/10 bg-[#0B0D12] px-2.5 py-2 text-slate-200"
            >
              {data?.available_datasets.length ? (
                data.available_datasets.map((ds) => (
                  <option key={ds} value={ds}>
                    {ds}
                  </option>
                ))
              ) : (
                <option value="">No test dataset found</option>
              )}
            </select>
          </div>

          <div>
            <label className="text-slate-400">Metric Averaging</label>
            <select
              value={averaging}
              onChange={(e) => setAveraging(e.target.value as 'weighted' | 'macro' | 'micro')}
              className="mt-1 w-full rounded-md border border-white/10 bg-[#0B0D12] px-2.5 py-2 text-slate-200"
            >
              <option value="weighted">Weighted Average</option>
              <option value="macro">Macro Average</option>
              <option value="micro">Micro Average</option>
            </select>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-3">
          <div className="text-xs text-slate-400">
            {data?.training_info ? (
              <span>
                Trained Model: <strong className="text-slate-200">{data.training_info.model_name}</strong>{' '}
                ({data.training_info.model_version}) · Train: {data.training_info.train_samples} samples
              </span>
            ) : (
              <span>No trained model weights saved in ml/saved_models/ yet.</span>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleTrain}
              disabled={training}
              className="inline-flex items-center gap-1.5 rounded-md border border-violet-500/40 bg-violet-600/20 px-3 py-1.5 text-xs font-medium text-violet-200 hover:bg-violet-600/30 disabled:opacity-50"
            >
              {training ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Cpu className="h-3.5 w-3.5" />}
              {training ? 'Training...' : 'Train Classifier'}
            </button>
            <button
              type="button"
              onClick={handleEvaluate}
              disabled={evaluating || !data?.classifier_loaded}
              className="inline-flex items-center gap-1.5 rounded-md bg-cyan-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-cyan-500 disabled:opacity-40"
            >
              {evaluating ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              {evaluating ? 'Evaluating...' : 'Run Evaluation'}
            </button>
          </div>
        </div>
      </div>

      {/* Honest Evaluation Pending vs Evaluated Results */}
      {!evalRes ? (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-6">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-amber-200">Evaluation Pending</h3>
                <Badge variant="amber">No Fabricated Metrics</Badge>
              </div>
              <p className="text-xs leading-relaxed text-amber-100/80">
                {data?.instructions ||
                  'No labeled evaluation has been executed yet. Load a labeled .csv/.npz dataset into ml/datasets/ (or train the baseline classifier to create a held-out split) and click "Run Evaluation" to compute real Scikit-learn metrics.'}
              </p>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Evaluation Metadata Banner */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              <span>
                Evaluated <strong>{evalRes.model_name}</strong> ({evalRes.model_version}) on{' '}
                <strong>{evalRes.dataset_name}</strong> ({evalRes.test_samples} test /{' '}
                {evalRes.train_samples} train samples)
              </span>
            </div>
            <span className="font-mono text-[11px] text-emerald-300">
              {new Date(evalRes.evaluated_at).toLocaleString()}
            </span>
          </div>

          {/* 4 Headline Metrics */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Accuracy"
              value={`${(evalRes.accuracy * 100).toFixed(2)}%`}
              sublabel={`${evalRes.test_samples} test samples`}
              icon={CheckCircle2}
              accent="emerald"
            />
            <StatCard
              label={`Precision (${evalRes.averaging_method})`}
              value={`${(evalRes.precision * 100).toFixed(2)}%`}
              sublabel="Scikit-learn precision_score"
              icon={Cpu}
              accent="cyan"
            />
            <StatCard
              label={`Recall (${evalRes.averaging_method})`}
              value={`${(evalRes.recall * 100).toFixed(2)}%`}
              sublabel="Scikit-learn recall_score"
              icon={Database}
              accent="violet"
            />
            <StatCard
              label={`F1-Score (${evalRes.averaging_method})`}
              value={`${(evalRes.f1_score * 100).toFixed(2)}%`}
              sublabel={`Source: ${evalRes.dataset_source}`}
              icon={Cpu}
              accent="amber"
            />
          </div>

          {/* Precision vs Recall Bar Chart & Confusion Matrix */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4 lg:col-span-6">
              <h3 className="text-sm font-semibold text-slate-200">
                Per-Class Precision, Recall &amp; F1-Score (%)
              </h3>
              <div className="mt-3 h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={perClassChart}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="activity" stroke="#64748B" fontSize={10} />
                    <YAxis stroke="#64748B" fontSize={11} domain={[0, 100]} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#141822',
                        borderColor: 'rgba(255,255,255,0.1)',
                        borderRadius: '8px',
                        fontSize: '11px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="precision" fill="#22D3EE" name="Precision %" />
                    <Bar dataKey="recall" fill="#8B5CF6" name="Recall %" />
                    <Bar dataKey="f1" fill="#10B981" name="F1 %" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Confusion Matrix Heatmap */}
            <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4 lg:col-span-6 overflow-x-auto">
              <h3 className="text-sm font-semibold text-slate-200">
                Confusion Matrix Heatmap
              </h3>
              <p className="text-[11px] text-slate-500">
                Rows = True Activity · Columns = Predicted Activity
              </p>
              <div className="mt-3 min-w-[420px]">
                <table className="w-full border-collapse text-center text-[11px]">
                  <thead>
                    <tr>
                      <th className="p-1.5 text-left text-slate-500">True \ Pred</th>
                      {evalRes.class_labels.map((lbl) => (
                        <th key={lbl} className="p-1 text-slate-400 font-medium">
                          {lbl.slice(0, 4)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {evalRes.confusion_matrix.map((row, rIdx) => {
                      const rowMax = Math.max(1, ...row);
                      return (
                        <tr key={evalRes.class_labels[rIdx]}>
                          <td className="p-1.5 text-left font-medium text-slate-300">
                            {evalRes.class_labels[rIdx]}
                          </td>
                          {row.map((val, cIdx) => {
                            const alpha = val === 0 ? 0.04 : 0.15 + 0.65 * (val / rowMax);
                            const bg =
                              rIdx === cIdx
                                ? `rgba(16, 185, 129, ${alpha})`
                                : val > 0
                                  ? `rgba(244, 63, 94, ${alpha})`
                                  : 'rgba(255, 255, 255, 0.02)';
                            return (
                              <td
                                key={cIdx}
                                style={{ backgroundColor: bg }}
                                className="border border-white/[0.06] p-1.5 font-mono text-slate-100 tabular-nums"
                              >
                                {val}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Per-Class Table */}
          <div className="rounded-lg border border-white/[0.08] bg-[#11141C] p-4 overflow-x-auto">
            <h3 className="text-sm font-semibold text-slate-200 mb-3">
              Per-Class Classification Report
            </h3>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-slate-400">
                  <th className="pb-2">Activity Class</th>
                  <th className="pb-2">Precision</th>
                  <th className="pb-2">Recall</th>
                  <th className="pb-2">F1-Score</th>
                  <th className="pb-2">Support</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {evalRes.class_labels.map((cls) => {
                  const m = evalRes.per_class_metrics[cls];
                  return (
                    <tr key={cls}>
                      <td className="py-2 font-medium text-slate-200">{cls}</td>
                      <td className="py-2 font-mono text-cyan-300">
                        {((m?.precision || 0) * 100).toFixed(2)}%
                      </td>
                      <td className="py-2 font-mono text-violet-300">
                        {((m?.recall || 0) * 100).toFixed(2)}%
                      </td>
                      <td className="py-2 font-mono text-emerald-400">
                        {((m?.f1_score || 0) * 100).toFixed(2)}%
                      </td>
                      <td className="py-2 font-mono text-slate-400">{m?.support || 0}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
