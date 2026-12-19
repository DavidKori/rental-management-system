import Icon from "./Icon.jsx";
import StatusBadge from "./StatusBadge.jsx";
export default function ProfileCard({ user, onEdit }) {
  return (
    <article className="profile-card">
      <div className="profile-card__top">
        <span className="avatar avatar--large">
          {user.name
            ?.split(" ")
            .map((n) => n[0])
            .join("")}
        </span>
        <div>
          <h2>{user.name}</h2>
          <p>
            {user.role === "LANDLORD"
              ? "Property landlord"
              : "Registered tenant"}
          </p>
        </div>
        <button className="button button--outline" onClick={onEdit}>
          <Icon name="edit" size={17} /> Edit profile
        </button>
      </div>
      <dl>
        <div>
          <dt>Full name</dt>
          <dd>{user.name}</dd>
        </div>
        <div>
          <dt>Email address</dt>
          <dd>{user.email}</dd>
        </div>
        <div>
          <dt>Phone number</dt>
          <dd>{user.phone}</dd>
        </div>
        <div>
          <dt>Account role</dt>
          <dd>{user.role}</dd>
        </div>
        <div>
          <dt>Account status</dt>
          <dd>
            <StatusBadge status={user.status} />
          </dd>
        </div>
      </dl>
    </article>
  );
}
