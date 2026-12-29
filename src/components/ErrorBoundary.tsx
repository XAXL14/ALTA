import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Download, RotateCcw, ShieldAlert, Trash2 } from 'lucide-react';
import { exportRawDatabaseJSON, safeResetDatabase } from '@/db/importGatekeeper';
import { diagnostics } from '@/utils/diagnostics';
import { getTodayISO } from '@/utils/jalaliDate';

interface ErrorBoundaryProps {
  scope?: 'root' | 'view';
  resetKey?: string | number;
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  confirmReset: boolean;
  busy: boolean;
}

export class AppErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    confirmReset: false,
    busy: false
  };

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error?.message || 'خطای غیرمنتظره در رندر رابط کاربری رخ داد.'
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    diagnostics.recordError(`${error.message} ${info.componentStack?.slice(0, 180) ?? ''}`);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '', confirmReset: false, busy: false });
    }
  }

  private handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '', confirmReset: false });
    if (this.props.scope === 'root') {
      window.location.reload();
    }
  };

  private handleDownloadRawBackup = async () => {
    this.setState({ busy: true });
    try {
      const json = await exportRawDatabaseJSON();
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `alta-emergency-backup-${getTodayISO()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // Fall back cleanly if IndexedDB itself is unavailable
    } finally {
      this.setState({ busy: false });
    }
  };

  private handleSafeReset = async () => {
    this.setState({ busy: true });
    try {
      await safeResetDatabase();
      window.location.reload();
    } catch {
      this.setState({ busy: false });
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isRoot = this.props.scope === 'root';

    return (
      <div
        dir="rtl"
        lang="fa"
        role="alert"
        className={
          isRoot
            ? 'min-h-screen bg-[#0B0C10] text-[#F5F7FA] flex items-center justify-center p-4'
            : 'rounded-2xl bento-card p-6 sm:p-8 flex flex-col items-center justify-center text-center min-h-[300px]'
        }
      >
        <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#12141A] p-6 flex flex-col gap-4 shadow-xl text-start">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-bold text-[#F5F7FA]">
                {isRoot ? 'بازیابی امن ALTA پس از خطای غیرمنتظره' : 'نمایش این بخش انجام نشد.'}
              </h2>
              <p className="text-xs text-[#9AA3B2] mt-1 leading-relaxed">
                داده‌های شما در حافظهٔ محلی محفوظ است. می‌توانید بدون از دست رفتن اطلاعات، نمای فعلی را دوباره بارگذاری یا نسخهٔ پشتیبان خام دریافت کنید.
              </p>
            </div>
          </div>

          <div dir="ltr" className="rounded-xl bg-[#0B0C10] border border-white/8 px-3 py-2.5 text-xs text-rose-300 font-mono break-words flex items-start gap-2 text-start">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
            <span>{this.state.errorMessage}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={this.state.busy}
              onClick={this.handleRetry}
              className="h-9 px-3.5 rounded-lg bg-[#3B82F6] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:brightness-110 cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>تلاش دوباره</span>
            </button>

            <button
              type="button"
              disabled={this.state.busy}
              onClick={() => void this.handleDownloadRawBackup()}
              className="h-9 px-3.5 rounded-lg bg-[#1A1D26] border border-white/10 text-[#F5F7FA] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#222632] cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>دریافت پشتیبان خام</span>
            </button>

            <button
              type="button"
              disabled={this.state.busy}
              onClick={() => this.setState({ confirmReset: true })}
              className="h-9 px-3.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-rose-500/25 cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>بازنشانی پایگاه‌داده</span>
            </button>
          </div>

          {this.state.confirmReset && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-rose-200 leading-relaxed">
                همهٔ جدول‌های پایگاه‌داده بازنشانی می‌شوند و این کار برگشت‌پذیر نیست. پیش از ادامه نسخهٔ پشتیبان خام را دریافت کنید. بازنشانی انجام شود؟
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={this.state.busy}
                  onClick={() => void this.handleSafeReset()}
                  className="h-8 px-3 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer hover:bg-rose-500"
                >
                  بازنشانی داده‌ها
                </button>
                <button
                  type="button"
                  onClick={() => this.setState({ confirmReset: false })}
                  className="h-8 px-3 rounded-lg bg-transparent text-[#9AA3B2] text-xs cursor-pointer hover:text-white"
                >
                  انصراف
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }
}
