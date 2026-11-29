// src/components/DashboardHome.jsx
import React from 'react';
import {
  Clock,
  CheckCircle,
  UploadCloud,
  ArrowRight,
  Building2,
  FileText,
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
                <div className="flex items-center gap-2.5 truncate">
                  <span className="font-bold text-slate-500">[{req.branch}]</span>
                  <span className="font-extrabold text-slate-900">
                    {req.docType} - {req.targetName}
                  </span>
                  <span className="text-slate-400 hidden sm:inline">
                    ({req.purpose})
                  </span>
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
