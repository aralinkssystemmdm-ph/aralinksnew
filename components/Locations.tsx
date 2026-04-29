
import React, { useState, useEffect, useCallback } from 'react';
import { MapPin, Loader2, Edit3, Trash2, Plus, X, Check, AlertCircle } from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { useNotification } from './NotificationProvider';

interface Location {
  id: string;
  name: string;
  description?: string;
  is_active?: boolean;
  created_at: string;
}

interface LocationsProps {
  isDarkMode?: boolean;
  userRole?: string | null;
}

const Locations: React.FC<LocationsProps> = ({ isDarkMode = false, userRole = 'Staff' }) => {
  const { showSuccess, showError, showDelete } = useNotification();
  const [locations, setLocations] = useState<Location[]>([]);
  const [loading, setLoading] = useState(true);
  const [newLocationName, setNewLocationName] = useState('');
  const [newLocationDesc, setNewLocationDesc] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [editingLocation, setEditingLocation] = useState<Location | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);

  const fetchLocations = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true);

    if (!isSupabaseConfigured) {
      // Logic for demo/placeholder mode
      setLocations([
        { id: '1', name: 'IT Basement', description: 'Central technology storage', is_active: true, created_at: new Date().toISOString() },
        { id: '2', name: 'Main Depot', description: 'Main distribution hub', is_active: true, created_at: new Date().toISOString() },
        { id: '3', name: 'Regional Center', description: 'Regional storage for South Luzon', is_active: true, created_at: new Date().toISOString() }
      ]);
      setLoading(false);
      return;
    }

    try {
      // Explicitly fetching columns to ensure alignment
      const { data, error } = await supabase
        .from('locations')
        .select('id, name, description, is_active, created_at')
        .order('is_active', { ascending: false })
        .order('name', { ascending: true });

      if (error) {
        console.error('Supabase fetch error:', error);
        showError('Fetch Error', `Status ${error.code}: ${error.message}`);
        throw error;
      }

      if (data) {
        console.log('Successfully fetched locations:', data.length);
        setLocations(data);
      }
    } catch (err: any) {
      console.error('Error in fetchLocations:', err);
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    fetchLocations(true);

    if (isSupabaseConfigured) {
      const channel = supabase
        .channel('locations-master-sync')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'locations' },
          () => fetchLocations(false)
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    }
  }, [fetchLocations]);

  const handleAddLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLocationName.trim() || !isSupabaseConfigured) return;

    const name = newLocationName.trim();
    if (locations.some(loc => loc.name.toLowerCase() === name.toLowerCase())) {
      showError('Duplicate Location', 'A location with this name already exists.');
      return;
    }

    setIsAdding(true);
    try {
      const { error } = await supabase
        .from('locations')
        .insert([{ 
          name, 
          description: newLocationDesc.trim() || null,
          is_active: true
        }]);

      if (error) throw error;
      
      showSuccess('Location Added', `"${name}" has been added to the master list.`);
      setNewLocationName('');
      setNewLocationDesc('');
    } catch (err: any) {
      showError('Error', err.message || 'Failed to add location.');
    } finally {
      setIsAdding(true); // Keep it true for a moment to show state if needed, but actually we reset it
      setIsAdding(false);
    }
  };

  const handleUpdateLocation = async () => {
    if (!editingLocation || !editName.trim() || !isSupabaseConfigured) return;

    const name = editName.trim();
    if (locations.some(loc => loc.id !== editingLocation.id && loc.name.toLowerCase() === name.toLowerCase())) {
      showError('Duplicate Location', 'Another location with this name already exists.');
      return;
    }

    setIsUpdating(true);
    try {
      const { error } = await supabase
        .from('locations')
        .update({ 
          name, 
          description: editDesc.trim() || null 
        })
        .eq('id', editingLocation.id);

      if (error) throw error;

      showSuccess('Location Updated', 'The location details have been updated.');
      setEditingLocation(null);
    } catch (err: any) {
      showError('Error', err.message || 'Failed to update location.');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDeleteLocation = async (id: string, name: string) => {
    if (!isSupabaseConfigured) return;
    
    // Check if location is in use in item_requests
    try {
      const { data: inUse } = await supabase
        .from('item_requests')
        .select('control_no')
        .eq('location', name)
        .limit(1);

      if (inUse && inUse.length > 0) {
        showError('Cannot Delete', 'This location is currently linked to active requests.');
        return;
      }

      const { error } = await supabase
        .from('locations')
        .delete()
        .eq('id', id);

      if (error) throw error;
      showDelete('Deleted', `"${name}" has been removed.`);
    } catch (err: any) {
      showError('Error', err.message || 'Failed to delete location.');
    }
  };

  return (
    <div className={`w-full h-full overflow-y-auto pr-2 animate-in fade-in duration-500 pb-8 ${isDarkMode ? 'bg-slate-950 text-white' : 'bg-[#F5F6F8]'}`}>
      {(userRole === 'Admin' || userRole === 'SUPERADMIN' || !userRole) && (
        <div className="mb-8">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400 mb-4 ml-1">Register New Site</p>
          <div className={`p-6 md:p-8 rounded-[2rem] border-2 shadow-xl ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-100'}`}>
            <form onSubmit={handleAddLocation} className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Location Name</label>
                  <div className="relative group">
                    <div className={`absolute inset-y-0 left-4 flex items-center pointer-events-none transition-colors ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`} style={{ color: 'color-mix(in srgb, var(--brand-accent), transparent 40%)' }}>
                      <MapPin size={18} />
                    </div>
                    <input 
                      type="text" 
                      placeholder="e.g. Main Depot"
                      value={newLocationName}
                      onChange={(e) => setNewLocationName(e.target.value)}
                      className={`w-full h-14 pl-12 pr-4 rounded-2xl border-2 focus:outline-none focus:ring-4 transition-all font-bold ${
                        isDarkMode ? 'bg-slate-800 border-slate-700 text-white placeholder:text-slate-600' : 'bg-slate-50 border-slate-100 text-slate-700 placeholder:text-slate-400'
                      }`}
                      style={{ '--tw-ring-color': 'color-mix(in srgb, var(--brand-accent), transparent 80%)', borderColor: 'color-mix(in srgb, var(--brand-accent), transparent 80%)' } as any}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Description / Purpose</label>
                  <input 
                    type="text" 
                    placeholder="e.g. Regional storage for South Luzon..."
                    value={newLocationDesc}
                    onChange={(e) => setNewLocationDesc(e.target.value)}
                    className={`w-full h-14 px-6 rounded-2xl border-2 focus:outline-none focus:ring-4 transition-all font-bold ${
                      isDarkMode ? 'bg-slate-800 border-slate-700 text-white placeholder:text-slate-600' : 'bg-slate-50 border-slate-100 text-slate-700 placeholder:text-slate-400'
                    }`}
                    style={{ '--tw-ring-color': 'color-mix(in srgb, var(--brand-accent), transparent 80%)', borderColor: 'color-mix(in srgb, var(--brand-accent), transparent 80%)' } as any}
                  />
                </div>
              </div>
              
              <div className="flex justify-end">
                <button 
                  type="submit"
                  disabled={isAdding || !newLocationName.trim()}
                  className="h-14 px-10 text-white rounded-2xl font-black uppercase tracking-widest text-xs shadow-lg transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center gap-3"
                  style={{ 
                    backgroundColor: 'var(--brand-accent)',
                    boxShadow: '0 10px 15px -3px color-mix(in srgb, var(--brand-accent), transparent 70%)'
                  }}
                >
                  {isAdding ? <Loader2 className="animate-spin" size={20} /> : <Plus size={20} />}
                  <span>Add Storage Location</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <div className="space-y-4 mb-10">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400 mb-4 ml-1">Existing Storage Infrastructure</p>
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-4">
            <Loader2 className="animate-spin" size={40} style={{ color: 'var(--brand-accent)' }} />
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400 animate-pulse">Syncing with Central Database...</p>
          </div>
        ) : locations.length > 0 ? (
          locations.map((loc) => (
            <div 
              key={loc.id}
              className={`group relative overflow-hidden rounded-[1.5rem] border-2 transition-all hover:shadow-xl ${
                isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-100'
              } ${!loc.is_active ? 'opacity-60 grayscale' : ''}`}
              style={{ 
                borderColor: loc.is_active ? 'transparent' : undefined,
                borderBottomColor: loc.is_active ? 'var(--brand-accent)' : undefined
              } as any}
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between p-6 gap-6">
                <div className="flex items-start md:items-center gap-5 flex-1">
                  <div className={`w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 transition-transform group-hover:scale-110 border ${
                    isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-100'
                  }`} style={{ color: 'var(--brand-accent)' }}>
                    <MapPin size={24} strokeWidth={2.5} />
                  </div>
                  
                  {editingLocation?.id === loc.id ? (
                    <div className="flex-1 space-y-4 max-w-2xl">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <input 
                          type="text" 
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          autoFocus
                          placeholder="Location Name"
                          className={`w-full h-10 px-4 rounded-xl border-2 focus:outline-none focus:ring-2 transition-all font-bold text-sm ${
                            isDarkMode ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-gray-100 text-slate-800'
                          }`}
                          style={{ '--tw-ring-color': 'color-mix(in srgb, var(--brand-accent), transparent 80%)', borderColor: 'var(--brand-accent)' } as any}
                        />
                        <input 
                          type="text" 
                          value={editDesc}
                          onChange={(e) => setEditDesc(e.target.value)}
                          placeholder="Description"
                          className={`w-full h-10 px-4 rounded-xl border-2 focus:outline-none focus:ring-2 transition-all font-bold text-sm ${
                            isDarkMode ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-gray-100 text-slate-800'
                          }`}
                          style={{ '--tw-ring-color': 'color-mix(in srgb, var(--brand-accent), transparent 80%)', borderColor: 'var(--brand-accent)' } as any}
                        />
                      </div>
                      <div className="flex items-center gap-3">
                        <button 
                          onClick={handleUpdateLocation}
                          disabled={isUpdating || !editName.trim()}
                          className="px-4 py-1.5 bg-emerald-500 text-white rounded-lg font-bold text-xs flex items-center gap-2 hover:bg-emerald-600 transition-colors shadow-lg shadow-emerald-500/20"
                        >
                          {isUpdating ? <Loader2 className="animate-spin" size={14} /> : <Check size={14} />}
                          Save Changes
                        </button>
                        <button 
                          onClick={() => setEditingLocation(null)}
                          className="px-4 py-1.5 bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 rounded-lg font-bold text-xs hover:bg-slate-300 dark:hover:bg-slate-700 transition-colors"
                        >
                          Discard
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col min-w-0">
                      <div className="flex items-center gap-3 mb-1">
                        <h4 className={`text-lg font-black tracking-tight leading-none ${isDarkMode ? 'text-white' : 'text-slate-800'}`}>
                          {loc.name}
                        </h4>
                        {!loc.is_active && (
                          <span className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-400 rounded text-[9px] font-black uppercase tracking-widest">
                            Inactive
                          </span>
                        )}
                      </div>
                      <p className={`text-sm font-bold truncate max-w-md ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                        {loc.description || 'No description provided.'}
                      </p>
                      <div className="flex items-center gap-2 mt-2">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Site ID:</span>
                        <span className="text-[10px] font-mono text-slate-400 opacity-60 uppercase">{loc.id.substring(0, 8)}...</span>
                      </div>
                    </div>
                  )}
                </div>

                {!editingLocation && (userRole === 'Admin' || userRole === 'SUPERADMIN' || !userRole) ? (
                  <div className="flex items-center gap-3 md:opacity-0 group-hover:opacity-100 transition-all duration-300">
                    <button 
                      onClick={(e) => { 
                        e.stopPropagation(); 
                        setEditingLocation(loc); 
                        setEditName(loc.name);
                        setEditDesc(loc.description || '');
                      }}
                      className={`h-11 w-11 flex items-center justify-center rounded-xl transition-all ${
                        isDarkMode ? 'bg-slate-800 text-blue-400 hover:bg-blue-400 hover:text-white' : 'bg-slate-100 text-blue-600 hover:bg-blue-600 hover:text-white'
                      }`}
                      title="Edit Site"
                    >
                      <Edit3 size={18} strokeWidth={2.5} />
                    </button>
                    <button 
                      onClick={(e) => { e.stopPropagation(); handleDeleteLocation(loc.id, loc.name); }}
                      className={`h-11 w-11 flex items-center justify-center rounded-xl transition-all ${
                        isDarkMode ? 'bg-slate-800 text-red-400 hover:bg-red-400 hover:text-white' : 'bg-slate-100 text-red-600 hover:bg-red-600 hover:text-white'
                      }`}
                      title="Remove Site"
                    >
                      <Trash2 size={18} strokeWidth={2.5} />
                    </button>
                  </div>
                ) : !editingLocation ? (
                  <div className="flex items-center gap-2 text-slate-400 md:opacity-0 group-hover:opacity-100 transition-all">
                     <span className="text-[9px] font-black uppercase tracking-widest">Active Node</span>
                  </div>
                ) : null}
              </div>
              
              {/* Status Indicator Bar */}
               <div 
                style={{ backgroundColor: loc.is_active ? 'var(--brand-accent)' : undefined }}
                className={`h-1.5 w-full mt-auto ${!loc.is_active ? 'bg-slate-300 dark:bg-slate-700' : ''}`} 
              />
            </div>
          ))
        ) : (
          <div className="py-24 flex flex-col items-center justify-center text-center">
            <div className="w-24 h-24 bg-slate-100 dark:bg-slate-900 rounded-[2rem] flex items-center justify-center mb-6 border-4 border-white dark:border-slate-800 shadow-inner">
              <MapPin size={40} strokeWidth={1} className="text-slate-300 dark:text-slate-700" />
            </div>
            <h3 className="text-xl font-black text-slate-800 dark:text-white uppercase tracking-tighter">Network Node Empty</h3>
            <p className="text-slate-400 font-bold text-sm max-w-[280px] mt-2 mb-4">
              The locations table in your database connected successfully but returned 0 records.
            </p>
            <div className={`p-4 rounded-xl text-[10px] font-mono mb-8 border ${isDarkMode ? 'bg-slate-800/50 border-slate-700 text-blue-400' : 'bg-slate-50 border-slate-200 text-blue-600'}`}>
              Tip: Ensure RLS policies are configured on 'locations' table to allow SELECT.
            </div>
            <button 
              onClick={() => fetchLocations(true)}
              className="px-6 py-3 rounded-xl font-black text-xs uppercase tracking-widest text-white transition-all shadow-lg mb-2 active:scale-95"
              style={{ 
                backgroundColor: 'var(--brand-accent)', 
                boxShadow: '0 10px 15px -3px color-mix(in srgb, var(--brand-accent), transparent 70%)'
              }}
            >
              Retry Sync
            </button>
            <button 
              onClick={() => document.querySelector('input')?.focus()}
              className="text-slate-400 font-bold text-[10px] uppercase tracking-widest transition-colors hover:opacity-70"
              style={{ '--hover-color': 'var(--brand-accent)' } as any}
              onMouseEnter={(e) => e.currentTarget.style.color = 'var(--brand-accent)'}
              onMouseLeave={(e) => e.currentTarget.style.color = ''}
            >
              Initialize Node Manually
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default Locations;

