import { useState } from "react";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { PublicSite } from "./pages/PublicPages";
import { AppShell } from "./components/layout/AppShell";
import { DashboardPage } from "./pages/DashboardPage";
import { DonorWorkspace } from "./pages/DonorWorkspace";
import { ColdChainPage, TraceabilityPage } from "./pages/TraceabilityAndColdChain";
import { DistributionsPage, InventoryPage, PmiOperationsPage, RequestsPage } from "./pages/PmiAndLogisticsPages";
import { BppdPage } from "./pages/BppdPage";
import { AiAssistantPage } from "./pages/AiAssistantPage";
import { AdminManagementPage, NotificationsAndProfilePage, ReportsPage } from "./pages/AdminReportsNotifications";

function SelarasRouter() {
  const { user } = useAuth();
  const [publicView, setPublicView] = useState<"home" | "syarat" | "edukasi" | "berita" | "komunitas" | "login" | "register">("home");
  const [activeTab, setActiveTab] = useState("dashboard");

  if (!user) {
    return (
      <PublicSite
        view={publicView}
        onNavigate={setPublicView}
        onAuthSuccess={() => {
          setActiveTab("dashboard");
        }}
      />
    );
  }

  function renderTab() {
    if (activeTab === "dashboard") return <DashboardPage onNavigateTab={setActiveTab} />;
    if (activeTab.startsWith("donor-")) return <DonorWorkspace tab={activeTab} />;
    if (activeTab === "traceability") return <TraceabilityPage />;
    if (activeTab === "cold-chain") return <ColdChainPage />;
    if (activeTab === "inventory") return <InventoryPage />;
    if (activeTab === "requests") return <RequestsPage />;
    if (activeTab === "distributions") return <DistributionsPage />;
    if (activeTab === "bppd") return <BppdPage />;
    if (activeTab === "ai") return <AiAssistantPage />;
    if (activeTab === "reports") return <ReportsPage />;
    if (["pmi-events", "pmi-checkin", "pmi-aftap", "pmi-lab", "donors", "pmi-news"].includes(activeTab)) {
      return <PmiOperationsPage tab={activeTab} />;
    }
    if (["users", "pmi-units", "hospitals", "audit", "settings"].includes(activeTab)) {
      return <AdminManagementPage tab={activeTab} />;
    }
    if (activeTab === "notifications" || activeTab === "profile") {
      return <NotificationsAndProfilePage tab={activeTab} />;
    }
    return <DashboardPage onNavigateTab={setActiveTab} />;
  }

  return (
    <AppShell activeTab={activeTab} onSelectTab={setActiveTab}>
      {renderTab()}
    </AppShell>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <SelarasRouter />
    </AuthProvider>
  );
}
