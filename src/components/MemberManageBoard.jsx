// src/components/MemberManageBoard.jsx
import React, { useState } from 'react';
import { doc, updateDoc, deleteDoc } from 'firebase/firestore';
import {
  Users,
  Building2,
  Pencil,
  RotateCcw,
  Trash2,
  X,
  Search,
  KeyRound,
  CheckCircle2,
  ChevronDown,
  Check,
} from 'lucide-react';
import { db } from '../firebaseConfig';
import { BRANCH_LIST } from '../constants';

export default function MemberManageBoard({ memberUsers }) {
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [searchKeyword, setSearchKeyword] = useState('');

  // 회원 정보 수정 모달 상태
  const [editingUser, setEditingUser] = useState(null);
  const [editForm, setEditForm] = useState({
    name: '',
    branch: BRANCH_LIST[0],
    empNo: '',
    password: '',
  });
  const [saving, setSaving] = useState(false);
  const [isBranchMenuOpen, setIsBranchMenuOpen] = useState(false);
  const [confirmModal, setConfirmModal] = useState(null); // { type: 'SUSPEND' | 'DELETE', target: member }

  // 승인 완료된(APPROVED) 정식 회원만 추출
  const approvedUsers = memberUsers
    .filter((u) => u.status === 'APPROVED')
    .filter((u) => (branchFilter === 'ALL' ? true : u.branch === branchFilter))
    .filter((u) => {
      if (!searchKeyword.trim()) return true;
      const kw = searchKeyword.trim().toLowerCase();
      return (
        u.name?.toLowerCase().includes(kw) ||
        u.empNo?.toLowerCase().includes(kw) ||
        u.branch?.toLowerCase().includes(kw)
      );
    });

  // 수정 모달 열기
  const openEditModal = (target) => {
    setEditingUser(target);
    setEditForm({
      name: target.name || '',
      branch: target.branch || BRANCH_LIST[0],
      empNo: target.empNo || '',
      password: target.password || '',
    });
  };

  // 회원 정보 수정 저장
  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingUser) return;
    if (!editForm.name.trim() || !editForm.empNo.trim() || !editForm.password.trim()) {
      alert('성명, 아이디, 비밀번호를 모두 입력해 주세요.');
      return;
    }

    setSaving(true);
    try {
      await updateDoc(doc(db, 'hr_users', editingUser.id), {
        name: editForm.name.trim(),
        branch: editForm.branch,
        empNo: editForm.empNo.trim(),
        password: editForm.password.trim(),
      });
      setEditingUser(null);
    } catch (err) {
      console.error(err);
      alert('회원 정보 수정 중 오류가 발생했습니다.');
    } finally {
      setSaving(false);
    }
  };

  // 권한 일시 중지 / 영구 삭제 커스텀 모달 오픈 (시스템 팝업 제거)
  const handleSuspend = (target) => {
    if (!target) return;
    setConfirmModal({ type: 'SUSPEND', target });
  };

  const handleDelete = (target) => {
    if (!target) return;
    setConfirmModal({ type: 'DELETE', target });
  };

  const executeConfirmAction = async () => {
    if (!confirmModal?.target) return;
    const { type, target } = confirmModal;
    try {
      if (type === 'SUSPEND') {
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

  return (
    <div className="bg-[#DCE5F2] rounded-2xl border border-slate-300 shadow-[0_10px_28px_-8px_rgba(11,30,59,0.18)] overflow-hidden">
      {/* 상단 다크 네이비 컨트롤 헤더 */}
      <div className="p-5 bg-gradient-to-r from-[#0B1E3B] via-[#102A52] to-[#17376E] text-white border-b border-blue-950 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-extrabold text-white tracking-tight">
                회원 정보 관리
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-white/10 border border-white/15 text-[11px] font-extrabold text-sky-300">
                활성 {approvedUsers.length}명
              </span>
            </div>
            <p className="text-xs text-blue-200/80 mt-0.5">
              승인 완료된 사업장 담당자 계정의 소속, 이름, 아이디 및 비밀번호를 수정·관리합니다.
            </p>
          </div>

          {/* 검색창 */}
          <div className="relative w-full sm:w-56">
            <input
              type="text"
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              placeholder="이름 · 사업장 · ID 검색"
              className="w-full pl-8 pr-3 py-2 text-xs bg-white text-slate-900 font-semibold placeholder:text-slate-400 placeholder:font-normal border border-white/20 rounded-xl shadow-xs focus:outline-none focus:ring-2 focus:ring-sky-400"
            />
            <Search className="w-3.5 h-3.5 text-blue-600 absolute left-2.5 top-2.5" />
          </div>
        </div>

        {/* 사업장 필터 탭 */}
        <div className="flex flex-wrap bg-[#071429]/80 border border-white/10 p-1 rounded-xl text-xs font-bold w-fit gap-1">
          {['ALL', ...BRANCH_LIST].map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => setBranchFilter(b)}
              className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                branchFilter === b
                  ? 'bg-white text-[#0B1E3B] shadow-xs font-extrabold'
                  : 'text-blue-200/80 hover:text-white'
              }`}
            >
              {b === 'ALL' ? '전체 사업장' : b}
            </button>
          ))}
        </div>
      </div>

      {/* 베젤 내부 및 승인 회원 리스트 카드 */}
      <div className="p-3 sm:p-4">
        <div className="bg-white rounded-xl border border-slate-400/80 shadow-sm overflow-hidden">
          {/* 목록 서브 헤더 바 */}
          <div className="px-4 py-2.5 bg-[#132C52] text-white border-b border-slate-400/80 flex items-center justify-between text-xs font-extrabold select-none">
            <span>계정 상태 · 사업장 담당자 정보</span>
            <span className="hidden sm:inline text-blue-200">정보 수정 · 권한 관리</span>
          </div>

          {/* 승인 회원 리스트 바디 */}
          <div className="bg-slate-100/90 min-h-[340px]">
            {approvedUsers.length === 0 ? (
              <div className="py-20 text-center px-4">
                <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-200/80 text-blue-500 flex items-center justify-center mx-auto mb-3">
                  <Users className="w-6 h-6" />
                </div>
                <p className="text-sm font-bold text-[#0B1E3B]">등록된 활성 회원이 없습니다.</p>
                <p className="text-xs text-slate-400 mt-1">
                  [가입 승인 관리] 메뉴에서 신규 신청 계정을 승인하면 이곳에 표시됩니다.
                </p>
              </div>
            ) : (
              approvedUsers.map((member) => (
                <div
                  key={member.id}
                  className="px-4 py-3.5 bg-white hover:bg-blue-50/50 transition flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-300/90"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-extrabold bg-[#DBEAFE] text-[#1E3A8A] border border-[#93C5FD] shrink-0">
                        <CheckCircle2 className="w-3 h-3" /> 활성 회원
                      </span>

                      <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#0B1E3B] bg-slate-100 border border-slate-300 px-2 py-0.5 rounded-md shrink-0">
                        <Building2 className="w-3 h-3 text-blue-600" />
                        {member.branch}
                      </span>

                      <span className="text-sm font-extrabold text-[#0B1E3B]">
                        {member.name}
                      </span>
                    </div>

                    <div className="text-xs text-slate-500 font-medium flex flex-wrap items-center gap-3">
                      <span>
                        로그인 ID: <strong className="font-extrabold text-[#0B1E3B]">{member.empNo}</strong>
                      </span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <KeyRound className="w-3 h-3 text-blue-500" />
                        PW:{' '}
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[11px] font-bold text-slate-700">
                          {member.password}
                        </span>
                      </span>
                    </div>
                  </div>

                  {/* 관리 버튼 */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setIsBranchMenuOpen(false);
                        openEditModal(member);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1E3B] hover:bg-[#1E3A8A] text-white text-xs font-extrabold shadow-2xs transition cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5 text-sky-300" />
                      <span>정보 수정</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSuspend(member)}
                      title="접속 권한 일시 중지 (대기 전환)"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-[#2563EB] border border-slate-300 hover:border-[#2563EB] text-slate-700 hover:text-white text-xs font-extrabold transition cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>권한중지</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDelete(member)}
                      title="회원 영구 삭제"
                      className="p-1.5 rounded-lg bg-slate-100 hover:bg-[#1E3A8A] border border-slate-300 hover:border-[#1E3A8A] text-slate-600 hover:text-white transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* [모달 1] 회원 정보 수정 모달 (고대비 슬레이트 컨테이너 + 커스텀 사업장 드롭다운) */}
      {editingUser && (
        <div
          onClick={() => {
            setEditingUser(null);
            setIsBranchMenuOpen(false);
          }}
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#0B1E3B] w-full max-w-md rounded-2xl shadow-2xl overflow-hidden border border-white/10"
          >
            <div className="bg-[#0B1E3B] text-white px-5 py-4 flex items-center justify-between">
              <h4 className="text-sm font-extrabold flex items-center gap-2">
                <Pencil className="w-4 h-4 text-sky-300" />
                가입 회원 정보 수정
              </h4>
              <button
                type="button"
                onClick={() => {
                  setEditingUser(null);
                  setIsBranchMenuOpen(false);
                }}
                className="text-blue-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="bg-slate-100 p-5 space-y-4">
              <div className="p-4 rounded-xl bg-slate-200/90 space-y-3.5">
                {/* 커스텀 소속 사업장 선택기 */}
                <div className="relative">
                  <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                    소속 사업장 *
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsBranchMenuOpen((prev) => !prev)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 hover:border-blue-500 rounded-xl font-extrabold text-[#0B1E3B] shadow-2xs flex items-center justify-between cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-blue-600" />
                      {editForm.branch}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 transition-transform ${
                        isBranchMenuOpen ? 'rotate-180 text-blue-600' : ''
                      }`}
                    />
                  </button>

                  {isBranchMenuOpen && (
                    <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-300 rounded-xl shadow-lg p-1 z-20 max-h-48 overflow-y-auto custom-scrollbar">
                      {BRANCH_LIST.map((b) => {
                        const isSelected = editForm.branch === b;
                        return (
                          <button
                            key={b}
                            type="button"
                            onClick={() => {
                              setEditForm({ ...editForm, branch: b });
                              setIsBranchMenuOpen(false);
                            }}
                            className={`w-full px-3 py-1.5 rounded-lg text-xs flex items-center justify-between cursor-pointer ${
                              isSelected
                                ? 'bg-blue-50 text-blue-700 font-extrabold'
                                : 'text-slate-700 font-semibold hover:bg-slate-100'
                            }`}
                          >
                            <span>{b}</span>
                            {isSelected && <Check className="w-3.5 h-3.5 text-blue-600" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                      담당자 성명 *
                    </label>
                    <input
                      type="text"
                      required
                      value={editForm.name}
                      onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl font-bold text-slate-900 shadow-2xs focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                      로그인 아이디 (ID) *
                    </label>
                    <input
                      type="text"
                      required
                      value={editForm.empNo}
                      onChange={(e) => setEditForm({ ...editForm, empNo: e.target.value })}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl font-bold text-slate-900 shadow-2xs focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                    비밀번호 변경 / 재설정 *
                  </label>
                  <input
                    type="text"
                    required
                    value={editForm.password}
                    onChange={(e) => setEditForm({ ...editForm, password: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl font-mono font-bold text-slate-900 shadow-2xs focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingUser(null);
                    setIsBranchMenuOpen(false);
                  }}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-200 cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-extrabold shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {saving ? '저장 중...' : '변경사항 저장'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* [모달 2] 커스텀 확인 모달 (권한중지 / 영구삭제 통합) */}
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
                {confirmModal.type === 'SUSPEND' ? (
                  <>
                    <RotateCcw className="w-4 h-4 text-sky-300" />
                    접속 권한 일시 중지
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4 text-sky-300" />
                    회원 계정 영구 삭제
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
                  {confirmModal.type === 'SUSPEND'
                    ? '해당 담당자의 접속 권한을 일시 중지하고 승인 대기 상태로 되돌리시겠습니까?'
                    : '해당 담당자 계정을 영구 삭제하시겠습니까? 삭제 후에는 복구할 수 없습니다.'}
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
                  {confirmModal.type === 'SUSPEND' ? '권한 중지하기' : '영구 삭제하기'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}