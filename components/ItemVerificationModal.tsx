
import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, CheckCircle2, AlertCircle, Loader2, Plus, Trash2, Hash, Box, History, Calendar, User, Info, ArrowRightLeft, PackageCheck } from 'lucide-react';
import { toTitleCase, cleanPONumber } from '../lib/utils';
import { RequestData } from './ItemsRequest';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { useNotification } from './NotificationProvider';

interface ItemVerificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  request: RequestData | null;
  onConfirm: () => void;
  onNavigate?: (viewId: string, params?: any) => void;
  isDarkMode?: boolean;
}

interface DeliveryHistory {
  id: string;
  created_at: string;
  item_code: string;
  quantity: number;
  created_by: string;
  reason?: string;
  item_name?: string;
  serials?: string[];
}

const ItemVerificationModal: React.FC<ItemVerificationModalProps> = ({ 
  isOpen, 
  onClose, 
  request, 
  onConfirm,
  onNavigate,
  isDarkMode = false 
}) => {
  const navigate = useNavigate();
  const { showSuccess, showError } = useNotification();
  const [history, setHistory] = useState<DeliveryHistory[]>([]);
  const [loading, setLoading] = useState(false);
  const [expandedSerials, setExpandedSerials] = useState<Record<string, boolean>>({});
  const [selectedPO, setSelectedPO] = useState<string | null>(null);
  const [showPOSelection, setShowPOSelection] = useState(false);

  const poList = useMemo(() => {
    if (!request?.poNumber) return [];

    // Calculate received per PO from history to determine completion status
    const receivedPerPO: Record<string, Record<string, number>> = {};
    history.forEach(tx => {
      if (tx.reason?.includes('PO:')) {
        const poMatch = tx.reason.match(/PO:([^|]+)/);
        if (poMatch) {
          const poNum = poMatch[1].trim();
          if (!receivedPerPO[poNum]) receivedPerPO[poNum] = {};
          receivedPerPO[poNum][tx.item_code] = (receivedPerPO[poNum][tx.item_code] || 0) + (parseInt(tx.quantity as any) || 0);
        }
      }
    });

    const parts = request.poNumber.split(';').map(p => p.trim()).filter(Boolean);
    return parts.map(part => {
      const match = part.match(/(.*)\s\{(.*)\}/);
      const poNum = match ? match[1].trim() : part.trim();
      const qtiesRaw = match ? match[2].trim() : '';
      const items: Record<string, number> = {};
      if (qtiesRaw) {
        qtiesRaw.split(',').forEach(q => {
          const [code, qty] = q.split(':').map(s => s.trim());
          if (code && qty) items[code] = parseInt(qty) || 0;
        });
      }

      // Check if all items in this PO are complete
      let isComplete = true;
      let hasItems = false;
      Object.entries(items).forEach(([code, targetQty]) => {
        hasItems = true;
        const received = receivedPerPO[poNum]?.[code] || 0;
        if (received < targetQty) isComplete = false;
      });

      return { poNum, items, isComplete: hasItems && isComplete };
    });
  }, [request?.poNumber, history]);

  useEffect(() => {
    // If only one PO and it is NOT complete, auto-select it
    if (poList.length === 1 && !poList[0].isComplete) {
      setSelectedPO(poList[0].poNum);
    }
    // If selected PO becomes complete, deselect it
    if (selectedPO) {
      const currentPO = poList.find(p => p.poNum === selectedPO);
      if (currentPO?.isComplete) {
        setSelectedPO(null);
      }
    }
  }, [poList, selectedPO]);

  const toggleSerials = (id: string) => {
    setExpandedSerials(prev => ({ ...prev, [id]: !prev[id] }));
  };

  useEffect(() => {
    const fetchHistory = async () => {
      if (isOpen && request && isSupabaseConfigured) {
        setLoading(true);
        try {
          // Fetch transactions sorted by date ASC (to help with serial assignment)
          const { data: transactions, error } = await supabase
            .from('stock_transactions')
            .select('*')
            .eq('reference_id', request.id)
            .eq('transaction_type', 'Delivery')
            .order('created_at', { ascending: true });

          if (error) throw error;
          
          if (transactions && transactions.length > 0) {
            const itemCodes = Array.from(new Set(transactions.map(d => d.item_code)));
            
            // Fetch item descriptions
            const { data: itemsData } = await supabase
              .from('equipment')
              .select('item_code, description')
              .in('item_code', itemCodes);
            
            // Fetch serials for this request
            const { data: serialsData } = await supabase
              .from('item_serials')
              .select('item_code, serial_number, created_at')
              .eq('request_id', request.id)
              .order('created_at', { ascending: true });

            // Group serials by item_code to distribute them across transactions
            const serialsByItem: Record<string, string[]> = {};
            if (serialsData) {
              serialsData.forEach(s => {
                if (!serialsByItem[s.item_code]) serialsByItem[s.item_code] = [];
                serialsByItem[s.item_code].push(s.serial_number);
              });
            }

            // Assign serials to transactions in chronological order
            // We use a copy of serialsByItem so we can shift/splice them
            const serialsQueue = JSON.parse(JSON.stringify(serialsByItem));
            
            const historyWithDetails = transactions.map(d => {
              const itemSerials = serialsQueue[d.item_code] 
                ? serialsQueue[d.item_code].splice(0, d.quantity)
                : [];

              return {
                ...d,
                item_name: itemsData?.find(i => i.item_code === d.item_code)?.description || d.item_code,
                serials: itemSerials
              };
            });

            // Set state (reversing back to DESC for display)
            setHistory([...historyWithDetails].reverse());
          } else {
            setHistory([]);
          }
        } catch (err) {
          console.error('Error fetching delivery history:', err);
        } finally {
          setLoading(false);
        }
      }
    };

    fetchHistory();
  }, [isOpen, request]);

  const groupedHistory = useMemo(() => {
    const groups: { 
      date: string; 
      items: { 
        id: string; 
        name: string; 
        code: string; 
        qty: number; 
        received_by: string;
        reason: string;
        serials?: string[] 
      }[] 
    }[] = [];
    
    history.forEach(tx => {
      const date = new Date(tx.created_at).toLocaleDateString();
      
      let existing = groups.find(g => g.date === date);
      if (!existing) {
        existing = { date, items: [] };
        groups.push(existing);
      }

      existing.items.push({
        id: tx.id,
        name: tx.item_name || tx.item_code,
        code: tx.item_code,
        qty: tx.quantity,
        received_by: tx.created_by,
        reason: tx.reason || 'No remarks',
        serials: tx.serials
      });
    });
    
    return groups;
  }, [history]);

  if (!isOpen || !request) return null;

  const handleProceed = () => {
    if (poList.length > 1 && !selectedPO) {
      setShowPOSelection(true);
      return;
    }
    
    // Pass selected PO via state if it exists
    navigate(`/requests/${request.id}/serial-entry`, { 
      state: { 
        selectedPO: selectedPO,
        poItems: selectedPO ? poList.find(p => p.poNum === selectedPO)?.items : null
      } 
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[210] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      
      <div className={`relative w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-200 ${
        isDarkMode ? 'bg-slate-900 border border-slate-800' : 'bg-white'
      }`}>
        {/* Header */}
        <div className="px-6 py-4 flex items-center justify-between border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div>
            <h2 className="text-lg font-bold text-slate-800 dark:text-white tracking-tight">
              {showPOSelection ? toTitleCase('Select Purchase Order') : request.status === 'Delivered' ? toTitleCase('Request Delivery History') : toTitleCase('Verify Received Items')}
            </h2>
            {!showPOSelection && (
              <p className="text-[10px] font-medium text-slate-400 dark:text-slate-500 mt-1 tracking-wider uppercase flex flex-wrap gap-x-4">
                <span>Control No: <span className="text-[#FE4E02]">{request.id}</span></span>
                {request.ticketNo && (
                  <span>Ticket No: <span className="text-[#FE4E02]">{request.ticketNo}</span></span>
                )}
                {request.poNumber && (
                  <span>PO No: <span className="text-[#0081f1]">{cleanPONumber(request.poNumber)}</span></span>
                )}
              </p>
            )}
          </div>
          <button onClick={onClose} className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors text-slate-400 dark:text-slate-500">
            <X size={20} />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto min-h-0 p-6 space-y-8">
          {showPOSelection ? (
            <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
              <div className="text-center space-y-2">
                <div className="w-16 h-16 bg-blue-50 dark:bg-blue-900/20 rounded-full flex items-center justify-center text-[#2563EB] mx-auto mb-4">
                  <Hash size={32} />
                </div>
                <h3 className="text-xl font-black text-slate-800 dark:text-white uppercase tracking-tight">Select PO to Process</h3>
                <p className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest">This request has multiple Purchase Orders. Please choose one to receive.</p>
              </div>

              <div className="grid grid-cols-1 gap-3 max-w-md mx-auto">
                {poList.map((po) => (
                  <button
                    key={po.poNum}
                    onClick={() => !po.isComplete && setSelectedPO(po.poNum)}
                    disabled={po.isComplete}
                    className={`p-4 rounded-2xl border-2 transition-all text-left flex items-center justify-between group ${
                      po.isComplete
                        ? 'opacity-60 cursor-not-allowed border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/40'
                        : selectedPO === po.poNum 
                          ? 'border-[#2563EB] bg-[#2563EB]/5 shadow-lg' 
                          : 'border-slate-100 dark:border-slate-800 hover:border-slate-200 dark:hover:border-slate-700 bg-white dark:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center gap-4">
                       <div className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                         po.isComplete 
                           ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600'
                           : selectedPO === po.poNum ? 'bg-[#2563EB] text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                       }`}>
                          {po.isComplete ? <CheckCircle2 size={20} /> : <PackageCheck size={20} />}
                       </div>
                       <div>
                         <p className={`text-sm font-black uppercase tracking-tight ${
                           po.isComplete ? 'text-emerald-600' : selectedPO === po.poNum ? 'text-[#2563EB]' : 'text-slate-700 dark:text-slate-200'
                         }`}>
                           PO NO: {po.poNum}
                         </p>
                         <div className="flex items-center gap-2 mt-0.5">
                           <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                             {Object.keys(po.items).length} Items Assigned
                           </p>
                           {po.isComplete && (
                             <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 text-[8px] font-black uppercase tracking-widest">
                               Complete
                             </span>
                           )}
                         </div>
                       </div>
                    </div>
                    {selectedPO === po.poNum && !po.isComplete && (
                      <CheckCircle2 size={24} className="text-[#2563EB] animate-in zoom-in-50 duration-200" />
                    )}
                    {po.isComplete && (
                      <span className="text-emerald-500 font-black text-[9px] uppercase tracking-widest">Finished</span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <React.Fragment>
              {/* Pending Items Summary */}
          <div className="space-y-4">
            <h3 className="text-xs font-black uppercase tracking-widest text-slate-500 dark:text-slate-400 flex items-center gap-2">
              <Box size={14} className="text-orange-500" />
              Remaining Items for Delivery
            </h3>
            
            <div className="border border-slate-100 dark:border-slate-800 rounded-2xl overflow-hidden bg-slate-50/30 dark:bg-slate-800/20">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-100/50 dark:bg-slate-800/80">
                    <th className="px-4 py-3 text-[9px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">Item Description</th>
                    <th className="px-4 py-3 text-[9px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400 text-center">Req Qty</th>
                    <th className="px-4 py-3 text-[9px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400 text-center">Received</th>
                    <th className="px-4 py-3 text-[9px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400 text-center">Remaining</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {request.items?.map((item: any, idx: number) => {
                    const reqQty = parseInt(item.qty) || 0;
                    const recQty = parseInt(item.received_quantity) || 0;
                    const remaining = Math.max(0, reqQty - recQty);
                    
                    return (
                      <tr key={idx} className="hover:bg-white dark:hover:bg-slate-800/50 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex flex-col">
                            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">{item.item}</span>
                            <span className="text-[9px] font-mono text-slate-400 uppercase">{item.item_code}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center text-[11px] font-bold text-slate-600 dark:text-slate-400">{reqQty}</td>
                        <td className="px-4 py-3 text-center text-[11px] font-bold text-emerald-600 dark:text-emerald-400">{recQty}</td>
                        <td className="px-4 py-3 text-center">
                          <span className={`text-[11px] font-black ${remaining > 0 ? 'text-orange-500' : 'text-slate-300'}`}>
                            {remaining}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {(!request.items || request.items.length === 0) && (
                    <tr>
                      <td colSpan={4} className="px-4 py-10 text-center text-[10px] font-bold text-slate-300 uppercase tracking-[0.2em] italic">No items found in request</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="text-xs font-black uppercase tracking-widest text-slate-500 dark:text-slate-400 flex items-center gap-2">
              <History size={14} className="text-[#FE4E02]" />
              Request Delivery History
            </h3>

            {loading ? (
              <div className="flex flex-col items-center py-12 gap-3">
                <Loader2 className="animate-spin text-[#FE4E02]" size={32} />
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Fetching history...</p>
              </div>
            ) : history.length > 0 ? (
              <div className="border border-slate-100 dark:border-slate-800 rounded-2xl overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/50">
                      <th className="px-4 py-3 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">Date Received</th>
                      <th className="px-4 py-3 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">Item</th>
                      <th className="px-4 py-3 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">Qty</th>
                      <th className="px-4 py-3 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">Received By</th>
                      <th className="px-4 py-3 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {groupedHistory.map((group) => (
                      <React.Fragment key={group.date}>
                        <tr className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors align-top">
                          <td className="px-4 py-4 text-[11px] font-bold text-slate-600 dark:text-slate-400">
                            {group.date}
                          </td>
                          <td className="px-4 py-4">
                             <div className="space-y-3">
                               {group.items.map((item, i) => (
                                 <div key={item.id} className={`${i > 0 ? 'pt-3 border-t border-slate-50 dark:border-slate-800/50' : ''}`}>
                                   <div className="flex flex-col gap-0.5">
                                     <span className="text-[11px] font-bold text-slate-800 dark:text-white leading-tight">{item.name}</span>
                                     <span className="text-[9px] font-mono text-slate-400 uppercase tracking-widest">{item.code}</span>
                                     {item.serials && item.serials.length > 0 && (
                                       <button 
                                         onClick={() => toggleSerials(item.id)}
                                         className="flex items-center gap-1 text-[#FE4E02] text-[9px] font-black uppercase tracking-widest hover:opacity-80 transition-all w-fit mt-1.5"
                                       >
                                         <Hash size={10} />
                                         {expandedSerials[item.id] ? 'Hide Serials' : `Show Serials (${item.serials.length})`}
                                       </button>
                                     )}
                                     {expandedSerials[item.id] && item.serials && item.serials.length > 0 && (
                                       <div className="flex flex-wrap gap-1.5 mt-2">
                                         {item.serials.map((sn, snIdx) => (
                                           <span key={snIdx} className="px-1.5 py-0.5 bg-white dark:bg-slate-800 text-[8px] font-mono font-bold text-slate-500 dark:text-slate-400 rounded border border-slate-100 dark:border-slate-700 shadow-sm">
                                             {sn}
                                           </span>
                                         ))}
                                       </div>
                                     )}
                                   </div>
                                 </div>
                               ))}
                             </div>
                          </td>
                          <td className="px-4 py-4">
                             <div className="space-y-3">
                                {group.items.map((item, i) => (
                                  <div key={item.id} className={`text-[11px] font-black text-[#FE4E02] h-full flex flex-col justify-center ${i > 0 ? 'pt-3 border-t border-transparent translate-y-[-1px]' : ''}`}>
                                     {/* We use invisible border-t to align with the item description cell */}
                                     {i > 0 && <div className="border-t border-transparent mb-3" />}
                                     {item.qty}
                                  </div>
                                ))}
                             </div>
                          </td>
                          <td className="px-4 py-4 text-[11px] font-bold text-slate-600 dark:text-slate-400">
                             <div className="space-y-3">
                                {group.items.map((item, i) => (
                                  <div key={item.id} className={`flex flex-col justify-center ${i > 0 ? 'pt-3 border-t border-transparent' : ''}`}>
                                     {i > 0 && <div className="border-t border-transparent mb-3" />}
                                     {item.received_by}
                                  </div>
                                ))}
                             </div>
                          </td>
                          <td className="px-4 py-4 text-[11px] font-medium text-slate-400 dark:text-slate-500 italic">
                             <div className="space-y-3">
                                {group.items.map((item, i) => (
                                  <div key={item.id} className={`flex flex-col justify-center ${i > 0 ? 'pt-3 border-t border-transparent' : ''}`}>
                                     {i > 0 && <div className="border-t border-transparent mb-3" />}
                                     {item.reason}
                                  </div>
                                ))}
                             </div>
                          </td>
                        </tr>
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="py-12 text-center bg-slate-50 dark:bg-slate-800/30 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700">
                <History size={40} className="mx-auto text-slate-300 dark:text-slate-600 mb-3" />
                <p className="text-sm font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest">No delivery history yet</p>
              </div>
            )}
          </div>
        </React.Fragment>
      )}
    </div>

        <footer className={`px-6 py-4 bg-slate-50 dark:bg-slate-900/50 border-t border-slate-100 dark:border-slate-800 flex items-center gap-4 shrink-0 justify-between`}>
          <button 
            onClick={showPOSelection ? () => setShowPOSelection(false) : onClose}
            className="px-6 py-2.5 text-slate-500 dark:text-slate-400 font-bold text-xs uppercase tracking-widest hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-all"
          >
            {showPOSelection ? 'Back' : request.status === 'Delivered' ? 'Close' : 'Cancel'}
          </button>
          
          {request.status === 'Delivered' ? (
            <button 
              onClick={() => {
                onClose();
                onConfirm?.();
                if (onNavigate) {
                  onNavigate('inventory', { inventoryTab: 'transfer', openTransfer: true });
                } else {
                  navigate('/inventory');
                }
              }}
              className="bg-[#FE4E02] hover:bg-[#E04502] text-white px-8 py-2.5 rounded-xl font-bold text-xs shadow-lg shadow-[#FE4E02]/20 active:scale-95 transition-all flex items-center justify-center gap-2 uppercase tracking-widest"
            >
              <ArrowRightLeft size={16} />
              <span>Proceed to Transfer</span>
            </button>
          ) : (
            <button 
              onClick={handleProceed}
              disabled={showPOSelection && !selectedPO}
              className="bg-[#FE4E02] hover:bg-[#E04502] text-white px-8 py-2.5 rounded-xl font-bold text-xs shadow-lg shadow-[#FE4E02]/20 active:scale-95 transition-all flex items-center justify-center gap-2 uppercase tracking-widest disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <CheckCircle2 size={16} />
              <span>{showPOSelection ? 'Select & Proceed' : 'Check Items'}</span>
            </button>
          )}
        </footer>
      </div>
    </div>
  );
};

export default ItemVerificationModal;
