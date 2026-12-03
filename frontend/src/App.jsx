import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import Navbar from "./components/Navbar.jsx";
import ProtectedRoute from "./components/ProtectedRoute.jsx";
import { useAuth } from "./context/AuthContext.jsx";
import Login from "./pages/Login.jsx";
import Inscription from "./pages/Inscription.jsx";
import EnseignantCours from "./pages/EnseignantCours.jsx";
import FeuilleAppel from "./pages/FeuilleAppel.jsx";
import EtudiantAbsences from "./pages/EtudiantAbsences.jsx";
import EtudiantNotifications from "./pages/EtudiantNotifications.jsx";
import EtudiantCarte from "./pages/EtudiantCarte.jsx";
import AdminDashboard from "./pages/AdminDashboard.jsx";
import AdminJustificatifs from "./pages/AdminJustificatifs.jsx";
import AdminUtilisateurs from "./pages/AdminUtilisateurs.jsx";
import AdminPedagogie from "./pages/AdminPedagogie.jsx";
import Profil from "./pages/Profil.jsx";

function HomeRedirect() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  const destination = {
    enseignant: "/enseignant/cours",
    etudiant: "/etudiant/carte",
    administrateur: "/admin/dashboard",
  }[user.role];
  return <Navigate to={destination || "/login"} replace />;
}

function Workspace() {
  const { pathname } = useLocation();
  const isStudentHome = pathname === "/etudiant/carte";
  const isAdminWorkspace = pathname.startsWith("/admin") || pathname.startsWith("/administration");
  return <div className={`workspace${isStudentHome ? " workspace-student-home" : ""}${isAdminWorkspace ? " workspace-admin" : ""}`}>
    <Navbar />
    <div className="workspace-main"><Routes>
    <Route element={<ProtectedRoute />}>
      <Route path="/profil" element={<Profil />} />
    </Route>
    <Route element={<ProtectedRoute roleRequis="enseignant" />}>
      <Route path="/enseignant/cours" element={<EnseignantCours />} />
      <Route path="/enseignant/seances/:id" element={<FeuilleAppel />} />
      <Route path="/enseignant/seances/:id/appel" element={<FeuilleAppel />} />
    </Route>
    <Route element={<ProtectedRoute roleRequis="etudiant" />}>
      <Route path="/etudiant/absences" element={<EtudiantAbsences />} />
      <Route path="/etudiant/notifications" element={<EtudiantNotifications />} />
      <Route path="/etudiant/carte" element={<EtudiantCarte />} />
    </Route>
    <Route element={<ProtectedRoute roleRequis="administrateur" />}>
      <Route path="/admin/dashboard" element={<AdminDashboard />} />
      <Route path="/admin/justificatifs" element={<AdminJustificatifs />} />
      <Route path="/admin/utilisateurs" element={<AdminUtilisateurs />} />
      <Route path="/admin/pedagogie" element={<AdminPedagogie />} />
      <Route path="/administration" element={<AdminDashboard />} />
      <Route path="/administration/justificatifs" element={<AdminJustificatifs />} />
      <Route path="/administration/utilisateurs" element={<AdminUtilisateurs />} />
    </Route>
    <Route path="*" element={<HomeRedirect />} />
    </Routes></div>
  </div>;
}

export default function App() {
  return <Routes>
    <Route path="/login" element={<Login />} />
    <Route path="/inscription" element={<Inscription />} />
    <Route path="/connexion" element={<Navigate to="/login" replace />} />
    <Route path="/*" element={<Workspace />} />
  </Routes>;
}
