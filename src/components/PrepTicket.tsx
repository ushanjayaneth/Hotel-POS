import {useRef, useState} from 'react';
import {Printer} from 'lucide-react';
import {prepStationLabels, prepTicketLines, type PrepStation} from '../../shared/prep-tickets';
import type {Order} from '../../shared/types';
import type {ReceiptLine} from '../../shared/receipt';
import {receiptLayoutCss, receiptStyles} from '../../shared/receipt-styles';
import {usePOS} from '../lib/context';
import {dateTime} from '../lib/format';
import {printPeripheralText} from '../lib/peripherals';
import {receiptDimensions} from '../lib/receipt';
import {Modal} from './ui';

export function PrepTicket({order, station, onClose}: {order: Order; station: PrepStation; onClose: () => void}) {
  const {data, notify} = usePOS();
  const printing = useRef(false);
  const [busy, setBusy] = useState(false);
  const lines = prepTicketLines(order, data.menu, data.categories)[station];
  const title = prepStationLabels[station];
  const table = data.tables.find(entry => entry.id === order.tableId)?.name;
  const service = table ?? ({'dine-in':'Dine in', takeaway:'Takeaway', delivery:'Delivery'}[order.type]);
  const time = dateTime(order.createdAt);
  const cancelled = order.status === 'cancelled';
  const dimensions = receiptDimensions(data.settings);
  const ticket = <><header className="receipt-heading"><h2>{title}</h2><p>{data.branch.name}</p></header>
    {cancelled && <p><strong>CANCELLED</strong></p>}
    <div className="receipt-meta">
      <div className="receipt-identification"><span>Order</span><strong>{order.number}</strong></div>
      <div className="receipt-meta-row"><span>Service</span><span>{service}</span></div>
      <div className="receipt-meta-row"><span>Received</span><span>{time}</span></div>
    </div>
    <ul className="receipt-items">{lines.map(line => <li className="receipt-item" key={line.id}>
      <strong>{line.quantity} × {line.name}</strong>
      {line.note && <small className="receipt-item-detail">{line.note}</small>}
    </li>)}</ul>
    {order.note && <p><strong>Order note</strong><br />{order.note}</p>}
  </>;
  async function print() {
    if (printing.current || !lines.length) return;
    printing.current = true;
    setBusy(true);
    try {
      const raw: ReceiptLine[] = [
        {text: title.replace(' · ', ' - '), style: 'title'},
        ...(cancelled ? [{text: 'CANCELLED', style: 'bold' as const}] : []),
        {text: data.branch.name},
        {text: order.number + '\n' + service + '\n' + time},
        ...lines.flatMap<ReceiptLine>(line => [
          {text: line.quantity + ' x ' + line.name, style: 'bold'},
          ...(line.note ? [{text: 'Note: ' + line.note}] : []),
        ]),
        ...(order.note ? [{text: 'Order note: ' + order.note}] : []),
      ];
      for (const line of raw) line.text = line.text.replace(/[’‘]/g, "'").replace(/\u00a0/g, ' ');
      if (raw.some(line => /[^\x20-\x7e\r\n]/.test(line.text)) || !await printPeripheralText(order.branchId, raw)) {
        await document.fonts?.ready;
        window.print();
      }
    } catch (error) {
      notify((error as Error).message, 'error');
    } finally {
      printing.current = false;
      setBusy(false);
    }
  }
  return <>
    <style>{receiptStyles + receiptLayoutCss(dimensions)}</style>
    <Modal title={title} onClose={() => {if (!printing.current) onClose();}}>
      <div className="receipt-sheet receipt-preview">{ticket}</div>
      <div className="form-actions">
        <button className="button button-ghost" disabled={busy} onClick={onClose}>Close</button>
        <button className="button button-primary" disabled={busy || !lines.length} onClick={() => void print()}><Printer size={15}/> Print {station === 'kitchen' ? 'KOT' : 'POT'}</button>
      </div>
    </Modal>
    <div className="receipt-sheet receipt-print-only" aria-hidden="true">{ticket}</div>
  </>;
}
