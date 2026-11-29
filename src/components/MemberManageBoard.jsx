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

  // 권한 일시 중지 (승인 대기 상태로 되돌리기)
  const handleSuspend = async (target) => {
    if (!window.confirm(`${target.name}님의 접속 권한을 일시 중지(승인 대기 전환)하시겠습니까?`)) return;
    try {
      await updateDoc(doc(db, 'hr_users', target.id), {
        status: 'PENDING',
      });
    } catch (err) {
      console.error(err);
    }
  };

  // 회원 계정 영구 삭제
  const handleDelete = async (target) => {
    if (!window.confirm(`${target.name} (${target.empNo}) 계정을 영구 삭제하시겠습니까?`)) return;
    try {
      await deleteDoc(doc(db, 'hr_users', target.id));
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
    {/* 상단 타이틀 & 사업장 필터 / 검색 */}
      <div className="p-5 bg-gradient-to-r from-blue-50/90 via-blue-50/50 to-indigo-50/70 border-b border-blue-100 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold text-[#0B1E3B]">
              가입 회원 정보 관리
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              승인 완료된 사업장 담당자 계정의 소속, 이름, 아이디 및 비밀번호를 수정·관리합니다.
            </p>
          </div>

          {/* 검색창 */}
          <div className="relative w-full sm:w-56">
            <input
              type="text"
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              placeholder="이름 또는 ID 검색"
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-blue-200/80 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <Search className="w-3.5 h-3.5 text-blue-500 absolute left-2.5 top-2" />
          </div>
        </div>

        {/* 사업장 필터 탭 */}
        <div className="flex flex-wrap bg-blue-950/10 p-1 rounded-xl text-xs font-bold w-fit gap-1">
          {['ALL', ...BRANCH_LIST].map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => setBranchFilter(b)}
              className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                branchFilter === b
                  ? 'bg-white text-[#0B1E3B] shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {b === 'ALL' ? '전체 사업장' : b}
            </button>
          ))}
        </div>
      </div>

      {/* 승인 회원 리스트 */}
      <div className="p-5 space-y-3 min-h-[340px]">
        {approvedUsers.length === 0 ? (
          <div className="py-20 text-center px-4">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
              <Users className="w-6 h-6" />
            </div>
            <p className="text-sm font-bold text-slate-700">등록된 활성 회원이 없습니다.</p>
            <p className="text-xs text-slate-400 mt-1">
              [가입 승인 관리] 메뉴에서 신규 신청 계정을 승인하면 이곳에 표시됩니다.
            </p>
          </div>
        ) : (
          approvedUsers.map((member) => (
            <div
              key={member.id}
              className="p-4 rounded-xl bg-slate-200/75 hover:bg-slate-200 transition flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <CheckCircle2 className="w-3 h-3" /> 활성 회원
                  </span>

                  <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0B1E3B] bg-white border border-slate-200/80 px-2 py-0.5 rounded-md">
                    <Building2 className="w-3 h-3 text-blue-600" />
                    {member.branch}
                  </span>

                  <span className="text-sm font-extrabold text-slate-900">
                    {member.name}
                  </span>
                </div>

                <div className="text-xs text-slate-500 flex flex-wrap items-center gap-3">
                  <span>
                    로그인 ID: <strong className="text-slate-800">{member.empNo}</strong>
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <KeyRound className="w-3 h-3 text-slate-400" />
                    PW: <span className="font-mono text-slate-700">{member.password}</span>
                  </span>
                </div>
              </div>

              {/* 관리 버튼 */}
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openEditModal(member)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1E3B] hover:bg-[#15325E] text-white text-xs font-bold shadow-sm transition cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5 text-blue-300" />
                  <span>정보 수정</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSuspend(member)}
                  title="접속 권한 일시 중지 (대기 전환)"
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-slate-200 hover:bg-amber-50 hover:text-amber-700 text-slate-600 text-xs font-semibold transition cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>권한중지</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleDelete(member)}
                  title="회원 영구 삭제"
                  className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* 회원 정보 수정 모달 */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="bg-[#0B1E3B] text-white px-5 py-4 flex items-center justify-between">
              <h4 className="text-sm font-extrabold flex items-center gap-2">
                <Pencil className="w-4 h-4 text-blue-400" />
                가입 회원 정보 수정
              </h4>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="text-blue-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  소속 사업장
                </label>
                <select
                  value={editForm.branch}
                  onChange={(e) => setEditForm({ ...editForm, branch: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {BRANCH_LIST.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    담당자 성명
                  </label>
                  <input
                    type="text"
                    required
                    value={editForm.name}
                    onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    로그인 아이디 (ID)
                  </label>
                  <input
                    type="text"
                    required
                    value={editForm.empNo}
                    onChange={(e) => setEditForm({ ...editForm, empNo: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  비밀번호 변경 / 재설정
                </label>
                <input
                  type="text"
                  required
                  value={editForm.password}
                  onChange={(e) => setEditForm({ ...editForm, password: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {saving ? '저장 중...' : '변경사항 저장'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
