import Icon from './Icon.jsx'
export default function SearchBar({ value, onChange, placeholder = 'Search records...' }) {
  return <label className="search"><Icon name="search" size={18}/><span className="sr-only">Search</span><input value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder}/></label>
}
