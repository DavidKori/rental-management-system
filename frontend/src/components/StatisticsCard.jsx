import Icon from "./Icon.jsx";
export default function StatisticsCard({
  icon,
  label,
  value,
  note,
  tone = "green",
}) {
  return (
    <article className="stat-card">
      <span className={`stat-card__icon stat-card__icon--${tone}`}>
        <Icon name={icon} />
      </span>
      <div>
        <p>{label}</p>
        <strong>{value}</strong>
        <small>{note}</small>
      </div>
    </article>
  );
}
