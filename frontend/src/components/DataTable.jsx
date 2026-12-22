import EmptyState from "./EmptyState.jsx";
import StatusBadge from "./StatusBadge.jsx";
import Icon from "./Icon.jsx";

export default function DataTable({ columns, rows }) {
  if (!rows.length) return <EmptyState />;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key}>{column.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr
              key={
                row.id ||
                row.propertyId ||
                row.unitId ||
                row.paymentId ||
                row.userId ||
                row.leaseId ||
                row.maintenanceId ||
                row.requestId ||
                index
              }
            >
              {columns.map((column) => (
                <td key={column.key}>
                  {column.render ? (
                    column.render(row)
                  ) : column.key === "status" || column.key === "priority" ? (
                    <StatusBadge status={row[column.key]} />
                  ) : (
                    row[column.key]
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
