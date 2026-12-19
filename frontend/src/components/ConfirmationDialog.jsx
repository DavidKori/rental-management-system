import Modal from './Modal.jsx'
export default function ConfirmationDialog({ open, title, message, onCancel, onConfirm }) {
  return <Modal open={open} title={title} onClose={onCancel}><p>{message}</p><div className="modal__actions"><button className="button button--quiet" onClick={onCancel}>Cancel</button><button className="button button--danger" onClick={onConfirm}>Confirm</button></div></Modal>
}
