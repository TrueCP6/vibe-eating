import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import PlanPage from './pages/Plan';
import PricesPage from './pages/Prices';
import RecipeDetail from './pages/RecipeDetail';
import RecipeEdit from './pages/RecipeEdit';
import RecipesPage from './pages/Recipes';
import SettingsPage from './pages/Settings';

const tabs = [
  { to: '/plan', label: 'Plan', icon: 'M4 5h16M4 12h16M4 19h10' },
  { to: '/recipes', label: 'Recipes', icon: 'M6 3h12v18l-6-4-6 4z' },
  { to: '/prices', label: 'Prices', icon: 'M4 19V9m6 10V5m6 14v-7m4 7H2' },
  { to: '/settings', label: 'Settings', icon: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm7-3 2-1-2-4-2 1-2-2V4h-4v2L9 8 7 7 5 11l2 1v0l-2 1 2 4 2-1 2 2v2h4v-2l2-2 2 1 2-4z' },
];

export default function App() {
  return (
    <div className="shell">
      <header className="topbar">
        <span className="brand">Vibe Eating</span>
        <nav className="tabs-top">
          {tabs.map((t) => (
            <NavLink key={t.to} to={t.to}>
              {t.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="content">
        <Routes>
          <Route path="/" element={<Navigate to="/plan" replace />} />
          <Route path="/plan" element={<PlanPage />} />
          <Route path="/recipes" element={<RecipesPage />} />
          <Route path="/recipes/new" element={<RecipeEdit />} />
          <Route path="/recipes/:id" element={<RecipeDetail />} />
          <Route path="/recipes/:id/edit" element={<RecipeEdit />} />
          <Route path="/prices" element={<PricesPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/plan" replace />} />
        </Routes>
      </main>
      <nav className="tabs-bottom">
        {tabs.map((t) => (
          <NavLink key={t.to} to={t.to}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={t.icon} />
            </svg>
            <span>{t.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
