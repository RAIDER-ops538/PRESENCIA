import Icon from "./Icon.jsx";

const labels = {
  present: "Présent",
  absent: "Absent",
  retard: "Retard",
  depart_anticipe: "Départ anticipé",
  en_attente_fin: "En attente de fin",
  en_attente: "À valider",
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
  retard: "info",
  depart_anticipe: "purple",
  en_attente_fin: "info",
  en_attente: "info",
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
  depart_anticipe: "logout",
  en_attente_fin: "clock",
  en_attente: "clock",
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
