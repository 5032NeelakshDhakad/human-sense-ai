import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider } from './context/AppContext';
import { AppLayout } from './layouts/AppLayout';
import { OverviewPage } from './pages/OverviewPage';
import { LiveDetectionPage } from './pages/LiveDetectionPage';
import { VideoAnalysisPage } from './pages/VideoAnalysisPage';
import { PoseIntelligencePage } from './pages/PoseIntelligencePage';
import { BehaviourAnalyticsPage } from './pages/BehaviourAnalyticsPage';
import { ActivityTimelinePage } from './pages/ActivityTimelinePage';
import { MultiPersonTrackingPage } from './pages/MultiPersonTrackingPage';
import { ModelPerformancePage } from './pages/ModelPerformancePage';
import { SessionHistoryPage } from './pages/SessionHistoryPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';

export const App: React.FC = () => {
  return (
    <AppProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/" element={<OverviewPage />} />
            <Route path="/live" element={<LiveDetectionPage />} />
            <Route path="/video" element={<VideoAnalysisPage />} />
            <Route path="/pose" element={<PoseIntelligencePage />} />
            <Route path="/behaviour" element={<BehaviourAnalyticsPage />} />
            <Route path="/timeline" element={<ActivityTimelinePage />} />
            <Route path="/multi-person" element={<MultiPersonTrackingPage />} />
            <Route path="/model" element={<ModelPerformancePage />} />
            <Route path="/sessions" element={<SessionHistoryPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AppProvider>
  );
};

export default App;
