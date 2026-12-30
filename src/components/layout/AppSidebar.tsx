import { useCallback, useState } from "react";
import {
  BarChart3,
  BookOpen,
  Calendar,
  CircleDollarSign,
  CarFront,
  CheckSquare,
  ClipboardCheck,
  FolderOpen,
  Home,
  IdCard,
  Info,
  LogIn,
  LogOut,
  Pencil,
  Plus,
  Share2,
  Star,
  Wallet,
  X,
} from "lucide-react";
import type {
  AdminUser,
  SidebarItemConfig,
  SidebarItemType,
  TripDetail,
  TripMeta,
  TripMode,
} from "../../types";
import {
  expandSidebarItemsWithPrivateChecklist,
  isSelfGuidedSpecialInfoIcon,
  TRAVEL_KNOWLEDGE_SIDEBAR_ITEM,
  shouldUseSpecialInfoIcon,
} from "../../utils/travelToolRegistry";
import AppShareModal from "../AppShareModal";

interface AppSidebarProps {
  isMenuOpen: boolean;
  onClose: () => void;
  selectedTripId: string;
  tripOptions: TripMeta[];
  currentTrip: TripDetail | null;
  userEmail: string | null;
  userParticipantName: string | null;
  isOnline: boolean;
  isSessionReady: boolean;
  hasEditPermission: boolean;
  adminProfile: AdminUser | null;
  currentScreen: string;
  canCreateTrip: boolean;
  canEditCurrentTrip: boolean;
  onCreateTrip: () => void;
  onEditTrip: () => void;
  onTripSelect: (tripId: string) => void;
  onLogout: () => Promise<void>;
  onGoogleLogin: () => Promise<void>;
  onScreenSelect: (item: SidebarItemConfig) => void;
  defaultHomeScreen: string | null;
  onSetDefaultHome: (screenId: string) => void;
  appVersion: string;
  onOpenVersionInfo: () => void;
  personalExpenseAlias?: string | null;
  canEditPersonalExpenseAlias?: boolean;
  onEditPersonalExpenseAlias?: () => void;
  isSystemDeveloper?: boolean;
  onOpenUsageModal?: () => void;
}

const renderSidebarIcon = (item: SidebarItemConfig, tripMode?: TripMode) => {
  if (shouldUseSpecialInfoIcon(item)) {
    return isSelfGuidedSpecialInfoIcon(item, tripMode) ? (
      <CarFront size={18} />
    ) : (
      <IdCard size={18} />
    );
  }

  const type: SidebarItemType = item.type;

  switch (type) {
    case "itinerary":
      return <Calendar size={18} />;
    case "checklist":
      return <CheckSquare size={18} />;
    case "privateChecklist":
      return <ClipboardCheck size={18} />;
    case "otherInfo":
      return <FolderOpen size={18} />;
    case "expense":
      return <Wallet size={18} />;
    case "exchangeRate":
      return <CircleDollarSign size={18} />;
    case "travelKnowledge":
      return <BookOpen size={18} />;
    default:
      return <Home size={18} />;
  }
};

export default function AppSidebar({
  isMenuOpen,
  onClose,
  selectedTripId,
  tripOptions,
  currentTrip,
  userEmail,
  userParticipantName,
  isOnline,
  isSessionReady,
  hasEditPermission,
  adminProfile,
  currentScreen,
  canCreateTrip,
  canEditCurrentTrip,
  onCreateTrip,
  onEditTrip,
  onTripSelect,
  onLogout,
  onGoogleLogin,
  onScreenSelect,
  defaultHomeScreen,
  onSetDefaultHome,
  appVersion,
  onOpenVersionInfo,
  personalExpenseAlias,
  canEditPersonalExpenseAlias,
  onEditPersonalExpenseAlias,
  isSystemDeveloper,
  onOpenUsageModal,
}: AppSidebarProps) {
  const [isShareOpen, setIsShareOpen] = useState(false);
  const closeSidebar = useCallback(() => {
    setIsShareOpen(false);
    onClose();
  }, [onClose]);
  const sidebarItems = expandSidebarItemsWithPrivateChecklist(
    currentTrip?.sidebarConfig,
    userEmail,
  ) ?? [TRAVEL_KNOWLEDGE_SIDEBAR_ITEM];

  return (
    <>
      {isMenuOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-50 transition-opacity duration-300"
          onClick={closeSidebar}
        />
      )}

      <div
        className={`fixed top-0 left-0 bottom-0 w-72 bg-white z-50 shadow-2xl transform transition-transform duration-300 ease-in-out flex flex-col ${isMenuOpen ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div className="p-4 border-b border-slate-100 bg-slate-50">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="font-bold text-slate-800 text-lg">
                我的旅行小幫手
              </h3>
              <p className="text-xs text-slate-400">雲端權限多行程管理</p>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setIsShareOpen(true)}
                className="p-1.5 hover:bg-slate-200 rounded-full text-slate-500 transition-colors"
                aria-label="分享 App 首頁"
                title="分享"
              >
                <Share2 size={18} />
              </button>
              <button
                onClick={closeSidebar}
                className="p-1.5 hover:bg-slate-200 rounded-full text-slate-500 transition-colors"
              >
                <X size={20} />
              </button>
            </div>
          </div>

          <div className="mt-2">
            <label className="block text-xs font-bold text-slate-400 uppercase mb-1 flex items-center gap-1">
              <FolderOpen size={12} /> 切換行程資料庫
            </label>
            <select
              value={selectedTripId}
              onChange={(e) => onTripSelect(e.target.value)}
              className="w-full text-sm p-2 bg-white border border-slate-200 rounded-lg font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {tripOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.title} ({option.departureDate})
                </option>
              ))}
            </select>
            {(canCreateTrip || canEditCurrentTrip) && (
              <div
                className={`mt-2 grid gap-2 ${
                  canCreateTrip && canEditCurrentTrip ? "grid-cols-2" : "grid-cols-1"
                }`}
              >
                {canCreateTrip && (
                <button
                  type="button"
                  onClick={onCreateTrip}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs font-bold text-slate-700 transition-colors hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-800 focus-visible:border-emerald-200 focus-visible:bg-emerald-50 focus-visible:text-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
                >
                  <Plus size={14} /> 新增旅程
                </button>
                )}
                {canEditCurrentTrip && (
                <button
                  type="button"
                  onClick={onEditTrip}
                  disabled={!currentTrip}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs font-bold text-slate-700 transition-colors hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-800 focus-visible:border-emerald-200 focus-visible:bg-emerald-50 focus-visible:text-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 disabled:opacity-50"
                >
                  <Pencil size={14} /> 編輯旅程
                </button>
                )}
              </div>
            )}
          </div>
        </div>

        <nav className="p-3 flex-1 space-y-1 overflow-y-auto">
          {userEmail && (
            <p className="px-3 pb-2 text-xs leading-relaxed text-slate-400">
              選取星號後，可設定成開啟 App 時的預設頁面。
            </p>
          )}
          {sidebarItems?.map((item) => {
            const isActive = currentScreen === item.id;
            return (
              <div key={item.id} className={`flex w-full items-center rounded-xl transition-all ${
                  isActive
                    ? "bg-slate-900 text-white font-bold shadow-md"
                    : "text-slate-700 hover:bg-slate-50"
                }`}>
              <button
                onClick={() => onScreenSelect(item)}
                className="flex min-w-0 flex-1 items-center gap-3.5 px-4 py-3 text-left font-medium"
              >
                <div className="text-cyan-500">
                  {renderSidebarIcon(item, currentTrip?.content.mode)}
                </div>
                <span>{item.title}</span>
              </button>
              {userEmail && (
                <button
                  type="button"
                  onClick={() => onSetDefaultHome(item.id)}
                  className={`mr-2 rounded-lg p-2 ${
                    defaultHomeScreen === item.id
                      ? "text-amber-300"
                      : isActive ? "text-slate-300 hover:text-white" : "text-slate-400 hover:text-amber-600"
                  }`}
                  aria-label={`設為預設首頁：${item.title}`}
                  title="設為預設首頁"
                >
                  <Star size={16} fill={defaultHomeScreen === item.id ? "currentColor" : "none"} />
                </button>
              )}
              </div>);
          })}
        </nav>

        <div className="p-4 border-t border-slate-100 bg-slate-50/50 text-xs">
          {!isOnline ? (
            <div className="space-y-2 rounded-lg bg-amber-50 p-2 text-left">
              <p className="font-medium text-amber-800">📡 目前沒有網路連線</p>
              {userEmail && (
                <div className="rounded-md bg-white/70 px-2 py-1.5">
                  <p className="font-semibold text-slate-700">
                    離線使用者：{userParticipantName || "未設定代號"}
                  </p>
                  <p className="truncate text-[10px] text-slate-500">
                    {userEmail}
                  </p>
                </div>
              )}
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                已載入資料仍可離線使用
              </span>
            </div>
          ) : !isSessionReady ? (
            <div className="rounded-lg bg-sky-50 p-2 text-sky-800">
              正在恢復登入狀態…
            </div>
          ) : userEmail ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">目前登入：</span>
                <button
                  onClick={onLogout}
                  className="text-rose-600 font-bold flex items-center gap-0.5 hover:underline"
                >
                  <LogOut size={12} /> 登出
                </button>
              </div>
              <p className="font-semibold text-slate-700 truncate">{userEmail}</p>
              <div className="mt-1">
                {selectedTripId && currentTrip ? (
                  hasEditPermission ? (
                    <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 font-bold rounded-full text-[10px]">
                      🟢 本行程可編輯者{" "}
                      {adminProfile?.role === "super_admin"
                        ? "(超級管理員)"
                        : ""}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 bg-sky-100 text-sky-800 font-bold rounded-full text-[10px]">
                      個人帳本模式
                    </span>
                  )
                ) : (
                  <span className="px-2 py-0.5 bg-slate-100 text-slate-600 font-bold rounded-full text-[10px]">
                    請先選擇上方行程
                  </span>
                )}
              </div>
              {canEditPersonalExpenseAlias && (
                <button
                  type="button"
                  onClick={() => {
                    closeSidebar();
                    onEditPersonalExpenseAlias?.();
                  }}
                  className="flex w-full items-center justify-between rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-left text-sky-800 hover:bg-sky-100"
                >
                  <span className="inline-flex items-center gap-1.5 font-bold">
                    <Pencil size={12} />
                    個人帳本代號
                  </span>
                  <span className="max-w-[8rem] truncate text-[11px] font-semibold text-sky-700">
                    {personalExpenseAlias || "未設定"}
                  </span>
                </button>
              )}
            </div>
          ) : (
            <div className="text-center py-2">
              <p className="text-slate-400 mb-2">登入後解鎖雲端同步記帳</p>
              <button
                onClick={onGoogleLogin}
                className="w-full flex items-center justify-center gap-1.5 py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-lg transition-colors shadow-sm"
              >
                <LogIn size={14} /> 使用 Google 登入
              </button>
            </div>
          )}

          {isSystemDeveloper && (
            <button
              data-system-usage-trigger
              type="button"
              onClick={() => {
                closeSidebar();
                onOpenUsageModal?.();
              }}
              className="mt-3 flex w-full items-center justify-between rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-left text-amber-800 hover:bg-amber-100 transition-colors shadow-xs"
            >
              <span className="inline-flex items-center gap-1.5 font-bold">
                <BarChart3 size={13} />
                使用紀錄
              </span>
              <span className="text-[10px] font-bold bg-amber-200 text-amber-900 px-1.5 py-0.5 rounded">
                進入時驗證
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenVersionInfo}
            className="mt-3 flex w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-slate-500 hover:bg-slate-50 hover:text-slate-800"
          >
            <span className="inline-flex items-center gap-1.5 font-bold">
              <Info size={13} />
              版本資訊
            </span>
            <span className="font-mono text-[11px] font-bold text-emerald-700">
              v{appVersion}
            </span>
          </button>
        </div>
      </div>
      <AppShareModal
        isOpen={isShareOpen}
        onClose={() => setIsShareOpen(false)}
      />
    </>
  );
}
