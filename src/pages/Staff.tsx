import {lazy,Suspense,useState,type FormEvent} from 'react';
import {Banknote,CalendarCheck,Download,KeyRound,Plus,Printer,Search,Users,Wallet} from 'lucide-react';
import {usePOS} from '../lib/context';
import {Modal} from '../components/ui';
import {commandId,dateTime,money} from '../lib/format';
import {businessDate} from '../../shared/costing';
import {staffBalance,type Employee,type Payroll} from '../../shared/staff';
import {sharedCloudSource} from '../lib/cloud-shared';
import '../styles/staff.css';

const AccessAccounts=lazy(()=>import('./Management'));

function csv(name:string,rows:unknown[][]){const cell=(value:unknown)=>{let text=String(value??'');if(/^[=+@-]/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"';};const url=URL.createObjectURL(new Blob(['\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
const escape=(value:unknown)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const localDateTime=(iso?:string|null)=>iso?new Date(Date.parse(iso)+330*60000).toISOString().slice(0,16):'';
type Dialog='employee'|'account'|'payroll'|'attendance'|null;

const sections = [
 {id:'employees',label:'Employees',icon:Users,description:'Create employee profiles and review employment details.',exportLabel:''},
 {id:'attendance',label:'Attendance',icon:CalendarCheck,description:'Record attendance and check-in or check-out times for the selected working day.',exportLabel:'Export attendance'},
 {id:'accounts',label:'Advances & loans',icon:Wallet,description:'Record money issued, collect repayments and review employee balances.',exportLabel:'Export ledger'},
 {id:'payroll',label:'Payroll',icon:Banknote,description:'Pay monthly salaries, apply recoveries and print payslips.',exportLabel:'Export payroll'},
] as const;
type StaffSection = typeof sections[number]['id'];

export default function Staff(){
 const {data,branchId,mutate,notify}=usePOS();const today=businessDate(new Date().toISOString());
 const employees=data.employees??[],entries=data.staffTransactions??[],attendance=data.attendance??[],payroll=data.payroll??[];
 const [day,setDay]=useState(today),[period,setPeriod]=useState(today.slice(0,7)),[dialog,setDialog]=useState<Dialog>(null),[personId,setPersonId]=useState(''),[form,setForm]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false),[error,setError]=useState(''),[requestId,setRequestId]=useState(commandId);
 const [accessAccounts,setAccessAccounts]=useState(false);
 const [section,setSection]=useState<StaffSection>('employees');
 const [search,setSearch]=useState('');
 const person=employees.find(row=>row.id===personId),advance=person?staffBalance(entries,person.id,'advance'):0,loan=person?staffBalance(entries,person.id,'loan'):0;
 const set=(key:string,value:string)=>setForm(previous=>({...previous,[key]:value}));
 const field=(label:string,key:string,type='text',extra:Record<string,unknown>={})=><label className="field"><span>{label}</span><input className="input" aria-label={label} type={type} value={form[key]??''} onChange={event=>set(key,event.target.value)} {...extra}/></label>;
 const amount=(key:string)=>Math.round(Number(form[key]||0)*100);
 function open(kind:Dialog,employee?:Employee){setError('');setRequestId(commandId());setPersonId(employee?.id??'');setDialog(kind);
  if(kind==='employee')setForm({name:employee?.name??'',phone:employee?.phone??'',position:employee?.position??'',monthlySalary:String((employee?.monthlySalary??0)/100),active:employee?.active===false?'false':'true'});
  if(kind==='account')setForm({account:'advance',direction:'issued',amount:'',method:'cash',reference:'',note:''});
  if(kind==='payroll')setForm({period,baseSalary:String((employee?.monthlySalary??0)/100),bonus:'0',otherDeduction:'0',advanceDeduction:'0',loanDeduction:'0',method:'cash',reference:'',note:''});
  if(kind==='attendance'){const row=attendance.find(row=>row.employeeId===employee?.id&&row.date===day);setForm({date:day,status:row?.status??'present',checkIn:localDateTime(row?.checkIn),checkOut:localDateTime(row?.checkOut),note:row?.note??''});}
 }
 async function save(event:FormEvent){event.preventDefault();if(busy)return;setBusy(true);setError('');try{
  if(dialog==='employee')await mutate(person?`/hr/employees/${person.id}`:'/hr/employees',{commandId:requestId,branchId,name:form.name,phone:form.phone,position:form.position,monthlySalary:amount('monthlySalary'),active:form.active==='true'},person?'PATCH':'POST');
  if(dialog==='account')await mutate('/hr/transactions',{commandId:requestId,branchId,employeeId:personId,account:form.account,direction:form.direction,amount:amount('amount'),method:form.method,reference:form.reference,note:form.note});
  if(dialog==='payroll')await mutate('/hr/payroll',{commandId:requestId,branchId,employeeId:personId,period:form.period,baseSalary:amount('baseSalary'),bonus:amount('bonus'),otherDeduction:amount('otherDeduction'),advanceDeduction:amount('advanceDeduction'),loanDeduction:amount('loanDeduction'),method:form.method,reference:form.reference,note:form.note});
  if(dialog==='attendance')await mutate('/hr/attendance',{commandId:requestId,branchId,employeeId:personId,date:form.date,status:form.status,checkIn:form.status==='present'&&form.checkIn?new Date(form.checkIn+':00+05:30').toISOString():null,checkOut:form.status==='present'&&form.checkOut?new Date(form.checkOut+':00+05:30').toISOString():null,note:form.note});
  notify('Staff record saved');setDialog(null);
 }catch(cause){setError((cause as Error).message);setRequestId(commandId());}finally{setBusy(false);}}
 async function mark(employee:Employee,action:'present'|'out'|'absent'|'leave'){
  if(day!==today){open('attendance',employee);return;}if(busy)return;setBusy(true);const existing=attendance.find(row=>row.employeeId===employee.id&&row.date===day);try{await mutate('/hr/attendance',{commandId:commandId(),branchId,employeeId:employee.id,date:day,status:action==='out'?'present':action,checkIn:action==='present'?existing?.checkIn??new Date().toISOString():action==='out'?existing?.checkIn??null:null,checkOut:action==='out'?new Date().toISOString():null,note:existing?.note??''});notify('Attendance saved');}catch(cause){notify((cause as Error).message,'error');}finally{setBusy(false);}
 }
 function payslip(row:Payroll){const win=window.open('','_blank','width=760,height=850');if(!win){notify('Allow popups to print a payslip.','error');return;}const lines=[['Base salary',row.baseSalary],['Bonus / overtime',row.bonus],['Gross salary',row.gross],['Advance recovered',-row.advanceDeduction],['Loan recovered',-row.loanDeduction],['Other deduction',-row.otherDeduction],['Net salary paid',row.net]] as const;win.document.write(`<!doctype html><html><head><title>Payslip ${escape(row.period)}</title><style>body{font:14px Arial;color:#24352d;padding:42px;max-width:680px;margin:auto}h1{margin-bottom:6px}p{line-height:1.8;color:#617168}table{width:100%;border-collapse:collapse;margin:30px 0}td{padding:13px;border-bottom:1px solid #dde5df}td:last-child{text-align:right;font-weight:600}tr:last-child{font-size:20px}footer{margin-top:45px;line-height:3}@media print{button{display:none}}</style></head><body><h1>${escape(data.settings.businessName)}</h1><p>${escape(data.branch.name)}<br>Salary payslip / ${escape(row.period)}</p><h2>${escape(row.employeeName)}</h2><p>Paid ${escape(dateTime(row.createdAt))} / ${escape(row.method)}<br>Reference: ${escape(row.reference||row.id)}</p><table>${lines.map(([label,value])=>`<tr><td>${escape(label)}</td><td>${value<0?'- ':''}${escape(money(Math.abs(value)))}</td></tr>`).join('')}</table><p>${escape(row.note)}</p><footer>Employee signature: ______________________<br>Authorized by: ___________________________</footer><button onclick="window.print()">Print payslip</button></body></html>`);win.document.close();win.focus();win.print();}
 const methodField=<label className="field"><span>Payment method</span><select className="select" aria-label="Staff payment method" value={form.method} onChange={event=>set('method',event.target.value)}><option value="cash">Cash from drawer</option><option value="card">Card</option><option value="qr">QR / Bank</option></select></label>;
 const gross=amount('baseSalary')+amount('bonus'),net=gross-amount('otherDeduction')-amount('advanceDeduction')-amount('loanDeduction');
 const activeEmployees=employees.filter(employee=>employee.active);
 const activeIds=new Set(activeEmployees.map(employee=>employee.id));
 const attendanceByEmployee=new Map(attendance.filter(entry=>entry.date===day).map(entry=>[entry.employeeId,entry]));
 const monthlyPayroll=payroll.filter(payment=>payment.period===period);
 const payrollByEmployee=new Map(monthlyPayroll.map(payment=>[payment.employeeId,payment]));
 const employeeNames=new Map(employees.map(employee=>[employee.id,employee.name]));
 const currentSection=sections.find(view=>view.id===section)!;
 const searchText=search.trim().toLowerCase();
 const visibleEmployees=employees.filter(employee=>[employee.name,employee.position,employee.phone,payrollByEmployee.get(employee.id)?.employeeName].some(value=>value?.toLowerCase().includes(searchText)));
 const totalBalance=(account:'advance'|'loan')=>employees.reduce((total,employee)=>total+Math.max(0,staffBalance(entries,employee.id,account)),0);
 const activeAttendance=[...attendanceByEmployee.values()].filter(entry=>activeIds.has(entry.employeeId));
 const metrics={
  employees:[{label:'Active employees',value:activeEmployees.length},{label:'Inactive employees',value:employees.length-activeEmployees.length}],
  attendance:[{label:'Present',value:activeAttendance.filter(entry=>entry.status==='present').length},{label:'Absent or on leave',value:activeAttendance.filter(entry=>entry.status!=='present').length},{label:'Not marked',value:activeEmployees.length-activeAttendance.length}],
  accounts:[{label:'Advances to recover',value:money(totalBalance('advance'))},{label:'Loans to recover',value:money(totalBalance('loan'))}],
  payroll:[{label:'Salaries paid',value:monthlyPayroll.length},{label:'Salaries pending',value:activeEmployees.filter(employee=>!payrollByEmployee.has(employee.id)).length},{label:'Net salary paid',value:money(monthlyPayroll.reduce((total,payment)=>total+payment.net,0))}],
 }[section];
 const canManagePosAccounts=!sharedCloudSource()&&(data.user.role==='owner'||data.user.role==='manager');

 function exportSection(){
  if(section==='accounts')csv('staff-ledger.csv',[['Date','Employee','Account','Entry','Amount (LKR)','Method','Reference'],...entries.map(row=>[row.createdAt,employeeNames.get(row.employeeId)??row.employeeId,row.account,row.direction,(row.amount/100).toFixed(2),row.method,row.reference])]);
  if(section==='attendance')csv('attendance.csv',[['Date','Employee','Status','Check in','Check out','Hours','Note'],...attendance.map(row=>[row.date,employeeNames.get(row.employeeId),row.status,row.checkIn,row.checkOut,row.checkIn&&row.checkOut?((Date.parse(row.checkOut)-Date.parse(row.checkIn))/3600000).toFixed(2):'',row.note])]);
  if(section==='payroll')csv('payroll.csv',[['Month','Employee','Gross (LKR)','Advance recovery','Loan recovery','Other deduction','Net paid','Method'],...payroll.map(row=>[row.period,row.employeeName,row.gross/100,row.advanceDeduction/100,row.loanDeduction/100,row.otherDeduction/100,row.net/100,row.method])]);
 }

 if(accessAccounts)return <><button className="button" onClick={()=>setAccessAccounts(false)}>Back to HR & Payroll</button><Suspense fallback={<p>Opening POS access accounts...</p>}><AccessAccounts page="team"/></Suspense></>;
 if(data.staffRecordsAvailable===false)return <div className="management-page">
  <div className="page-heading"><h1>HR &amp; Payroll</h1></div>
  <section className="panel staff-section" role="status">Staff records for this device are still preparing. Connect to the cloud with admin access to download them.</section>
 </div>;
 return (
  <div className="management-page staff-workspace">
   <header className="page-heading staff-page-heading">
    <div>
     <h1>HR &amp; Payroll<span className="heading-period">.</span></h1>
     <p className="page-subtitle">Manage employees, working days and salary payments at {data.branch.name}.</p>
    </div>
    <div className="staff-actions">
     {canManagePosAccounts && <button className="button button-ghost" type="button" onClick={()=>setAccessAccounts(true)}><KeyRound size={15}/> POS access accounts</button>}
     <button className="button button-primary" type="button" onClick={()=>open('employee')}><Plus size={16}/> Add employee</button>
    </div>
   </header>
   <nav className="staff-sections" aria-label="HR & Payroll sections">
    {sections.map(({id,label,icon:Icon}) => (
     <button key={id} type="button" aria-pressed={section===id} aria-controls="staff-current-view" onClick={()=>{setSection(id);setSearch('');}}>
      <Icon size={17} aria-hidden="true"/> {label}
     </button>
    ))}
   </nav>
   <section className="panel staff-section" id="staff-current-view" aria-labelledby="staff-section-title">
    <div className="staff-section-heading">
     <div>
      <h2 id="staff-section-title">{currentSection.label}</h2>
      <p>{currentSection.description}</p>
     </div>
     <div className="staff-actions staff-tools">
      {section==='attendance' && <label className="field"><span>Working date</span><input className="input" type="date" aria-label="Attendance working date" value={day} onChange={event=>setDay(event.target.value||today)}/></label>}
      {section==='payroll' && <label className="field"><span>Salary month</span><input className="input" type="month" aria-label="Salary month" value={period} onChange={event=>setPeriod(event.target.value||today.slice(0,7))}/></label>}
      {section!=='employees' && <button className="button button-small" type="button" onClick={exportSection}><Download size={14}/> {currentSection.exportLabel}</button>}
     </div>
    </div>
    <div className="staff-metrics" aria-label="Section summary">
     {metrics.map(({label,value}) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}
    </div>
    <label className="staff-search">
     <Search size={16} aria-hidden="true"/>
     <input className="input" aria-label="Find an employee" placeholder="Find an employee" value={search} onChange={event=>setSearch(event.target.value)}/>
    </label>
    {section==='employees' && <div className="table-scroll" role="region" aria-label="Employee profiles" tabIndex={0}>
     <table className="data-table">
      <thead><tr><th>Employee</th><th>Status</th><th>Monthly salary</th><th>Actions</th></tr></thead>
      <tbody>
       {visibleEmployees.map(employee => <tr key={employee.id}>
        <td><strong>{employee.name}</strong><small className="staff-subline">{[employee.position, employee.phone].filter(Boolean).join(' · ')}</small></td>
        <td><span className="staff-status" data-tone={employee.active?'positive':'neutral'}>{employee.active?'Active':'Inactive'}</span></td>
        <td>{money(employee.monthlySalary)}</td>
        <td><button className="button button-small" type="button" onClick={()=>open('employee',employee)}>Edit</button></td>
       </tr>)}
       {!visibleEmployees.length && <tr><td className="staff-empty" colSpan={4}>{search?'No employees match this search.':'Add an employee to start tracking attendance and pay.'}</td></tr>}
      </tbody>
     </table>
    </div>}
    {section==='attendance' && <div className="table-scroll" role="region" aria-label="Daily attendance" tabIndex={0}>
     <table className="data-table">
      <thead><tr><th>Employee</th><th>Status</th><th>Check-in</th><th>Check-out</th><th>Actions</th></tr></thead>
      <tbody>
       {visibleEmployees.filter(employee=>employee.active).map(employee=>{
        const entry=attendanceByEmployee.get(employee.id);
        return <tr key={employee.id}>
         <td><strong>{employee.name}</strong><small className="staff-subline">{employee.position}</small></td>
         <td><span className="staff-status" data-tone={entry?.status==='present'?'positive':entry?'notice':'neutral'}>{entry?.status==='present'?'Present':entry?.status==='absent'?'Absent':entry?.status==='leave'?'On leave':'Not marked'}</span></td>
         <td>{entry?.checkIn?dateTime(entry.checkIn):'—'}</td>
         <td>{entry?.checkOut?dateTime(entry.checkOut):'—'}</td>
         <td><div className="staff-actions">
          <button className="button button-small" type="button" disabled={busy||Boolean(entry?.checkIn)} onClick={()=>void mark(employee,'present')}>Mark present</button>
          <button className="button button-small" type="button" disabled={busy||!entry?.checkIn||Boolean(entry.checkOut)} onClick={()=>void mark(employee,'out')}>Check out</button>
          <button className="button button-small" type="button" onClick={()=>open('attendance',employee)}>Edit attendance</button>
         </div></td>
        </tr>;
       })}
       {!visibleEmployees.some(employee=>employee.active) && <tr><td className="staff-empty" colSpan={5}>{search?'No active employees match this search.':'Active employees appear here for attendance.'}</td></tr>}
      </tbody>
     </table>
    </div>}
    {section==='accounts' && <div className="table-scroll" role="region" aria-label="Employee advances and loans" tabIndex={0}>
     <table className="data-table">
      <thead><tr><th>Employee</th><th>Advance balance</th><th>Loan balance</th><th>Actions</th></tr></thead>
      <tbody>
       {visibleEmployees.map(employee=><tr key={employee.id}>
        <td><strong>{employee.name}</strong><small className="staff-subline">{employee.active?employee.position:'Inactive'}</small></td>
        <td>{money(Math.max(0,staffBalance(entries,employee.id,'advance')))}</td>
        <td>{money(Math.max(0,staffBalance(entries,employee.id,'loan')))}</td>
        <td><button className="button button-small" type="button" onClick={()=>open('account',employee)}>Advance / loan</button></td>
       </tr>)}
       {!visibleEmployees.length && <tr><td className="staff-empty" colSpan={4}>{search?'No employees match this search.':'Add an employee to start recording advances or loans.'}</td></tr>}
      </tbody>
     </table>
    </div>}
    {section==='payroll' && <div className="table-scroll" role="region" aria-label="Monthly payroll" tabIndex={0}>
     <table className="data-table">
      <thead><tr><th>Employee</th><th>Status</th><th>Gross salary</th><th>Deductions</th><th>Net paid</th><th>Actions</th></tr></thead>
      <tbody>
       {visibleEmployees.filter(employee=>employee.active||payrollByEmployee.has(employee.id)).map(employee=>{
        const payment=payrollByEmployee.get(employee.id);
        return <tr key={employee.id}>
         <td><strong>{payment?.employeeName??employee.name}</strong><small className="staff-subline">{payment?dateTime(payment.createdAt):employee.position}</small></td>
         <td><span className="staff-status" data-tone={payment?'positive':'notice'}>{payment?'Paid':'Pending'}</span></td>
         <td>{money(payment?.gross??employee.monthlySalary)}</td>
         <td>{payment?money(payment.advanceDeduction+payment.loanDeduction+payment.otherDeduction):'—'}</td>
         <td>{payment?money(payment.net):'—'}</td>
         <td>{payment?
          <button className="button button-small" type="button" onClick={()=>payslip(payment)}><Printer size={14}/> Payslip</button>:
          <button className="button button-small button-primary" type="button" onClick={()=>open('payroll',employee)}>Pay salary</button>}</td>
        </tr>;
       })}
       {!visibleEmployees.some(employee=>employee.active||payrollByEmployee.has(employee.id)) && <tr><td className="staff-empty" colSpan={6}>{search?'No employees match this search.':'Active employees and recorded salary payments appear here.'}</td></tr>}
      </tbody>
     </table>
    </div>}
   </section>

  {dialog&&<Modal title={dialog==='employee'?(person?'Edit employee':'Add employee'):dialog==='account'?'Employee advance / loan':dialog==='attendance'?'Record attendance':'Pay monthly salary'} subtitle={person?.name??'Employee profile and agreed monthly salary'} onClose={()=>busy?false:setDialog(null)}><form className="staff-form" onSubmit={save}>
   {dialog==='employee'&&<>{field('Employee name','name','text',{required:true,minLength:2,maxLength:120})}{field('Phone number','phone','tel',{maxLength:30})}{field('Job title','position','text',{maxLength:80})}{field('Monthly salary (LKR)','monthlySalary','number',{required:true,min:0,step:.01})}<label className="field"><span>Status</span><select className="select" aria-label="Employee status" value={form.active} onChange={event=>set('active',event.target.value)}><option value="true">Active</option><option value="false">Inactive</option></select></label></>}
   {dialog==='account'&&<><div className="staff-account-balance staff-full"><span>Advance {money(Math.max(0,advance))}</span><strong>Loan {money(Math.max(0,loan))}</strong></div><label className="field"><span>Account</span><select className="select" aria-label="Employee account" value={form.account} onChange={event=>set('account',event.target.value)}><option value="advance">Salary advance</option><option value="loan">Employee loan</option></select></label><label className="field"><span>Entry</span><select className="select" aria-label="Employee entry" value={form.direction} onChange={event=>set('direction',event.target.value)}><option value="issued">Give money to employee</option><option value="repaid">Receive part / full repayment</option></select></label>{field('Amount (LKR)','amount','number',{required:true,min:.01,step:.01})}{methodField}{field('Reference','reference','text',{maxLength:160})}{field('Note','note','text',{maxLength:500})}</>}
   {dialog==='attendance'&&<>{field('Working date','date','date',{required:true})}<label className="field"><span>Attendance status</span><select className="select" value={form.status} onChange={event=>set('status',event.target.value)}><option value="present">Present</option><option value="absent">Absent</option><option value="leave">Leave</option></select></label>{form.status==='present'&&<>{field('Check-in time','checkIn','datetime-local')}{field('Check-out time','checkOut','datetime-local')}</>}{field('Note','note','text',{maxLength:500})}</>}
   {dialog==='payroll'&&<>{field('Salary period','period','month',{required:true})}{field('Base salary (LKR)','baseSalary','number',{required:true,min:0,step:.01})}{field('Bonus / overtime (LKR)','bonus','number',{required:true,min:0,step:.01})}{field(`Advance recovery (LKR) - owing ${(Math.max(0,advance)/100).toFixed(2)}`,'advanceDeduction','number',{required:true,min:0,max:Math.max(0,advance)/100,step:.01})}{field(`Loan recovery (LKR) - owing ${(Math.max(0,loan)/100).toFixed(2)}`,'loanDeduction','number',{required:true,min:0,max:Math.max(0,loan)/100,step:.01})}{field('Other agreed deduction (LKR)','otherDeduction','number',{required:true,min:0,step:.01})}{methodField}{field('Reference','reference','text',{maxLength:160})}{field('Note','note','text',{maxLength:500})}<div className="staff-account-balance staff-full"><span>Gross {money(gross)}</span><strong>Net pay {money(net)}</strong></div><p className="staff-note staff-full">Cash reduces the drawer by net pay. Gross salary is recorded as an operating expense. Advance and loan recoveries reduce the employee balances.</p></>}
   {error&&<div className="error-message staff-full" role="alert">{error}</div>}<div className="form-actions staff-full"><button className="button" type="button" disabled={busy} onClick={()=>setDialog(null)}>Cancel</button><button className="button button-primary" disabled={busy}>{busy?'Saving...':dialog==='payroll'?'Confirm salary payment':dialog==='account'?'Record account entry':dialog==='attendance'?'Save attendance':'Save employee'}</button></div>
  </form>{dialog==='account'&&<><h3 className="staff-ledger-title">Employee account history</h3><div className="table-scroll"><table className="data-table"><thead><tr><th>Date</th><th>Entry</th><th>Amount</th></tr></thead><tbody>{entries.filter(row=>row.employeeId===personId).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).map(row=><tr key={row.id}><td>{dateTime(row.createdAt)}</td><td>{row.account} / {row.direction}<small className="staff-subline">{row.method} / {row.note||row.reference}</small></td><td>{row.direction==='issued'?'+':'-'} {money(row.amount)}</td></tr>)}</tbody></table></div></>}</Modal>}
  </div>
 );
}
