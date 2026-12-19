import { NavLink, useNavigate } from 'react-router-dom'
import Logo from './Logo.jsx'
import Icon from './Icon.jsx'
import { useAuth } from '../context/AuthContext.jsx'

const landlordLinks = [
  ['Dashboard', '/landlord/dashboard', 'grid'], ['My Properties', '/landlord/properties', 'building'],
  ['Rental Units', '/landlord/units', 'home'], ['Tenants', '/landlord/tenants', 'users'],
  ['Leases', '/landlord/leases', 'file'], ['Rent Payments', '/landlord/payments', 'wallet'],
  ['Maintenance', '/landlord/maintenance', 'tool'], ['Profile', '/landlord/profile', 'user'],
]
const tenantLinks = [
  ['Dashboard', '/tenant/dashboard', 'grid'], ['My Tenancy', '/tenant/tenancy', 'home'],
  ['Lease Details', '/tenant/lease', 'file'], ['Rent Payments', '/tenant/payments', 'wallet'],
  ['Payment History', '/tenant/payment-history', 'calendar'], ['Maintenance', '/tenant/maintenance', 'tool'],
  ['Profile', '/tenant/profile', 'user'],
]

export default function Sidebar({ open, onClose }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const links = user.role === 'LANDLORD' ? landlordLinks : tenantLinks
  const handleLogout = () => { logout(); navigate('/login') }
  return <><aside className={`sidebar ${open ? 'is-open' : ''}`}><div className="sidebar__logo"><Logo light/></div><p className="sidebar__label">Workspace</p><nav>{links.map(([label, path, icon]) => <NavLink key={path} to={path} onClick={onClose}><Icon name={icon} size={19}/><span>{label}</span></NavLink>)}</nav><div className="sidebar__bottom"><button onClick={handleLogout}><Icon name="logout" size={19}/>Log out</button><p>Secure rental management<br/>KCRPMS v1.0</p></div></aside>{open && <button className="sidebar-scrim" onClick={onClose} aria-label="Close navigation"/>}</>
}
