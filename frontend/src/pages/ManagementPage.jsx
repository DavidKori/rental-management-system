import { useMemo, useState } from "react";
import DashboardShell from "../components/DashboardShell.jsx";
import DataTable from "../components/DataTable.jsx";
import SearchBar from "../components/SearchBar.jsx";
import Modal from "../components/Modal.jsx";
import Icon from "../components/Icon.jsx";
import Notification from "../components/Notification.jsx";

export default function ManagementPage({
  title,
  description,
  rows,
  columns,
  actionLabel,
  modalTitle,
  formFields = [],
  filters = [],
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const visible = useMemo(
    () =>
      rows.filter((row) => {
        const searchMatch = Object.values(row)
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase());
        const filterMatch =
          filter === "All" || row.status === filter || row.priority === filter;
        return searchMatch && filterMatch;
      }),
    [rows, query, filter],
  );
  const submit = (event) => {
    event.preventDefault();
    setOpen(false);
    setNotice(
      "The form is ready. Connect the confirmed backend endpoint to save this record.",
    );
    window.setTimeout(() => setNotice(""), 5000);
  };
  return (
    <DashboardShell title={title}>
      <div className="page-intro">
        <div>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
        {actionLabel && (
          <button className="button" onClick={() => setOpen(true)}>
            <Icon name="plus" size={18} />
            {actionLabel}
          </button>
        )}
      </div>
      <Notification type="info" message={notice} />
      <section className="data-card">
        <div className="data-card__toolbar">
          <SearchBar
            value={query}
            onChange={setQuery}
            placeholder={`Search ${title.toLowerCase()}...`}
          />
          {filters.length > 0 && (
            <label className="select-filter">
              <span className="sr-only">Filter records</span>
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option>All</option>
                {filters.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
          )}
          <span className="record-count">
            {visible.length} record{visible.length === 1 ? "" : "s"}
          </span>
        </div>
        <DataTable columns={columns} rows={visible} />
      </section>
      <Modal
        open={open}
        title={modalTitle || actionLabel}
        onClose={() => setOpen(false)}
      >
        <form className="modal-form" onSubmit={submit}>
          {formFields.map((field) => (
            <label key={field}>
              <span>{field}</span>
              {field.toLowerCase().includes("description") ? (
                <textarea rows="4" required />
              ) : (
                <input required />
              )}
            </label>
          ))}
          <p className="form-note">
            Records are only saved after the connected API confirms success.
          </p>
          <div className="modal__actions">
            <button
              type="button"
              className="button button--quiet"
              onClick={() => setOpen(false)}
            >
              Cancel
            </button>
            <button className="button" type="submit">
              Submit
            </button>
          </div>
        </form>
      </Modal>
    </DashboardShell>
  );
}
