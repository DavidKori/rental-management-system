import ManagementPage from '../ManagementPage.jsx'
import { payments } from '../../data/mockData.js'
const history=[payments[0],{...payments[0],id:2,reference:'PAY-1027',period:'October 2025',date:'04 Oct 2025'},{...payments[0],id:3,reference:'PAY-0982',period:'September 2025',date:'02 Sep 2025'}]
export default function PaymentHistory(){return <ManagementPage title="Payment History" description="Search and review payments recorded against your tenancy." rows={history} filters={['Paid','Pending','Overdue']} columns={[{key:'reference',label:'Reference'},{key:'period',label:'Payment period'},{key:'amount',label:'Amount paid'},{key:'date',label:'Payment date'},{key:'status',label:'Status'}]}/>}
