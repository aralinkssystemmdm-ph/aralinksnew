
import React, { useState, useEffect, useRef } from 'react';
import { LayoutGrid, ClipboardList, PackageCheck, Truck, Box, Building2, MapPin, History, LogOut, Settings, Bell, Palette, Sun, Moon, FileText, ChevronDown, Check, Users as UsersIcon, Boxes } from 'lucide-react';
import { toTitleCase } from './lib/utils';
import { Routes, Route, useNavigate, useLocation } from 'react-router-dom';
import SerialNumberEntryPage from './components/SerialNumberEntryPage';
import Features from './components/Features';
import ItemsRequest from './components/ItemsRequest';
import Catalog from './components/Catalog';
import Tracking from './components/Tracking';
import Inventory from './components/Inventory';
import VerifiedTransferPage from './components/VerifiedTransferPage';
import LoginPage from './components/LoginPage';
import SignUpPage from './components/SignUpPage';
import Archived from './components/Archived';
import Users from './components/Users';

type AuthState = 'login' | 'signup' | 'authenticated';
type ViewType = 'dashboard' | 'requests' | 'inventory' | 'catalog' | 'school' | 'location' | 'tracking' | 'archived' | 'reports' | 'setup' | 'verified-transfer' | 'users';

interface NavItemConfig {
  id: ViewType;
  label: string;
  icon: React.ReactNode;
  children?: { id: ViewType; label: string; icon: React.ReactNode }[];
}

interface NavItemProps {
  icon: React.ReactNode;
  label: string;
  isActive: boolean;
  isExpanded: boolean;
  onClick: () => void;
  isBottom?: boolean;
}

const NavItem: React.FC<NavItemProps> = ({ icon, label, isActive, isExpanded, onClick, isBottom }) => {
  const iconWithStyle = React.isValidElement(icon) 
    ? React.cloneElement(icon as React.ReactElement<any>, { 
        strokeWidth: isActive ? 2.5 : 1.8,
        size: 18 
      }) 
    : icon;

  return (
    <div className={`relative w-full ${isExpanded ? 'px-3' : 'px-2'} transition-all duration-300`}>
      <button 
        onClick={onClick}
        title={!isExpanded ? label : undefined}
        className={`
          relative flex items-center w-full transition-all duration-300 group/item overflow-hidden rounded-xl
          ${isActive 
            ? 'font-semibold' 
            : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
          }
          ${isExpanded 
            ? 'h-11 px-3.5 flex-row gap-3.5' 
            : 'h-11 px-0 flex-row justify-center'
          }
        `}
        style={isActive ? { 
          background: `linear-gradient(90deg, color-mix(in srgb, var(--brand-accent), transparent 85%) 0%, transparent 100%)`, 
          boxShadow: `inset 0 0 20px -10px color-mix(in srgb, var(--brand-accent), transparent 50%)`,
        } : {}}
      >
        {/* Active Indicator Left Bar */}
        {isActive && (
          <div 
            className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full z-20" 
            style={{ 
              backgroundColor: 'var(--brand-accent)',
              boxShadow: '0 0 12px var(--brand-accent)'
            }}
          />
        )}

        {/* Hover subtle background pulse effect (optional but nice) */}
        {!isActive && (
          <div className="absolute inset-0 bg-white/[0.02] opacity-0 group-hover/item:opacity-100 transition-opacity duration-300" />
        )}

        <div 
          className={`shrink-0 flex items-center justify-center transition-all duration-300 ${isActive ? '' : 'text-slate-500 group-hover/item:text-slate-200'}`}
          style={isActive ? { color: 'var(--brand-accent)' } : {}}
        >
          {iconWithStyle}
        </div>

        {isExpanded && (
          <span 
            className={`text-[13px] tracking-wide whitespace-nowrap transition-all duration-300 ${isActive ? '' : 'text-slate-400 group-hover/item:text-white'}`}
            style={isActive ? { color: 'var(--brand-accent)' } : {}}
          >
            {label}
          </span>
        )}
      </button>
    </div>
  );
};

const NavCategory: React.FC<{ label: string; isExpanded: boolean }> = ({ label, isExpanded }) => (
  <div className={`
    px-6 mb-2 mt-4 transition-all duration-500 overflow-hidden first:mt-2
    ${isExpanded ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-2 pointer-events-none'}
  `}>
    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em] whitespace-nowrap opacity-40">
      {label}
    </span>
  </div>
);

const App: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [authState, setAuthState] = useState<AuthState>('login');
  const [activeView, setActiveView] = useState<ViewType>('dashboard');
  const [activeEquipmentTab, setActiveEquipmentTab] = useState<'equipment' | 'bundle'>('equipment');
  const [activeRequestStatus, setActiveRequestStatus] = useState<'All' | 'Pending' | 'Partially' | 'Completed'>('All');
  const [shouldOpenNewRequest, setShouldOpenNewRequest] = useState(false);
  const [activeInventoryTab, setActiveInventoryTab] = useState<'list' | 'transfer'>('list');
  const [shouldOpenTransferModal, setShouldOpenTransferModal] = useState(false);
  const [prefillFromLocation, setPrefillFromLocation] = useState<string | null>(null);
  const [prefillToLocation, setPrefillToLocation] = useState<string | null>(null);
  const [highlightedRequestId, setHighlightedRequestId] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<string | null>(null);
  const [fullUserName, setFullUserName] = useState<string | null>(null);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [isSidebarHovered, setIsSidebarHovered] = useState(false);
  const [userInfo, setUserInfo] = useState<any>(null);
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [isColorMenuOpen, setIsColorMenuOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [accentColor, setAccentColor] = useState('#FF6A00');
  const [prefillData, setPrefillData] = useState<{ item?: string; code?: string }>({});

  const DEFAULT_LIGHT_BG = '#FAF8F8';
  const DEFAULT_DARK_BG = '#0F172A';
  const DEFAULT_ACCENT = '#FF6A00';

  const rainbowColors = [
    { name: 'Red', hex: '#EF4444' },
    { name: 'Orange', hex: '#FF6A00' },
    { name: 'Yellow', hex: '#FACC15' },
    { name: 'Green', hex: '#22C55E' },
    { name: 'Blue', hex: '#3B82F6' },
    { name: 'Indigo', hex: '#6366F1' },
    { name: 'Violet', hex: '#A855F7' }
  ];

  useEffect(() => {
    // 1. Load Accent Color
    const savedAccent = localStorage.getItem('aralinks_accent_color') || '#FF6A00';
    setAccentColor(savedAccent);

    // 2. Load Theme (Dark/Light)
    const savedTheme = localStorage.getItem('aralinks_theme');
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const initialDarkMode = savedTheme ? savedTheme === 'dark' : prefersDark;
    
    setIsDarkMode(initialDarkMode);
    if (initialDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }

    // 3. Update CSS Variables
    updateAccentCSS(savedAccent, initialDarkMode);

    const savedUser = localStorage.getItem('aralinks_user');
    const savedFullName = localStorage.getItem('aralinks_fullname');
    const savedRole = localStorage.getItem('aralinks_role');
    if (savedUser) {
      setCurrentUser(savedUser);
      if (savedFullName) setFullUserName(savedFullName);
      if (savedRole) setUserRole(savedRole);
      setAuthState('authenticated');
    }
  }, []);

  const toggleDarkMode = () => {
    const nextMode = !isDarkMode;
    setIsDarkMode(nextMode);
    localStorage.setItem('aralinks_theme', nextMode ? 'dark' : 'light');
    
    if (nextMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    
    updateAccentCSS(accentColor, nextMode);
  };

  const handleAccentColorChange = (color: string) => {
    setAccentColor(color);
    localStorage.setItem('aralinks_accent_color', color);
    updateAccentCSS(color, isDarkMode);
    setIsColorMenuOpen(false);
  };

  const updateAccentCSS = (color: string, dark: boolean) => {
    const isWhite = color.toLowerCase() === '#ffffff';
    
    document.documentElement.style.setProperty('--brand-accent', color);
    document.documentElement.style.setProperty('--brand-accent-hover', color + 'CC');
    document.documentElement.style.setProperty('--brand-accent-subtle', color + '15');
    
    if (!dark) {
      // Light Mode
      document.documentElement.style.setProperty('--brand-header', isWhite ? '#1e293b' : color);
      // Stable background without tint
      document.documentElement.style.setProperty('--brand-offwhite', DEFAULT_LIGHT_BG);
    } else {
      // Dark Mode
      document.documentElement.style.setProperty('--brand-header', isWhite ? '#f8fafc' : `color-mix(in srgb, ${color}, white 85%)`);
      // Stable dark background without tint
      document.documentElement.style.setProperty('--brand-offwhite', DEFAULT_DARK_BG);
    }
    
    document.documentElement.style.setProperty('--selection-bg', color + '33');
  };


  const handleLogin = (username: string, fullName: string, role: string) => {
    setCurrentUser(username);
    setFullUserName(fullName);
    setUserRole(role);
    localStorage.setItem('aralinks_user', username);
    localStorage.setItem('aralinks_fullname', fullName);
    localStorage.setItem('aralinks_role', role);
    setAuthState('authenticated');
  };

  const handleNavigate = (viewId: string, params?: { 
    requestId?: string; 
    tab?: 'equipment' | 'bundle'; 
    status?: 'All' | 'Pending' | 'Partially' | 'Completed'; 
    openNewRequest?: boolean;
    inventoryTab?: 'list' | 'transfer';
    openTransfer?: boolean;
    openVerifiedTransfer?: boolean;
    prefillFromLocation?: string;
    prefillToLocation?: string;
    prefillItem?: string; 
    prefillCode?: string 
  }) => {
    const v = viewId as ViewType;
    setActiveView(v);
    
    // Reset modal states when navigating away or normally
    if (v !== 'inventory') {
      setShouldOpenTransferModal(false);
    }
    if (v !== 'requests') {
      setShouldOpenNewRequest(false);
    }
    
    // Sync with react-router if needed, but for now we'll just use state
    // To support the new page, we might need to navigate
    if (v === 'requests') {
      navigate('/requests');
    } else if (v === 'dashboard') {
      navigate('/');
    } else {
      navigate(`/${v}`);
    }

    if (params?.requestId) {
      setHighlightedRequestId(params.requestId);
    } else {
      setHighlightedRequestId(null);
    }
    if (params?.tab) {
      setActiveEquipmentTab(params.tab);
    }
    if (params?.status) {
      setActiveRequestStatus(params.status);
    } else if (viewId === 'requests') {
      // Default to All if navigating to requests without a specific status
      setActiveRequestStatus('All');
    }

    if (params?.openNewRequest !== undefined) {
      setShouldOpenNewRequest(params.openNewRequest);
    } else if (viewId === 'requests') {
      setShouldOpenNewRequest(false);
    }

    if (params?.inventoryTab) {
      setActiveInventoryTab(params.inventoryTab);
    } else if (viewId === 'inventory') {
      setActiveInventoryTab('list');
    }

    if (params?.openTransfer !== undefined) {
      setShouldOpenTransferModal(params.openTransfer);
    } else if (viewId === 'inventory') {
      setShouldOpenTransferModal(false);
    }

    if (viewId === 'verified-transfer') {
      if (params?.prefillToLocation) setPrefillToLocation(params.prefillToLocation);
      if (params?.prefillFromLocation) setPrefillFromLocation(params.prefillFromLocation);
    } else if (v !== 'inventory') {
      if (viewId !== 'inventory') {
        setPrefillToLocation(null);
        setPrefillFromLocation(null);
      }
    }

    if (params?.prefillItem || params?.prefillCode) {
      setPrefillData({ item: params.prefillItem, code: params.prefillCode });
    } else {
      setPrefillData({});
    }
  };

  const handleLogout = () => {
    setCurrentUser(null);
    setFullUserName(null);
    setUserRole(null);
    localStorage.removeItem('aralinks_user');
    localStorage.removeItem('aralinks_fullname');
    localStorage.removeItem('aralinks_role');
    setAuthState('login');
    setIsUserMenuOpen(false);
    setIsMobileMenuOpen(false);
  };

  const navItems: NavItemConfig[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutGrid size={18} /> },
    { id: 'inventory', label: 'Inventory', icon: <Box size={18} /> },
    { id: 'requests', label: 'Requests', icon: <ClipboardList size={18} /> },
    { id: 'catalog', label: 'Management', icon: <PackageCheck size={18} /> },
    { id: 'users', label: 'Users', icon: <UsersIcon size={18} /> },
    { id: 'archived', label: 'Archived', icon: <History size={18} /> },
  ];

  if (authState === 'login') {
    return (
      <LoginPage 
        onLogin={handleLogin} 
        onGoToSignUp={() => setAuthState('signup')}
      />
    );
  }

  if (authState === 'signup') {
    return (
      <SignUpPage 
        onSignUpSuccess={() => setAuthState('login')} 
        onGoToLogin={() => setAuthState('login')}
      />
    );
  }

  const userInitials = (() => {
    if (!fullUserName) return '??';
    const parts = fullUserName.trim().split(' ');
    if (parts.length >= 2) {
      const firstInitial = parts[0].charAt(0);
      const lastInitial = parts[parts.length - 1].charAt(0);
      return (firstInitial + lastInitial).toUpperCase();
    }
    return fullUserName.substring(0, 2).toUpperCase();
  })();

  return (
    <div 
      className={`h-screen w-screen flex selection:bg-brand-orange/10 overflow-hidden transition-colors duration-500`}
      style={{ 
        backgroundColor: 'var(--brand-offwhite)',
        /* @ts-ignore -- setting custom properties for CSS */
        '--content-bg': 'var(--brand-offwhite)',
        '--selection-bg': 'var(--brand-accent)'
      } as React.CSSProperties}
    >
      {/* 
        DESKTOP SIDEBAR
      */}
      <aside 
        className={`hidden lg:flex flex-col h-full sidebar-gradient border-r border-white/5 shadow-2xl transition-all duration-300 z-[100] relative group/sidebar shrink-0 ${isSidebarHovered ? 'w-[280px]' : 'w-[88px]'}`}
        onMouseEnter={() => setIsSidebarHovered(true)}
        onMouseLeave={() => setIsSidebarHovered(false)}
      >
        {/* Logo Section */}
        <div className={`h-[88px] flex items-center shrink-0 overflow-hidden transition-all duration-300 ${isSidebarHovered ? 'px-7 gap-4' : 'px-0 justify-center'}`}>
          <div 
            className="w-10 h-10 rounded-xl flex items-center justify-center overflow-hidden border border-white/10 shrink-0 group/logo relative"
            style={{ 
              backgroundColor: 'var(--brand-accent)',
              boxShadow: `0 8px 16px -4px ${accentColor}40`
            }}
          >
            <div className="absolute inset-0 bg-gradient-to-br from-white/20 to-transparent pointer-events-none" />
            <img 
              src="https://dev-true-lovers-of-god.pantheonsite.io/wp-content/uploads/2026/01/aralinksfront.png" 
              alt="Logo" 
              className="w-6 h-6 object-contain relative z-10 group-hover/logo:scale-110 transition-transform duration-300"
            />
          </div>
          <h2 className={`text-white font-bold text-lg tracking-tight leading-none font-poppins transition-all duration-300 whitespace-nowrap ${isSidebarHovered ? 'opacity-100 translate-x-0' : 'opacity-0 w-0 -translate-x-4 pointer-events-none'}`}>
            Aralinks
          </h2>
        </div>

        {/* Navigation Section */}
        <div className="flex-grow flex flex-col pt-2 no-scrollbar overflow-x-hidden overflow-y-auto">
          <div className="flex flex-col gap-1">
            {/* MAIN SECTION */}
            <NavCategory label="Main" isExpanded={isSidebarHovered} />
            <NavItem 
              icon={<LayoutGrid />} 
              label="Dashboard" 
              isActive={activeView === 'dashboard'} 
              isExpanded={isSidebarHovered} 
              onClick={() => handleNavigate('dashboard')} 
            />
            <NavItem 
              icon={<Box />} 
              label="Inventory" 
              isActive={activeView === 'inventory'} 
              isExpanded={isSidebarHovered} 
              onClick={() => handleNavigate('inventory')} 
            />
            <NavItem 
              icon={<ClipboardList />} 
              label="Requests" 
              isActive={activeView === 'requests'} 
              isExpanded={isSidebarHovered} 
              onClick={() => handleNavigate('requests')} 
            />

            {/* MANAGEMENT SECTION */}
            <NavCategory label="Management" isExpanded={isSidebarHovered} />
            <NavItem 
              icon={<PackageCheck />} 
              label="Equipment" 
              isActive={activeView === 'catalog' && activeEquipmentTab === 'equipment'} 
              isExpanded={isSidebarHovered} 
              onClick={() => handleNavigate('catalog', { tab: 'equipment' })} 
            />
            <NavItem 
              icon={<Boxes />} 
              label="Bundles" 
              isActive={activeView === 'catalog' && activeEquipmentTab === 'bundle'} 
              isExpanded={isSidebarHovered} 
              onClick={() => handleNavigate('catalog', { tab: 'bundle' })} 
            />
            <NavItem 
              icon={<Building2 />} 
              label="Schools" 
              isActive={activeView === 'school'} 
              isExpanded={isSidebarHovered} 
              onClick={() => handleNavigate('school')} 
            />
            <NavItem 
              icon={<MapPin />} 
              label="Locations" 
              isActive={activeView === 'location'} 
              isExpanded={isSidebarHovered} 
              onClick={() => handleNavigate('location')} 
            />
            {(userRole === 'Admin' || userRole === 'SUPERADMIN' || !userRole) && (
              <NavItem 
                icon={<UsersIcon />} 
                label="Users" 
                isActive={activeView === 'users'} 
                isExpanded={isSidebarHovered} 
                onClick={() => handleNavigate('users')} 
              />
            )}

            {/* SYSTEM SECTION */}
            <NavCategory label="System" isExpanded={isSidebarHovered} />
            <NavItem 
              icon={<History />} 
              label="Archived" 
              isActive={activeView === 'archived'} 
              isExpanded={isSidebarHovered} 
              onClick={() => handleNavigate('archived')} 
            />
          </div>
        </div>

        {/* User Info / Logout Section */}
        <div className={`px-4 py-6 border-t border-white/5 shrink-0 bg-black/20`}>
          <div className={`flex items-center gap-3 w-full p-2 rounded-xl transition-all duration-300 ${isSidebarHovered ? 'hover:bg-white/[0.04] cursor-pointer' : 'justify-center'} group/profile relative`}>
            <div 
              className="w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm shadow-lg border border-white/5 shrink-0 group-hover/profile:scale-105 transition-transform relative overflow-hidden"
              style={{ 
                backgroundColor: 'color-mix(in srgb, var(--brand-accent), transparent 90%)',
                color: 'var(--brand-accent)'
              }}
            >
              <div className="absolute inset-0 bg-gradient-to-tr from-white/10 to-transparent pointer-events-none" />
              <span className="relative z-10">{userInitials}</span>
            </div>
            <div className={`flex flex-col min-w-0 flex-1 transition-all duration-300 ${isSidebarHovered ? 'opacity-100' : 'opacity-0 w-0 pointer-events-none'}`}>
              <p className="text-[13px] font-semibold text-white truncate leading-tight">
                {fullUserName}
              </p>
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mt-1 opacity-60">{userRole || 'ADMIN'}</p>
            </div>
            {isSidebarHovered && (
              <button 
                onClick={handleLogout}
                className="ml-auto p-2 text-slate-500 hover:text-red-400 transition-all opacity-0 group-hover/profile:opacity-100 hover:bg-red-500/10 rounded-lg"
                title="Logout"
              >
                <LogOut size={14} />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* 
        MAIN CONTENT AREA
      */}
      <div className="flex-grow flex flex-col min-w-0 h-full overflow-hidden relative">
        {/* MOBILE TOP BAR */}
        <nav className="w-full h-[64px] px-4 flex lg:hidden items-center justify-between bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shrink-0 z-[50]">
          <div className="flex items-center gap-3">
            <button 
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="p-2 text-slate-600 dark:text-slate-400 transition-colors"
              style={{ '--hover-color': 'var(--brand-accent)' } as any}
            >
              <LayoutGrid size={22} />
            </button>
            <h2 className="font-bold text-lg lg:text-xl tracking-tight font-poppins" style={{ color: '#FFFFFF' }}>Aralinks</h2>
          </div>
          <div className="flex items-center gap-3">
             <button title="Notifications" className="w-9 h-9 text-slate-400 transition-colors" style={{ '--hover-color': 'var(--brand-accent)' } as any}>
              <Bell size={20} />
            </button>
            <div 
              className="w-8 h-8 text-white rounded-lg flex items-center justify-center font-bold text-[10px]"
              style={{ backgroundColor: 'var(--brand-accent)' }}
            >
              {userInitials}
            </div>
          </div>
        </nav>

      {/* Mobile Menu Overlay */}
      {isMobileMenuOpen && (
        <>
          <div 
            className="fixed inset-0 bg-black/20 backdrop-blur-sm z-[150] lg:hidden"
            onClick={() => setIsMobileMenuOpen(false)}
          />
          <div className="fixed top-0 left-0 bottom-0 w-[280px] bg-white dark:bg-slate-900 shadow-2xl z-[160] lg:hidden animate-in slide-in-from-left duration-300 flex flex-col">
            <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div 
                  className="w-8 h-8 rounded-lg flex items-center justify-center shadow-lg overflow-hidden border-2 border-white"
                  style={{ backgroundColor: 'var(--brand-accent)' }}
                >
                  <img 
                    src="https://dev-true-lovers-of-god.pantheonsite.io/wp-content/uploads/2026/01/aralinksfront.png" 
                    alt="Logo" 
                    className="w-full h-full object-cover"
                  />
                </div>
                <h2 className="text-slate-800 dark:text-white font-black text-lg tracking-tighter leading-none font-poppins">{toTitleCase('Aralinks')}</h2>
              </div>
              <button 
                onClick={() => setIsMobileMenuOpen(false)} 
                className="text-slate-400"
                style={{ '--hover-color': 'var(--brand-accent)' } as any}
              >
                <LogOut size={20} className="rotate-180" />
              </button>
            </div>
            <div className="flex-grow p-4 flex flex-col gap-1 overflow-y-auto">
              {navItems.filter(item => item.id !== 'users' || (userRole === 'Admin' || userRole === 'SUPERADMIN' || !userRole)).map((item) => (
                <div key={item.label}>
                  {item.children ? (
                    <div className="flex flex-col gap-1">
                      <div className="px-6 py-3 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mt-2">
                        {toTitleCase(item.label)}
                      </div>
                      {item.children.map((child) => (
                        <button
                          key={child.id + child.label}
                          onClick={() => {
                            handleNavigate(child.id, child.label === 'Catalog' ? { tab: 'equipment' } : undefined);
                            setIsMobileMenuOpen(false);
                          }}
                          className={`flex items-center gap-4 px-6 py-3.5 rounded-2xl text-sm font-bold transition-all duration-300 ${
                            activeView === child.id && (child.id !== 'catalog' || activeEquipmentTab === 'equipment')
                               ? '' 
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                          style={activeView === child.id && (child.id !== 'catalog' || activeEquipmentTab === 'equipment') 
                            ? { backgroundColor: 'color-mix(in srgb, var(--brand-accent), transparent 90%)', color: 'var(--brand-accent)' } 
                            : {}
                          }
                        >
                          {child.icon}
                          {toTitleCase(child.label)}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <button
                      onClick={() => {
                        handleNavigate(item.id);
                        setIsMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-4 px-6 py-4 rounded-2xl text-sm font-bold transition-all duration-300 ${
                        activeView === item.id
                          ? 'text-white' 
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                      style={activeView === item.id ? { backgroundColor: 'var(--brand-accent)', boxShadow: '0 10px 15px -3px color-mix(in srgb, var(--brand-accent), transparent 70%)' } : {}}
                    >
                      {item.icon}
                      {toTitleCase(item.label)}
                    </button>
                  )}
                </div>
              ))}
            </div>
            <div className="p-6 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-4 mb-6">
                <div 
                  className="w-10 h-10 text-white rounded-full flex items-center justify-center font-black text-xs shadow-md border-2 border-white"
                  style={{ backgroundColor: 'var(--brand-accent)' }}
                >
                  {userInitials}
                </div>
                <div>
                  <p className="text-sm font-black text-slate-800 dark:text-white leading-none">{fullUserName}</p>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">{toTitleCase(userRole || '')}</p>
                </div>
              </div>
              <button 
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-3 py-4 bg-red-50 dark:bg-red-500/10 text-red-500 rounded-2xl font-bold uppercase tracking-widest text-xs"
              >
                <LogOut size={16} />
                {toTitleCase("Logout")}
              </button>
            </div>
          </div>
        </>
      )}
      
      {/* 
        MAIN CONTENT
      */}
      <main className="flex-grow p-4 lg:p-8 flex flex-col h-full overflow-hidden">
        <div className="w-full flex-grow overflow-hidden min-h-0 flex flex-col">
          <Routes>
            <Route path="/" element={<Features onNavigate={handleNavigate} userName={fullUserName || 'User'} isDarkMode={isDarkMode} />} />
            <Route path="/dashboard" element={<Features onNavigate={handleNavigate} userName={fullUserName || 'User'} isDarkMode={isDarkMode} />} />
            <Route path="/requests" element={
              <ItemsRequest 
                onNavigate={handleNavigate} 
                highlightedId={highlightedRequestId || undefined} 
                initialStatus={activeRequestStatus} 
                openNewRequest={shouldOpenNewRequest}
                isDarkMode={isDarkMode} 
                prefillItem={prefillData.item}
                prefillCode={prefillData.code}
                userRole={userRole}
              />
            } />
            <Route path="/requests/:requestId/serial-entry" element={<SerialNumberEntryPage />} />
            <Route path="/inventory" element={
              <Inventory 
                onNavigate={handleNavigate} 
                initialView={activeInventoryTab} 
                autoOpenTransfer={shouldOpenTransferModal} 
                isDarkMode={isDarkMode} 
                userRole={userRole}
              />
            } />
            <Route path="/catalog" element={<Catalog initialTab={activeEquipmentTab} isDarkMode={isDarkMode} userRole={userRole} currentUsername={currentUser} />} />
            <Route path="/school" element={<Catalog initialTab="school" isDarkMode={isDarkMode} userRole={userRole} currentUsername={currentUser} />} />
            <Route path="/location" element={<Catalog initialTab="location" isDarkMode={isDarkMode} userRole={userRole} currentUsername={currentUser} />} />
            <Route path="/tracking" element={<Tracking isDarkMode={isDarkMode} />} />
            <Route path="/archived" element={<Archived isDarkMode={isDarkMode} />} />
            <Route path="/users" element={<Users isDarkMode={isDarkMode} userRole={userRole} />} />
            <Route path="/verified-transfer" element={
              <VerifiedTransferPage 
                onNavigate={handleNavigate} 
                initialFromLocation={prefillFromLocation}
                initialToLocation={prefillToLocation}
                isDarkMode={isDarkMode}
              />
            } />
            <Route path="/reports" element={
              <div className="w-full h-full flex flex-col items-center justify-center text-center p-8 animate-in fade-in duration-500">
                <div 
                  className="w-20 h-20 rounded-full flex items-center justify-center mb-6"
                  style={{ backgroundColor: 'color-mix(in srgb, var(--brand-accent), transparent 90%)' }}
                >
                  <FileText size={40} style={{ color: 'var(--brand-accent)' }} />
                </div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-2">Reports Module</h2>
                <p className="text-slate-500 dark:text-slate-400 max-w-md text-sm">
                  The comprehensive reporting and analytics module is currently under development. 
                  Check back soon for detailed insights and data visualizations.
                </p>
              </div>
            } />
          </Routes>
        </div>
      </main>

      {/* Floating Theme Selector */}
      <div className="fixed bottom-6 right-6 z-[40] group/color-floating">
        {/* Tooltip label */}
        <span className={`
          absolute right-full mr-4 top-1/2 -translate-y-1/2 px-3 py-1.5 
          rounded-xl text-[10px] font-black uppercase tracking-[0.15em]
          transition-all duration-300 pointer-events-none whitespace-nowrap
          opacity-0 -translate-x-2 group-hover/color-floating:opacity-100 group-hover/color-floating:translate-x-0
          shadow-xl border backdrop-blur-md
          ${isDarkMode 
            ? 'bg-slate-900/90 text-slate-100 border-slate-700' 
            : 'bg-white/90 text-slate-900 border-slate-100'
          }
        `}
        style={{ borderColor: accentColor + '30' }}>
          Accent Color
        </span>

        <button 
          onClick={() => setIsColorMenuOpen(!isColorMenuOpen)}
          className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all duration-300 shadow-2xl border backdrop-blur-md active:scale-95 group-hover/color-floating:rotate-12 relative ${
            isDarkMode 
              ? 'bg-slate-900/80 border-slate-800' 
              : 'bg-white/80 border-slate-200'
          }`}
          style={{ borderColor: accentColor + '40' }}
        >
          {/* Subtle recognition icon */}
          <div className="absolute top-2 right-2 opacity-20 group-hover/color-floating:opacity-100 transition-opacity duration-300">
            <Palette size={10} style={{ color: accentColor }} />
          </div>

          <div 
            className="w-4 h-4 rounded-full ring-2 ring-white/20 shadow-lg relative" 
            style={{ backgroundColor: accentColor }}
          >
            <div className="absolute inset-0 rounded-full bg-gradient-to-tr from-white/30 to-transparent pointer-events-none" />
          </div>
        </button>
          
        {isColorMenuOpen && (
          <>
            <div className="fixed inset-0 z-10" onClick={() => setIsColorMenuOpen(false)} />
            <div className="absolute bottom-full right-0 mb-4 p-5 bg-white dark:bg-slate-900 rounded-3xl shadow-[0_30px_60px_-12px_rgba(0,0,0,0.3)] border border-slate-100 dark:border-slate-800 z-[200] w-[240px] animate-in fade-in slide-in-from-bottom-4 zoom-in-95 duration-200">
              <div className="flex items-center justify-between mb-4 px-1">
                <p className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-[0.2em]">Appearance</p>
                <button 
                  onClick={toggleDarkMode}
                  className="p-2 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl text-slate-500 dark:text-slate-400"
                  title={isDarkMode ? 'Switch to Light' : 'Switch to Dark'}
                >
                  {isDarkMode ? <Sun size={18} /> : <Moon size={18} />}
                </button>
              </div>
              <div className="grid grid-cols-4 gap-3">
                {rainbowColors.map((color) => {
                  const isWhite = color.hex.toLowerCase() === '#ffffff';
                  const isSelected = accentColor.toLowerCase() === color.hex.toLowerCase();
                  return (
                    <button
                      key={color.hex}
                      onClick={() => handleAccentColorChange(color.hex)}
                      className={`
                        w-full aspect-square rounded-full transition-all duration-300 relative group/swatch flex items-center justify-center
                        hover:scale-110 active:scale-95 shadow-sm cursor-pointer
                        ${isSelected ? 'ring-4' : 'hover:ring-4 ring-slate-100 dark:ring-white/10'}
                      `}
                      style={{ 
                        backgroundColor: color.hex,
                        color: isWhite ? '#000000' : '#FFFFFF',
                        '--tw-ring-color': isSelected ? color.hex : 'transparent'
                      } as any}
                      title={color.name}
                    >
                      {isSelected && (
                        <Check 
                          size={14} 
                          strokeWidth={4} 
                          className={`animate-in zoom-in-50 duration-300 ${isWhite ? 'text-slate-900' : 'text-white'}`} 
                        />
                      )}
                      
                      {/* Hover Glow */}
                      <div 
                        className="absolute inset-0 rounded-full opacity-0 group-hover/swatch:opacity-40 blur-md transition-opacity pointer-events-none" 
                        style={{ backgroundColor: color.hex }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  </div>
);
};

export default App;
