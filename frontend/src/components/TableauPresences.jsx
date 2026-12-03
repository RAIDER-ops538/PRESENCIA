import StatusBadge from "./StatusBadge.jsx";
import Icon from "./Icon.jsx";

const statuses = [
  { value: "present", label: "Présent", icon: "checkCircle" },
  { value: "retard", label: "Retard", icon: "clock" },
  { value: "absent", label: "Absent", icon: "x" },
];

export function AttendanceSegments({ value, onChange, disabled }) {
  return (
    <div className="segmented-control" role="group" aria-label="Statut de présence">
      {statuses.map((status) => (
        <button
          key={status.value}
          type="button"
          disabled={disabled}
          aria-pressed={value === status.value}
          className={`segment ${value === status.value ? `segment-${status.value}` : ""}`}
          onClick={() => onChange(status.value)}
        >
          <Icon name={status.icon} size={13} />
          {status.label}
        </button>
      ))}
    </div>
  );
}

export default function TableauPresences({ rows, onStatusChange, readOnly = false }) {
  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            <th>Étudiant</th>
            <th>Numéro étudiant</th>
            <th>Début</th>
            <th>Fin</th>
            <th>{readOnly ? "Statut" : "Présence"}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.etudiant_id || row.id}>
              <td>
                <strong>{row.prenom} {row.nom}</strong>
                {row.email && <span className="cell-subtitle">{row.email}</span>}
              </td>
              <td className="mono">{row.numero_etudiant || "—"}</td>
              <td className="tabular">{row.heure_debut || "—"}</td>
              <td className="tabular">{row.heure_fin || "—"}</td>
              <td>
                {readOnly
                  ? <StatusBadge status={row.etat_pointage || row.statut} />
                  : (
                    <>
                      <span className="print-only-status"><StatusBadge status={row.etat_pointage || row.statut} /></span>
                      <span className="no-print">
                        {row.statut === "depart_anticipe" && <StatusBadge status={row.statut} />}
                        {row.etat_pointage === "en_attente_fin" && <StatusBadge status={row.etat_pointage} />}
                        <AttendanceSegments
                          value={row.statut === "depart_anticipe" ? "present" : row.statut}
                          onChange={(value) => onStatusChange(row.etudiant_id, value)}
                        />
                      </span>
                    </>
                  )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
