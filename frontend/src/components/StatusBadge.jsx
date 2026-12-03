import Icon from "./Icon.jsx";

const labels = {
  present: "Présent",
  absent: "Absent",
  retard: "Retard",
  en_examen: "En examen",
  accepte: "Accepté",
  refuse: "Refusé",
  actif: "Actif",
  desactive: "Désactivé",
};

const variants = {
  present: "success",
  accepte: "success",
  actif: "success",
  retard: "warning",
  en_examen: "warning",
  absent: "danger",
  refuse: "danger",
  desactive: "danger",
};

const statusIcons = {
  present: "checkCircle",
  accepte: "checkCircle",
  actif: "shield",
  retard: "clock",
  en_examen: "clock",
  absent: "x",
  refuse: "x",
  desactive: "lock",
  neutral: "file",
};

export default function StatusBadge({ status, children }) {
  return (
    <span className={`badge badge-${variants[status] || "neutral"}`}>
      {statusIcons[status] && <Icon name={statusIcons[status]} size={13} className="badge-icon" />}
      {children || labels[status] || status}
    </span>
  );
}
