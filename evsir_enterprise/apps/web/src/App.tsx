import { BrowserRouter, Route, Routes } from "react-router";
import MainLayout from "./layouts/MainLayout";
import Dashboard from "./pages/Dashboard";
import Intel from "./pages/Intel";
import Reports from "./pages/Reports";
import Graph from "./pages/Graph";
import Trends from "./pages/Trends";
import Financials from "./pages/Financials";
import ExpertColumn from "./pages/ExpertColumn";
import Analyst from "./pages/Analyst";
import DataService from "./pages/DataService";
import Org from "./pages/Org";
import Billing from "./pages/Billing";
import PlanDetail from "./pages/PlanDetail";
import EntityDetail from "./pages/EntityDetail";
import Login from "./pages/Login";
import Profile from "./pages/Profile";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<MainLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="intel" element={<Intel />} />
          <Route path="reports" element={<Reports />} />
          <Route path="graph" element={<Graph />} />
          <Route path="trends" element={<Trends />} />
          <Route path="financials" element={<Financials />} />
          <Route path="column" element={<ExpertColumn />} />
          <Route path="analyst" element={<Analyst />} />
          <Route path="data" element={<DataService />} />
          <Route path="org" element={<Org />} />
          <Route path="billing" element={<Billing />} />
          <Route path="plan/:id" element={<PlanDetail />} />
          <Route path="graph/:id" element={<EntityDetail />} />
          <Route path="profile" element={<Profile />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
