
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Search, Archive, Edit3, Loader2, FileText, Eye, ArrowUp, CheckSquare, Square, Filter, ChevronDown, Clock, MapPin, Tag, CheckCircle2, CalendarDays, X, Plus, Check, Calendar, Paperclip, Trash2, Box, History, Printer, ExternalLink, ArrowRightLeft } from 'lucide-react';
import { toTitleCase, cleanPONumber } from '../lib/utils';
import NewRequestModal from './NewRequestModal';
import RequestPreviewModal from './RequestPreviewModal';
import ItemVerificationModal from './ItemVerificationModal';
import DeleteConfirmationModal from './DeleteConfirmationModal';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { useNotification } from './NotificationProvider';
import PageHeader from './PageHeader';

interface ItemsRequestProps {
  onNavigate?: (viewId: string, params?: any) => void;
  highlightedId?: string;
  initialStatus?: StatusFilterType;
  openNewRequest?: boolean;
  isDarkMode?: boolean;
  prefillItem?: string;
  prefillCode?: string;
  userRole?: string | null;
}

export interface RequestData {
  id: string; // control_no
  ticketNo?: string;
  schoolName: string;
  bufferSchool?: string;
  requestType: 'ARALINKS' | 'SMS-PROTRACK';
  date: string;
  requestedBy: string;
  archivedBy?: string; 
  archivedAt?: string;
  status: 'Pending' | 'Delivered' | 'Partially Delivered';
  purpose?: string;
  program?: string;
  poNumber?: string | null;
  remarks?: string;
  items?: any[];
  attachment?: string;
  deliveredAt?: string;
}

interface POEntry {
  id: string;
  poNumber: string;
  itemQuantities: Record<string, number>;
}

type StatusFilterType = 'All' | 'Pending' | 'Partially' | 'Completed';
type ProgramFilterType = 'All' | 'ACE' | 'HUB' | 'NGS' | 'TEACH' | 'OTHER';
type DateFilterType = 'All' | 'Today' | 'This Week' | 'This Month' | 'Custom';

interface RequestDetailsSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  request: RequestData;
  isDarkMode: boolean;
  onNavigate?: (viewId: string, params?: any) => void;
  onOpenPrint: () => void;
  onUpdateDelivery: () => void;
  userRole?: string | null;
}

const RequestDetailsSidebar: React.FC<RequestDetailsSidebarProps> = ({ 
  isOpen, 
  onClose, 
  request, 
  isDarkMode,
  onNavigate,
  onOpenPrint,
  onUpdateDelivery,
  userRole = 'Staff'
}) => {
  const [history, setHistory] = useState<any[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [expandedTimelineKeys, setExpandedTimelineKeys] = useState<Set<string>>(new Set());

  const groupedTimeline = useMemo(() => {
    const groups: {
      key: string;
      created_at: string;
      poNumbers: string[];
      isCompleted: boolean;
      items: { name: string; qty: number; code: string }[];
    }[] = [];

    history.forEach(tx => {
      const reason = tx.reason || '';
      const poPart = reason.includes('PO:') ? reason.split('PO:')[1].split('|')[0].trim() : cleanPONumber(request.poNumber || '');
      // Separate multiple POs if they are comma separated in one transaction
      const currentPOs = poPart.split(',').map((p: string) => p.trim());
      
      // Batch grouping by created_at and reason
      const key = `${tx.created_at}-${reason}`;
      let group = groups.find(g => g.key === key);
      
      if (!group) {
        group = {
          key,
          created_at: tx.created_at,
          poNumbers: currentPOs,
          isCompleted: false,
          items: []
        };
        groups.push(group);
      }

      group.items.push({
        name: tx.item_name || tx.item_code,
        code: tx.item_code,
        qty: tx.quantity
      });
    });

    // Sort by date ASC
    groups.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

    // Mark the last delivery as completed if the overall request status is Delivered
    if (groups.length > 0 && request.status === 'Delivered') {
      groups[groups.length - 1].isCompleted = true;
    }

    return groups;
  }, [history, request.id, request.status, request.poNumber]);

  useEffect(() => {
    const fetchHistory = async () => {
      if (!isSupabaseConfigured || !request.id) return;
      setLoadingHistory(true);
      try {
        const { data, error } = await supabase
          .from('stock_transactions')
          .select('*')
          .eq('reference_id', request.id)
          .eq('transaction_type', 'Delivery')
          .order('created_at', { ascending: true });
        
        if (error) throw error;
        setHistory(data || []);
      } catch (err) {
        console.error('Error fetching history:', err);
      } finally {
        setLoadingHistory(false);
      }
    };
    if (isOpen) {
      fetchHistory();
    }
  }, [request.id, isOpen, request.items]); // Re-fetch when items change or sidebar opens

  const totalItemsCount = useMemo(() => {
    return request.items?.reduce((sum, item) => sum + (parseInt(item.qty) || 0), 0) || 0;
  }, [request.items]);

  const deliveredItemsCount = useMemo(() => {
    return request.items?.reduce((sum, item) => sum + (parseInt(item.received_quantity) || 0), 0) || 0;
  }, [request.items]);

  const remainingItemsCount = Math.max(0, totalItemsCount - deliveredItemsCount);

  // Group items by PO Number from the structured poNumber string
  const poBreakdown = useMemo(() => {
    if (!request.poNumber || !request.items) return [];
    
    // First, extract all quantities from history that are explicitly tagged with a PO
    const taggedReceived: Record<string, Record<string, number>> = {};
    history.forEach(tx => {
      if (tx.reason?.includes('PO:')) {
        const poMatch = tx.reason.match(/PO:([^|]+)/);
        if (poMatch) {
          const poNum = poMatch[1].trim();
          if (!taggedReceived[poNum]) taggedReceived[poNum] = {};
          taggedReceived[poNum][tx.item_code] = (taggedReceived[poNum][tx.item_code] || 0) + (parseInt(tx.quantity) || 0);
        }
      }
    });

    // Create a tracker for "unattributed" received items (legacy or untagged)
    const totalReceived: Record<string, number> = {};
    request.items.forEach(item => {
      totalReceived[item.item_code] = parseInt(item.received_quantity as any) || 0;
    });

    // Subtract tagged from total to see what's left for sequential "fill-in"
    const unattributedTracker: Record<string, number> = { ...totalReceived };
    Object.keys(taggedReceived).forEach(poNum => {
      Object.keys(taggedReceived[poNum]).forEach(code => {
        unattributedTracker[code] = Math.max(0, unattributedTracker[code] - taggedReceived[poNum][code]);
      });
    });

    const parts = request.poNumber.split(';').map(p => p.trim()).filter(Boolean);
    return parts.map(part => {
      const match = part.match(/(.*)\s\{(.*)\}/);
      const poNum = match ? match[1].trim() : part.trim();
      const qtiesRaw = match ? match[2].trim() : '';
      
      const items: { name: string; requested: number; delivered: number; status: string }[] = [];
      let poTotalReq = 0;
      let poTotalDel = 0;

      if (qtiesRaw) {
        qtiesRaw.split(',').forEach(q => {
          const [code, qty] = q.split(':').map(s => s.trim());
          const reqItem = request.items?.find(i => i.item_code === code);
          if (reqItem) {
            const requested = parseInt(qty) || 0;
            
            // Delivered quantity for THIS PO is strictly based on tagged transactions
            // Sequential fill-in is ONLY a fallback for legacy untagged data
            const taggedAmount = taggedReceived[poNum]?.[code] || 0;
            
            // LOGIC: If an item has explicit tagging in the history, we DO NOT use sequential fallback.
            // This ensures strict PO-specific rendering as requested.
            const hasAnyTaggedForThisItem = Object.values(taggedReceived).some(poGroup => (poGroup[code] || 0) > 0);
            
            let delivered = taggedAmount;
            
            // Only use sequential fill-in if there are NO tagged transactions for this item at all (Legacy Support)
            if (!hasAnyTaggedForThisItem) {
              const remainingToFill = Math.max(0, requested - delivered);
              const fillIn = Math.min(remainingToFill, unattributedTracker[code] || 0);
              delivered += fillIn;
              
              if (unattributedTracker[code] !== undefined) {
                unattributedTracker[code] = Math.max(0, unattributedTracker[code] - fillIn);
              }
            }
            
            const status = delivered >= requested ? 'Complete' : delivered > 0 ? 'Partial' : 'Pending';
            
            items.push({
              name: reqItem.item,
              requested,
              delivered,
              status
            });
            poTotalReq += requested;
            poTotalDel += delivered;
          }
        });
      }

      return {
        poNum,
        items,
        totalReq: poTotalReq,
        totalDel: poTotalDel,
        isDelivered: poTotalDel >= poTotalReq && poTotalReq > 0
      };
    });
  }, [request.poNumber, request.items, history]);

  return (
    <motion.div 
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      className={`fixed right-0 top-0 bottom-0 z-[200] w-full max-w-[500px] shadow-2xl flex flex-col transform-gpu will-change-transform ${
        isDarkMode ? 'bg-slate-950 border-l border-slate-800' : 'bg-[#F8FAFC] border-l border-slate-200'
      }`}
    >
      {/* Header */}
      <div className="p-6 pb-4 flex items-center justify-between shrink-0">
        <h2 className="text-lg font-bold text-slate-800 dark:text-white tracking-tight">Request Details</h2>
        <button onClick={onClose} className="p-2 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-xl transition-colors text-slate-400">
          <X size={20} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-6 space-y-6 custom-scrollbar pb-24">
        {/* Info Area */}
        <div className="space-y-1">
          <div className="flex items-center gap-3">
             <h1 className="text-2xl font-black tracking-tighter uppercase" style={{ color: 'var(--brand-accent)' }}>{request.id}</h1>
             <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-widest border border-white/10 ${
               request.status === 'Delivered' ? 'bg-emerald-500 text-white' : 
               request.status === 'Partially Delivered' ? 'bg-amber-500 text-white' : 
               'bg-[#2563EB] text-white'
             }`}>
               {request.status === 'Delivered' ? 'DELIVERED' : request.status === 'Partially Delivered' ? 'PARTIAL' : 'PENDING'}
             </span>
          </div>
          <p className="text-sm font-bold text-slate-800 dark:text-slate-200">{request.schoolName}</p>
          <div className="flex items-center gap-2 mt-2">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Program:</span>
            <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-widest ${
              (request.program || 'GENERAL').toUpperCase() === 'ACE' ? 'bg-orange-100 text-orange-600' :
              (request.program || 'GENERAL').toUpperCase() === 'HUB' ? 'bg-blue-100 text-blue-600' :
              'bg-slate-200 text-slate-600'
            }`}>
              {request.program || 'OTHER'}
            </span>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-3 gap-2">
           <div className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-100 shadow-sm'}`}>
              <div className="flex flex-col">
                <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest mb-1 leading-none">Total Items</span>
                <span className="text-lg font-black text-[#2563EB] leading-none">{totalItemsCount}</span>
              </div>
              <div className="w-8 h-8 rounded-full bg-blue-50 dark:bg-blue-900/20 text-[#2563EB] flex items-center justify-center shrink-0">
                <Box size={14} />
              </div>
           </div>
           <div className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-100 shadow-sm'}`}>
              <div className="flex flex-col">
                <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest mb-1 leading-none">Delivered</span>
                <span className="text-lg font-black text-emerald-500 leading-none">{deliveredItemsCount}</span>
              </div>
              <div className="w-8 h-8 rounded-full bg-emerald-50 dark:bg-emerald-900/20 text-emerald-500 flex items-center justify-center shrink-0">
                <Check size={14} />
              </div>
           </div>
           <div className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-100 shadow-sm'}`}>
              <div className="flex flex-col">
                <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest mb-1 leading-none">Remaining</span>
                <span className="text-lg font-black leading-none" style={{ color: 'var(--brand-accent)' }}>{remainingItemsCount}</span>
              </div>
              <div className="w-8 h-8 rounded-full bg-orange-50 dark:bg-orange-900/20 flex items-center justify-center shrink-0" style={{ color: 'var(--brand-accent)' }}>
                <Clock size={14} />
              </div>
           </div>
        </div>

        {/* PO Breakdown */}
        <div className="space-y-3">
          <div className="flex flex-col">
             <h3 className="text-sm font-black text-slate-800 dark:text-white uppercase tracking-tight">PO Breakdown</h3>
             <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest leading-none mt-1">Items received per Purchase Order</p>
          </div>

          <div className="space-y-4">
            {poBreakdown.map((po, index) => (
              <div key={index} className={`rounded-2xl border overflow-hidden ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-100 shadow-sm'}`}>
                <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <span className="text-xs font-black text-slate-700 dark:text-slate-200 uppercase tracking-widest flex items-center gap-2">
                    PO: {po.poNum}
                  </span>
                  <div className={`flex items-center gap-1 text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full ${
                    po.isDelivered ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600' : 'bg-amber-50 dark:bg-amber-950/30 text-amber-600'
                  }`}>
                    {po.isDelivered ? <CheckCircle2 size={10} /> : <div className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />}
                    {po.isDelivered ? 'Delivered' : 'Partial'}
                  </div>
                </div>
                <div className="p-4 pt-2">
                   <table className="w-full">
                     <thead>
                       <tr className="border-b border-slate-50 dark:border-slate-800">
                         <th className="text-left py-2 text-[9px] font-black text-slate-400 uppercase tracking-widest">Item</th>
                         <th className="text-center py-2 text-[9px] font-black text-slate-400 uppercase tracking-widest">Req.</th>
                         <th className="text-center py-2 text-[9px] font-black text-slate-400 uppercase tracking-widest">Del.</th>
                         <th className="text-right py-2 text-[9px] font-black text-slate-400 uppercase tracking-widest">Status</th>
                       </tr>
                     </thead>
                     <tbody className="divide-y divide-slate-50 dark:divide-slate-800">
                        {po.items.map((item, idx) => (
                          <tr key={idx}>
                             <td className="py-2.5">
                               <p className="text-[10px] font-bold text-slate-700 dark:text-slate-300 leading-tight">{item.name}</p>
                             </td>
                             <td className="text-center py-2.5 text-[11px] font-black text-slate-500">{item.requested}</td>
                             <td className="text-center py-2.5 text-[11px] font-black text-slate-800 dark:text-white">{item.delivered}</td>
                             <td className="text-right py-2.5">
                               <div className={`inline-flex items-center gap-1 text-[9px] font-black px-1.5 py-0.5 rounded ${
                                 item.status === 'Complete' ? 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/30' :
                                 item.status === 'Partial' ? 'text-amber-600 bg-amber-50 dark:bg-amber-950/30' :
                                 'text-slate-400 bg-slate-50 dark:bg-slate-800'
                               }`}>
                                 {item.status === 'Complete' && <Check size={8} />}
                                 {item.status === 'Partial' && <Clock size={8} />}
                                 {item.status}
                               </div>
                             </td>
                          </tr>
                        ))}
                     </tbody>
                     <tfoot>
                        <tr className="border-t border-slate-100 dark:border-slate-800">
                           <td className="py-2 text-[10px] font-black text-slate-800 dark:text-white uppercase tracking-widest">Total</td>
                           <td className="text-center py-2 text-[11px] font-black text-slate-800 dark:text-white">{po.totalReq}</td>
                           <td className="text-center py-2 text-[11px] font-black" style={{ color: 'var(--brand-accent)' }}>{po.totalDel}</td>
                           <td></td>
                        </tr>
                     </tfoot>
                   </table>
                </div>
              </div>
            ))}
            {poBreakdown.length === 0 && (
              <div className="py-8 text-center bg-white dark:bg-slate-900 rounded-2xl border-2 border-dashed border-slate-100 dark:border-slate-800">
                 <p className="text-[10px] font-black text-slate-300 uppercase tracking-widest">No PO info assigned yet</p>
              </div>
            )}
          </div>
        </div>

        {/* Timeline */}
        <div className="space-y-4 pt-4">
           <h3 className="text-sm font-black text-slate-800 dark:text-white uppercase tracking-tight">Timeline</h3>
           <div className="relative pl-8 space-y-8 before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-[2px] before:bg-slate-200 dark:before:bg-slate-800">
              {/* Request Created */}
              <div className="relative">
                 <div className="absolute -left-[29px] top-0.5 w-[18px] h-[18px] rounded-full bg-emerald-500 border-4 border-white dark:border-slate-950 flex items-center justify-center z-10 shadow-sm">
                    <Check size={8} className="text-white" />
                 </div>
                 <div className="flex flex-col">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-black text-slate-700 dark:text-slate-300 uppercase tracking-widest">
                        {request.date ? new Date(request.date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }).toUpperCase() : '...'}
                      </span>
                      <span className="text-[10px] font-bold text-slate-400">09:15 AM</span>
                    </div>
                    <span className="text-xs font-bold text-slate-800 dark:text-white mt-1">Request Created</span>
                 </div>
              </div>

              {/* Dynamic History Transactions */}
              {loadingHistory ? (
                <div className="flex items-center gap-2 text-[10px] font-black text-slate-400 animate-pulse uppercase tracking-widest">
                  <Loader2 size={12} className="animate-spin" />
                  Loading sync events...
                </div>
              ) : groupedTimeline.map((group, idx) => {
                const isExpanded = expandedTimelineKeys.has(group.key);
                return (
                  <div key={group.key} className="relative">
                    <div className={`absolute -left-[29px] top-0.5 w-[18px] h-[18px] rounded-full border-4 border-white dark:border-slate-950 flex items-center justify-center z-10 shadow-sm ${
                      group.isCompleted ? 'bg-emerald-500' : 'bg-blue-500'
                    }`}>
                        {group.isCompleted ? <Check size={8} className="text-white" /> : <Box size={8} className="text-white" />}
                    </div>
                    <div className="flex flex-col">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-black text-slate-700 dark:text-slate-300 uppercase tracking-widest">
                            {new Date(group.created_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }).toUpperCase()}
                          </span>
                          <span className="text-[10px] font-bold text-slate-400">{new Date(group.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        </div>
                        
                        <div className="flex items-center justify-between group/timeline mt-1">
                          <span className="text-xs font-bold text-slate-800 dark:text-white">
                            {group.isCompleted ? 'Completed Delivery' : 'Partial Delivery'} 
                            <span className="text-[#2563EB]"> (PO: {group.poNumbers.join(', ')})</span>
                          </span>
                          <button 
                            onClick={() => {
                              setExpandedTimelineKeys(prev => {
                                const next = new Set(prev);
                                if (next.has(group.key)) next.delete(group.key);
                                else next.add(group.key);
                                return next;
                              });
                            }}
                            className="flex items-center gap-1 text-[9px] font-black text-slate-400 uppercase tracking-widest transition-colors"
                            style={{ '--tw-text-opacity': '1', color: 'color-mix(in srgb, var(--brand-accent), transparent 0%)' } as any}
                          >
                            {isExpanded ? 'Hide' : 'Open'}
                            <motion.div animate={{ rotate: isExpanded ? 180 : 0 }}>
                              <ChevronDown size={10} />
                            </motion.div>
                          </button>
                        </div>
                        
                        <AnimatePresence>
                          {isExpanded && (
                            <motion.div 
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: 'auto', opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              className="overflow-hidden"
                            >
                              <div className="mt-2 space-y-1.5 pl-2 border-l-2 border-slate-100 dark:border-slate-800 ml-1">
                                {group.items.map((item, i) => (
                                  <div key={i} className="flex items-center justify-between text-[10px]">
                                    <span className="text-slate-600 dark:text-slate-400 font-medium">{item.name}</span>
                                    <span className="font-black" style={{ color: 'var(--brand-accent)' }}>{item.qty}</span>
                                  </div>
                                ))}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                    </div>
                  </div>
                );
              })}
           </div>
        </div>
      </div>

      {/* Footer Actions */}
      <div className={`p-6 border-t shrink-0 flex flex-col-reverse gap-3 ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-100'}`}>
         {(userRole === 'Admin' || userRole === 'SUPERADMIN' || !userRole) && (
           <button 
             onClick={onUpdateDelivery}
             className={`w-full flex items-center justify-center gap-2 px-3 py-3 rounded-xl border text-[10px] font-black uppercase tracking-widest transition-all ${
               isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700' : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
             }`}
           >
             <Edit3 size={12} /> Update Delivery
           </button>
         )}
         <button 
           onClick={onOpenPrint}
           className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-white text-[10px] font-black uppercase tracking-widest transition-all active:scale-95"
           style={{ 
             backgroundColor: 'var(--brand-accent)',
             boxShadow: '0 10px 15px -3px color-mix(in srgb, var(--brand-accent), transparent 80%)'
           }}
         >
           <Printer size={12} /> Print / Export
         </button>
      </div>
    </motion.div>
  );
};

const ItemsRequest: React.FC<ItemsRequestProps> = ({ 
  onNavigate,
  highlightedId, 
  initialStatus, 
  openNewRequest = false,
  isDarkMode = false,
  prefillItem,
  prefillCode,
  userRole = 'Staff'
}) => {
  const { showSuccess, showError, showDelete } = useNotification();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isVerificationModalOpen, setIsVerificationModalOpen] = useState(false);
  const [isPoModalOpen, setIsPoModalOpen] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [editingRequest, setEditingRequest] = useState<RequestData | null>(null);
  const [poModalRequest, setPoModalRequest] = useState<RequestData | null>(null);
  const [previewRequest, setPreviewRequest] = useState<RequestData | null>(null);
  const [selectedDetailsRequest, setSelectedDetailsRequest] = useState<RequestData | null>(null);
  const [verificationRequest, setVerificationRequest] = useState<RequestData | null>(null);
  const [requestToDelete, setRequestToDelete] = useState<RequestData | null>(null);
  const [requests, setRequests] = useState<RequestData[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilterType>('All');
  const [programFilter, setProgramFilter] = useState<ProgramFilterType>('All');
  const [dateFilter, setDateFilter] = useState<DateFilterType>('All');
  const [customDateRange, setCustomDateRange] = useState<{ start: string; end: string }>({ start: '', end: '' });
  
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [isFilterDropdownOpen, setIsFilterDropdownOpen] = useState(false);
  const [isProgramDropdownOpen, setIsProgramDropdownOpen] = useState(false);
  const [isDateDropdownOpen, setIsDateDropdownOpen] = useState(false);
  const [isMultiSelect, setIsMultiSelect] = useState(false);

  useEffect(() => {
    if (initialStatus) {
      setStatusFilter(initialStatus);
    }
  }, [initialStatus]);
  const [tempHighlightId, setTempHighlightId] = useState<string | null>(null);
  const [showScrollTop, setShowScrollTop] = useState(false);
  
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editingPoId, setEditingPoId] = useState<string | null>(null);
  const [tempPoValue, setTempPoValue] = useState('');
  const [isSavingPo, setIsSavingPo] = useState(false);
  const isCancelingPo = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const filterRef = useRef<HTMLDivElement>(null);
  const programRef = useRef<HTMLDivElement>(null);
  const dateRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<{[key: string]: HTMLTableRowElement | null}>({});

  useEffect(() => {
    const handleScroll = () => {
      if (containerRef.current) {
        setShowScrollTop(containerRef.current.scrollTop > 300);
      }
    };
    const container = containerRef.current;
    if (container) {
      container.addEventListener('scroll', handleScroll);
    }
    return () => {
      if (container) {
        container.removeEventListener('scroll', handleScroll);
      }
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (filterRef.current && !filterRef.current.contains(event.target as Node)) {
        setIsFilterDropdownOpen(false);
      }
      if (programRef.current && !programRef.current.contains(event.target as Node)) {
        setIsProgramDropdownOpen(false);
      }
      if (dateRef.current && !dateRef.current.contains(event.target as Node)) {
        setIsDateDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (prefillItem || prefillCode || openNewRequest) {
      setIsModalOpen(true);
    }
  }, [prefillItem, prefillCode, openNewRequest]);

  const fetchRequests = useCallback(async (showLoading = false) => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    
    if (showLoading) setLoading(true);
    
    try {
      const { data: bundleData } = await supabase
        .from('bundle_items')
        .select('item_code, bundle, program');

      const { data, error } = await supabase
        .from('item_requests')
        .select(`
          *,
          request_items (*)
        `)
        .not('status', 'in', '("Deleted","Rejected")')
        .is('archived_at', null)
        .order('created_at', { ascending: false });

      if (error) {
        console.error('Error fetching requests:', error);
      } else if (data) {
        const mapped = data.map((req: any) => {
          let status: 'Pending' | 'Delivered' | 'Partially Delivered' = 'Pending';
          
          if (req.status === 'Delivered' || req.status === 'Partially Delivered') {
            status = req.status;
          } else if (req.status === 'Complete' || req.delivered_at) {
            status = 'Delivered';
          }
          
          return {
            id: req.control_no,
            ticketNo: req.ticket_no,
            schoolName: req.school_name,
            bufferSchool: req.buffer_school,
            requestType: (req.request_type || 'ARALINKS') as 'ARALINKS' | 'SMS-PROTRACK',
            date: req.date, 
            requestedBy: req.requested_by,
            status,
            purpose: req.purpose,
            program: req.program,
            poNumber: req.po_number,
            remarks: req.remarks,
            attachment: req.attachment,
            deliveredAt: req.delivered_at,
            items: req.request_items.map((item: any) => {
              return {
                id: item.id,
                qty: item.qty,
                uom: item.uom,
                item: item.item,
                item_code: item.item_code,
                bundle_name: item.bundle_name,
                isSerialized: item.is_serialized,
                received_quantity: item.received_quantity,
                serials: item.serials || []
              };
            })
          } as RequestData;
        });
        setRequests(mapped);
      }
    } catch (err) {
      console.error('Failed to fetch requests:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRequests(true);

    if (isSupabaseConfigured) {
      const channel = supabase
        .channel('item-requests-realtime-sync')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'item_requests' },
          () => fetchRequests(false)
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'request_items' },
          () => fetchRequests(false)
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'stock_transactions' },
          () => fetchRequests(false)
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    }
  }, [fetchRequests]);

  useEffect(() => {
    if (highlightedId && !loading && requests.length > 0) {
      setSearchQuery('');
      
      const targetRequest = requests.find(r => r.id === highlightedId);
      if (targetRequest) {
        setStatusFilter(targetRequest.status);
        setTempHighlightId(highlightedId);
        
        setTimeout(() => {
          const targetRow = rowRefs.current[highlightedId];
          if (targetRow) {
            targetRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }, 300);

        const timer = setTimeout(() => {
          setTempHighlightId(null);
        }, 10000);
        return () => clearTimeout(timer);
      }
    }
  }, [highlightedId, loading, requests]);

  const counts = useMemo(() => {
    return {
      All: requests.length,
      Pending: requests.filter(r => r.status === 'Pending').length,
      Partially: requests.filter(r => r.status === 'Partially Delivered').length,
      Completed: requests.filter(r => r.status === 'Delivered').length,
      ACE: requests.filter(r => (r.program || 'GENERAL').toUpperCase() === 'ACE').length,
      HUB: requests.filter(r => (r.program || 'GENERAL').toUpperCase() === 'HUB').length,
      NGS: requests.filter(r => (r.program || 'GENERAL').toUpperCase() === 'NGS').length,
      TEACH: requests.filter(r => (r.program || 'GENERAL').toUpperCase() === 'TEACH').length,
      OTHER: requests.filter(r => (r.program || 'GENERAL').toUpperCase() === 'OTHER').length,
    };
  }, [requests]);

  const filteredRequests = useMemo(() => {
    let result = requests.filter(req => {
      const matchesSearch = searchQuery.trim() === '' || 
        req.id.toLowerCase().includes(searchQuery.toLowerCase()) || 
        (req.ticketNo && req.ticketNo.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (req.poNumber && req.poNumber.toLowerCase().includes(searchQuery.toLowerCase())) ||
        req.schoolName.toLowerCase().includes(searchQuery.toLowerCase());
      
      if (!matchesSearch) return false;

      // Status Filter
      if (statusFilter !== 'All') {
        const internalStatus = 
          statusFilter === 'Pending' ? 'Pending' :
          statusFilter === 'Partially' ? 'Partially Delivered' :
          'Delivered';
        if (req.status !== internalStatus) return false;
      }

      // Program Filter
      if (programFilter !== 'All') {
        if ((req.program || 'GENERAL').toUpperCase() !== programFilter) return false;
      }

      // Date Filter
      if (dateFilter !== 'All') {
        // Helper to get local date components for consistent comparison
        const getLocalDate = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
        
        // Parse req.date correctly. If it's YYYY-MM-DD, parse as local.
        let parsedDate: Date;
        if (typeof req.date === 'string' && req.date.match(/^\d{4}-\d{2}-\d{2}$/)) {
          const [y, m, d] = req.date.split('-').map(Number);
          parsedDate = new Date(y, m - 1, d);
        } else {
          parsedDate = new Date(req.date);
        }
        
        const reqDateVal = getLocalDate(parsedDate);
        const now = new Date();
        const todayVal = getLocalDate(now);

        if (dateFilter === 'Today') {
          if (reqDateVal !== todayVal) return false;
        } else if (dateFilter === 'This Week') {
          // Get Sunday of current week
          const sunday = new Date(now);
          sunday.setDate(now.getDate() - now.getDay());
          const sundayVal = getLocalDate(sunday);
          
          // Get Saturday of current week
          const saturday = new Date(sunday);
          saturday.setDate(sunday.getDate() + 6);
          const saturdayVal = getLocalDate(saturday);
          
          if (reqDateVal < sundayVal || reqDateVal > saturdayVal) return false;
        } else if (dateFilter === 'This Month') {
          if (parsedDate.getMonth() !== now.getMonth() || parsedDate.getFullYear() !== now.getFullYear()) return false;
        } else if (dateFilter === 'Custom') {
          if (customDateRange.start) {
            const start = new Date(customDateRange.start);
            const startVal = getLocalDate(start);
            if (reqDateVal < startVal) return false;
          }
          if (customDateRange.end) {
            const end = new Date(customDateRange.end);
            const endVal = getLocalDate(end);
            if (reqDateVal > endVal) return false;
          }
        }
      }
      
      return true;
    });

    result.sort((a, b) => {
      // If statusFilter is 'All', sort by status priority first
      if (statusFilter === 'All') {
        const statusPriority: Record<string, number> = {
          'Pending': 1,
          'Partially Delivered': 2,
          'Delivered': 3
        };
        const priorityA = statusPriority[a.status] || 99;
        const priorityB = statusPriority[b.status] || 99;
        
        if (priorityA !== priorityB) {
          return priorityA - priorityB;
        }
      }

      const dateA = a.date ? new Date(a.date).getTime() : 0;
      const dateB = b.date ? new Date(b.date).getTime() : 0;
      return sortDirection === 'desc' ? dateB - dateA : dateA - dateB;
    });

    return result;
  }, [requests, searchQuery, statusFilter, programFilter, dateFilter, customDateRange, sortDirection]);

  const getStatusLabel = (status: string) => {
    if (status === 'Pending') return 'Pending';
    if (status === 'Partially Delivered') return 'Partially';
    if (status === 'Delivered') return 'Completed';
    return status;
  };

  const renderRequestRow = (req: RequestData, i: number) => {
    const isSelected = selectedIds.has(req.id);
    const isDelivered = req.status === 'Delivered';
    const isPartial = req.status === 'Partially Delivered';
    const isFinalized = isDelivered || isPartial;
    const isCompleting = completingId === req.id;
    const isHighlighted = tempHighlightId === req.id;
    
    const totalItemsCount = req.items?.reduce((sum, item) => sum + (parseInt(item.qty) || 0), 0) || 0;
    const deliveredItemsCount = req.items?.reduce((sum, item) => sum + (parseInt(item.received_quantity) || 0), 0) || 0;
    const percentage = totalItemsCount > 0 ? Math.round((deliveredItemsCount / totalItemsCount) * 100) : 0;

    const renderPODisplay = (poString: string | null | undefined) => {
      if (!poString) return null;
      
      const parts = poString.split(';').map(p => p.trim()).filter(Boolean);
      const poCount = parts.length;

      return (
        <div className="flex flex-col items-center justify-center">
          <span className="text-[11px] font-black text-white bg-[#2563EB] px-3 py-1.5 rounded-full tracking-widest uppercase shadow-sm shadow-[#2563EB]/20 transform transition-transform hover:scale-110">
            {poCount} {poCount > 1 ? 'POs' : 'PO'}
          </span>
        </div>
      );
    };

    return (
        <div 
          key={`${req.id}-${i}`}
          ref={el => { if (el) rowRefs.current[req.id] = el as any; }}
          style={{ animationDelay: `${i * 50}ms` }}
          className={`group animate-ease-in-down transition-all duration-200 border-l-4 hover:border-l-orange-500 cursor-pointer flex items-center px-6 py-3 min-w-[1000px] lg:min-w-full ${
            i % 2 === 0 ? (isDarkMode ? 'bg-slate-900' : 'bg-white') : (isDarkMode ? 'bg-slate-800/30' : 'bg-gray-50/50')
          } ${
            deletingId === req.id ? 'opacity-50 grayscale pointer-events-none' : ''
          } ${isHighlighted ? 'highlight-entry-focus' : ''} ${isSelected ? (isDarkMode ? 'bg-[#2563EB]/10 border-l-[#2563EB]' : 'bg-[#EFF6FF] border-l-[#2563EB]') : 'border-l-transparent'} ${selectedDetailsRequest?.id === req.id ? (isDarkMode ? 'bg-[#2563EB]/10 border-l-orange-500 shadow-inner' : 'bg-orange-50 border-l-orange-500 shadow-inner') : ''} hover:bg-orange-50 dark:hover:bg-slate-800 mb-[1px] last:mb-0 transition-colors`}
          onClick={() => isMultiSelect ? toggleSelection(req.id) : (setSelectedDetailsRequest(req), setIsSidebarOpen(true))}
        >
        {isMultiSelect && (
          <div className="w-8 flex-shrink-0 flex justify-center" onClick={(e) => e.stopPropagation()}>
            <button 
              onClick={() => toggleSelection(req.id)}
              className={`w-4 h-4 rounded-md border-2 flex items-center justify-center transition-all ${isSelected ? 'bg-[#2563EB] border-[#2563EB] text-white' : 'border-slate-200 dark:border-slate-700 text-slate-200 dark:text-slate-700 hover:border-[#2563EB]'}`}
            >
              {isSelected ? <CheckSquare size={10} /> : <Square size={10} />}
            </button>
          </div>
        )}
        <div className="flex-1 min-w-0 px-2 whitespace-nowrap">
          <div className="flex flex-col leading-tight relative group/info">
             <div className="flex items-center gap-1.5">
               <span className="text-xs font-bold text-slate-800 dark:text-white tracking-tight transition-colors whitespace-nowrap group-hover:text-[var(--brand-accent)]">{req.id}</span>
               {req.attachment && (
                 <div className="text-slate-400 group-hover/info:text-orange-500 transition-colors" title={`${req.attachment.split(',').length} Attachment(s)`}>
                   <Paperclip size={10} />
                 </div>
               )}
             </div>
             <span className="text-[8px] font-bold text-slate-400 dark:text-slate-500 tracking-widest uppercase whitespace-nowrap">{req.requestType}</span>
          </div>
        </div>

        <div className="flex-[2] min-w-0 px-2">
          <span className="text-xs font-bold text-slate-700 dark:text-slate-300 tracking-tight group-hover:text-slate-900 dark:group-hover:text-white transition-colors block">{req.schoolName}</span>
        </div>

        <div className="flex-1 min-w-0 px-2 whitespace-nowrap">
          <span className={`px-2.5 py-1 rounded-full text-xs font-medium border border-[rgba(0,0,0,0.05)] transition hover:opacity-90 whitespace-nowrap uppercase ${
            (req.program || 'GENERAL').toUpperCase() === 'ACE' ? 'bg-[#FFF4ED] text-[#F97316]' :
            (req.program || 'GENERAL').toUpperCase() === 'HUB' ? 'bg-[#EFF6FF] text-[#2563EB]' :
            (req.program || 'GENERAL').toUpperCase() === 'TEACH' ? 'bg-[#F5F3FF] text-[#7C3AED]' :
            (req.program || 'GENERAL').toUpperCase() === 'NGS' ? 'bg-[#F0FDF4] text-[#16A34A]' :
            'bg-slate-50 text-slate-500'
          }`}>
            {req.program || 'GENERAL'}
          </span>
        </div>

        <div className="flex-1 min-w-0 px-2 whitespace-nowrap">
          <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400 tracking-wider whitespace-nowrap">
            {formatDate(req.date)}
          </span>
        </div>

        <div className="flex-1 min-w-0 px-2 whitespace-nowrap flex justify-center">
          <div className={`flex items-center gap-1.5 px-3 py-1 rounded-full w-fit border transition-all duration-300 group-hover:scale-105 whitespace-nowrap ${
            isDelivered ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-100 dark:border-emerald-500/20' : 
            isPartial ? 'bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-100 dark:border-amber-500/20' :
            'bg-[#EFF6FF] dark:bg-[#2563EB]/10 text-[#2563EB] dark:text-[#3B82F6] border-[#2563EB]/5'
          }`}>
             {isFinalized ? <CheckCircle2 size={12} strokeWidth={2} className="shrink-0" /> : <Clock size={12} strokeWidth={2} className="shrink-0" />}
             <span className="text-xs font-bold tracking-wide whitespace-nowrap">{getStatusLabel(req.status)}</span>
          </div>
        </div>

        <div className="flex-1 min-w-0 px-2 whitespace-nowrap flex flex-col items-center justify-center">
          <div className="flex items-center gap-2">
            <span className={`text-[10px] font-black ${percentage === 100 ? 'text-emerald-500' : percentage > 0 ? 'text-[#2563EB]' : 'text-slate-400'}`}>
              {percentage}%
            </span>
          </div>
          <div className="w-12 h-1 bg-slate-100 dark:bg-slate-800 rounded-full mt-1 overflow-hidden">
            <div 
              className="h-full transition-all duration-700 rounded-full" 
              style={{ 
                width: `${percentage}%`,
                backgroundColor: percentage === 100 ? '#10b981' : percentage > 0 ? '#2563EB' : '#94a3b8'
              } as any}
            />
          </div>
        </div>

        <div className="flex-1 min-w-0 px-2" onClick={(e) => e.stopPropagation()}>
          <div 
            className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 px-2 py-1 rounded transition-colors group/po flex items-center gap-2 w-fit mx-auto"
            onClick={() => {
              setPoModalRequest(req);
              setPoEntries(parsePOString(req.poNumber, req.items || []));
              setIsPoModalOpen(true);
            }}
            title="Manage PO Number"
          >
            {req.poNumber ? (
              renderPODisplay(req.poNumber)
            ) : (
              <span className="text-[10px] text-[#2563EB] bg-[#EFF6FF] px-2.5 py-1 rounded-md font-semibold tracking-wide block">Add PO</span>
            )}
            <Edit3 size={10} className="text-slate-300 opacity-0 group-hover/po:opacity-100 transition-opacity shrink-0" />
          </div>
        </div>

        <div className="flex-1 min-w-0 px-2 whitespace-nowrap flex justify-center">
          {req.ticketNo ? (
            <span className="text-[10px] font-black tracking-widest uppercase whitespace-nowrap" style={{ color: 'var(--brand-accent)' }}>{req.ticketNo}</span>
          ) : null}
        </div>

        <div className="flex-1 min-w-0 px-2 whitespace-nowrap flex items-center justify-center gap-1 opacity-100 group-hover:opacity-100 transition-all duration-200" onClick={(e) => e.stopPropagation()}>
          {(userRole === 'Admin' || userRole === 'SUPERADMIN' || !userRole) ? (
            isDelivered ? (
              <button 
                onClick={() => { setVerificationRequest(req); setIsVerificationModalOpen(true); }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-slate-500 hover:text-[#2563EB] hover:bg-[#EFF6FF] cursor-pointer text-xs font-bold transition-all"
              >
                <Archive size={14} />
                <span>View History</span>
              </button>
            ) : (
              <>
                {!isFinalized && (
                  <button 
                    onClick={() => { setEditingRequest(req); setIsModalOpen(true); }}
                    disabled={!!req.poNumber}
                    className={`p-2 transition-all active:scale-95 rounded-md ${
                      req.poNumber 
                        ? 'text-gray-300 dark:text-slate-700 cursor-not-allowed opacity-50' 
                        : 'text-gray-500 hover:text-orange-500 hover:bg-orange-50 dark:text-slate-600 dark:hover:bg-orange-500/10'
                    }`}
                    title={req.poNumber ? "Locked: Cannot edit request with assigned PO" : "Edit Entry"}
                  >
                    <Edit3 size={18} />
                  </button>
                )}

                  <button 
                    onClick={() => {
                      setPoModalRequest(req);
                      setPoEntries(parsePOString(req.poNumber, req.items || []));
                      setIsPoModalOpen(true);
                    }}
                    className="p-2 text-gray-500 hover:text-[#2563EB] hover:bg-[#EFF6FF] dark:text-slate-600 dark:hover:bg-[#2563EB]/10 rounded-md transition-all active:scale-95"
                    title={req.poNumber ? "Manage PO Number" : "Assign PO Number"}
                  >
                    <Plus size={18} />
                  </button>

                {isPartial && (
                  <button 
                    onClick={() => req.poNumber && handleCheckItems(req)}
                    disabled={isCompleting || !req.poNumber}
                    className={`p-2 rounded-md transition-all active:scale-95 ${
                      !req.poNumber ? 'opacity-50 cursor-not-allowed text-gray-400' : 
                      isPartial ? 'text-amber-500 bg-amber-50 dark:bg-amber-500/10 hover:bg-amber-100 dark:hover:bg-amber-500/20' : 
                      'text-gray-500 hover:text-emerald-500 hover:bg-emerald-50 dark:text-slate-600 dark:hover:bg-emerald-500/10'
                    }`}
                    title={!req.poNumber ? 'Please add PO number first' : isPartial ? 'Verify Received Items' : 'Check Items'}
                  >
                    {isCompleting ? <Loader2 size={18} className="animate-spin text-emerald-500" /> : <CheckSquare size={18} className={req.poNumber ? "group-hover:scale-110 transition-transform" : ""} />}
                  </button>
                )}
                
                <button 
                  onClick={() => { setIsBulkDeleting(false); setRequestToDelete(req); setIsDeleteModalOpen(true); }}
                  className="p-2 text-gray-500 hover:text-red-500 hover:bg-red-50 dark:text-slate-600 dark:hover:bg-red-500/10 rounded-md transition-all active:scale-95"
                  title="Archive"
                >
                  <Archive size={18} />
                </button>
              </>
            )
          ) : (
            <button 
              onClick={() => { setSelectedDetailsRequest(req); setIsSidebarOpen(true); }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-slate-500 hover:text-[#2563EB] hover:bg-[#EFF6FF] cursor-pointer text-[10px] font-black uppercase tracking-widest transition-all"
            >
              <Eye size={14} />
              <span>Details</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  const handleCheckItems = (request: RequestData) => {
    if (!request.poNumber) return;
    setVerificationRequest(request);
    setIsVerificationModalOpen(true);
  };

  const handleSavePo = async (id: string) => {
    if (!isSupabaseConfigured || isSavingPo) return;
    
    setIsSavingPo(true);
    try {
      const { error } = await supabase
        .from('item_requests')
        .update({ po_number: tempPoValue.trim() || null })
        .eq('control_no', id);
      
      if (error) throw error;
      
      showSuccess('PO Updated', 'Purchase Order number saved successfully.');
      setRequests(prev => prev.map(r => r.id === id ? { ...r, poNumber: tempPoValue.trim() || null } : r));
      setEditingPoId(null);
    } catch (err: any) {
      console.error('Failed to save PO:', err);
      showError('Error', err.message || 'Failed to save PO number');
    } finally {
      setIsSavingPo(false);
    }
  };

  const toggleSelection = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const handleSelectAll = () => {
    if (filteredRequests.length === 0) return;
    if (selectedIds.size === filteredRequests.length) {
      setSelectedIds(new Set());
    } else {
      const newSelected = new Set<string>();
      filteredRequests.forEach(req => newSelected.add(req.id));
      setSelectedIds(newSelected);
    }
  };

  const handleConfirmDelete = async () => {
    if (!isSupabaseConfigured) return;

    const archiverUsername = localStorage.getItem('aralinks_user') || 'admin';
    const now = new Date().toISOString();

    if (isBulkDeleting) {
      if (selectedIds.size === 0) return;
      setLoading(true);
      try {
        const idsArray = Array.from(selectedIds);
        
        // Separate pending and delivered requests to set appropriate status
        const pendingIds = requests.filter(r => selectedIds.has(r.id) && r.status === 'Pending').map(r => r.id);
        const deliveredIds = requests.filter(r => selectedIds.has(r.id) && (r.status === 'Delivered' || r.status === 'Partially Delivered')).map(r => r.id);

        if (pendingIds.length > 0) {
          const { error: pendingError } = await supabase
            .from('item_requests')
            .update({ 
              status: 'Deleted', 
              archived_by: archiverUsername,
              archived_at: now
            })
            .in('control_no', pendingIds);
          if (pendingError) throw pendingError;
        }

        if (deliveredIds.length > 0) {
          const { error: deliveredError } = await supabase
            .from('item_requests')
            .update({ 
              status: 'Deleted',
              archived_by: archiverUsername,
              archived_at: now
            })
            .in('control_no', deliveredIds);
          if (deliveredError) throw deliveredError;
        }
        
        showDelete('Archived', `${selectedIds.size} requisitions have been moved to vault.`);
        setSelectedIds(new Set());
        await fetchRequests(false);
        setIsDeleteModalOpen(false);
      } catch (err: any) {
        showError('Error', err.message || 'Failed to archive selected requests.');
      } finally {
        setLoading(false);
        setIsBulkDeleting(false);
      }
      return;
    }

    if (!requestToDelete) return;
    const controlNo = requestToDelete.id;
    const updateData: any = {
      status: 'Deleted',
      archived_by: archiverUsername,
      archived_at: now
    };

    setDeletingId(controlNo);
    try {
      const { error } = await supabase
        .from('item_requests')
        .update(updateData)
        .eq('control_no', controlNo);

      if (error) {
        showError('Error', error.message || 'Error removing request.');
      } else {
        showDelete('Archived', 'Requisition has been moved to vault.');
        setRequests(prev => prev.filter(r => r.id !== controlNo));
        const nextSelected = new Set(selectedIds);
        nextSelected.delete(controlNo);
        setSelectedIds(nextSelected);
        setIsDeleteModalOpen(false);
      }
    } catch (err: any) {
      console.error('Removal error:', err);
      showError('Error', err.message || 'Failed to archive requisition.');
    } finally {
      setDeletingId(null);
    }
  };

  const [poEntries, setPoEntries] = useState<POEntry[]>([]);

  const parsePOString = (poString: string | null | undefined, requestItems: any[]): POEntry[] => {
    if (!poString) return [{ id: Math.random().toString(36).substr(2, 9), poNumber: '', itemQuantities: {} }];
    
    // Attempt to parse structured format: PO1 {CODE: QTY, ...}, PO2 ...
    // If it fails, assume it's the old comma separated format
    try {
      const parts = poString.split(';').map(p => p.trim()).filter(Boolean);
      const entries: POEntry[] = [];
      
      parts.forEach(part => {
        const match = part.match(/(.*)\s\{(.*)\}/);
        if (match) {
          const poNumber = match[1].trim();
          const qtiesRaw = match[2].trim();
          const itemQuantities: Record<string, number> = {};
          
          qtiesRaw.split(',').forEach(q => {
            const [code, qty] = q.split(':').map(s => s.trim());
            if (code && qty) {
              itemQuantities[code] = parseInt(qty) || 0;
            }
          });
          
          entries.push({
            id: Math.random().toString(36).substr(2, 9),
            poNumber,
            itemQuantities
          });
        } else {
          // Old format or plain text
          entries.push({
            id: Math.random().toString(36).substr(2, 9),
            poNumber: part,
            itemQuantities: {}
          });
        }
      });
      
      return entries.length > 0 ? entries : [{ id: Math.random().toString(36).substr(2, 9), poNumber: '', itemQuantities: {} }];
    } catch (e) {
      return [{ id: Math.random().toString(36).substr(2, 9), poNumber: poString, itemQuantities: {} }];
    }
  };

  const formatPOString = (entries: POEntry[]): string => {
    return entries
      .filter(e => e.poNumber.trim())
      .map(e => {
        const qties = Object.entries(e.itemQuantities)
          .filter(([_, qty]) => qty > 0)
          .map(([code, qty]) => `${code}:${qty}`)
          .join(',');
        
        return qties ? `${e.poNumber} {${qties}}` : e.poNumber;
      })
      .join('; ');
  };

  const handleAddPoEntry = () => {
    setPoEntries(prev => [...prev, { id: Math.random().toString(36).substr(2, 9), poNumber: '', itemQuantities: {} }]);
  };

  const handleRemovePoEntry = (id: string) => {
    setPoEntries(prev => prev.filter(e => e.id !== id));
  };

  const handlePoEntryChange = (id: string, poNumber: string) => {
    setPoEntries(prev => prev.map(e => e.id === id ? { ...e, poNumber } : e));
  };

  const handleItemQtyChange = (poId: string, itemCode: string, qty: number, maxQty: number) => {
    setPoEntries(prev => {
      // Calculate current total allocated for this item across other POs
      const otherAllocated = prev
        .filter(e => e.id !== poId)
        .reduce((sum, e) => sum + (e.itemQuantities[itemCode] || 0), 0);
      
      const allowedQty = Math.min(qty, maxQty - otherAllocated);
      const safeQty = Math.max(0, allowedQty);
      
      return prev.map(e => {
        if (e.id === poId) {
          return {
            ...e,
            itemQuantities: {
              ...e.itemQuantities,
              [itemCode]: safeQty
            }
          };
        }
        return e;
      });
    });
  };

  const handleSavePoFromModal = async () => {
    if (!isSupabaseConfigured || isSavingPo || !poModalRequest) return;
    
    setIsSavingPo(true);
    try {
      const formattedPo = formatPOString(poEntries);
      const { error } = await supabase
        .from('item_requests')
        .update({ po_number: formattedPo || null })
        .eq('control_no', poModalRequest.id);
      
      if (error) throw error;
      
      showSuccess('PO Updated', 'Purchase Order details saved successfully.');
      setRequests(prev => prev.map(r => r.id === poModalRequest.id ? { ...r, poNumber: formattedPo || null } : r));
      setIsPoModalOpen(false);
      setPoModalRequest(null);
    } catch (err: any) {
      console.error('Failed to save PO:', err);
      showError('Error', err.message || 'Failed to save PO details');
    } finally {
      setIsSavingPo(false);
    }
  };

  const triggerBulkDelete = () => {
    if (selectedIds.size === 0) return;
    setIsBulkDeleting(true);
    setRequestToDelete(null); 
    setIsDeleteModalOpen(true);
  };

  const formatDate = (dateStr: string | null | undefined) => {
    if (!dateStr) return 'N/A';
    try {
      const date = new Date(dateStr);
      if (isNaN(date.getTime())) return 'N/A';
      return date.toLocaleDateString('en-US', { 
        month: 'short', 
        day: '2-digit', 
        year: 'numeric' 
      });
    } catch (e) {
      return 'N/A';
    }
  };

  const formatDeliveredDate = (dateStr: string) => {
    if (!dateStr) return null;
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', { 
      month: 'short', 
      day: 'numeric', 
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  return (
    <div ref={containerRef} className="w-full h-full overflow-y-auto pr-2 animate-in fade-in duration-500 relative transition-colors duration-300">
      <style>{`
        .highlight-entry-focus {
          background-color: ${isDarkMode ? '#1e293b' : '#fff9f7'} !important;
          border-left: 10px solid var(--brand-accent) !important;
          position: relative;
          z-index: 20;
          box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--brand-accent), transparent 90%), 0 10px 40px -10px color-mix(in srgb, var(--brand-accent), transparent 85%) !important;
        }
      `}</style>

      <div className="mx-6 lg:mx-12 pt-0 pb-0">
        <PageHeader 
          title="Item Requests" 
          description="View, manage, and track all item requisitions" 
          isDarkMode={isDarkMode} 
        />
      </div>
      
      <div className="mx-6 lg:mx-12 flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full lg:w-auto">
          <div className="relative group flex-1 lg:flex-none">
            <div className={`absolute inset-y-0 left-4 flex items-center pointer-events-none transition-colors ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`} style={{ color: searchQuery ? 'var(--brand-accent)' : undefined }}>
              <Search size={18} className="group-hover:scale-110 transition-transform" />
            </div>
            <input 
              type="text" 
              placeholder="Search Requests..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-11 pr-4 py-2.5 w-full lg:w-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl focus:outline-none focus:ring-2 transition-all text-slate-700 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 font-medium shadow-sm text-sm"
              style={{ '--tw-ring-color': 'color-mix(in srgb, var(--brand-accent), transparent 80%)', borderColor: searchQuery ? 'var(--brand-accent)' : undefined } as any}
            />
          </div>

          <div className="relative" ref={filterRef}>
            <button
              onClick={() => setIsFilterDropdownOpen(!isFilterDropdownOpen)}
              className={`flex items-center gap-3 px-5 py-2.5 rounded-xl border transition-all shadow-sm active:scale-95 ${
                isDarkMode ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-700'
              }`}
              style={statusFilter !== 'All' ? { 
                backgroundColor: isDarkMode ? 'color-mix(in srgb, var(--brand-accent), transparent 90%)' : 'color-mix(in srgb, var(--brand-accent), transparent 95%)',
                borderColor: 'var(--brand-accent)',
                color: 'var(--brand-accent)'
              } : {}}
              title="Filter by Status"
            >
              <Filter size={18} style={{ color: 'var(--brand-accent)' }} />
              <span className="text-[13px] font-medium leading-none uppercase">
                STATUS: {statusFilter === 'All' ? 'ALL' : (statusFilter === 'Partially' ? 'PARTIALLY' : (statusFilter === 'Completed' ? 'COMPLETED' : statusFilter.toUpperCase()))}
              </span>
              <ChevronDown size={14} className={`text-slate-400 transition-transform duration-200 ${isFilterDropdownOpen ? 'rotate-180' : ''}`} />
            </button>

            {isFilterDropdownOpen && (
              <div className={`absolute top-full left-0 mt-2 w-48 rounded-2xl shadow-2xl border overflow-hidden z-[210] animate-in fade-in slide-in-from-top-2 ${
                isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-100'
              }`}>
                {(['All', 'Pending', 'Partially', 'Completed'] as StatusFilterType[]).map((filter) => (
                  <button
                    key={filter}
                    onClick={() => {
                      setStatusFilter(filter);
                      setIsFilterDropdownOpen(false);
                    }}
                    className={`w-full text-left px-5 py-3 text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-between ${
                      statusFilter === filter 
                        ? 'bg-[#FE4E02]/10 text-[#FE4E02]' 
                        : isDarkMode ? 'text-slate-300 hover:bg-slate-700' : 'text-slate-500 hover:bg-slate-50'
                    }`}
                  >
                    <span>{filter}</span>
                    <span className={`px-1.5 py-0.5 rounded-full text-[8px] font-black ${
                      statusFilter === filter ? 'text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-400'
                    }`} style={{ backgroundColor: statusFilter === filter ? 'var(--brand-accent)' : undefined }}>
                      {counts[filter]}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="relative" ref={programRef}>
            <button
              onClick={() => setIsProgramDropdownOpen(!isProgramDropdownOpen)}
              className={`flex items-center gap-3 px-5 py-2.5 rounded-xl border transition-all shadow-sm active:scale-95 ${
                isDarkMode ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-700'
              }`}
              style={programFilter !== 'All' ? { 
                backgroundColor: isDarkMode ? 'color-mix(in srgb, var(--brand-accent), transparent 90%)' : 'color-mix(in srgb, var(--brand-accent), transparent 95%)',
                borderColor: 'var(--brand-accent)',
                color: 'var(--brand-accent)'
              } : {}}
              title="Filter by Program"
            >
              <Tag size={18} style={{ color: 'var(--brand-accent)' }} />
              <span className="text-[13px] font-medium leading-none">
                Program: {programFilter === 'All' ? 'All' : programFilter}
              </span>
              <ChevronDown size={14} className={`text-slate-400 transition-transform duration-200 ${isProgramDropdownOpen ? 'rotate-180' : ''}`} />
            </button>

            {isProgramDropdownOpen && (
              <div className={`absolute top-full left-0 mt-2 w-48 rounded-2xl shadow-2xl border overflow-hidden z-[210] animate-in fade-in slide-in-from-top-2 ${
                isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-100'
              }`}>
                {(['All', 'ACE', 'HUB', 'NGS', 'TEACH', 'OTHER'] as ProgramFilterType[]).map((filter) => (
                  <button
                    key={filter}
                    onClick={() => {
                      setProgramFilter(filter);
                      setIsProgramDropdownOpen(false);
                    }}
                    className={`w-full text-left px-5 py-3 text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-between ${
                      programFilter === filter 
                        ? 'bg-[#FE4E02]/10 text-[#FE4E02]' 
                        : isDarkMode ? 'text-slate-300 hover:bg-slate-700' : 'text-slate-500 hover:bg-slate-50'
                    }`}
                  >
                    <span>{filter}</span>
                    <span className={`px-1.5 py-0.5 rounded-full text-[8px] font-black ${
                      programFilter === filter ? 'text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-400'
                    }`} style={{ backgroundColor: programFilter === filter ? 'var(--brand-accent)' : undefined }}>
                      {filter === 'All' ? requests.length : counts[filter]}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="relative" ref={dateRef}>
            <button
              onClick={() => setIsDateDropdownOpen(!isDateDropdownOpen)}
              className={`flex items-center gap-3 px-5 py-2.5 rounded-xl border transition-all shadow-sm active:scale-95 ${
                isDarkMode ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-700'
              }`}
              style={dateFilter !== 'All' ? { 
                backgroundColor: isDarkMode ? 'color-mix(in srgb, var(--brand-accent), transparent 90%)' : 'color-mix(in srgb, var(--brand-accent), transparent 95%)',
                borderColor: 'var(--brand-accent)',
                color: 'var(--brand-accent)'
              } : {}}
              title="Filter by Date"
            >
              <Calendar size={18} style={{ color: 'var(--brand-accent)' }} />
              <span className="text-[13px] font-medium leading-none">
                Date: {dateFilter === 'All' ? 'All time' : (dateFilter === 'Custom' ? 'Custom Range' : dateFilter)}
              </span>
              <ChevronDown size={14} className={`text-slate-400 transition-transform duration-200 ${isDateDropdownOpen ? 'rotate-180' : ''}`} />
            </button>

            {isDateDropdownOpen && (
              <div className={`absolute top-full left-0 mt-2 w-64 rounded-2xl shadow-2xl border overflow-hidden z-[210] animate-in fade-in slide-in-from-top-2 ${
                isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-100'
              }`}>
                {(['All', 'Today', 'This Week', 'This Month', 'Custom'] as DateFilterType[]).map((filter) => (
                  <button
                    key={filter}
                    onClick={() => {
                      if (filter !== 'Custom') {
                        setDateFilter(filter);
                        setIsDateDropdownOpen(false);
                      } else {
                        setDateFilter('Custom');
                      }
                    }}
                    className={`w-full text-left px-5 py-3 text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-between ${
                      dateFilter === filter 
                        ? 'bg-[#FE4E02]/10 text-[#FE4E02]' 
                        : isDarkMode ? 'text-slate-300 hover:bg-slate-700' : 'text-slate-500 hover:bg-slate-50'
                    }`}
                  >
                    <span>{filter === 'All' ? 'All Time' : filter}</span>
                    {dateFilter === filter && <Check size={14} />}
                  </button>
                ))}
                
                {dateFilter === 'Custom' && (
                  <div className={`p-4 border-t ${isDarkMode ? 'border-slate-700' : 'border-slate-100'} space-y-3`}>
                    <div className="space-y-1">
                      <label className="text-[8px] font-black uppercase tracking-widest text-slate-400">Start Date</label>
                      <input 
                        type="date" 
                        value={customDateRange.start}
                        onChange={(e) => setCustomDateRange(prev => ({ ...prev, start: e.target.value }))}
                        className={`w-full px-3 py-2 rounded-lg border text-xs outline-none transition-all ${
                          isDarkMode ? 'bg-slate-900 border-slate-700 text-white' : 'bg-gray-50 border-gray-200 text-slate-700'
                        }`}
                        style={{ '--tw-ring-color': 'var(--brand-accent)', borderColor: customDateRange.start ? 'var(--brand-accent)' : undefined } as any}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[8px] font-black uppercase tracking-widest text-slate-400">End Date</label>
                      <input 
                        type="date" 
                        value={customDateRange.end}
                        onChange={(e) => setCustomDateRange(prev => ({ ...prev, end: e.target.value }))}
                        className={`w-full px-3 py-2 rounded-lg border text-xs outline-none transition-all ${
                          isDarkMode ? 'bg-slate-900 border-slate-700 text-white' : 'bg-gray-50 border-gray-200 text-slate-700'
                        }`}
                        style={{ '--tw-ring-color': 'var(--brand-accent)', borderColor: customDateRange.end ? 'var(--brand-accent)' : undefined } as any}
                      />
                    </div>
                    <button 
                      onClick={() => setIsDateDropdownOpen(false)}
                      className="w-full py-2 text-white rounded-lg text-[10px] font-black uppercase tracking-widest transition-colors"
                      style={{ backgroundColor: 'var(--brand-accent)' }}
                    >
                      Apply Range
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
        
        <div className="flex items-center w-full lg:w-auto gap-3">
          {(userRole === 'Admin' || userRole === 'SUPERADMIN' || !userRole) && (
            <button 
              onClick={() => {
                setIsMultiSelect(!isMultiSelect);
                if (isMultiSelect) setSelectedIds(new Set());
              }}
              className={`px-4 py-2.5 rounded-xl transition-all flex items-center gap-2 font-bold text-xs border shadow-sm ${
                isMultiSelect 
                  ? 'text-white' 
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
              style={{ 
                backgroundColor: isMultiSelect ? 'var(--brand-accent)' : undefined,
                borderColor: isMultiSelect ? 'var(--brand-accent)' : undefined,
                boxShadow: isMultiSelect ? '0 10px 15px -3px color-mix(in srgb, var(--brand-accent), transparent 80%)' : undefined
              }}
              title="Toggle Multi-select"
            >
              {isMultiSelect ? <CheckSquare size={16} /> : <Square size={16} />}
              <span>Select</span>
            </button>
          )}

          {(userRole === 'Admin' || userRole === 'SUPERADMIN' || !userRole) && (
            <button 
              disabled={!isSupabaseConfigured}
              onClick={() => {
                setEditingRequest(null);
                setIsModalOpen(true);
              }}
              className="w-full lg:w-auto text-white px-6 py-2.5 rounded-xl font-bold text-xs md:text-sm transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2"
              style={{ 
                backgroundColor: 'var(--brand-accent)',
                boxShadow: '0 10px 15px -3px color-mix(in srgb, var(--brand-accent), transparent 80%)'
              }}
            >
              <Plus size={16} />
              {toTitleCase("New Requisition")}
            </button>
          )}
        </div>
      </div>

      <div className="mx-6 lg:mx-12 bg-white dark:bg-slate-900 rounded-2xl shadow-sm overflow-hidden border border-slate-200 dark:border-slate-800 min-h-[400px] md:min-h-[600px] flex flex-col mb-10 transition-colors duration-300 custom-scrollbar">
        {loading ? (
          <div className="flex-grow flex items-center justify-center py-20">
            <div className="flex flex-col items-center gap-4">
              <div className="animate-spin rounded-full h-10 w-10 md:h-12 md:w-12 border-b-2" style={{ borderColor: 'var(--brand-accent)' }}></div>
              <p className="text-[10px] md:text-[12px] font-bold tracking-[0.2em] text-slate-400 dark:text-slate-500 animate-pulse">{toTitleCase("Syncing Requisitions")}</p>
            </div>
          </div>
        ) : (
          <div className="w-full">
            {/* Header */}
            <div className="bg-gray-100 dark:bg-slate-800 border-b border-gray-200 dark:border-slate-800 flex items-center px-6 py-3 min-w-[1000px] lg:min-w-full">
              {isMultiSelect && (
                <div className="w-8 flex-shrink-0 flex justify-center">
                  <button 
                    onClick={handleSelectAll}
                    className="w-4 h-4 rounded-md border-2 border-slate-200 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                  >
                    {selectedIds.size === filteredRequests.length && filteredRequests.length > 0 ? <CheckSquare size={12} style={{ color: 'var(--brand-accent)' }} /> : <Square size={12} className="text-slate-200 dark:text-slate-700" />}
                  </button>
                </div>
              )}
              <div className="flex-1 min-w-0 px-2 font-semibold text-[11px] tracking-wider text-gray-700 dark:text-slate-400 whitespace-nowrap uppercase">{toTitleCase("Req No.")}</div>
              <div className="flex-[2] min-w-0 px-2 font-semibold text-[11px] tracking-wider text-gray-700 dark:text-slate-400 whitespace-nowrap uppercase">{toTitleCase("School Name")}</div>
              <div className="flex-1 min-w-0 px-2 font-semibold text-[11px] tracking-wider text-gray-700 dark:text-slate-400 whitespace-nowrap uppercase">{toTitleCase("Program")}</div>
              <div 
                className="flex-1 min-w-0 px-2 font-semibold text-[11px] tracking-wider text-gray-700 dark:text-slate-400 whitespace-nowrap uppercase cursor-pointer hover:text-slate-900 dark:hover:text-slate-200 transition-colors flex items-center gap-1"
                onClick={() => setSortDirection(prev => prev === 'asc' ? 'desc' : 'asc')}
              >
                {toTitleCase("Date")}
                <ArrowUp size={10} className={`transition-transform duration-300 ${sortDirection === 'desc' ? 'rotate-180' : ''}`} />
              </div>
              <div className="flex-1 min-w-0 px-2 font-semibold text-[11px] tracking-wider text-gray-700 dark:text-slate-400 text-center whitespace-nowrap uppercase">{toTitleCase("Status")}</div>
              <div className="flex-1 min-w-0 px-2 font-semibold text-[11px] tracking-wider text-gray-700 dark:text-slate-400 text-center whitespace-nowrap uppercase">{toTitleCase("Completion %")}</div>
              <div className="flex-1 min-w-0 px-2 font-semibold text-[11px] tracking-wider text-gray-700 dark:text-slate-400 text-center whitespace-nowrap uppercase">{toTitleCase("PO")}</div>
              <div className="flex-1 min-w-0 px-2 font-semibold text-[11px] tracking-wider text-gray-700 dark:text-slate-400 text-center whitespace-nowrap uppercase">{toTitleCase("Ticket")}</div>
              <div className="flex-1 min-w-0 px-2 font-semibold text-[11px] tracking-wider text-gray-700 dark:text-slate-400 text-center whitespace-nowrap uppercase">{toTitleCase("Actions")}</div>
            </div>

            {/* Body */}
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredRequests.map((req, i) => renderRequestRow(req, i))}
              
              {filteredRequests.length === 0 && !loading && (
                <div className="flex-grow flex flex-col items-center justify-center py-40 opacity-20">
                   <FileText size={120} strokeWidth={1} className="mb-8" />
                   <p className="text-xl font-bold tracking-[0.5em]">{toTitleCase("No Requests Found")}</p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <NewRequestModal 
        isOpen={isModalOpen} 
        onClose={() => { 
          setIsModalOpen(false); 
          setEditingRequest(null); 
          onNavigate('requests', { openNewRequest: false });
        }} 
        onSubmit={() => fetchRequests(false)}
        initialData={editingRequest || undefined}
        isDarkMode={isDarkMode}
        prefillItem={prefillItem}
        prefillCode={prefillCode}
      />

      <RequestPreviewModal 
        isOpen={isPreviewOpen}
        onClose={() => { setIsPreviewOpen(false); setPreviewRequest(null); }}
        request={previewRequest}
      />

      <AnimatePresence>
        {isSidebarOpen && selectedDetailsRequest && (
          <>
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => { setIsSidebarOpen(false); setSelectedDetailsRequest(null); }}
              className="fixed inset-0 bg-black/20 backdrop-blur-sm z-[190] transform-gpu"
            />
            <RequestDetailsSidebar 
              isOpen={isSidebarOpen}
              onClose={() => { setIsSidebarOpen(false); setSelectedDetailsRequest(null); }}
              request={selectedDetailsRequest}
              isDarkMode={isDarkMode}
              onNavigate={onNavigate}
              userRole={userRole}
              onOpenPrint={() => {
                setPreviewRequest(selectedDetailsRequest);
                setIsPreviewOpen(true);
              }}
              onUpdateDelivery={() => {
                setVerificationRequest(selectedDetailsRequest);
                setIsVerificationModalOpen(true);
              }}
            />
          </>
        )}
      </AnimatePresence>

      <ItemVerificationModal
        isOpen={isVerificationModalOpen}
        onClose={() => { setIsVerificationModalOpen(false); setVerificationRequest(null); }}
        request={verificationRequest}
        onConfirm={() => {
          fetchRequests(false);
        }}
        onNavigate={onNavigate}
        isDarkMode={isDarkMode}
      />

      <DeleteConfirmationModal
        isOpen={isDeleteModalOpen}
        onClose={() => { setIsDeleteModalOpen(false); setRequestToDelete(null); setIsBulkDeleting(false); }}
        onConfirm={handleConfirmDelete}
        controlNo={requestToDelete?.id || ''}
        schoolName={requestToDelete?.schoolName || ''}
        isDeleting={!!deletingId || (isBulkDeleting && loading)}
        itemCount={isBulkDeleting ? selectedIds.size : undefined}
        isDarkMode={isDarkMode}
        type="request"
      />

      {selectedIds.size > 0 && (
        <div className="fixed bottom-6 md:bottom-12 left-4 right-4 md:left-1/2 md:-translate-x-1/2 z-[80] bg-[#1a1a1a] px-6 md:px-12 py-4 md:py-6 rounded-[2rem] md:rounded-[3rem] shadow-3xl border border-white/10 flex flex-col md:flex-row items-center justify-center gap-4 md:gap-10 animate-in slide-in-from-bottom-10 duration-500">
           <div className="flex flex-col items-center text-center">
              <span className="text-[9px] md:text-[10px] font-bold text-white/40 tracking-[0.25em]">{toTitleCase('Selection Queue')}</span>
              <span className="text-lg md:text-xl font-bold text-white tracking-tight">{selectedIds.size} {toTitleCase('Requests')}</span>
           </div>
           <div className="hidden md:block w-[1px] h-10 bg-white/10"></div>
           <div className="flex items-center gap-3 md:gap-4 w-full md:w-auto">
              <button 
                onClick={triggerBulkDelete}
                className="flex-grow md:flex-none px-6 md:px-8 py-3 md:py-3.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl md:rounded-2xl flex items-center justify-center gap-3 text-[10px] md:text-[11px] font-bold uppercase tracking-widest shadow-2xl shadow-amber-500/30 transition-all active:scale-95"
              >
                <Archive size={16} md:size={18} />
                {toTitleCase("Archive")}
              </button>
              <button 
                onClick={() => setSelectedIds(new Set())}
                className="flex-grow md:flex-none px-6 md:px-8 py-3 md:py-3.5 bg-white/5 hover:bg-white/10 text-white rounded-xl md:rounded-2xl text-[10px] md:text-[11px] font-bold uppercase tracking-widest transition-all"
              >
                {toTitleCase("Dismiss")}
              </button>
           </div>
        </div>
      )}

      {showScrollTop && (
        <button
          onClick={() => containerRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
          className="fixed bottom-6 right-20 z-[60] w-12 h-12 text-white rounded-full flex items-center justify-center shadow-3xl hover:scale-110 active:scale-90 animate-in fade-in zoom-in duration-300 transition-all font-unbounded font-black"
          style={{ 
            backgroundColor: 'var(--brand-accent)',
            boxShadow: '0 10px 25px -5px color-mix(in srgb, var(--brand-accent), transparent 60%)'
          }}
        >
          <ArrowUp size={20} strokeWidth={3} />
        </button>
      )}

      {/* PO Management Modal */}
      {isPoModalOpen && poModalRequest && (
        <div className="fixed inset-0 z-[300] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-300">
          <div className={`w-full max-w-2xl rounded-[2.5rem] shadow-2xl overflow-hidden border animate-in zoom-in-95 duration-300 flex flex-col max-h-[90vh] ${
            isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-100'
          }`}>
            <div className="p-8 pb-0 shrink-0">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className={`text-2xl font-black tracking-tight ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                    {poModalRequest.poNumber ? 'Edit PO Details' : 'Add PO Details'}
                  </h3>
                  <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-[0.2em] mt-1">
                    Req No: {poModalRequest.id}
                  </p>
                </div>
                <button 
                  onClick={() => { setIsPoModalOpen(false); setPoModalRequest(null); }}
                  className={`p-2 rounded-xl transition-all ${isDarkMode ? 'hover:bg-slate-800 text-slate-400' : 'hover:bg-slate-100 text-slate-500'}`}
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-8 pt-4 space-y-8 custom-scrollbar">
              {poEntries.map((entry, entryIndex) => (
                <div key={entry.id} className={`p-6 rounded-3xl border-2 transition-all ${
                  isDarkMode ? 'bg-slate-800/40 border-slate-700/50' : 'bg-slate-50/50 border-slate-100'
                }`}>
                  <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center gap-3 flex-1 max-w-sm">
                      <div className="w-10 h-10 rounded-xl bg-[#2563EB]/10 flex items-center justify-center text-[#2563EB] shrink-0">
                        <FileText size={20} />
                      </div>
                      <div className="flex-1">
                        <label className="text-[9px] font-black text-slate-400 uppercase tracking-[0.2em] px-1 mb-1 block">PO Number</label>
                        <input
                          type="text"
                          value={entry.poNumber}
                          onChange={(e) => handlePoEntryChange(entry.id, e.target.value)}
                          placeholder="Enter PO Number..."
                          className={`w-full px-4 py-2.5 rounded-xl border-2 transition-all outline-none font-bold text-sm ${
                            isDarkMode 
                              ? 'bg-slate-900 border-slate-700 text-white focus:border-[#2563EB]' 
                              : 'bg-white border-slate-200 text-slate-900 focus:border-[#2563EB]'
                          }`}
                        />
                      </div>
                    </div>
                    {poEntries.length > 1 && (
                      <button 
                        onClick={() => handleRemovePoEntry(entry.id)}
                        className="p-2 text-red-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-xl transition-colors ml-4"
                        title="Remove PO"
                      >
                        <Trash2 size={18} />
                      </button>
                    )}
                  </div>

                  <div className="space-y-4">
                    <h4 className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest flex items-center gap-2 border-b border-slate-200 dark:border-slate-700/50 pb-2">
                      <Box size={12} className="text-[#2563EB]" />
                      Assign Item Quantities
                    </h4>
                    
                    <div className="grid grid-cols-1 gap-3">
                      {(poModalRequest.items || []).map((item: any) => {
                        const totalRequested = parseInt(item.qty) || 0;
                        const currentlyAllocated = poEntries.reduce((sum, e) => sum + (e.itemQuantities[item.item_code] || 0), 0);
                        const otherAllocated = currentlyAllocated - (entry.itemQuantities[item.item_code] || 0);
                        const remaining = totalRequested - otherAllocated;
                        
                        return (
                          <div key={item.item_code} className={`flex items-center justify-between p-3 rounded-2xl ${
                            isDarkMode ? 'bg-slate-900/50' : 'bg-white shadow-sm'
                          }`}>
                            <div className="flex-1 pr-4">
                              <p className="text-xs font-bold text-slate-700 dark:text-slate-200 leading-tight mb-0.5">{item.item}</p>
                              <div className="flex items-center gap-2">
                                <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{item.item_code}</span>
                                <span className="text-[9px] font-bold" style={{ color: 'var(--brand-accent)' }}>Total: {totalRequested}</span>
                              </div>
                            </div>
                            <div className="flex items-center gap-3">
                              <div className="text-right">
                                <div className="text-[9px] font-bold text-slate-400 uppercase tracking-widest leading-none mb-1">
                                  {remaining} Left
                                </div>
                                <div className="relative">
                                  <input 
                                    type="number"
                                    min="0"
                                    max={remaining}
                                    value={entry.itemQuantities[item.item_code] || 0}
                                    onChange={(e) => handleItemQtyChange(entry.id, item.item_code, parseInt(e.target.value) || 0, totalRequested)}
                                    className={`w-20 px-3 py-1.5 rounded-lg border-2 text-center text-xs font-black transition-all outline-none ${
                                      isDarkMode 
                                        ? 'bg-slate-800 border-slate-700 text-[#2563EB]' 
                                        : 'bg-slate-50 border-slate-100 text-[#2563EB]'
                                    } focus:border-[#2563EB]`}
                                  />
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ))}

              <button 
                onClick={handleAddPoEntry}
                className={`w-full py-4 rounded-[1.5rem] border-2 border-dashed flex items-center justify-center gap-2 transition-all group ${
                  isDarkMode 
                    ? 'border-slate-800 text-slate-500 hover:border-[#2563EB] hover:text-[#2563EB]' 
                    : 'border-slate-200 text-slate-400 hover:border-[#2563EB] hover:text-[#2563EB]'
                }`}
              >
                <Plus size={18} className="group-hover:scale-125 transition-transform" />
                <span className="text-xs font-black uppercase tracking-widest">Add Another PO Number</span>
              </button>
            </div>

            <div className="p-8 pt-4 border-t border-slate-100 dark:border-slate-800 shrink-0">
              <div className="flex gap-3">
                <button
                  onClick={() => { setIsPoModalOpen(false); setPoModalRequest(null); }}
                  className={`flex-1 py-4 rounded-2xl text-xs font-black uppercase tracking-widest transition-all ${
                    isDarkMode ? 'bg-slate-800 text-slate-400 hover:bg-slate-700' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                  }`}
                >
                  Cancel
                </button>
                <button
                  onClick={handleSavePoFromModal}
                  disabled={isSavingPo || poEntries.every(e => !e.poNumber.trim())}
                  className="flex-[2] py-4 bg-[#2563EB] hover:bg-[#1d4ed8] text-white rounded-2xl text-xs font-black uppercase tracking-widest shadow-xl shadow-[#2563EB]/20 transition-all flex items-center justify-center gap-2 group active:scale-95 disabled:opacity-50"
                >
                  {isSavingPo ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} className="group-hover:scale-125 transition-transform" />}
                  {poModalRequest.poNumber ? 'Update All POs' : 'Confirm All POs'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ItemsRequest;
