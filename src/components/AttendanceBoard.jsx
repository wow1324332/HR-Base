// src/components/AttendanceBoard.jsx
import React, { useState, useEffect, useRef } from 'react';
import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  CalendarCheck2,
  FileUp,
  Download,
  CheckCircle2,
  Clock,
  AlertCircle,
  Building2,
  Paperclip,
  Trash2,
  X,
  Search,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Check,
} from 'lucide-react';
import { db } from '../firebaseConfig';
import { uploadFileToStorage } from '../utils/storageUpload';
import { ROLES, BRANCH_LIST } from '../constants';

const ATTENDANCE_FILE_ACCEPT =
  'image/*,application/pdf,.pdf,.xls,.xlsx,.csv,.doc,.docx,.hwp,.hwpx,.ppt,.pptx,.txt,.zip';

const getDefaultYearMonth = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

export default function AttendanceBoard({
  user,
  reports = [],
  mode = 'active', // 'active' (근태 등록하기 / 미확인 건) | 'history' (확인 완료 내역)
}) {
  const isMaster = user.role === ROLES.MASTER;
  const isHistoryMode = mode === 'history';

  // 상단 필터 상태 (귀속 연월 / 사업장 / 검색어)
  const [monthFilter, setMonthFilter] = useState('ALL');
  const [isMonthMenuOpen, setIsMonthMenuOpen] = useState(false);
  const monthDropdownRef = useRef(null);
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [searchKeyword, setSearchKeyword] = useState('');

  // 월 셀렉터 바깥 영역 클릭 시 드롭다운 자동 닫기
  useEffect(() => {
  const handleClickOutside = (e) => {
      if (monthDropdownRef.current && !monthDropdownRef.current.contains(e.target)) {
        setIsMonthMenuOpen(false);
      }
      if (pickerRef.current && !pickerRef.current.contains(e.target)) {
        setIsPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // [MEMBER 전용] 근태 보고서 등록 및 보완 재제출 모달 상태
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [editingReportId, setEditingReportId] = useState(null);
  const [reportMonth, setReportMonth] = useState(getDefaultYearMonth());
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(new Date().getFullYear());
  const pickerRef = useRef(null);
  const [annualFile, setAnnualFile] = useState(null); // 연차 보고서
  const [attendanceFile, setAttendanceFile] = useState(null); // 근태 보고서
  const [memo, setMemo] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const annualInputRef = useRef(null);
  const attendanceInputRef = useRef(null);

  // 상세 열람 및 MASTER 확인 처리 모달 상태
  const [detailItem, setDetailItem] = useState(null);
  const [masterComment, setMasterComment] = useState('');
  const [isRevisionMode, setIsRevisionMode] = useState(false);
  const revisionInputRef = useRef(null);
  const [processing, setProcessing] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  // 등록된 데이터에서 선택 가능한 연월 목록 추출 (최신순)
  const availableMonths = Array.from(
    new Set([getDefaultYearMonth(), ...reports.map((r) => r.targetMonth).filter(Boolean)])
  ).sort((a, b) => b.localeCompare(a));

  // 파일 선택 헬퍼 (Firebase Storage 연동 · 엑셀/PDF/한글/이미지 등 파일당 20MB 지원)
  const handleSelectSingleFile = (e, setter, label) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      alert(`${label} 파일은 20MB 이하 파일로 첨부해 주세요.`);
      e.target.value = '';
      return;
    }
    setter({
      name: file.name,
      rawFile: file,
    });
    e.target.value = '';
  };

  // [MEMBER] 보완 요청 건 수정 모달 열기 (기존 데이터 자동 세팅)
  const openResubmitModal = (item) => {
    setEditingReportId(item.id);
    setReportMonth(item.targetMonth || getDefaultYearMonth());
    setAnnualFile(
      item.annualFileDataUrl
        ? {
            name: item.annualFileName || '연차보고서',
            existingUrl: item.annualFileDataUrl,
          }
        : null
    );
    setAttendanceFile(
      item.attendanceFileDataUrl
        ? {
            name: item.attendanceFileName || '근태보고서',
            existingUrl: item.attendanceFileDataUrl,
          }
        : null
    );
    setMemo(item.memo || '');
    setDetailItem(null);
    setIsUploadOpen(true);
  };

  // [MEMBER] 월별 연차 · 근태 보고서 신규 등록 및 보완 재발송
  const handleCreateReport = async (e) => {
    e.preventDefault();
    if (!reportMonth) {
      alert('보고 대상 연월을 선택해 주세요.');
      return;
    }
    if (!annualFile && !attendanceFile) {
      alert('연차 보고서 또는 근태 보고서 중 최소 1개 이상의 파일을 업로드해 주세요.');
      return;
    }

    setSubmitting(true);
    try {
      let finalAnnualName = null;
      let finalAnnualUrl = null;
      if (annualFile) {
        if (annualFile.rawFile) {
          const up = await uploadFileToStorage(
            annualFile.rawFile,
            `attendance_reports/${user.branch}`
          );
          finalAnnualName = up.name || annualFile.name;
          finalAnnualUrl = up.url;
        } else if (annualFile.existingUrl) {
          finalAnnualName = annualFile.name;
          finalAnnualUrl = annualFile.existingUrl;
        }
      }

      let finalAttendanceName = null;
      let finalAttendanceUrl = null;
      if (attendanceFile) {
        if (attendanceFile.rawFile) {
          const up = await uploadFileToStorage(
            attendanceFile.rawFile,
            `attendance_reports/${user.branch}`
          );
          finalAttendanceName = up.name || attendanceFile.name;
          finalAttendanceUrl = up.url;
        } else if (attendanceFile.existingUrl) {
          finalAttendanceName = attendanceFile.name;
          finalAttendanceUrl = attendanceFile.existingUrl;
        }
      }

      const payload = {
        targetMonth: reportMonth,
        annualFileName: finalAnnualName,
        annualFileDataUrl: finalAnnualUrl,
        attendanceFileName: finalAttendanceName,
        attendanceFileDataUrl: finalAttendanceUrl,
        memo: memo.trim(),
        status: 'PENDING', // 재제출 시 다시 본사 확인대기로 전환
      };

      if (editingReportId) {
        await updateDoc(doc(db, 'hr_attendance_reports', editingReportId), {
          ...payload,
          resubmittedAtClient: Date.now(),
        });
      } else {
        await addDoc(collection(db, 'hr_attendance_reports'), {
          ...payload,
          branch: user.branch,
          SubmitterUid: user.uid,
          submitterEmpNo: user.empNo || '',
          submitterName: user.name,
          masterComment: '',
          createdAt: serverTimestamp(),
          createdAtClient: Date.now(),
        });
      }

      setEditingReportId(null);
      setAnnualFile(null);
      setAttendanceFile(null);
      setMemo('');
      setIsUploadOpen(false);
    } catch (err) {
      console.error(err);
      alert('보고서 업로드 중 오류가 발생했습니다. 첨부 파일 용량을 확인해 주세요.');
    } finally {
      setSubmitting(false);
    }
  };

  // [MASTER] 보고서 확인 완료 처리
  const handleConfirmReport = async (target) => {
    if (!isMaster || !target) return;
    setProcessing(true);
    try {
      await updateDoc(doc(db, 'hr_attendance_reports', target.id), {
        status: 'CONFIRMED',
        masterComment: masterComment.trim() || '본사 확인 완료되었습니다.',
        confirmedBy: user.name,
        confirmedAtClient: Date.now(),
      });
      setDetailItem(null);
      setMasterComment('');
    } catch (err) {
      console.error(err);
      alert('확인 처리 중 오류가 발생했습니다.');
    } finally {
      setProcessing(false);
    }
  };

  // [MASTER] 보완(재업로드) 요청 처리 (브라우저 기본 prompt 제거)
  const handleRequestRevision = async (target) => {
    if (!isMaster || !target) return;
    const reason = masterComment.trim();
    if (!reason) {
      setIsRevisionMode(true);
      setTimeout(() => revisionInputRef.current?.focus(), 50);
      return;
    }

    setProcessing(true);
    try {
      await updateDoc(doc(db, 'hr_attendance_reports', target.id), {
        status: 'REVISION',
        masterComment: reason,
      });
      setDetailItem(null);
      setMasterComment('');
      setIsRevisionMode(false);
    } catch (err) {
      console.error(err);
    } finally {
      setProcessing(false);
    }
  };

  // 보고 내역 삭제 모달 오픈 및 실행 (시스템 팝업 제거)
  const handleDelete = (target) => {
    if (!target) return;
    if (!isMaster && (target.branch !== user.branch || target.status === 'CONFIRMED')) {
      return;
    }
    setDeleteTarget(target);
  };

  const executeDeleteReport = async () => {
    if (!deleteTarget) return;
    try {
      await deleteDoc(doc(db, 'hr_attendance_reports', deleteTarget.id));
      if (detailItem?.id === deleteTarget.id) setDetailItem(null);
      setDeleteTarget(null);
    } catch (err) {
      console.error(err);
    }
  };

  // 철저한 지사 보안 필터링: MEMBER는 오직 본인 소속 지사(user.branch) 건만 접근 가능
  const visibleReports = reports
    .filter((r) => (isMaster ? true : r.branch === user.branch))
    .filter((r) => (isHistoryMode ? r.status === 'CONFIRMED' : r.status !== 'CONFIRMED'))
    .filter((r) => (monthFilter === 'ALL' ? true : r.targetMonth === monthFilter))
    .filter((r) => (isMaster && branchFilter !== 'ALL' ? r.branch === branchFilter : true))
    .filter((r) => {
      if (!searchKeyword.trim()) return true;
      const kw = searchKeyword.trim().toLowerCase();
      return (
        r.targetMonth?.toLowerCase().includes(kw) ||
        r.submitterName?.toLowerCase().includes(kw) ||
        r.branch?.toLowerCase().includes(kw)
      );
    });

  const formatMonthLabel = (ym) => {
    if (!ym || !ym.includes('-')) return ym || '-';
    const [y, m] = ym.split('-');
    return `${y}년 ${Number(m)}월`;
  };

  const formatDate = (ms) => {
    if (!ms) return '방금 전';
    const d = new Date(ms);
    return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(
      d.getMinutes()
    ).padStart(2, '0')}`;
  };

  return (
    <div className="bg-[#DCE5F2] rounded-2xl border border-slate-300 shadow-[0_10px_28px_-8px_rgba(11,30,59,0.18)] overflow-hidden">
      {/* 상단 다크 네이비 컨트롤 헤더 */}
      <div className="p-5 bg-gradient-to-r from-[#0B1E3B] via-[#102A52] to-[#17376E] text-white border-b border-blue-950 space-y-4">
        {/* 1단: 타이틀 & (MEMBER 전용) 근태 보고서 등록 버튼 */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-extrabold text-white tracking-tight">
                {isHistoryMode
                  ? isMaster
                    ? '전 사업장 정기 근태 보고 완료 내역'
                    : `${user.branch} 근태 보고 완료 내역`
                  : isMaster
                  ? '사업장 월별 연차 · 근태 보고서 접수 확인'
                  : `${user.branch} 월별 연차 · 근태 보고서 등록`}
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-white/10 border border-white/15 text-[11px] font-extrabold text-sky-300">
                총 {visibleReports.length}건
              </span>
            </div>
            <p className="text-xs text-blue-200/80 mt-0.5">
              {isMaster
                ? '매월 각 사업장에서 등록한 연차 보고서 및 근태 보고서를 다운로드하여 검토·확인합니다.'
                : '매월 정기 연차 보고서와 근태 보고서를 본사에 제출합니다. (타 사업장 내역은 비공개됩니다)'}
            </p>
          </div>

          {!isMaster && !isHistoryMode && (
            <button
              type="button"
              onClick={() => {
                setEditingReportId(null);
                setReportMonth(getDefaultYearMonth());
                setAnnualFile(null);
                setAttendanceFile(null);
                setMemo('');
                setIsUploadOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-500 hover:bg-blue-400 text-white text-xs font-extrabold shadow-sm transition cursor-pointer shrink-0 self-start sm:self-auto"
            >
              <FileUp className="w-4 h-4" />
              <span>근태 보고서 등록</span>
            </button>
          )}
        </div>

        {/* 2단: 좌측 사업장 선택 탭 + 우측 월 셀렉터 & 검색 필드 나란히 배치 */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pt-0.5">
          {/* 좌측: MASTER는 사업장 선택 탭, MEMBER는 소속 사업장 고정 배지 */}
          {isMaster ? (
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
          ) : (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 border border-white/15 text-xs font-extrabold text-white w-fit">
              <Building2 className="w-3.5 h-3.5 text-sky-300" />
              <span>{user.branch} 전용 내역</span>
            </div>
          )}

          {/* 우측: 월 셀렉터 + 검색창 나란히 정렬 (높이 h-9 통일) */}
          <div className="flex items-center gap-2 self-end lg:self-auto w-full sm:w-auto justify-end">
            <div ref={monthDropdownRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setIsMonthMenuOpen((prev) => !prev)}
                className={`h-9 pl-3 pr-3 bg-white border rounded-xl text-xs font-extrabold text-[#0B1E3B] shadow-xs flex items-center gap-2.5 transition cursor-pointer ${
                  isMonthMenuOpen
                    ? 'border-sky-400 ring-2 ring-sky-400/40'
                    : 'border-white/20 hover:border-sky-300'
                }`}
              >
                <Calendar className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span>
                  {monthFilter === 'ALL' ? '전체 보고월' : formatMonthLabel(monthFilter)}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 ml-0.5 transition-transform duration-200 ${
                    isMonthMenuOpen ? 'rotate-180 text-blue-600' : ''
                  }`}
                />
              </button>

              {/* 커스텀 드롭다운 팝오버 메뉴 */}
              {isMonthMenuOpen && (
                <div className="custom-scrollbar absolute right-0 mt-1.5 w-36 bg-white border border-slate-300 rounded-xl shadow-lg p-1 max-h-52 overflow-y-auto z-30">
                  {['ALL', ...availableMonths].map((ym) => {
                    const isSelected = monthFilter === ym;
                    return (
                      <button
                        key={ym}
                        type="button"
                        onClick={() => {
                          setMonthFilter(ym);
                          setIsMonthMenuOpen(false);
                        }}
                        className={`w-full px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between transition cursor-pointer ${
                          isSelected
                            ? 'bg-blue-50 text-blue-700 font-extrabold'
                            : 'text-slate-600 font-medium hover:bg-slate-100 hover:text-slate-900'
                        }`}
                      >
                        <span>{ym === 'ALL' ? '전체 보고월' : formatMonthLabel(ym)}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="relative flex-1 sm:w-48 sm:flex-initial">
              <input
                type="text"
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
                placeholder="담당자 · 연월 검색"
                className="h-9 w-full pl-8 pr-3 text-xs bg-white border border-white/20 rounded-xl font-semibold text-slate-900 placeholder:text-slate-400 placeholder:font-normal shadow-xs focus:outline-none focus:ring-2 focus:ring-sky-400"
              />
              <Search className="w-3.5 h-3.5 text-blue-600 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>
        </div>
      </div>

      {/* 베젤 내부 및 목록 카드 영역 */}
      <div className="p-3 sm:p-4">
        <div className="bg-white rounded-xl border border-slate-400/80 shadow-sm overflow-hidden">
          {/* 목록 서브 헤더 바 */}
          <div className="px-4 py-2.5 bg-[#132C52] text-white border-b border-slate-400/80 flex items-center justify-between text-xs font-extrabold select-none">
            <span>확인 상태 · 정기 근태 보고 내역</span>
            <span className="hidden sm:inline text-blue-200">검토 · 관리</span>
          </div>

          {/* 보고 내역 리스트 바디 (슬레이트 바탕 + 항목 하단 경계선으로 빈 여백 구분) */}
          <div className="bg-slate-100/90 min-h-[360px]">
            {visibleReports.length === 0 ? (
              <div className="py-20 text-center px-4">
                <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-200/80 text-blue-500 flex items-center justify-center mx-auto mb-3">
                  <CalendarCheck2 className="w-6 h-6" />
                </div>
                <p className="text-sm font-bold text-[#0B1E3B]">
                  {isHistoryMode
                    ? '확인 완료된 근태 보고 내역이 없습니다.'
                    : '접수된 월별 근태 · 연차 보고서가 없습니다.'}
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  {isMaster
                    ? '사업장에서 월별 보고서를 업로드하면 실시간으로 이곳에 표시됩니다.'
                    : '우측 상단 [근태 보고서 등록] 버튼을 눌러 이번 달 연차·근태 보고서를 제출해 보세요.'}
                </p>
              </div>
            ) : (
              visibleReports.map((item) => {
                const isRevision = item.status === 'REVISION';
                const isPending = item.status === 'PENDING';

                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      setDetailItem(item);
                      setMasterComment(item.masterComment || '');
                      setIsRevisionMode(false);
                    }}
                    className={`px-4 py-3.5 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-300/90 cursor-pointer group ${
                      isRevision
                        ? 'bg-rose-50/60 hover:bg-rose-100/60'
                        : isPending
                        ? 'bg-white hover:bg-blue-50/50'
                        : 'bg-slate-50/90 hover:bg-blue-50/40'
                    }`}
                  >
                    {/* 좌측 요약 정보 (블루 톤온톤 + 보완요청만 핑크 경고 포인트) */}
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      {item.status === 'PENDING' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-extrabold bg-[#2563EB] text-white shadow-2xs shrink-0">
                          <Clock className="w-3 h-3 text-sky-200" /> 확인대기
                        </span>
                      )}
                      {item.status === 'CONFIRMED' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-extrabold bg-[#DBEAFE] text-[#1E3A8A] border border-[#93C5FD] shrink-0">
                          <CheckCircle2 className="w-3 h-3" /> 확인완료
                        </span>
                      )}
                      {item.status === 'REVISION' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-extrabold bg-rose-600 text-white shadow-2xs shrink-0">
                          <AlertCircle className="w-3 h-3" /> 보완요청
                        </span>
                      )}

                      <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#0B1E3B] bg-slate-100 border border-slate-300 px-2 py-0.5 rounded-md shrink-0">
                        <Building2 className="w-3 h-3 text-blue-600" />
                        {item.branch}
                      </span>

                      <span className="text-sm font-extrabold text-[#0B1E3B] group-hover:text-blue-700 transition truncate">
                        {formatMonthLabel(item.targetMonth)} 근태 · 연차 정기보고
                      </span>

                      {(item.annualFileDataUrl || item.attendanceFileDataUrl) && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 border border-slate-300 text-[#1E3A8A] text-[10px] font-extrabold shrink-0">
                          <Paperclip className="w-3 h-3" />
                          {Number(Boolean(item.annualFileDataUrl)) +
                            Number(Boolean(item.attendanceFileDataUrl))}
                        </span>
                      )}

                      <span className="text-[11px] text-slate-500 font-semibold ml-0.5 shrink-0">
                        · {item.submitterName} ({formatDate(item.createdAtClient)})
                      </span>
                    </div>

                    {/* 우측 열람 및 삭제 버튼 */}
                    <div
                      className="flex items-center gap-1.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {!isMaster && item.status === 'REVISION' ? (
                        <button
                          type="button"
                          onClick={() => openResubmitModal(item)}
                          className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-2xs transition cursor-pointer"
                        >
                          보완 재제출
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setDetailItem(item);
                            setMasterComment(item.masterComment || '');
                            setIsRevisionMode(false);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-[#0B1E3B] border border-slate-300 hover:border-[#0B1E3B] text-[#0B1E3B] hover:text-white text-xs font-extrabold transition cursor-pointer"
                        >
                          {isMaster && item.status === 'PENDING' ? '다운로드 · 확인' : '상세 열람'}
                        </button>
                      )}

                      {(isMaster || item.status !== 'CONFIRMED') && (
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          title="보고 내역 삭제"
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-[#1E3A8A] border border-slate-300 hover:border-[#1E3A8A] text-slate-600 hover:text-white transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* [모달 1] MEMBER 월별 연차 · 근태 보고서 업로드 모달 */}
      {isUploadOpen && !isMaster && (
        <div
          onClick={() => setIsUploadOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#0B1E3B] w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
          >
            <div className="bg-[#0B1E3B] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <h4 className="text-sm font-extrabold flex items-center gap-2">
                <FileUp className="w-4 h-4 text-blue-400" />
                월별 연차 · 근태 보고서 등록 ({user.branch})
              </h4>
              <button
                type="button"
                onClick={() => setIsUploadOpen(false)}
                className="text-blue-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleCreateReport}
              className="custom-scrollbar bg-slate-100 p-5 space-y-4 overflow-y-auto"
            >
            {/* 귀속 연월 선택 (심플 커스텀 연월 피커) */}
              <div ref={pickerRef} className="relative p-4 rounded-xl bg-slate-200/90 space-y-2">
                <label className="block text-xs font-extrabold text-[#0B1E3B]">
                  보고 대상 연월 선택 *
                </label>

                <button
                  type="button"
                  onClick={() => {
                    if (!isPickerOpen && reportMonth) {
                      setPickerYear(Number(reportMonth.split('-')[0]));
                    }
                    setIsPickerOpen((prev) => !prev);
                  }}
                  className={`w-full px-3.5 py-2.5 text-xs bg-white border rounded-xl text-slate-900 font-extrabold shadow-sm flex items-center justify-between transition cursor-pointer ${
                    isPickerOpen
                      ? 'border-blue-600 ring-2 ring-blue-600/20'
                      : 'border-slate-300 hover:border-blue-400'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Calendar className="w-3.5 h-3.5 text-blue-600" />
                    {formatMonthLabel(reportMonth)}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
                      isPickerOpen ? 'rotate-180 text-blue-600' : ''
                    }`}
                  />
                </button>

                {/* 클릭 시 열리는 심플 연월 캘린더 팝오버 */}
                {isPickerOpen && (
                  <div className="absolute left-4 right-4 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg p-3 z-30">
                    {/* 상단 연도 이동 바 */}
                    <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-slate-100">
                      <button
                        type="button"
                        onClick={() => setPickerYear((y) => y - 1)}
                        className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <span className="text-xs font-extrabold text-[#0B1E3B]">
                        {pickerYear}년
                      </span>
                      <button
                        type="button"
                        onClick={() => setPickerYear((y) => y + 1)}
                        className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>

                    {/* 1월 ~ 12월 4열 그리드 */}
                    <div className="grid grid-cols-4 gap-1.5">
                      {Array.from({ length: 12 }, (_, idx) => {
                        const m = idx + 1;
                        const ymValue = `${pickerYear}-${String(m).padStart(2, '0')}`;
                        const isSelected = reportMonth === ymValue;
                        return (
                          <button
                            key={m}
                            type="button"
                            onClick={() => {
                              setReportMonth(ymValue);
                              setIsPickerOpen(false);
                            }}
                            className={`py-2 rounded-lg text-xs transition cursor-pointer ${
                              isSelected
                                ? 'bg-blue-600 text-white font-extrabold shadow-xs'
                                : 'text-slate-600 font-semibold hover:bg-slate-100 hover:text-[#0B1E3B]'
                            }`}
                          >
                            {m}월
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* 1. 연차 보고서 파일 첨부 */}
              <div className="p-4 rounded-xl bg-blue-100/85 border border-blue-200 space-y-2 overflow-hidden">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-extrabold text-[#0B1E3B]">
                    1. 연차 보고서 첨부
                  </label>
                  {annualFile && (
                    <button
                      type="button"
                      onClick={() => setAnnualFile(null)}
                      className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                    >
                      첨부 취소
                    </button>
                  )}
                </div>
                <input
                  ref={annualInputRef}
                  type="file"
                  accept={ATTENDANCE_FILE_ACCEPT}
                  onChange={(e) => handleSelectSingleFile(e, setAnnualFile, '연차 보고서')}
                  className="hidden"
                />
                <div
                  onClick={() => annualInputRef.current?.click()}
                  className="border-2 border-dashed border-blue-400 hover:border-blue-600 bg-white rounded-xl p-3.5 text-center cursor-pointer shadow-sm transition overflow-hidden"
                >
                  <Paperclip className="w-4 h-4 text-blue-600 mx-auto mb-1" />
                  {annualFile ? (
                    <p
                      title={annualFile.name}
                      className="text-xs font-extrabold text-blue-700 truncate px-2"
                    >
                      {annualFile.name}
                    </p>
                  ) : (
                    <>
                      <p className="text-xs font-bold text-slate-700">
                        클릭하여 [연차 보고서] 파일 선택
                      </p>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        엑셀(.xlsx, .csv), PDF, 한글, 워드, 이미지 첨부 가능 (20MB 이하)
                      </p>
                    </>
                  )}
                </div>
              </div>

              {/* 2. 근태 보고서 파일 첨부 */}
              <div className="p-4 rounded-xl bg-indigo-100/85 border border-indigo-200 space-y-2 overflow-hidden">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-extrabold text-[#0B1E3B]">
                    2. 근태 보고서 첨부
                  </label>
                  {attendanceFile && (
                    <button
                      type="button"
                      onClick={() => setAttendanceFile(null)}
                      className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                    >
                      첨부 취소
                    </button>
                  )}
                </div>
                <input
                  ref={attendanceInputRef}
                  type="file"
                  accept={ATTENDANCE_FILE_ACCEPT}
                  onChange={(e) => handleSelectSingleFile(e, setAttendanceFile, '근태 보고서')}
                  className="hidden"
                />
                <div
                  onClick={() => attendanceInputRef.current?.click()}
                  className="border-2 border-dashed border-indigo-400 hover:border-indigo-600 bg-white rounded-xl p-3.5 text-center cursor-pointer shadow-sm transition overflow-hidden"
                >
                  <Paperclip className="w-4 h-4 text-indigo-600 mx-auto mb-1" />
                  {attendanceFile ? (
                    <p
                      title={attendanceFile.name}
                      className="text-xs font-extrabold text-indigo-700 truncate px-2"
                    >
                      {attendanceFile.name}
                    </p>
                  ) : (
                    <>
                      <p className="text-xs font-bold text-slate-700">
                        클릭하여 [근태 보고서] 파일 선택
                      </p>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        엑셀(.xlsx, .csv), PDF, 한글, 워드, 이미지 첨부 가능 (20MB 이하)
                      </p>
                    </>
                  )}
                </div>
              </div>

              {/* 특이사항 메모 */}
              <div className="p-3.5 rounded-xl bg-slate-200/90 space-y-1.5">
                <label className="block text-[11px] font-extrabold text-slate-700">
                  본사 전달 특이사항 메모 (선택)
                </label>
                <input
                  type="text"
                  placeholder="예: 입/퇴사자 연차 정산 반영본입니다."
                  value={memo}
                  onChange={(e) => setMemo(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl text-slate-900 font-semibold placeholder:text-slate-400 placeholder:font-normal shadow-sm focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="pt-1 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsUploadOpen(false)}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-200 cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {submitting ? '업로드 중...' : '본사에 보고서 제출하기'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* [모달 2] 상세 열람 · 다운로드 및 MASTER 확인 완료 모달 */}
      {detailItem && (isMaster || detailItem.branch === user.branch) && (
        <div
          onClick={() => setDetailItem(null)}
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#0B1E3B] w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
          >
            <div className="bg-[#0B1E3B] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <CalendarCheck2 className="w-4 h-4 text-blue-400" />
                <h4 className="text-sm font-extrabold tracking-tight">
                  월별 근태 · 연차 보고서 상세 열람
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="text-blue-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="custom-scrollbar bg-slate-100 p-5 space-y-4 overflow-y-auto text-xs">
              {/* 상단 사업장 및 귀속월 요약 */}
              <div className="p-3.5 rounded-xl bg-white border border-slate-300 shadow-sm flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="px-2.5 py-1 rounded-lg bg-slate-200 text-[#0B1E3B] font-extrabold">
                    {detailItem.branch}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-[#0B1E3B] text-white font-extrabold">
                    {formatMonthLabel(detailItem.targetMonth)} 보고
                  </span>
                </div>
                <span className="text-[11px] text-slate-500 font-bold">
                  제출: {detailItem.submitterName} ({formatDate(detailItem.createdAtClient)})
                </span>
              </div>

              {/* 다운로드 카드 2종 */}
              <div className="p-4 rounded-xl bg-slate-200/90 space-y-2.5">
                <p className="text-xs font-extrabold text-[#0B1E3B]">
                  제출된 보고서 파일 다운로드
                </p>

                {/* 연차 보고서 다운로드 */}
                <div className="bg-white border border-slate-300 rounded-xl p-3 shadow-sm flex items-center justify-between gap-3 overflow-hidden">
                  <div className="min-w-0 flex-1">
                    <span className="block text-[10px] font-extrabold text-blue-700">
                      연차 보고서
                    </span>
                    <strong
                      title={detailItem.annualFileName || ''}
                      className="text-xs font-extrabold text-slate-900 truncate block mt-0.5"
                    >
                      {detailItem.annualFileName || '미첨부'}
                    </strong>
                  </div>
                  {detailItem.annualFileDataUrl ? (
                    <a
                      href={detailItem.annualFileDataUrl}
                      target="_blank"
                      rel="noreferrer"
                      download={
                        detailItem.annualFileName ||
                        `${detailItem.branch}_${detailItem.targetMonth}_연차보고서`
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-sm transition shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>다운로드</span>
                    </a>
                  ) : (
                    <span className="text-[11px] font-bold text-slate-400 shrink-0">없음</span>
                  )}
                </div>

                {/* 근태 보고서 다운로드 */}
                <div className="bg-white border border-slate-300 rounded-xl p-3 shadow-sm flex items-center justify-between gap-3 overflow-hidden">
                  <div className="min-w-0 flex-1">
                    <span className="block text-[10px] font-extrabold text-[#1E40AF]">
                      근태 보고서
                    </span>
                    <strong
                      title={detailItem.attendanceFileName || ''}
                      className="text-xs font-extrabold text-slate-900 truncate block mt-0.5"
                    >
                      {detailItem.attendanceFileName || '미첨부'}
                    </strong>
                  </div>
                  {detailItem.attendanceFileDataUrl ? (
                    <a
                      href={detailItem.attendanceFileDataUrl}
                      target="_blank"
                      rel="noreferrer"
                      download={
                        detailItem.attendanceFileName ||
                        `${detailItem.branch}_${detailItem.targetMonth}_근태보고서`
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0B1E3B] hover:bg-[#1E3A8A] text-white text-xs font-extrabold shadow-sm transition shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>다운로드</span>
                    </a>
                  ) : (
                    <span className="text-[11px] font-bold text-slate-400 shrink-0">없음</span>
                  )}
                </div>
              </div>

              {/* 전달 메모 및 본사 피드백 */}
              {(detailItem.memo || detailItem.masterComment || isMaster) && (
                <div
                  className={`p-4 rounded-xl border space-y-2.5 transition ${
                    isRevisionMode
                      ? 'bg-rose-50 border-rose-300'
                      : 'bg-blue-100/80 border-blue-200'
                  }`}
                >
                  {detailItem.memo && (
                    <div className="bg-white border border-slate-300 rounded-xl px-3 py-2 shadow-sm">
                      <span className="block text-[10px] font-bold text-slate-500 mb-0.5">
                        사업장 전달 메모
                      </span>
                      <p className="text-xs font-semibold text-slate-800">{detailItem.memo}</p>
                    </div>
                  )}

                  {isMaster && detailItem.status !== 'CONFIRMED' ? (
                    <div>
                      <label
                        className={`block text-[11px] font-extrabold mb-1 ${
                          isRevisionMode ? 'text-rose-700' : 'text-[#0B1E3B]'
                        }`}
                      >
                        {isRevisionMode
                          ? '보완 요청 사유 입력 (필수) *'
                          : '본사 확인 코멘트 / 보완 지시사항 (선택)'}
                      </label>
                      <input
                        ref={revisionInputRef}
                        type="text"
                        placeholder={
                          isRevisionMode
                            ? '사업장에 전달할 보완·재등록 사유를 입력해 주세요.'
                            : '예: 연차·근태 이상 없이 확인 완료했습니다.'
                        }
                        value={masterComment}
                        onChange={(e) => setMasterComment(e.target.value)}
                        className={`w-full px-3 py-2 text-xs bg-white border rounded-xl text-slate-900 font-semibold shadow-sm focus:outline-none ${
                          isRevisionMode
                            ? 'border-rose-400 ring-2 ring-rose-500/20 focus:border-rose-600'
                            : 'border-slate-300 focus:border-blue-600'
                        }`}
                      />
                    </div>
                  ) : (
                    detailItem.masterComment && (
                      <div className="bg-white border border-blue-300 rounded-xl px-3 py-2 shadow-sm">
                        <span className="block text-[10px] font-bold text-blue-600 mb-0.5">
                          본사 확인 코멘트
                        </span>
                        <p className="text-xs font-extrabold text-[#0B1E3B]">
                          {detailItem.masterComment}
                        </p>
                      </div>
                    )
                  )}
                </div>
              )}
            </div>

            {/* 하단 버튼 바 */}
            <div className="px-5 py-3.5 bg-slate-200/95 border-t border-slate-300/80 flex items-center justify-between shrink-0">
              {isMaster && detailItem.status !== 'CONFIRMED' ? (
                isRevisionMode ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={processing || !masterComment.trim()}
                      onClick={() => handleRequestRevision(detailItem)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-sm transition cursor-pointer disabled:opacity-40"
                    >
                      <AlertCircle className="w-3.5 h-3.5" />
                      <span>보완 요청 전송</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsRevisionMode(false)}
                      className="px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-600 text-xs font-bold transition cursor-pointer"
                    >
                      취소
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() => handleConfirmReport(detailItem)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1E3B] hover:bg-[#15325E] text-white text-xs font-extrabold shadow-sm transition cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-sky-300" />
                      <span>확인 완료 처리</span>
                    </button>
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() => {
                        if (masterComment.trim()) {
                          handleRequestRevision(detailItem);
                        } else {
                          setIsRevisionMode(true);
                          setTimeout(() => revisionInputRef.current?.focus(), 50);
                        }
                      }}
                      className="px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-rose-50 hover:text-rose-600 text-slate-700 text-xs font-bold transition cursor-pointer"
                    >
                      보완 요청
                    </button>
                  </div>
                )
              ) : !isMaster && detailItem.status === 'REVISION' ? (
                <button
                  type="button"
                  onClick={() => openResubmitModal(detailItem)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-sm transition cursor-pointer"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  <span>파일 수정 · 재제출하기</span>
                </button>
              ) : (
                <div />
              )}

              <button
                type="button"
                onClick={() => {
                  setDetailItem(null);
                  setIsRevisionMode(false);
                }}
                className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* [모달 3] 시스템 팝업 대체용 커스텀 보고 내역 삭제 확인 모달 */}
      {deleteTarget && (
        <div
          onClick={() => setDeleteTarget(null)}
          className="fixed inset-0 z-[60] bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#0B1E3B] w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden border border-white/10"
          >
            <div className="px-5 py-4 text-white flex items-center justify-between">
              <h4 className="text-sm font-extrabold flex items-center gap-2">
                <Trash2 className="w-4 h-4 text-sky-300" />
                근태 보고 내역 삭제
              </h4>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="text-blue-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-100 p-5 space-y-4">
              <div className="p-3.5 rounded-xl bg-white border border-slate-300 space-y-1.5">
                <p className="text-xs font-extrabold text-[#0B1E3B]">
                  [{deleteTarget.branch}] {formatMonthLabel(deleteTarget.targetMonth)} 정기보고
                </p>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  해당 월의 연차 · 근태 보고 내역을 삭제하시겠습니까? 삭제 후에는 첨부 파일을 복구할 수 없습니다.
                </p>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={executeDeleteReport}
                  className="px-4 py-2 rounded-xl bg-[#0B1E3B] hover:bg-[#1E3A8A] text-white text-xs font-extrabold shadow-sm cursor-pointer"
                >
                  삭제하기
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}