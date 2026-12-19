import { Link } from 'react-router-dom'
import Icon from './Icon.jsx'

export default function Logo({ compact = false, light = false }) {
  return (
    <Link className={`logo ${light ? 'logo--light' : ''}`} to="/" aria-label="KCRPMS home">
      <span className="logo__mark"><Icon name="building" size={23} /></span>
      {!compact && <span><strong>KCRPMS</strong><small>Kilifi County</small></span>}
    </Link>
  )
}
