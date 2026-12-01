/**
 * 版本資訊彈窗
 *
 * 顯示目前 App 版本、發布日期、更新內容與版本歷史。
 * 只負責呈現資訊，不處理 Service Worker 更新流程。
 */
import { useEffect, useState } from "react";
import { ArrowLeft, Bug, Copy, Download, History, Play, Square, Trash2, X } from "lucide-react";

import { VERSION_HISTORY } from "../config/versionHistory";
import {
  clearRouteDiagnosticsData,
  exportRouteDiagnosticsSession,
  getRouteDiagnosticsStatus,
  resumeDiagnosticSession,
  startDiagnosticSession,
  stopDiagnosticSession,
} from "../utils/temporaryRouteDiagnostics";

type VersionInfoModalProps = {
  isOpen: boolean;
  currentVersion: string;
  releaseDate: string;
  releaseNotes: string[];
  isMandatoryRelease: boolean;
  canUseDiagnostics: boolean;
  onCopyPwaDiagnostics: () => Promise<boolean>;
  onClose: () => void;
};

type DiagnosticsStatus = {
  available: boolean;
  active: boolean;
  sessionId: string | null;
  startedAt: string | null;
  eventCount: number;
  truncated: boolean;
  attemptedEventCount?: number;
  persistedEventCount?: number;
  writeFailedCount?: number;
  rejectedFieldCount?: number;
  droppedEventCount?: number;
  integrityStatus?: string;
};

export function VersionInfoModal({
  isOpen,
  currentVersion,
  releaseDate,
  releaseNotes,
  isMandatoryRelease,
  canUseDiagnostics,
  onCopyPwaDiagnostics,
  onClose,
}: VersionInfoModalProps) {
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [diagnosticsStatus, setDiagnosticsStatus] = useState<DiagnosticsStatus | null>(null);
  const [diagnosticsBusy, setDiagnosticsBusy] = useState(false);
  const [diagnosticsMessage, setDiagnosticsMessage] = useState<string | null>(null);
  const [pwaDiagnosticsBusy, setPwaDiagnosticsBusy] = useState(false);
  const [pwaDiagnosticsMessage, setPwaDiagnosticsMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !canUseDiagnostics) return;
    let isCurrent = true;
    void resumeDiagnosticSession().then(() => getRouteDiagnosticsStatus()).then((status) => {
      if (isCurrent) setDiagnosticsStatus(status);
    });
    return () => {
      isCurrent = false;
    };
  }, [canUseDiagnostics, isOpen]);

  const refreshDiagnosticsStatus = async () => {
    const status = await getRouteDiagnosticsStatus();
    setDiagnosticsStatus(status);
  };

  const handleStartDiagnostics = async () => {
    setDiagnosticsBusy(true);
    setDiagnosticsMessage(null);
    try {
      const status = await startDiagnosticSession();
      if (!status.active || status.eventCount < 1 || status.integrityStatus === "write_failed" || status.integrityStatus === "storage_unavailable") {
        throw new Error("診斷啟動記錄尚未成功持久化，追蹤維持關閉。");
      }
      await refreshDiagnosticsStatus();
      setDiagnosticsMessage("已開始本機追蹤，且啟動事件已保存。請返回行程畫面重現問題。");
    } catch (error) {
      await refreshDiagnosticsStatus().catch(() => undefined);
      setDiagnosticsMessage(error instanceof Error ? error.message : "無法啟動診斷。");
    } finally {
      setDiagnosticsBusy(false);
    }
  };

  const handleStopDiagnostics = async () => {
    setDiagnosticsBusy(true);
    setDiagnosticsMessage(null);
    try {
      const status = await stopDiagnosticSession();
      await refreshDiagnosticsStatus();
      setDiagnosticsMessage(`已停止追蹤，保存 ${status.persistedEventCount ?? status.eventCount} 筆事件；請另行匯出。`);
    } catch (error) {
      setDiagnosticsMessage(error instanceof Error ? error.message : "無法停止診斷。");
    } finally {
      setDiagnosticsBusy(false);
    }
  };

  const handleExportDiagnostics = async () => {
    setDiagnosticsBusy(true);
    setDiagnosticsMessage(null);
    try {
      const result = await exportRouteDiagnosticsSession();
      await refreshDiagnosticsStatus();
      setDiagnosticsMessage(`已匯出 ${result.eventCount} 筆事件：${result.fileName}`);
    } catch (error) {
      setDiagnosticsMessage(error instanceof Error ? error.message : "無法匯出診斷紀錄。");
    } finally {
      setDiagnosticsBusy(false);
    }
  };

  const handleClearDiagnostics = async () => {
    setDiagnosticsBusy(true);
    setDiagnosticsMessage(null);
    try {
      await clearRouteDiagnosticsData();
      await refreshDiagnosticsStatus();
      setDiagnosticsMessage("本機診斷紀錄已清除。");
    } catch (error) {
      setDiagnosticsMessage(error instanceof Error ? error.message : "無法清除診斷紀錄。");
    } finally {
      setDiagnosticsBusy(false);
    }
  };

  const handleCopyPwaDiagnostics = async () => {
    setPwaDiagnosticsBusy(true);
    setPwaDiagnosticsMessage(null);
    try {
      const copied = await onCopyPwaDiagnostics();
      setPwaDiagnosticsMessage(
        copied
          ? "PWA 更新診斷已複製，可貼到對話中分析。"
          : "無法複製 PWA 更新診斷，請確認瀏覽器允許剪貼簿存取。",
      );
    } catch (error) {
      setPwaDiagnosticsMessage(error instanceof Error ? error.message : "無法複製 PWA 更新診斷。");
    } finally {
      setPwaDiagnosticsBusy(false);
    }
  };

  if (!isOpen) return null;

  const historyItems = VERSION_HISTORY.filter(
    (item) => item.version !== currentVersion,
  );
  const recentHistoryItems = historyItems.slice(0, 2);
  const visibleHistoryItems = isHistoryOpen
    ? historyItems
    : recentHistoryItems;

  const handleClose = () => {
    setIsHistoryOpen(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/40 px-4 sm:items-center">
      <div className="max-h-[86vh] w-full max-w-md overflow-hidden rounded-t-xl border border-slate-200 bg-white shadow-2xl sm:rounded-xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div className="flex items-center gap-2">
            {isHistoryOpen ? (
              <button
                type="button"
                onClick={() => setIsHistoryOpen(false)}
                aria-label="返回版本資訊"
                title="返回"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200"
              >
                <ArrowLeft size={17} />
              </button>
            ) : (
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                <History size={17} />
              </span>
            )}
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {isHistoryOpen ? "完整版本歷史" : "版本資訊"}
              </h2>
              {!isHistoryOpen && (
                <p className="text-xs text-slate-500">Travel Companion v{currentVersion}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="關閉版本資訊"
            title="關閉"
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X size={16} />
          </button>
        </div>

        <div className="max-h-[calc(86vh-60px)] overflow-y-auto px-4 py-4">
          {!isHistoryOpen && (
            <>
              <div className="rounded-lg border border-emerald-100 bg-emerald-50 p-3">
                <div className="grid grid-cols-[72px_1fr] gap-x-3 gap-y-1 text-sm">
                  <span className="font-semibold text-emerald-700">目前版本：</span>
                  <span className="font-bold text-slate-900">{currentVersion}</span>
                  <span className="font-semibold text-emerald-700">發布日期：</span>
                  <span className="font-bold text-slate-900">{releaseDate}</span>
                  <span className="font-semibold text-emerald-700">更新方式：</span>
                  <span className="font-bold text-slate-900">
                    {isMandatoryRelease ? "必要更新" : "一般更新"}
                  </span>
                </div>
              </div>

              <section className="mt-4">
                <h3 className="mb-2 text-sm font-bold text-slate-800">本次更新內容</h3>
                <ul className="space-y-1 text-sm leading-relaxed text-slate-600">
                  {releaseNotes.map((note) => (
                    <li key={note} className="flex gap-2">
                      <span className="text-emerald-600">•</span>
                      <span>{note}</span>
                    </li>
                  ))}
                </ul>
              </section>
              {canUseDiagnostics && (
                <section className="mt-4 rounded-xl border border-sky-200 bg-sky-50 p-3">
                  <div className="flex items-center gap-2">
                    <Copy size={16} className="text-sky-700" />
                    <h3 className="text-sm font-bold text-sky-900">PWA 更新診斷</h3>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-sky-900/80">
                    更新接管事件會自動記錄在此裝置，不需要先啟動追蹤。可隨時複製目前保存的記錄與版本標記。
                  </p>
                  <button
                    type="button"
                    disabled={pwaDiagnosticsBusy}
                    onClick={() => void handleCopyPwaDiagnostics()}
                    className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-sky-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50"
                  >
                    <Copy size={14} /> 複製 PWA 更新診斷
                  </button>
                  {pwaDiagnosticsMessage && (
                    <p className="mt-2 break-all text-xs text-slate-700" role="status">{pwaDiagnosticsMessage}</p>
                  )}
                </section>
              )}
              {canUseDiagnostics && (
                <section className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3">
                  <div className="flex items-center gap-2">
                    <Bug size={16} className="text-amber-700" />
                    <h3 className="text-sm font-bold text-amber-900">BUG 診斷</h3>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-amber-900/80">
                    診斷資料只儲存在此裝置，不會上傳。開始後照常重現問題，停止追蹤後再另行匯出 JSON 交給 Agent。
                  </p>
                  {diagnosticsStatus && (
                    <p className="mt-2 text-xs text-slate-600">
                      {diagnosticsStatus.active ? "追蹤中" : diagnosticsStatus.sessionId ? "已有可匯出的紀錄" : "尚未開始"}
                      {diagnosticsStatus.sessionId && ` · ${diagnosticsStatus.eventCount.toLocaleString()} 筆事件`}
                      {diagnosticsStatus.truncated && " · 已達記錄上限"}
                    </p>
                  )}
                  {!diagnosticsStatus ? (
                    <p className="mt-3 text-xs text-slate-500">正在檢查本機診斷儲存…</p>
                  ) : !diagnosticsStatus.available ? (
                    <p className="mt-3 text-xs text-rose-700">此瀏覽器無法使用本機診斷儲存。</p>
                  ) : diagnosticsStatus.active ? (
                    <button
                      type="button"
                      disabled={diagnosticsBusy}
                      onClick={() => void handleStopDiagnostics()}
                      className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-amber-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50"
                    >
                      <Square size={15} /> 停止追蹤
                    </button>
                  ) : diagnosticsStatus.sessionId ? (
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        disabled={diagnosticsBusy}
                        onClick={() => void handleExportDiagnostics()}
                        className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-amber-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
                      >
                        <Download size={14} /> 匯出 JSON
                      </button>
                      <button
                        type="button"
                        disabled={diagnosticsBusy}
                        onClick={() => void handleClearDiagnostics()}
                        className="flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-50"
                      >
                        <Trash2 size={14} /> 清除本機診斷資料
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={diagnosticsBusy}
                      onClick={() => void handleStartDiagnostics()}
                      className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-amber-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50"
                    >
                      <Play size={15} /> 開始追蹤
                    </button>
                  )}
                  {diagnosticsMessage && (
                    <p className="mt-2 break-all text-xs text-slate-700" role="status">{diagnosticsMessage}</p>
                  )}
                </section>
              )}
            </>
          )}

          <section className={isHistoryOpen ? "" : "mt-5"}>
            {!isHistoryOpen && (
              <h3 className="mb-2 text-sm font-bold text-slate-800">近期版本</h3>
            )}
            <div className="space-y-3">
              {visibleHistoryItems.map((item) => (
                <article
                  key={item.version}
                  className="rounded-lg border border-slate-200 bg-white p-3"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">v{item.version}</h4>
                      <p className="text-xs text-slate-400">{item.date}</p>
                    </div>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                      {item.isMandatoryRelease ? "必要更新" : "一般更新"}
                    </span>
                  </div>
                  <ul className="space-y-1 text-xs leading-relaxed text-slate-600">
                    {item.notes.map((note) => (
                      <li key={note} className="flex gap-2">
                        <span className="text-slate-400">•</span>
                        <span>{note}</span>
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
            {!isHistoryOpen && historyItems.length > recentHistoryItems.length && (
              <button
                type="button"
                onClick={() => setIsHistoryOpen(true)}
                className="mt-3 w-full rounded-lg px-3 py-2 text-sm font-bold text-emerald-700 hover:bg-emerald-50"
              >
                查看完整版本歷史
              </button>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
