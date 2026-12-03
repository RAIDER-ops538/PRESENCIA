import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";

export default function ProtectedRoute({ roleRequis }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (roleRequis && user.role !== roleRequis) return <Navigate to="/" replace />;
  return <Outlet />;
}
