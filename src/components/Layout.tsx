import BillingBanner from "@/components/billing/BillingBanner";
import styles from "./Layout.module.css";
import { History as HistoryIcon, User as UserIcon } from "lucide-react";
import { NotificationBell, HelpLink, ThemeToggle, WhatsNewButton } from "@/components/header/HeaderTools";
import GlobalSearch from "@/components/GlobalSearch";
import { ReactNode, useEffect, useState, useRef } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  LayoutDashboard,
  Users,
  Calendar,
  LogOut,
  Menu,
  X,
  Stethoscope,
  Building2,
  Clock,
  LifeBuoy,
  Settings,
  UserCog,
  Sparkles,
  Target,
  Banknote,
  AlertTriangle,
  HeartPulse,
  FileCode,
  FileText,
  Layers,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Database,
  FolderCog,
  Share2,
  CreditCard,
  Activity,
  PanelLeftClose,
  PanelLeft,
  BarChart3,
  PenLine,
  MessageSquareText,
  BookOpen,
  CalendarDays,
  BellRing,
  ShieldCheck,
  Boxes,
  Package,
  Truck,
  ShoppingCart,
  Receipt,
  Pill,
} from "lucide-react";
import { User, Session } from "@supabase/supabase-js";
import clinicLogo from "@/assets/main-logo.webp";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import AIChatbot from "@/components/AIChatbot";

interface LayoutProps {
  children: ReactNode;
}

interface MenuGroup {
  label: string;
  icon: any;
  items: { path: string; icon: any; label: string }[];
}

const Layout = ({ children }: LayoutProps) => {
  const navigate = useNavigate();
  const location = useLocation();
  // Sidebar links can point at a tab (/doctor/reports?tab=money); match the tab, and treat no tab as the first one.
  const isNavActive = (path: string) => {
    const [p, q] = path.split("?");
    if (location.pathname !== p) return false;
    const want = new URLSearchParams(q || "").get("tab");
    const have = new URLSearchParams(location.search).get("tab");
    return (want || null) === (have || null);
  };
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isInitialized, setIsInitialized] = useState(false);
  const initRef = useRef(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    // Check localStorage for saved state
    const saved = localStorage.getItem("sidebar:collapsed");
    return saved === "true";
  });

  // Save sidebar state to localStorage
  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const newState = !prev;
      localStorage.setItem("sidebar:collapsed", String(newState));
      return newState;
    });
  };

  // Keyboard shortcut to toggle sidebar (Ctrl+B)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "b" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        toggleSidebar();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    // Prevent double initialization in development mode (React StrictMode)
    if (initRef.current) return;
    initRef.current = true;

    // Set up auth state listener FIRST (critical for proper session handling)
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, currentSession) => {
      // Only update state synchronously - no async calls here to prevent deadlock
      setSession(currentSession);
      setUser(currentSession?.user ?? null);
      setIsInitialized(true);

      // Handle specific auth events
      if (event === "SIGNED_OUT" || !currentSession) {
        // Use setTimeout to defer navigation and avoid potential deadlock
        setTimeout(() => {
          navigate("/");
        }, 0);
      }
    });

    // THEN check for existing session
    supabase.auth.getSession().then(({ data: { session: existingSession } }) => {
      setSession(existingSession);
      setUser(existingSession?.user ?? null);
      setIsInitialized(true);

      if (!existingSession) {
        navigate("/");
      }
    });

    return () => subscription.unsubscribe();
  }, [navigate]);

  // Sign this browser out when its session was ended elsewhere (password changed,
  // "sign out other devices"). The database already refuses its data; this clears the screen.
  useEffect(() => {
    if (!session) return;
    let stopped = false;
    const check = async () => {
      if (stopped || document.visibilityState === "hidden") return;
      const { error } = await supabase.auth.getUser();
      const status = (error as any)?.status;
      const code = (error as any)?.code;
      const ended = code === "session_not_found" || status === 401 || status === 403
        || (error as any)?.name === "AuthSessionMissingError"; // supabase-js clears the session first, then reports it missing
      if (error && ended) {
        stopped = true;
        await supabase.auth.signOut({ scope: "local" });
        window.alert("You've been signed out because your password was changed or this session was ended. Please log in again.");
        navigate("/login");
      }
    };
    const timer = window.setInterval(check, 60_000);
    const onVisible = () => { if (document.visibilityState === "visible") check(); };
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [session?.access_token, navigate]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate("/");
  };

  const [userRole, setUserRole] = useState<string | null>(null);
  const [clinicId, setClinicId] = useState<string | null>(null);
  const [doctorId, setDoctorId] = useState<string | null>(null);
  const [doctorClinicId, setDoctorClinicId] = useState<string | null>(null);

  useEffect(() => {
    const fetchUserRole = async () => {
      if (!user) {
        setUserRole(null);
        setClinicId(null);
        setDoctorId(null);
        setDoctorClinicId(null);
        return;
      }

      // Reset role when user changes to prevent stale data
      setUserRole(null);
      setClinicId(null);
      setDoctorId(null);
      setDoctorClinicId(null);

      // Then check if user is a clinic FIRST (before receptionist check)
      // This is important because clinic owner's session should show clinic menu
      const { data: clinicData } = await supabase.from("clinics").select("id").eq("id", user.id).maybeSingle();

      if (clinicData) {
        setUserRole("clinic");
        return;
      }

      // Check if user is a doctor
      const { data: doctorData } = await supabase
        .from("doctors")
        .select("id, clinic_id")
        .eq("id", user.id)
        .maybeSingle();

      if (doctorData) {
        setUserRole("doctor");
        setDoctorClinicId(doctorData.clinic_id);
        return;
      }

      // Check if user is a clinic receptionist
      const { data: clinicReceptionistData } = await supabase
        .from("clinic_receptionists")
        .select("clinic_id")
        .eq("user_id", user.id)
        .maybeSingle();

      if (clinicReceptionistData) {
        setUserRole("receptionist");
        setClinicId(clinicReceptionistData.clinic_id);
        return;
      }

      // Check if user is a doctor's receptionist
      const { data: doctorReceptionistData } = await supabase
        .from("doctor_receptionists")
        .select("doctor_id")
        .eq("user_id", user.id)
        .maybeSingle();

      if (doctorReceptionistData) {
        setUserRole("doctor_receptionist");
        setDoctorId(doctorReceptionistData.doctor_id);
        return;
      }

      // Check user_roles table for admin or content_writer
      const { data: roleData } = await supabase.from("user_roles").select("role").eq("user_id", user.id).maybeSingle();

      if (roleData?.role === "content_writer") {
        setUserRole("content_writer");
        return;
      }

      setUserRole(roleData?.role || "admin");
    };
    fetchUserRole();
  }, [user?.id]);

  // Admin menu - grouped
  const adminMenuGroups: MenuGroup[] = [
    {
      label: "Management",
      icon: FolderCog,
      items: [
        { path: "/admin/clinics", icon: Building2, label: "Manage Clinics" },
        { path: "/doctors", icon: Stethoscope, label: "Doctors" },
        { path: "/admin/referral-partners", icon: Share2, label: "Referral Partners" },
        { path: "/admin/content-writers", icon: PenLine, label: "Content Writers" },
        { path: "/admin/finance", icon: Banknote, label: "Payment Tracking" },
        { path: "/admin/chatbot-leads", icon: MessageSquareText, label: "Chatbot Leads" },
        { path: "/admin/feedback", icon: MessageSquareText, label: "Feedback" },
        { path: "/support-tickets", icon: LifeBuoy, label: "Support Tickets" },
      ],
    },
    {
      label: "Account",
      icon: UserCog,
      items: [
        { path: "/admin/profile", icon: UserCog, label: "Profile" },
        { path: "/admin/settings", icon: Settings, label: "Settings" },
      ],
    },
  ];

  const [doctorSpecialization, setDoctorSpecialization] = useState<string | null>(null);

  useEffect(() => {
    const fetchDoctorSpecialization = async () => {
      if (!user || userRole !== "doctor") return;

      const { data } = await supabase.from("doctors").select("specialization").eq("id", user.id).maybeSingle();

      setDoctorSpecialization(data?.specialization || null);
    };

    if (userRole === "doctor") {
      fetchDoctorSpecialization();
    }
  }, [user, userRole]);

  const doctorMenuGroups: MenuGroup[] = [
    {
      label: "Patient Care",
      icon: Users,
      items: [
        { path: "/doctor/appointments", icon: Calendar, label: "Appointments" },
        { path: "/doctor/patients", icon: Users, label: "Patients" },
        { path: "/doctor/calendar", icon: CalendarDays, label: "Calendar" },
        { path: "/doctor/walk-in", icon: Sparkles, label: "Walk-In" },
        { path: "/doctor/waitlist", icon: Clock, label: "Waitlist" },
        { path: "/doctor/reminders", icon: BellRing, label: "Reminders" },
        { path: "/doctor/leads", icon: Target, label: "Leads" },
      ],
    },
    {
      label: "Money & Reports",
      icon: BarChart3,
      items: [
        { path: "/doctor/reports", icon: BarChart3, label: "Overview" },
        { path: "/doctor/reports?tab=money", icon: Banknote, label: "Finance" },
        { path: "/doctor/reports?tab=today", icon: CalendarDays, label: "Daily Summary" },
        { path: "/doctor/reports?tab=analytics", icon: Users, label: "Patients & Visits" },
        { path: "/doctor/reports?tab=medicines", icon: Pill, label: "Medicines" },
        { path: "/doctor/reports?tab=insurance", icon: ShieldCheck, label: "Insurance" },
      ],
    },
    {
      label: "Practice Setup",
      icon: Settings,
      items: [
        { path: "/doctor/profile", icon: UserCog, label: "Profile & Fees" },
        { path: "/doctor/schedule", icon: Clock, label: "Timing & Schedule" },
        ...(doctorClinicId ? [] : [{ path: "/doctor/receptionists", icon: UserCog, label: "Receptionists" }]),
        { path: "/doctor/medicines", icon: Pill, label: "Medicines" },
        { path: "/doctor/templates", icon: Layers, label: "Templates" },
        { path: "/doctor/diseases", icon: HeartPulse, label: "Diseases" },
        { path: "/doctor/allergies", icon: AlertTriangle, label: "Allergies" },
        { path: "/doctor/procedures", icon: Stethoscope, label: "Procedures" },
        { path: "/doctor/icd-codes", icon: FileCode, label: "ICD Codes" },
      ],
    },
    ...(doctorClinicId ? [] : [{ label: "Billing & Subscription", icon: CreditCard, items: [{ path: "/doctor/subscription", icon: CreditCard, label: "Billing & Subscription" }] }]),
    {
      label: "Help",
      icon: LifeBuoy,
      items: [
        { path: "/doctor/knowledge-base", icon: BookOpen, label: "Knowledge Base" },
        { path: "/doctor/support", icon: LifeBuoy, label: "Support" },
      ],
    },
  ];

  // Clinic menu - grouped
  const clinicMenuGroups: MenuGroup[] = [
    {
      label: "Patient Care",
      icon: Users,
      items: [
        { path: "/clinic/appointments", icon: Calendar, label: "Appointments" },
        { path: "/clinic/patients", icon: Users, label: "Patients" },
        { path: "/clinic/walk-in", icon: Sparkles, label: "Walk-In" },
        { path: "/clinic/leads", icon: Target, label: "Leads" },
        { path: "/clinic/reminders", icon: BellRing, label: "Reminders" },
      ],
    },
    {
      label: "Money & Reports",
      icon: Banknote,
      items: [
        { path: "/clinic/reports", icon: BarChart3, label: "Overview" },
        { path: "/clinic/reports?tab=money", icon: Banknote, label: "Finance" },
        { path: "/clinic/reports?tab=expenses", icon: FileText, label: "Expenses" },
        { path: "/clinic/reports?tab=analytics", icon: Users, label: "Doctors & Patients" },
        { path: "/clinic/reports?tab=insurance", icon: ShieldCheck, label: "Insurance" },
      ],
    },
    {
      label: "Inventory",
      icon: Boxes,
      items: [
        { path: "/clinic/inventory", icon: LayoutDashboard, label: "Overview" },
        { path: "/clinic/inventory/products", icon: Package, label: "Products" },
        { path: "/clinic/inventory/suppliers", icon: Truck, label: "Suppliers" },
        { path: "/clinic/inventory/purchase-orders", icon: ShoppingCart, label: "Purchase Orders" },
        { path: "/clinic/inventory/invoices", icon: Receipt, label: "Sales Invoices" },
        { path: "/clinic/inventory/stock", icon: Boxes, label: "Stock & Batches" },
        { path: "/clinic/inventory/adjustments", icon: AlertTriangle, label: "Adjustments" },
        { path: "/clinic/inventory/ledger", icon: FileText, label: "Stock Ledger" },
      ],
    },
    {
      label: "Memberships",
      icon: Sparkles,
      items: [
        { path: "/clinic/memberships", icon: Sparkles, label: "Membership Cards" },
      ],
    },
    {
      label: "Clinic Setup",
      icon: Settings,
      items: [
        { path: "/clinic/profile", icon: UserCog, label: "Clinic Profile" },
        { path: "/clinic/doctors", icon: Stethoscope, label: "Doctors" },
        { path: "/clinic/schedules", icon: Clock, label: "Schedules" },
        { path: "/clinic/receptionists", icon: UserCog, label: "Receptionists" },
        { path: "/clinic/specializations", icon: Building2, label: "Specializations" },
        { path: "/clinic/medicines", icon: Pill, label: "Medicines" },
        { path: "/clinic/templates", icon: Layers, label: "Templates" },
        { path: "/clinic/diseases", icon: HeartPulse, label: "Diseases" },
        { path: "/clinic/allergies", icon: AlertTriangle, label: "Allergies" },
        { path: "/clinic/procedures", icon: Stethoscope, label: "Procedures" },
        { path: "/clinic/icd-codes", icon: FileCode, label: "ICD Codes" },
      ],
    },
    { label: "Billing & Subscription", icon: CreditCard, items: [{ path: "/clinic/subscription", icon: CreditCard, label: "Billing & Subscription" }] },
    {
      label: "Help",
      icon: LifeBuoy,
      items: [
        { path: "/clinic/knowledge-base", icon: BookOpen, label: "Knowledge Base" },
        { path: "/clinic/support", icon: LifeBuoy, label: "Support" },
      ],
    },
  ];

  // Receptionist menu - grouped
  const receptionistMenuGroups: MenuGroup[] = [
    {
      label: "Staff",
      icon: Stethoscope,
      items: [
        { path: "/receptionist/doctors", icon: Stethoscope, label: "Doctors" },
        { path: "/receptionist/schedules", icon: Clock, label: "Schedules" },
      ],
    },
    {
      label: "Patient Care",
      icon: Users,
      items: [
        { path: "/receptionist/patients", icon: Users, label: "Patients" },
        { path: "/receptionist/appointments", icon: Calendar, label: "Appointments" },
        { path: "/receptionist/leads", icon: Target, label: "Leads" },
        { path: "/receptionist/walk-in", icon: Sparkles, label: "Walk-In" },
        { path: "/receptionist/reminders", icon: BellRing, label: "Reminders" },
      ],
    },
    {
      label: "Clinical Data",
      icon: Database,
      items: [
        { path: "/receptionist/specializations", icon: Building2, label: "Specializations" },
        { path: "/receptionist/allergies", icon: AlertTriangle, label: "Allergies" },
        { path: "/receptionist/diseases", icon: HeartPulse, label: "Diseases" },
        { path: "/receptionist/icd-codes", icon: FileCode, label: "ICD Codes" },
        { path: "/receptionist/procedures", icon: Settings, label: "Procedures" },
        { path: "/receptionist/templates", icon: Layers, label: "Templates" },
      ],
    },
    {
      label: "Inventory",
      icon: Boxes,
      items: [
        { path: "/clinic/inventory", icon: LayoutDashboard, label: "Overview" },
        { path: "/clinic/inventory/products", icon: Package, label: "Products" },
        { path: "/clinic/inventory/suppliers", icon: Truck, label: "Suppliers" },
        { path: "/clinic/inventory/purchase-orders", icon: ShoppingCart, label: "Purchase Orders" },
        { path: "/clinic/inventory/invoices", icon: Receipt, label: "Sales Invoices" },
        { path: "/clinic/inventory/stock", icon: Boxes, label: "Stock & Batches" },
        { path: "/clinic/inventory/adjustments", icon: AlertTriangle, label: "Adjustments" },
        { path: "/clinic/inventory/ledger", icon: FileText, label: "Stock Ledger" },
      ],
    },
    {
      label: "Memberships",
      icon: Sparkles,
      items: [
        { path: "/clinic/memberships", icon: Sparkles, label: "Membership Cards" },
      ],
    },
    // Receptionists don't see Finance or Expenses (owner's decision, 19 Nov 2026).
  ];

  // Doctor's receptionist menu
  const doctorReceptionistMenuGroups: MenuGroup[] = [
    {
      label: "Patient Care",
      icon: Users,
      items: [
        { path: "/doctor-receptionist/patients", icon: Users, label: "Patients" },
        { path: "/doctor-receptionist/waitlist", icon: Clock, label: "Waitlist" },
        { path: "/doctor-receptionist/appointments", icon: Calendar, label: "Appointments" },
        { path: "/doctor-receptionist/walk-in", icon: Sparkles, label: "Walk-In" },
        { path: "/doctor-receptionist/reminders", icon: BellRing, label: "Reminders" },
      ],
    },
    {
      label: "Clinical Data",
      icon: Database,
      items: [
        { path: "/doctor-receptionist/allergies", icon: AlertTriangle, label: "Allergies" },
        { path: "/doctor-receptionist/diseases", icon: HeartPulse, label: "Diseases" },
        { path: "/doctor-receptionist/icd-codes", icon: FileCode, label: "ICD Codes" },
        { path: "/doctor-receptionist/procedures", icon: Stethoscope, label: "Procedures" },
      ],
    },
  ];

  // Content writer menu - Doctors with sub-items
  const contentWriterMenuGroups: MenuGroup[] = [
    {
      label: "Doctors",
      icon: Stethoscope,
      items: [
        { path: "/content-writer/doctors", icon: ClipboardList, label: "Listed Dr" },
        { path: "/content-writer/registered-doctors", icon: UserCog, label: "Registered Dr" },
      ],
    },
  ];

  const baseMenuGroups =
    userRole === "doctor"
      ? doctorMenuGroups
      : userRole === "clinic"
        ? clinicMenuGroups
        : userRole === "receptionist"
          ? receptionistMenuGroups
          : userRole === "doctor_receptionist"
            ? doctorReceptionistMenuGroups
            : userRole === "content_writer"
              ? contentWriterMenuGroups
              : adminMenuGroups;

  // Patients opened recently on this device (same list as the search box), for one-click return.
  const roleBase = userRole === "doctor" ? "/doctor" : userRole === "clinic" ? "/clinic" : userRole === "receptionist" ? "/receptionist" : userRole === "doctor_receptionist" ? "/doctor-receptionist" : null;
  const recentPatients: { id: string; full_name: string; base: string }[] = (() => {
    try { return JSON.parse(localStorage.getItem("zonoir.recentPatients") || "[]"); } catch { return []; }
  })().filter((r: any) => r.base === roleBase).slice(0, 5);
  const menuGroups: MenuGroup[] = recentPatients.length
    ? [...baseMenuGroups, { label: "Recent Patients", icon: HistoryIcon, items: recentPatients.map((r) => ({ path: `${r.base}/patients/${r.id}`, icon: UserIcon, label: r.full_name })) }]
    : baseMenuGroups;

  // Dashboard item (shown at top)
  const getDashboardItem = () => {
    if (userRole === "doctor") {
      return { path: "/doctor/dashboard", icon: LayoutDashboard, label: "Dashboard" };
    } else if (userRole === "clinic") {
      return { path: "/clinic/dashboard", icon: LayoutDashboard, label: "Dashboard" };
    } else if (userRole === "receptionist") {
      return { path: "/receptionist/dashboard", icon: LayoutDashboard, label: "Dashboard" };
    } else if (userRole === "doctor_receptionist") {
      return { path: "/doctor-receptionist/dashboard", icon: LayoutDashboard, label: "Dashboard" };
    } else if (userRole === "content_writer") {
      return { path: "/content-writer/dashboard", icon: LayoutDashboard, label: "Dashboard" };
    } else {
      return { path: "/dashboard", icon: LayoutDashboard, label: "Dashboard" };
    }
  };

  // Activity Logs item (shown at end) - only for doctors and clinics, not receptionists
  const getActivityLogsItem = () => {
    if (userRole === "doctor") {
      return { path: "/doctor/activity-logs", icon: Activity, label: "Activity Logs" };
    } else if (userRole === "clinic") {
      return { path: "/clinic/activity-logs", icon: Activity, label: "Activity Logs" };
    } else {
      return null; // Receptionists and admin don't have activity logs
    }
  };

  const dashboardItem = getDashboardItem();
  const activityLogsItem = getActivityLogsItem();

  // Close mobile menu whenever route changes
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  // Auto-expand group containing the active route on initial load only
  const initializedGroupsRef = useRef(false);
  useEffect(() => {
    if (initializedGroupsRef.current) return;
    initializedGroupsRef.current = true;

    const currentPath = location.pathname;
    const newOpenGroups: Record<string, boolean> = {};

    menuGroups.forEach((group) => {
      const hasActiveItem = group.items.some((item) => item.path === currentPath);
      if (hasActiveItem) {
        newOpenGroups[group.label] = true;
      }
    });

    setOpenGroups(newOpenGroups);
  }, []);

  const toggleGroup = (label: string) => {
    setOpenGroups((prev) => {
      // Close all other groups and toggle the clicked one
      const newState: { [key: string]: boolean } = {};
      Object.keys(prev).forEach((key) => {
        newState[key] = false;
      });
      newState[label] = !prev[label];
      return newState;
    });
  };

  // Show nothing while initializing to prevent flicker
  if (!isInitialized || !user) return null;

  return (
    <div className="min-h-screen bg-background">
      {/* Enhanced Header with Logo and Graphics */}
      <header className="dr sticky top-0 z-50 w-full border-b bg-gradient-to-r from-card via-card/95 to-primary/5 backdrop-blur supports-[backdrop-filter]:bg-card/60 shadow-sm">
        <div className="w-full px-3 sm:px-4 flex h-14 sm:h-16 items-center justify-between gap-2">
          <div className="flex items-center gap-1 sm:gap-2 min-w-0">
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden shrink-0"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <X /> : <Menu />}
            </Button>
            {/* Sidebar toggle button for desktop */}
            <Button
              variant="ghost"
              size="icon"
              className="hidden md:flex shrink-0"
              onClick={toggleSidebar}
              title={sidebarCollapsed ? "Expand sidebar (Ctrl+B)" : "Collapse sidebar (Ctrl+B)"}
            >
              {sidebarCollapsed ? <PanelLeft className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
            </Button>
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative">
                <img
                  src={clinicLogo}
                  alt="Zonoir"
                  className="main_logo new_logo hover:scale-110 transition-transform duration-300 h-8 sm:h-10 w-auto min-w-0 shrink max-w-[104px] min-[400px]:max-w-[140px] sm:max-w-[180px] lg:max-w-none object-contain"
                />
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1 sm:gap-3 lg:gap-4 shrink-0">
            <GlobalSearch />
            <div className="flex items-center">
              <WhatsNewButton />
              <NotificationBell />
              <span className="hidden sm:contents">
                <HelpLink />
                <ThemeToggle />
              </span>
            </div>
            <span className="new_bg hidden text-sm lg:inline px-3 py-1.5 rounded-full max-w-[220px] truncate">{user.email}</span>
            <Button
              variant="ghost"
              size="icon"
              onClick={handleLogout}
              className="hover:bg-destructive/10 hover:text-destructive transition-colors shrink-0"
              aria-label="Log out"
            >
              <LogOut className="h-5 w-5" />
            </Button>
          </div>
        </div>
      </header>

      <div className="w-full px-2 sm:px-4 flex gap-4 lg:gap-6 py-3 sm:py-6">
        {/* Sidebar with Collapsible Groups */}
        <aside
          className={`${
            mobileMenuOpen ? "block" : "hidden"
          } ${
            userRole === 'doctor' ? 'doctor-sidebar' : ''
          } ${
            userRole === 'clinic' ? 'clinic-sidebar' : ''
          } ${
            sidebarCollapsed ? 'md:w-16' : 'md:w-64'
          } fixed inset-0 top-16 z-40 bg-gradient-to-b from-card to-card/80 md:static md:block md:flex-shrink-0 md:rounded-lg md:border dr_side md:shadow-sm overflow-y-auto max-h-[calc(100vh-6rem)] transition-all duration-300`}
        >
          <nav className="space-y-1 p-3">
            {/* Dashboard item (at top) */}
            {(() => {
              const Icon = dashboardItem.icon;
              const isActive = location.pathname === dashboardItem.path;
              return (
                <Link to={dashboardItem.path} title={sidebarCollapsed ? dashboardItem.label : undefined}>
                  <Button
                    variant={isActive ? "default" : "ghost"}
                    className={`w-full transition-all ${
                      sidebarCollapsed ? 'justify-center px-2' : 'justify-start'
                    } ${
                      isActive ? "shadow-md" : "hover:bg-primary hover:text-white hover:shadow-sm"
                    }`}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Icon className={sidebarCollapsed ? "h-5 w-5" : "mr-2 h-4 w-4"} />
                    {!sidebarCollapsed && dashboardItem.label}
                  </Button>
                </Link>
              );
            })()}

            {/* Grouped menu items */}
            {menuGroups.map((group) => {
              const GroupIcon = group.icon;
              const isOpen = openGroups[group.label] ?? false;
              const hasActiveItem = group.items.some((item) => isNavActive(item.path));

              // For single-item groups, render directly without collapsible
              if (group.items.length === 1) {
                const item = group.items[0];
                const Icon = item.icon;
                const isActive = isNavActive(item.path);
                return (
                  <Link key={item.path} to={item.path} title={sidebarCollapsed ? item.label : undefined}>
                    <Button
                      variant={isActive ? "default" : "ghost"}
                      className={`w-full transition-all ${
                        sidebarCollapsed ? 'justify-center px-2' : 'justify-start px-3'
                      } ${
                        isActive ? "shadow-md" : "hover:bg-primary hover:text-white hover:shadow-sm"
                      }`}
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <Icon className={sidebarCollapsed ? "h-5 w-5" : "mr-2 h-4 w-4"} />
                      {!sidebarCollapsed && item.label}
                    </Button>
                  </Link>
                );
              }

              // When collapsed, show only the group icon with active indicator
              if (sidebarCollapsed) {
                return (
                  <div key={group.label} className="space-y-1">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const isActive = isNavActive(item.path);
                      return (
                        <Link key={item.path} to={item.path} title={item.label}>
                          <Button
                            variant={isActive ? "default" : "ghost"}
                            className={`w-full justify-center px-2 transition-all ${
                              isActive ? "shadow-md" : "hover:bg-primary hover:text-white hover:shadow-sm"
                            }`}
                            onClick={() => setMobileMenuOpen(false)}
                          >
                            <Icon className="h-5 w-5" />
                          </Button>
                        </Link>
                      );
                    })}
                  </div>
                );
              }

              return (
                <Collapsible key={group.label} open={isOpen} onOpenChange={() => toggleGroup(group.label)}>
                  <CollapsibleTrigger asChild>
                    <Button
                      variant="ghost"
                      className={`w-full justify-between text-foreground hover:bg-primary hover:text-white ${
                        hasActiveItem
                          ? "bg-primary/15 text-primary font-semibold border-l-2 border-primary"
                          : ""
                      }`}
                    >
                      <span className="flex items-center">
                        <GroupIcon className="mr-2 h-4 w-4" />
                        {group.label}
                      </span>
                      {isOpen ? (
                        <ChevronDown className="h-4 w-4 transition-transform" />
                      ) : (
                        <ChevronRight className="h-4 w-4 transition-transform" />
                      )}
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="pl-4 space-y-1 mt-1">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const isActive = location.pathname === item.path;
                      return (
                        <Link key={item.path} to={item.path}>
                          <Button
                            variant={isActive ? "default" : "ghost"}
                            size="sm"
                            className={`w-full justify-start text-sm transition-all ${
                              isActive ? "shadow-sm" : "hover:bg-primary hover:text-white hover:shadow-sm"
                            }`}
                            onClick={() => setMobileMenuOpen(false)}
                          >
                            <Icon className="mr-2 h-3.5 w-3.5" />
                            {item.label}
                          </Button>
                        </Link>
                      );
                    })}
                  </CollapsibleContent>
                </Collapsible>
              );
            })}

            {/* Activity Logs item (at end) */}
            {activityLogsItem &&
              (() => {
                const Icon = activityLogsItem.icon;
                const isActive = location.pathname === activityLogsItem.path;
                return (
                  <Link to={activityLogsItem.path} title={sidebarCollapsed ? activityLogsItem.label : undefined}>
                    <Button
                      variant={isActive ? "default" : "ghost"}
                      className={`w-full transition-all ${
                        sidebarCollapsed ? 'justify-center px-2' : 'justify-start'
                      } ${
                        isActive ? "shadow-md" : "hover:bg-primary hover:text-white hover:shadow-sm"
                      }`}
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <Icon className={sidebarCollapsed ? "h-5 w-5" : "mr-2 h-4 w-4"} />
                      {!sidebarCollapsed && activityLogsItem.label}
                    </Button>
                  </Link>
                );
              })()}
          </nav>
        </aside>

        {/* Main Content */}
        <main className="flex-1 min-w-0 w-full overflow-x-hidden bg-gradient-to-br from-card via-card/50 to-primary/5 rounded-lg p-3 sm:p-4 lg:p-6 shadow-sm border">
          {(userRole === "clinic" || userRole === "doctor" || userRole === "receptionist" || userRole === "doctor_receptionist") && (
            <BillingBanner portal={userRole as "clinic" | "doctor" | "receptionist" | "doctor_receptionist"} />
          )}
          {children}
        </main>
      </div>

      {/* AI Chatbot - visible for clinic and doctor roles */}
      {(userRole === "clinic" || userRole === "doctor") && (
        <AIChatbot role={userRole as "clinic" | "doctor"} />
      )}
    </div>
  );
};

export default Layout;
