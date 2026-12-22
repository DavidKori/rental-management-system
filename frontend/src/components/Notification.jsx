//src/components/Notifications.jsx
export default function Notification({ type = "success", message }) {
  if (!message) return null;
  return (
    <div className={`notification notification--${type}`} role="status">
      {message}
    </div>
  );
}
