import { Navigate, Route, Routes } from 'react-router-dom';
import { Layout, type NavItem } from './components/Layout';
import { useScope } from './hooks/useScope';
import { Board } from './pages/Board';
import { Bank } from './pages/Bank';
import { Statements } from './pages/Statements';
import { Settings } from './pages/Settings';
import { SyncIssues } from './pages/SyncIssues';

const NAV: NavItem[] = [
  { to: '/', label: 'Tickets', icon: '▤' },
  { to: '/bank', label: 'Hour bank', icon: '◔' },
  { to: '/statements', label: 'Month close', icon: '✓' },
  { to: '/device', label: 'Device', icon: '⟳' },
];

export function App() {
  const { code } = useScope();
  return (
    <Layout title="Retainly" scope={code} nav={NAV}>
      <Routes>
        <Route path="/" element={<Board />} />
        <Route path="/bank" element={<Bank />} />
        <Route path="/statements" element={<Statements />} />
        <Route path="/device" element={<><SyncIssues /><Settings /></>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}
