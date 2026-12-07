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
  X,
} from 'lucide-react';
import { db } from '../firebaseConfig';

export default function UserApprovalBoard({ memberUsers }) {
  const [filter, setFilter] = useState('PENDING'); // 'ALL' | 'PENDING' | 'APPROVED'
  const [confirmModal, setConfirmModal] = useState(null); // { type: 'REVOKE' | 'DELETE', target: user }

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

  // 승인 취소 / 계정 삭제 커스텀 모달 오픈 (시스템 팝업 제거)
  const handleRevoke = (targetUser) => {
    if (!targetUser) return;
    setConfirmModal({ type: 'REVOKE', target: targetUser });
  };

  const handleDelete = (targetUser) => {
    if (!targetUser) return;
    setConfirmModal({ type: 'DELETE', target: targetUser });
  };

  const executeConfirmAction = async () => {
    if (!confirmModal?.target) return;
    const { type, target } = confirmModal;
    try {
      if (type === 'REVOKE') {
        await updateDoc(doc(db, 'hr_users', target.id), {
          status: 'PENDING',
        });
      } else if (type === 'DELETE') {
        await deleteDoc(doc(db, 'hr_users', target.id));
      }
      setConfirmModal(null);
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
    <div className="bg-[#DCE5F2] rounded-2xl border border-slate-300 shadow-[0_10px_28px_-8px_rgba(11,30,59,0.18)] overflow-hidden">
      {/* 상단 다크 네이비 컨트롤 헤더 */}
      <div className="p-5 bg-gradient-to-r from-[#0B1E3B] via-[#102A52] to-[#17376E] text-white border-b border-blue-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base font-extrabold text-white tracking-tight">
              계정 승인 관리
            </h3>
            <span className="px-2 py-0.5 rounded-full bg-white/10 border border-white/15 text-[11px] font-extrabold text-sky-300">
              표시 {filteredUsers.length}건
            </span>
          </div>
          <p className="text-xs text-blue-200/80 mt-0.5">
            로그인 화면에서 접수된 사업장 HR 담당자 계정을 검토하고 접속 권한을 승인합니다.
          </p>
        </div>

        <div className="flex flex-wrap bg-[#071429]/80 border border-white/10 p-1 rounded-xl text-xs font-bold self-start sm:self-auto gap-1">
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
                  ? 'bg-white text-[#0B1E3B] shadow-xs font-extrabold'
                  : 'text-blue-200/80 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* 베젤 내부 및 계정 목록 카드 */}
      <div className="p-3 sm:p-4">
        <div className="bg-white rounded-xl border border-slate-400/80 shadow-sm overflow-hidden">
          {/* 목록 서브 헤더 바 */}
          <div className="px-4 py-2.5 bg-[#132C52] text-white border-b border-slate-400/80 flex items-center justify-between text-xs font-extrabold select-none">
            <span>승인 상태 · 신청 담당자 정보</span>
            <span className="hidden sm:inline text-blue-200">권한 승인 · 관리</span>
          </div>

          {/* 계정 목록 바디 */}
          <div className="bg-slate-100/90 min-h-[360px]">
            {filteredUsers.length === 0 ? (
              <div className="py-20 text-center px-4">
                <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-200/80 text-blue-500 flex items-center justify-center mx-auto mb-3">
                  <Users className="w-6 h-6" />
                </div>
                <p className="text-sm font-bold text-[#0B1E3B]">표시할 계정 내역이 없습니다.</p>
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
                    className={`px-4 py-3.5 transition flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-300/90 ${
                      isPending
                        ? 'bg-white hover:bg-blue-50/50'
                        : 'bg-slate-50/90 hover:bg-blue-50/40'
                    }`}
                  >
                    {/* 좌측 신청 계정 정보 */}
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {isPending ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-extrabold bg-[#2563EB] text-white shadow-2xs shrink-0">
                            <Clock className="w-3 h-3 text-sky-200" /> 승인 대기중
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-extrabold bg-[#DBEAFE] text-[#1E3A8A] border border-[#93C5FD] shrink-0">
                            <CheckCircle2 className="w-3 h-3" /> 승인 완료 (활성)
                          </span>
                        )}

                        <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#0B1E3B] bg-slate-100 border border-slate-300 px-2 py-0.5 rounded-md shrink-0">
                          <Building2 className="w-3 h-3 text-blue-600" />
                          {item.branch}
                        </span>

                        <span className="text-sm font-extrabold text-[#0B1E3B]">
                          {item.name}
                        </span>
                      </div>

                      <div className="text-xs text-slate-500 font-medium flex flex-wrap items-center gap-2">
                        <span>
                          신청 ID: <strong className="font-extrabold text-[#0B1E3B]">{item.empNo}</strong>
                        </span>
                        <span>·</span>
                        <span>권한: {item.role || 'MEMBER'}</span>
                        <span>·</span>
                        <span>신청일시: {formatDate(item.createdAt)}</span>
                      </div>
                    </div>

                    {/* 우측 승인/관리 버튼 */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      {isPending ? (
                        <button
                          type="button"
                          onClick={() => handleApprove(item)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-extrabold shadow-2xs transition cursor-pointer"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>가입 승인</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleRevoke(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-[#0B1E3B] border border-slate-300 hover:border-[#0B1E3B] text-slate-700 hover:text-white text-xs font-extrabold transition cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>대기 전환</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleDelete(item)}
                        title={isPending ? '신청 거절 및 삭제' : '계정 삭제'}
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-[#1E3A8A] border border-slate-300 hover:border-[#1E3A8A] text-slate-600 hover:text-white transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* 커스텀 확인 모달 (대기 전환 / 계정 삭제 통합) */}
      {confirmModal && (
        <div
          onClick={() => setConfirmModal(null)}
          className="fixed inset-0 z-[60] bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#0B1E3B] w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden border border-white/10"
          >
            <div className="px-5 py-4 text-white flex items-center justify-between">
              <h4 className="text-sm font-extrabold flex items-center gap-2">
                {confirmModal.type === 'REVOKE' ? (
                  <>
                    <RotateCcw className="w-4 h-4 text-sky-300" />
                    계정 대기 상태 전환
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4 text-sky-300" />
                    {confirmModal.target.status === 'PENDING'
                      ? '가입 신청 거절 및 삭제'
                      : '계정 영구 삭제'}
                  </>
                )}
              </h4>
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="text-blue-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-100 p-5 space-y-4">
              <div className="p-3.5 rounded-xl bg-white border border-slate-300 space-y-1.5">
                <p className="text-xs font-extrabold text-[#0B1E3B]">
                  [{confirmModal.target.branch}] {confirmModal.target.name} ({confirmModal.target.empNo})
                </p>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  {confirmModal.type === 'REVOKE'
                    ? '해당 담당자의 접속 권한을 일시 제한하고 승인 대기 상태로 전환하시겠습니까?'
                    : confirmModal.target.status === 'PENDING'
                    ? '이 가입 신청을 거절하고 신청 내역을 삭제하시겠습니까?'
                    : '해당 담당자 계정을 완전히 삭제하시겠습니까? 삭제 후에는 복구할 수 없습니다.'}
                </p>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmModal(null)}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={executeConfirmAction}
                  className="px-4 py-2 rounded-xl bg-[#0B1E3B] hover:bg-[#1E3A8A] text-white text-xs font-extrabold shadow-sm cursor-pointer"
                >
                  {confirmModal.type === 'REVOKE' ? '대기 전환하기' : '삭제하기'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
