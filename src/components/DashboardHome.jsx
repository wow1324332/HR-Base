// src/components/DashboardHome.jsx
import React from 'react';
import {
  Clock,
  CheckCircle,
  UploadCloud,
  ArrowRight,
  Building2,
  FileText,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
} from 'lucide-react';
import { ROLES, BRANCH_LIST } from '../constants';

export default function DashboardHome({
  user,
  scopedRequests,
  pendingCount,
  completedCount,
  onNavigate,
}) {
  const isMaster = user.role === ROLES.MASTER;
  const recentList = scopedRequests.slice(0, 5);

  const now = new Date();
  const todayYmd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(now.getDate()).padStart(2, '0')}`;

  const pendingWithDesired = (scopedRequests || []).filter(
    (r) => r.status === 'PENDING' && r.desiredDate
  );

  const overdueTasks = pendingWithDesired
    .filter((r) => r.desiredDate < todayYmd)
    .sort((a, b) => a.desiredDate.localeCompare(b.desiredDate));

  const todayTasks = pendingWithDesired.filter(
    (r) => r.desiredDate === todayYmd
  );

  const getOverdueDays = (ymd) => {
    const targetMs = new Date(`${ymd}T00:00:00`).getTime();
    const todayMs = new Date(`${todayYmd}T00:00:00`).getTime();
    return Math.abs(Math.round((targetMs - todayMs) / (1000 * 60 * 60 * 24)));
  };

  return (
    <div className="bg-[#DCE5F2] rounded-2xl border border-slate-300 shadow-[0_10px_28px_-8px_rgba(11,30,59,0.18)] overflow-hidden">
      {/* 상단 다크 네이비 환영 컨트롤 헤더 */}
      <div className="p-5 sm:p-6 bg-gradient-to-r from-[#0B1E3B] via-[#102A52] to-[#17376E] text-white border-b border-blue-950 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[11px] text-sky-300 font-extrabold">
            <Building2 className="w-3 h-3" />
            {user.branch}
          </span>
          <h2 className="text-lg sm:text-xl font-extrabold text-white tracking-tight mt-1.5">
            안녕하세요, {user.name}님
          </h2>
          <p className="text-xs text-blue-200/85 mt-0.5">
            {isMaster
              ? `현재 승인 및 파일 등록을 기다리는 문서 요청이 ${pendingCount}건 있습니다.`
              : `발급 완료되어 다운로드 가능한 문서가 ${completedCount}건 있습니다.`}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('req-active')}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-500 hover:bg-blue-400 text-white text-xs font-extrabold shadow-sm transition cursor-pointer shrink-0 self-start sm:self-auto"
        >
          <span>{isMaster ? '대기 문서 처리하러 가기' : '문서 신청 · 수령 메뉴 이동'}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* 베젤 내부 콘텐츠 영역 */}
      <div className="p-3 sm:p-4 space-y-4">
        {/* MASTER 전용: 기한 경과 미처리 알림(핑크 경고) & 오늘 마감 브리핑(블루 톤온톤) */}
        {isMaster &&
          (overdueTasks.length === 0 && todayTasks.length === 0 ? (
            <div className="bg-white border border-slate-400/80 rounded-xl px-4 py-3 shadow-2xs flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-6 h-6 rounded-lg bg-[#DBEAFE] text-[#1D4ED8] flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                </div>
                <p className="text-xs font-extrabold text-[#0B1E3B]">
                  오늘 마감 예정이거나 처리 기한이 지난 긴급 문서 요청이 없습니다.
                </p>
              </div>
              <span className="text-[11px] font-bold text-slate-500 shrink-0">
                기준일 {todayYmd.replace(/-/g, '.')}
              </span>
            </div>
          ) : (
            <div
              className={`grid grid-cols-1 ${
                overdueTasks.length > 0 && todayTasks.length > 0 ? 'lg:grid-cols-2' : ''
              } gap-3.5`}
            >
              {/* 1. 기한이 지난 미처리 요청 (핑크·로즈 경고 톤 유지) */}
              {overdueTasks.length > 0 && (
                <div className="p-4 rounded-xl bg-rose-50/95 border border-rose-300 shadow-sm space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-lg bg-rose-600 text-white flex items-center justify-center shrink-0">
                        <AlertTriangle className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-xs font-extrabold text-rose-950">
                          희망 기한이 지난 미처리 요청
                        </h3>
                        <p className="text-[11px] text-rose-700 font-semibold">
                          우선 확인이 필요한 지연 문서 {overdueTasks.length}건
                        </p>
                      </div>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-rose-600 text-white text-[11px] font-extrabold shrink-0">
                      지연 {overdueTasks.length}건
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {overdueTasks.map((item) => (
                      <div
                        key={item.id}
                        onClick={() => onNavigate('req-active')}
                        className="px-3 py-2 rounded-lg bg-white hover:bg-rose-100/60 border border-rose-200/90 flex items-center justify-between gap-2 cursor-pointer transition shadow-2xs group"
                      >
                        <div className="flex items-center gap-2 min-w-0 text-xs">
                          <span className="px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-900 text-[10px] font-extrabold shrink-0">
                            {item.branch}
                          </span>
                          <strong className="font-extrabold text-slate-900 group-hover:text-rose-700 truncate">
                            {item.targetName}
                          </strong>
                          <span className="text-slate-500 text-[11px] truncate">
                            · {item.docType}
                          </span>
                        </div>
                        <span className="text-[11px] font-extrabold text-rose-600 shrink-0">
                          {item.desiredDate.slice(5).replace('-', '.')} 희망 (
                          {getOverdueDays(item.desiredDate)}일 지연) →
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 2. 오늘까지 희망 처리일인 요청 (블루 톤온톤) */}
              {todayTasks.length > 0 && (
                <div className="p-4 rounded-xl bg-white border border-blue-400/80 shadow-sm space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-lg bg-[#2563EB] text-white flex items-center justify-center shrink-0">
                        <CalendarClock className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-xs font-extrabold text-[#0B1E3B]">
                          오늘 마감 예정인 문서 요청
                        </h3>
                        <p className="text-[11px] text-blue-700 font-semibold">
                          오늘({todayYmd.slice(5).replace('-', '.')}) 희망 마감 문서 {todayTasks.length}건
                        </p>
                      </div>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#2563EB] text-white text-[11px] font-extrabold shrink-0">
                      오늘 {todayTasks.length}건
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {todayTasks.map((item) => (
                      <div
                        key={item.id}
                        onClick={() => onNavigate('req-active')}
                        className="px-3 py-2 rounded-lg bg-blue-50/70 hover:bg-blue-100/70 border border-blue-200 flex items-center justify-between gap-2 cursor-pointer transition group"
                      >
                        <div className="flex items-center gap-2 min-w-0 text-xs">
                          <span className="px-1.5 py-0.5 rounded bg-white border border-blue-200 text-[#0B1E3B] text-[10px] font-extrabold shrink-0">
                            {item.branch}
                          </span>
                          <strong className="font-extrabold text-[#0B1E3B] group-hover:text-blue-700 truncate">
                            {item.targetName}
                          </strong>
                          <span className="text-slate-600 text-[11px] truncate">
                            · {item.docType}
                          </span>
                        </div>
                        <span className="text-[11px] font-extrabold text-blue-700 shrink-0">
                          오늘 마감 처리 →
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}

        {/* 핵심 지표 KPI 카드 3종 (네이비·블루 명도 대비) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div
            onClick={() => onNavigate('req-active')}
            className="bg-white hover:bg-blue-50/40 p-4 rounded-xl border border-slate-400/80 shadow-sm transition cursor-pointer"
          >
            <div className="flex items-center justify-between text-xs font-extrabold text-slate-600">
              <span>{isMaster ? '전 사업장 승인 대기' : '승인 · 발급 대기중'}</span>
              <div className="w-7 h-7 rounded-lg bg-[#2563EB] text-white flex items-center justify-center">
                <Clock className="w-3.5 h-3.5" />
              </div>
            </div>
            <p className="text-2xl font-extrabold text-[#0B1E3B] mt-2">
              {pendingCount}건
            </p>
          </div>

          <div
            onClick={() => onNavigate('req-history')}
            className="bg-white hover:bg-blue-50/40 p-4 rounded-xl border border-slate-400/80 shadow-sm transition cursor-pointer"
          >
            <div className="flex items-center justify-between text-xs font-extrabold text-slate-600">
              <span>{isMaster ? '발급 완료 처리' : '발급 완료 (다운로드)'}</span>
              <div className="w-7 h-7 rounded-lg bg-[#DBEAFE] text-[#1D4ED8] flex items-center justify-center">
                {isMaster ? (
                  <UploadCloud className="w-3.5 h-3.5" />
                ) : (
                  <CheckCircle className="w-3.5 h-3.5" />
                )}
              </div>
            </div>
            <p className="text-2xl font-extrabold text-[#2563EB] mt-2">
              {completedCount}건
            </p>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-400/80 shadow-sm">
            <div className="flex items-center justify-between text-xs font-extrabold text-slate-600">
              <span>누적 요청 건수</span>
              <div className="w-7 h-7 rounded-lg bg-[#0B1E3B] text-sky-300 flex items-center justify-center">
                <FileText className="w-3.5 h-3.5" />
              </div>
            </div>
            <p className="text-2xl font-extrabold text-[#0B1E3B] mt-2">
              {scopedRequests.length}건
            </p>
          </div>
        </div>

        {/* MASTER 전용: 사업장별 대기 현황 카드 */}
        {isMaster && (
          <div className="bg-white rounded-xl border border-slate-400/80 shadow-sm overflow-hidden">
            <div className="px-4 py-2.5 bg-[#132C52] text-white border-b border-slate-400/80 flex items-center justify-between text-xs font-extrabold select-none">
              <span>사업장별 문서 대기 현황</span>
              <span className="text-[11px] text-blue-200 font-semibold">
                클릭 시 접수 화면 이동
              </span>
            </div>

            <div className="p-3.5 bg-slate-100/90 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {BRANCH_LIST.map((branchName) => {
                const cnt = scopedRequests.filter(
                  (r) => r.branch === branchName && r.status === 'PENDING'
                ).length;
                return (
                  <div
                    key={branchName}
                    onClick={() => onNavigate('req-active')}
                    className="px-3.5 py-3 rounded-xl bg-white hover:bg-blue-50/70 border border-slate-300 flex items-center justify-between shadow-2xs transition cursor-pointer"
                  >
                    <div className="flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-blue-600" />
                      <span className="text-xs font-extrabold text-[#0B1E3B]">
                        {branchName}
                      </span>
                    </div>
                    <span
                      className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-md ${
                        cnt > 0
                          ? 'bg-[#2563EB] text-white shadow-2xs'
                          : 'bg-slate-100 border border-slate-300 text-slate-500'
                      }`}
                    >
                      대기 {cnt}건
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 최근 요청 내역 5건 미니 브리핑 카드 */}
        <div className="bg-white rounded-xl border border-slate-400/80 shadow-sm overflow-hidden">
          <div className="px-4 py-2.5 bg-[#132C52] text-white border-b border-slate-400/80 flex items-center justify-between text-xs font-extrabold select-none">
            <span>최근 문서 요청 현황 (최신 5건)</span>
            <button
              type="button"
              onClick={() => onNavigate('req-active')}
              className="text-[11px] font-extrabold text-sky-300 hover:text-white transition cursor-pointer"
            >
              전체 내역 보기 →
            </button>
          </div>

          <div className="bg-slate-100/90">
            {recentList.length === 0 ? (
              <div className="py-12 text-center text-xs font-semibold text-slate-400">
                아직 등록된 문서 요청 내역이 없습니다.
              </div>
            ) : (
              recentList.map((req) => {
                const isOverdue =
                  req.status === 'PENDING' && req.desiredDate && req.desiredDate < todayYmd;

                return (
                  <div
                    key={req.id}
                    onClick={() =>
                      onNavigate(req.status === 'COMPLETED' ? 'req-history' : 'req-active')
                    }
                    className={`px-4 py-3 flex items-center justify-between gap-2 text-xs border-b border-slate-300/90 cursor-pointer transition group ${
                      isOverdue
                        ? 'bg-rose-50/60 hover:bg-rose-100/60'
                        : req.status === 'PENDING'
                        ? 'bg-white hover:bg-blue-50/50'
                        : 'bg-slate-50/90 hover:bg-blue-50/40'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-300 text-[#0B1E3B] text-[11px] font-extrabold shrink-0">
                        {req.branch}
                      </span>
                      <span className="font-extrabold text-[#0B1E3B] group-hover:text-blue-700 truncate">
                        {req.docType} · {req.targetName}
                      </span>
                      {req.status === 'PENDING' && req.desiredDate && (
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold shrink-0 ${
                            isOverdue
                              ? 'bg-rose-600 text-white'
                              : req.desiredDate === todayYmd
                              ? 'bg-[#1D4ED8] text-white'
                              : 'bg-[#DBEAFE] text-[#0B1E3B] border border-[#93C5FD]'
                          }`}
                        >
                          {req.desiredDate.slice(5).replace('-', '.')} 희망
                        </span>
                      )}
                    </div>

                    <span
                      className={`px-2.5 py-0.5 rounded-md text-[11px] font-extrabold shrink-0 ${
                        req.status === 'COMPLETED'
                          ? 'bg-[#DBEAFE] text-[#1E3A8A] border border-[#93C5FD]'
                          : req.status === 'REJECTED'
                          ? 'bg-[#071429] text-sky-200 ring-1 ring-blue-400/40'
                          : 'bg-[#2563EB] text-white shadow-2xs'
                      }`}
                    >
                      {req.status === 'COMPLETED'
                        ? '발급완료'
                        : req.status === 'REJECTED'
                        ? '반려됨'
                        : '대기중'}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
