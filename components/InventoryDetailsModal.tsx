
import React, { useState, useEffect } from 'react';
import { X, Box, History, ArrowRightLeft, TrendingUp, Loader2, User, Info, ChevronDown } from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { toTitleCase } from '../lib/utils';

interface InventoryDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  item: {
    item_code: string;
    item_name: string;
    total_quantity: number;
    status: string;
  };
  isDarkMode?: boolean;
}

interface Transaction {
  id: string;
  from_location: string | null;
  to_location: string;
  quantity: number;
  transaction_type: string;
  created_at: string;
  created_by: string;
  reference_id: string | null;
  reason?: string;
  serial_numbers?: string[];
}

const InventoryDetailsModal: React.FC<InventoryDetailsModalProps> = ({ isOpen, onClose, item, isDarkMode = false }) => {
  const [history, setHistory] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedSerials, setExpandedSerials] = useState<{ [key: string]: boolean }>({});

  const formatCreatedBy = (username: string) => {
    if (!username) return 'System';
    
    const currentUsername = localStorage.getItem('aralinks_user');
    const currentFullName = localStorage.getItem('aralinks_fullname');
    
    // If the transaction user matches the current logged in user, use their stored full name
    if (username.toLowerCase() === currentUsername?.toLowerCase() && currentFullName) {
      return currentFullName.split(' ')[0];
    }
    
    // Fallback: handle the 'admin' word specifically if it matches current user expectations
    if (username.toLowerCase() === 'admin' && !currentUsername) {
      return 'Admin';
    }

    // Return the first part of the username if no full name is available
    return username.split(/[._ ]/)[0];
  };

  useEffect(() => {
    if (isOpen && item.item_code) {
      fetchDetails();
    }
  }, [isOpen, item.item_code]);

  const fetchDetails = async () => {
    if (!isSupabaseConfigured) return;
    setLoading(true);
    try {
      const { data: txData, error } = await supabase
        .from('stock_transactions')
        .select('*')
        .eq('item_code', item.item_code)
        .order('created_at', { ascending: false })
        .limit(20);

      if (txData) {
        // Fetch serial numbers for transactions
        const referenceIds = txData.map(tx => tx.reference_id).filter(Boolean);
        const hasInitial = txData.some(tx => tx.transaction_type === 'Initial');
        
        let query = supabase
          .from('item_serials')
          .select('serial_number, request_id, location')
          .eq('item_code', item.item_code);

        // If we have reference IDs, filter by them. 
        // If we also have Initial transactions, we need to fetch those with request_id is null too
        if (referenceIds.length > 0) {
          if (hasInitial) {
            query = query.or(`request_id.in.(${referenceIds.map(id => `"${id}"`).join(',')}),request_id.is.null`);
          } else {
            query = query.in('request_id', referenceIds);
          }
        } else if (hasInitial) {
          query = query.is('request_id', null);
        }

        const { data: serialData } = await query;

        // Group serials: regular ones by request_id, initial ones by location (as fallback)
        const serialGroups: { [key: string]: string[] } = {};
        const initialSerials: string[] = [];
        
        if (serialData) {
          serialData.forEach(s => {
            if (s.request_id) {
              if (!serialGroups[s.request_id]) serialGroups[s.request_id] = [];
              serialGroups[s.request_id].push(s.serial_number);
            } else {
              initialSerials.push(s.serial_number);
            }
          });
        }

        // Use a cursor tracker for each request_id to distribute serials across split transactions
        // We process transactions in the order they were fetched (most recent first)
        const cursors: { [key: string]: number } = {};
        let initialCursor = 0;

        const historyWithSerials = txData.map(tx => {
          if (tx.transaction_type === 'Initial') {
            const qty = Math.abs(tx.quantity);
            const slice = initialSerials.slice(initialCursor, initialCursor + qty);
            initialCursor += qty;
            return { ...tx, serial_numbers: slice };
          }

          const refId = tx.reference_id;
          if (!refId || !serialGroups[refId]) {
            return { ...tx, serial_numbers: [] };
          }

          const currentCursor = cursors[refId] || 0;
          const qty = Math.abs(tx.quantity);
          const slice = serialGroups[refId].slice(currentCursor, currentCursor + qty);
          
          cursors[refId] = currentCursor + qty;

          return {
            ...tx,
            serial_numbers: slice
          };
        });
        
        setHistory(historyWithSerials);
      }
    } catch (err) {
      console.error('Error fetching Transaction History:', err);
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={onClose} />
      <div className={`relative w-full max-w-2xl rounded-[2rem] shadow-2xl border-2 overflow-hidden animate-in zoom-in-95 duration-200 ${
        isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-100'
      }`} style={{ borderColor: 'var(--brand-accent)' }}>
        {/* Header */}
        <div className="p-8 pb-4 flex items-start justify-between">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl flex items-center justify-center" style={{ backgroundColor: 'color-mix(in srgb, var(--brand-accent), transparent 90%)' }}>
              <Box size={28} style={{ color: 'var(--brand-accent)' }} />
            </div>
            <div>
              <h3 className={`text-2xl font-black tracking-tight ${isDarkMode ? 'text-white' : 'text-slate-800'}`}>{item.item_name}</h3>
              <div className="flex items-center gap-3 mt-1">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{item.item_code}</span>
                <div className={`w-1 h-1 rounded-full bg-slate-300 dark:bg-slate-700`} />
                <span className={`text-[10px] font-black tracking-widest uppercase ${item.status === 'Critical' ? 'text-red-500' : 'text-emerald-500'}`}>
                  {item.status}
                </span>
              </div>
            </div>
          </div>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-red-500 transition-colors">
            <X size={24} />
          </button>
        </div>

        {/* Content */}
        <div className="p-8 max-h-[60vh] overflow-y-auto custom-scrollbar">
          {loading ? (
            <div className="flex flex-col items-center py-20 gap-4">
              <Loader2 className="animate-spin text-[#FE4E02]" size={40} />
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Loading history...</p>
            </div>
          ) : (
            <div className="space-y-4">
              {history.length > 0 ? (
                history.map((tx) => (
                  <div 
                    key={tx.id}
                    className={`p-5 rounded-2xl border flex items-start gap-4 transition-all hover:scale-[1.01] ${
                      isDarkMode ? 'bg-slate-800/30 border-slate-800' : 'bg-white border-slate-50'
                    }`}
                  >
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      tx.transaction_type === 'Delivery' ? 'bg-emerald-500/10 text-emerald-500' :
                      tx.transaction_type === 'Transfer' ? 'bg-blue-500/10 text-blue-500' :
                      tx.transaction_type === 'Adjustment' ? 'bg-amber-500/10 text-amber-500' :
                      ''
                    }`} style={tx.transaction_type !== 'Delivery' && tx.transaction_type !== 'Transfer' && tx.transaction_type !== 'Adjustment' ? { backgroundColor: 'color-mix(in srgb, var(--brand-accent), transparent 90%)', color: 'var(--brand-accent)' } : undefined}>
                      {tx.transaction_type === 'Delivery' ? <TrendingUp size={20} /> :
                       tx.transaction_type === 'Transfer' ? <ArrowRightLeft size={20} /> :
                       tx.transaction_type === 'Adjustment' ? <Info size={20} /> :
                       <Box size={20} />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between mb-1">
                        <span className={`text-xs font-black uppercase tracking-widest ${isDarkMode ? 'text-white' : 'text-slate-800'}`}>
                          {tx.transaction_type}
                        </span>
                        <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">
                          {new Date(tx.created_at).toLocaleDateString()}
                        </span>
                      </div>
                      <div className={`mb-2 ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                        {tx.transaction_type === 'Transfer' ? (
                          <div className="space-y-1.5 py-1">
                            <div className="flex items-center gap-2">
                              <span className="text-[13px] font-bold">
                                Transfer <span className="text-red-500 font-black">(-) {tx.quantity}</span> from <span className="underline decoration-slate-300 dark:decoration-slate-700 underline-offset-4">{tx.from_location}</span>
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-[13px] font-bold">
                                Transfer <span className="text-emerald-500 font-black">{tx.quantity} (units)</span> to <span className="underline decoration-slate-300 dark:decoration-slate-700 underline-offset-4">{tx.to_location}</span>
                              </span>
                            </div>
                          </div>
                        ) : (
                          <p className="text-sm font-bold">
                            {tx.transaction_type === 'Initial' ? (
                              <>Initialized <span style={{ color: 'var(--brand-accent)' }}>{tx.quantity}</span> units at <span className="underline">{tx.to_location}</span></>
                            ) : tx.transaction_type === 'Adjustment' ? (
                              <>Adjusted stock by <span style={{ color: 'var(--brand-accent)' }}>{tx.quantity}</span> at <span className="underline">{tx.to_location}</span></>
                            ) : (
                              <>Delivered <span style={{ color: 'var(--brand-accent)' }}>{tx.quantity}</span> units to <span className="underline">{tx.to_location}</span></>
                            )}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="flex items-center gap-1.5">
                          <User size={12} className="text-slate-400" />
                          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                            {formatCreatedBy(tx.created_by)}
                          </span>
                        </div>
                        {tx.reference_id && (
                          <div className="flex items-center gap-1.5">
                            <History size={12} className="text-slate-400" />
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{tx.reference_id}</span>
                          </div>
                        )}
                      </div>

                      {tx.serial_numbers && tx.serial_numbers.length > 0 && (
                        <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/50">
                          <button
                            onClick={() => setExpandedSerials(prev => ({ ...prev, [tx.id]: !prev[tx.id] }))}
                            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${
                              expandedSerials[tx.id] 
                                ? 'bg-red-500 text-white shadow-lg shadow-red-500/20' 
                                : 'bg-[#FE4E02]/10 text-[#FE4E02] hover:bg-[#FE4E02] hover:text-white'
                            }`}
                          >
                            <Box size={14} className={expandedSerials[tx.id] ? 'animate-pulse' : ''} />
                            {expandedSerials[tx.id] ? 'Hide' : 'View'} {tx.serial_numbers.length} Serial Numbers
                            <ChevronDown size={14} className={`transition-transform duration-300 ${expandedSerials[tx.id] ? 'rotate-180' : ''}`} />
                         </button>

                          {expandedSerials[tx.id] && (
                            <div className="mt-2 grid grid-cols-2 gap-1.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-100 dark:border-slate-800 animate-in slide-in-from-top-1 duration-200">
                               {tx.serial_numbers.map((sn, idx) => (
                                 <div key={idx} className="flex items-center gap-2">
                                     <div className="w-1 h-1 rounded-full bg-[#FE4E02]/60" />
                                     <span className="font-mono text-[10px] font-bold text-slate-500 dark:text-slate-400">{sn}</span>
                                 </div>
                               ))}
                            </div>
                          )}
                        </div>
                      )}

                      {tx.reason && (
                        <p className="mt-2 text-[10px] italic text-slate-500 bg-slate-50 dark:bg-slate-900/50 p-2 rounded-lg border border-slate-100 dark:border-slate-800">
                          Reason: {tx.reason}
                        </p>
                      )}
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-20 opacity-20">
                  <History size={64} className="mx-auto mb-4" />
                  <p className="text-sm font-black uppercase tracking-[0.3em]">No movement history</p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className={`p-6 border-t ${isDarkMode ? 'border-slate-800 bg-slate-800/30' : 'border-slate-50 bg-slate-50/30'}`}>
          <button 
            onClick={onClose}
            className="w-full py-4 text-white rounded-2xl font-black uppercase tracking-widest text-xs transition-all"
            style={{ 
              backgroundColor: 'var(--brand-accent)',
              boxShadow: '0 10px 15px -3px color-mix(in srgb, var(--brand-accent), transparent 70%)'
            }}
          >
            Close History
          </button>
        </div>
      </div>
    </div>
  );
};

export default InventoryDetailsModal;
