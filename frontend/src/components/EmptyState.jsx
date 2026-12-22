import Icon from "./Icon.jsx";
export default function EmptyState({
  title = "No records found",
  message = "Try changing your search or filters.",
}) {
  return (
    <div className="empty">
      <Icon name="search" size={28} />
      <strong>{title}</strong>
      <p>{message}</p>
    </div>
  );
}
