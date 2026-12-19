import EmptyState from './EmptyState.jsx'
import StatusBadge from './StatusBadge.jsx'
import Icon from './Icon.jsx'

export default function DataTable({ columns, rows }) {
  if (!rows.length) return <EmptyState />
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{columns.map((column) => <th key={column.key}>{column.label}</th>)}</tr></thead>
        <tbody>{rows.map((row, index) => (
          <tr key={row.id || index}>{columns.map((column) => (
            <td key={column.key}>
              {column.key === 'status' || column.key === 'priority'
                ? <StatusBadge status={row[column.key]} />
                : column.key === 'action'
                  ? <button className="table-action">View details <Icon name="chevron" size={15}/></button>
                  : row[column.key]}
            </td>
          ))}</tr>
        ))}</tbody>
      </table>
    </div>
  )
}
