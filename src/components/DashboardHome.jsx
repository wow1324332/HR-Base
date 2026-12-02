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
    <div className="space-y-6">
      {/* 환영 배너 */}
      <div className="bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] rounded-2xl p-6 text-white shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs text-blue-200 font-semibold">{user.branch}</p>
          <h2 className="text-xl font-extrabold mt-0.5">
            안녕하세요, {user.name}님
          </h2>
          <p className="text-xs text-blue-100/80 mt-1">
            {isMaster
              ? `현재 승인 및 파일 등록을 기다리는 문서 요청이 ${pendingCount}건 있습니다.`
              : `발급 완료되어 다운로드 가능한 문서가 ${completedCount}건 있습니다.`}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('req-active')}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-[#0B1E3B] hover:bg-blue-50 text-xs font-extrabold shadow-sm transition cursor-pointer shrink-0"
        >
          <span>{isMaster ? '대기 문서 처리하러 가기' : '문서 신청 · 수령 메뉴 이동'}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* MASTER 전용: 기한 경과 미처리 알림 & 오늘 해야 할 일 브리핑 */}
      {isMaster && (
        overdueTasks.length === 0 && todayTasks.length === 0 ? (
          <div className="bg-emerald-50/80 border border-emerald-200/90 rounded-2xl px-5 py-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <p className="text-xs font-extrabold text-emerald-950">
                오늘 마감 예정이거나 처리 기한이 지난 긴급 문서 요청이 없습니다.
              </p>
            </div>
            <span className="text-[11px] font-bold text-emerald-700 shrink-0">
              기준일 {todayYmd.replace(/-/g, '.')}
            </span>
          </div>
        ) : (
          <div
            className={`grid grid-cols-1 ${
              overdueTasks.length > 0 && todayTasks.length > 0 ? 'lg:grid-cols-2' : ''
            } gap-4`}
          >
            {/* 1. 기한이 지난 미처리 요청 */}
            {overdueTasks.length > 0 && (
              <div className="bg-white rounded-2xl border border-rose-200 shadow-sm overflow-hidden">
                <div className="px-5 py-3.5 bg-rose-50/90 border-b border-rose-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-rose-600 text-white flex items-center justify-center shrink-0">
                      <AlertTriangle className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-xs font-extrabold text-rose-950">
                        아직 처리하지 않은 일들이 있어요
                      </h3>
                      <p className="text-[11px] text-rose-700 font-semibold">
                        희망 처리 기한이 지난 요청 {overdueTasks.length}건
                      </p>
                    </div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-rose-600 text-white text-[11px] font-extrabold shrink-0">
                    지연 {overdueTasks.length}건
                  </span>
                </div>

                <div className="p-3.5 space-y-2">
                  {overdueTasks.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => onNavigate('req-active')}
                      className="px-3.5 py-2.5 rounded-xl bg-rose-50/40 hover:bg-rose-100/60 border border-rose-200/70 flex items-center justify-between gap-2 cursor-pointer transition group"
                    >
                      <div className="flex items-center gap-2 min-w-0 text-xs">
                        <span className="px-2 py-0.5 rounded-md bg-white border border-rose-200 text-[#0B1E3B] text-[11px] font-extrabold shrink-0">
                          {item.branch}
                        </span>
                        <strong className="font-extrabold text-slate-900 group-hover:text-rose-700 truncate">
                          {item.targetName}
                        </strong>
                        <span className="text-slate-500 text-[11px] truncate">
                          · {item.docType}
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-rose-600 shrink-0">
                        {item.desiredDate.slice(5).replace('-', '.')} 희망 ({getOverdueDays(item.desiredDate)}일 지남) →
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 2. 오늘까지 희망 처리일인 요청 (오늘 해야 할 일) */}
            {todayTasks.length > 0 && (
              <div className="bg-white rounded-2xl border border-amber-200 shadow-sm overflow-hidden">
                <div className="px-5 py-3.5 bg-amber-50/90 border-b border-amber-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-amber-500 text-white flex items-center justify-center shrink-0">
                      <CalendarClock className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-xs font-extrabold text-slate-900">
                        오늘까지 처리해야 할 일
                      </h3>
                      <p className="text-[11px] text-amber-800 font-semibold">
                        오늘({todayYmd.slice(5).replace('-', '.')}) 희망 마감 문서 요청 {todayTasks.length}건
                      </p>
                    </div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-500 text-white text-[11px] font-extrabold shrink-0">
                    오늘 {todayTasks.length}건
                  </span>
                </div>

                <div className="p-3.5 space-y-2">
                  {todayTasks.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => onNavigate('req-active')}
                      className="px-3.5 py-2.5 rounded-xl bg-amber-50/40 hover:bg-amber-100/60 border border-amber-200/80 flex items-center justify-between gap-2 cursor-pointer transition group"
                    >
                      <div className="flex items-center gap-2 min-w-0 text-xs">
                        <span className="px-2 py-0.5 rounded-md bg-white border border-amber-200 text-[#0B1E3B] text-[11px] font-extrabold shrink-0">
                          {item.branch}
                        </span>
                        <strong className="font-extrabold text-slate-900 group-hover:text-amber-800 truncate">
                          {item.targetName}
                        </strong>
                        <span className="text-slate-500 text-[11px] truncate">
                          · {item.docType}
                        </span>
                      </div>
                      <span className="text-[11px] font-extrabold text-amber-700 shrink-0">
                        오늘 마감 처리하기 →
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )
      )}

      {/* 핵심 지표 카드 3종 */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>{isMaster ? '전 사업장 승인 대기' : '승인 · 발급 대기중'}</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-extrabold text-[#0B1E3B] mt-2">
            {pendingCount}건
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>{isMaster ? '발급 완료 처리' : '발급 완료 (다운로드 가능)'}</span>
            {isMaster ? (
              <UploadCloud className="w-4 h-4 text-blue-600" />
            ) : (
              <CheckCircle className="w-4 h-4 text-emerald-600" />
            )}
          </div>
          <p className="text-2xl font-extrabold text-blue-600 mt-2">
            {completedCount}건
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>누적 요청 건수</span>
            <FileText className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-extrabold text-slate-800 mt-2">
            {scopedRequests.length}건
          </p>
        </div>
      </div>

      {/* MASTER 전용: 3개 사업장별 대기 현황 요약 */}
      {isMaster && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5">
          <h3 className="text-sm font-extrabold text-[#0B1E3B] mb-3.5">
            사업장별 대기 현황
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {BRANCH_LIST.map((branchName) => {
              const cnt = scopedRequests.filter(
                (r) => r.branch === branchName && r.status === 'PENDING'
              ).length;
              return (
                <div
                  key={branchName}
                  onClick={() => onNavigate('req-active')}
                  className="p-3.5 rounded-xl bg-slate-50 hover:bg-blue-50/60 border border-slate-200/70 flex items-center justify-between transition cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-blue-600" />
                    <span className="text-xs font-bold text-slate-800">
                      {branchName}
                    </span>
                  </div>
                  <span
                    className={`text-xs font-extrabold px-2 py-0.5 rounded-full ${
                      cnt > 0
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-slate-200/70 text-slate-500'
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

      {/* 최근 요청 내역 5건 미니 브리핑 */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-[#0B1E3B]">
            최근 문서 요청 현황
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('req-active')}
            className="text-xs font-bold text-blue-600 hover:text-blue-800 cursor-pointer"
          >
            전체 내역 보기 →
          </button>
        </div>

        {recentList.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">
            아직 등록된 문서 요청 내역이 없습니다.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {recentList.map((req) => (
              <div
                key={req.id}
                onClick={() => onNavigate(req.status === 'COMPLETED' ? 'req-history' : 'req-active')}
                className="px-5 py-3.5 hover:bg-slate-50 flex items-center justify-between text-xs cursor-pointer transition"
              >
                <div className="flex items-center gap-2 truncate">
                  <span className="font-bold text-slate-500">[{req.branch}]</span>
                  <span className="font-extrabold text-slate-900 truncate">
                    {req.docType} - {req.targetName}
                  </span>
                  {req.status === 'PENDING' && req.desiredDate && (
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold shrink-0 ${
                        req.desiredDate < todayYmd
                          ? 'bg-rose-100 text-rose-700'
                          : req.desiredDate === todayYmd
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {req.desiredDate.slice(5).replace('-', '.')} 희망
                    </span>
                  )}
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                    req.status === 'COMPLETED'
                      ? 'bg-blue-50 text-blue-700'
                      : req.status === 'REJECTED'
                      ? 'bg-rose-50 text-rose-700'
                      : 'bg-amber-50 text-amber-700'
                  }`}
                >
                  {req.status === 'COMPLETED'
                    ? '발급 완료'
                    : req.status === 'REJECTED'
                    ? '반려됨'
                    : '대기중'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
