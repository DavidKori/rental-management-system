export default function FormInput({ label, error, id, ...props }) {
  return (
    <label className="field" htmlFor={id}>
      <span>{label}</span>
      <input id={id} {...props} />
      {error && <small className="field__error">{error}</small>}
    </label>
  )
}
