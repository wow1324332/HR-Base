// src/components/UserApprovalBoard.jsx
import React, { useState } from 'react';
import { doc, updateDoc, deleteDoc } from 'firebase/firestore';
import {
  UserCheck,
  Clock,
  CheckCircle2,
  Building2,
  Trash2,
  RotateCcw,
  Users,
} from 'lucide-react';
import { db } from '../firebaseConfig';

export default function UserApprovalBoard({ memberUsers }) {
  const [filter, setFilter] = useState('PENDING'); // 'ALL' | 'PENDING' | 'APPROVED'

  // 가입 승인 처리
  const handleApprove = async (targetUser) => {
    try {
      await updateDoc(doc(db, 'hr_users', targetUser.id), {
        status: 'APPROVED',
        approvedAtClient: Date.now(),
      });
    } catch (err) {
      console.error(err);
      alert('승인 처리 중 오류가 발생했습니다.');
    }
  };

  // 승인 취소 (다시 대기 상태로 전환)
  const handleRevoke = async (targetUser) => {
    if (!window.confirm(`${targetUser.name}님의 계정 권한을 대기 상태로 전환하시겠습니까?`)) return;
    try {
      await updateDoc(doc(db, 'hr_users', targetUser.id), {
        status: 'PENDING',
      });
    } catch (err) {
      console.error(err);
    }
  };

  // 신청 거절 및 계정 삭제
  const handleDelete = async (targetUser) => {
    const msg =
      targetUser.status === 'PENDING'
        ? `${targetUser.name} (${targetUser.empNo}) 가입 신청을 거절 및 삭제하시겠습니까?`
        : `${targetUser.name} (${targetUser.empNo}) 계정을 완전히 삭제하시겠습니까?`;
    if (!window.confirm(msg)) return;

    try {
      await deleteDoc(doc(db, 'hr_users', targetUser.id));
    } catch (err) {
      console.error(err);
    }
  };

  const filteredUsers = memberUsers.filter((u) => {
    if (filter === 'PENDING') return u.status === 'PENDING';
    if (filter === 'APPROVED') return u.status === 'APPROVED';
    return true;
  });

  const formatDate = (createdAt) => {
    if (!createdAt) return '방금 전';
    const ms = createdAt?.toMillis ? createdAt.toMillis() : createdAt;
    const d = new Date(ms);
    if (isNaN(d.getTime())) return '방금 전';
    return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(
      d.getMinutes()
    ).padStart(2, '0')}`;
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
    {/* 상단 헤더 & 필터 탭 */}
      <div className="p-5 bg-gradient-to-r from-blue-50/90 via-blue-50/50 to-indigo-50/70 border-b border-blue-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-extrabold text-[#0B1E3B] flex items-center gap-2">
            사업장 MEMBER 계정 승인 관리
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            로그인 화면에서 접수된 사업장 HR 담당자 계정을 검토하고 접속 권한을 승인합니다.
          </p>
        </div>

        <div className="flex bg-blue-950/10 p-1 rounded-xl text-xs font-bold self-start sm:self-auto">
          {[
            { key: 'ALL', label: `전체 (${memberUsers.length})` },
            {
              key: 'PENDING',
              label: `승인대기 (${memberUsers.filter((u) => u.status === 'PENDING').length})`,
            },
            {
              key: 'APPROVED',
              label: `활성계정 (${memberUsers.filter((u) => u.status === 'APPROVED').length})`,
            },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                filter === tab.key
                  ? 'bg-white text-[#0B1E3B] shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* 계정 목록 */}
      <div className="p-5 space-y-3 min-h-[360px]">
        {filteredUsers.length === 0 ? (
          <div className="py-20 text-center px-4">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
              <Users className="w-6 h-6" />
            </div>
            <p className="text-sm font-bold text-slate-700">표시할 계정 내역이 없습니다.</p>
            <p className="text-xs text-slate-400 mt-1">
              로그인 화면의 [계정 신청] 탭에서 신청을 넣으면 이곳에 실시간으로 표시됩니다.
            </p>
          </div>
        ) : (
          filteredUsers.map((item) => {
            const isPending = item.status === 'PENDING';
            return (
              <div
                key={item.id}
                className="p-4 rounded-xl bg-slate-200/75 hover:bg-slate-200 transition flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                {/* 좌측 신청 계정 정보 */}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {isPending ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-50 text-amber-700 border border-amber-200">
                        <Clock className="w-3 h-3" /> 승인 대기중
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <CheckCircle2 className="w-3 h-3" /> 승인 완료 (활성)
                      </span>
                    )}

                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0B1E3B] bg-white border border-slate-200/80 px-2 py-0.5 rounded-md">
                      <Building2 className="w-3 h-3 text-blue-600" />
                      {item.branch}
                    </span>

                    <span className="text-sm font-extrabold text-slate-900">
                      {item.name}
                    </span>
                  </div>

                  <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                    <span>
                      신청 ID: <strong className="text-slate-800">{item.empNo}</strong>
                    </span>
                    <span>·</span>
                    <span>권한: {item.role || 'MEMBER'}</span>
                    <span>·</span>
                    <span>신청일시: {formatDate(item.createdAt)}</span>
                  </div>
                </div>

                {/* 우측 승인/관리 버튼 */}
                <div className="flex items-center gap-2 shrink-0">
                  {isPending ? (
                    <button
                      type="button"
                      onClick={() => handleApprove(item)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition cursor-pointer"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>가입 승인</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleRevoke(item)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-amber-50 hover:text-amber-700 text-slate-600 text-xs font-semibold transition cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>대기 전환</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleDelete(item)}
                    title={isPending ? '신청 거절 및 삭제' : '계정 삭제'}
                    className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
