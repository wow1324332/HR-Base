
// src/components/RequestBoard.jsx
import React, { useState, useRef } from 'react';
import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  FilePlus2,
  UploadCloud,
  Download,
  CheckCircle2,
  Clock,
  XCircle,
  FileText,
  Trash2,
  X,
  Building2,
  Paperclip,
  Search,
  Eye,
  EyeOff,
  Ban,
  ArrowLeft,
  ChevronRight,
  ShieldCheck,
  CalendarClock,
  AlertTriangle,
} from 'lucide-react';
import CustomDatePicker from './CustomDatePicker';
import { db } from '../firebaseConfig';
import { uploadFileToStorage } from '../utils/storageUpload';
import { DOC_CATEGORIES, ROLES, BRANCH_LIST } from '../constants';

const DOC_FILE_ACCEPT =
  'image/*,application/pdf,.pdf,.doc,.docx,.xls,.xlsx,.csv,.hwp,.hwpx,.ppt,.pptx,.txt,.zip';

const getTodayYmd = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
};

const INITIAL_FORM = {
  docType: DOC_CATEGORIES[0],
  // 공통 신청자(임직원) 정보
  targetName: '',
  targetEmpNo: '',
  joinDate: '',
  department: '',
  desiredDate: '', // 필수 희망 처리 기한 ('YYYY-MM-DD')
  // 1. 재직증명 신청서 전용 항목
  position: '',
  birthDate: '',
  purpose: '',
  quantity: 1,
  needWithholding: false,
  withholdingYear: String(new Date().getFullYear() - 1),
  withholdingQty: 1,
  // 2. 건강보험 피부양자 신청서 전용 항목
  dependentName: '',
  dependentRrn: '',
  dependentRelation: '',
  // 공통 전달 메모
  memo: '',
};

export default function RequestBoard({
  user,
  requests,
  mode = 'active', // 'active' (문서 접수 및 발급) | 'history' (발급 내역)
  externalFormModal,
  setExternalFormModal,
}) {
  const isMaster = user.role === ROLES.MASTER;
  const isHistoryMode = mode === 'history';

  // 신청 모달 상태 ('SELECT': 서류 선택 화면 | 'FORM': 선택된 양식 작성 화면)
  const [localModalOpen, setLocalModalOpen] = useState(false);
  const [editingReq, setEditingReq] = useState(null);
  const [modalStep, setModalStep] = useState('SELECT');
  const isModalOpen = externalFormModal?.isOpen || localModalOpen;

  const [form, setForm] = useState(INITIAL_FORM);
  const [evidenceFile, setEvidenceFile] = useState(null); // 피부양자 증빙(가족관계증명서)
  const evidenceInputRef = useRef(null);
  const [submitting, setSubmitting] = useState(false);

  // 클릭 시 열리는 상세 정보 모달 상태 & 주민등록번호 보안 열람 토글
  const [detailReq, setDetailReq] = useState(null);
  const [revealedRrnId, setRevealedRrnId] = useState(null);
  const [isRejectMode, setIsRejectMode] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const rejectInputRef = useRef(null);

  // MASTER 파일 업로드 모달 상태 (재직증명서+원천징수영수증 동시 첨부 대비 배열 관리)
  const [selectedReq, setSelectedReq] = useState(null);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [masterComment, setMasterComment] = useState('');
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef(null);

  // 사업장 필터 및 대상자 검색 상태
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [searchKeyword, setSearchKeyword] = useState('');
  const [confirmModal, setConfirmModal] = useState(null); // { type: 'DISCARD' | 'RESTORE' | 'DELETE', target: req }

  // 외부(AI 봇 등)에서 모달 오픈 요청 시 폼 동기화
  React.useEffect(() => {
    if (externalFormModal?.isOpen && externalFormModal?.prefill) {
      setForm((prev) => ({
        ...prev,
        ...externalFormModal.prefill,
      }));
      setModalStep('FORM');
    }
  }, [externalFormModal]);

  const closeRequestModal = () => {
    setLocalModalOpen(false);
    setEditingReq(null);
    if (setExternalFormModal) {
      setExternalFormModal({ isOpen: false, prefill: null });
    }
  };

  // [MEMBER] 피부양자 신청용 증빙서류(가족관계증명서) 파일 선택 (20MB 지원)
  const handleEvidenceSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      alert('증빙 파일은 20MB 이하의 PDF 또는 이미지 파일을 첨부해 주세요.');
      e.target.value = '';
      return;
    }
    setEvidenceFile({
      name: file.name,
      rawFile: file,
    });
  };

  // [MEMBER] 반려된 문서 기존 데이터 불러와 수정·재신청 모달 열기
  const openResubmitModal = (reqItem) => {
    const isEmploymentCert = reqItem.docType === DOC_CATEGORIES[0];
    setEditingReq(reqItem);
    setForm({
      docType: reqItem.docType || DOC_CATEGORIES[0],
      targetName: reqItem.targetName || '',
      targetEmpNo: reqItem.targetEmpNo || '',
      joinDate: reqItem.joinDate || '',
      department: reqItem.department || '',
      desiredDate: reqItem.desiredDate || '',
      position: reqItem.position || '',
      birthDate: reqItem.birthDate || '',
      purpose: isEmploymentCert ? reqItem.purpose || '' : '',
      quantity: reqItem.quantity || 1,
      needWithholding: Boolean(reqItem.needWithholding),
      withholdingYear: reqItem.withholdingYear || String(new Date().getFullYear() - 1),
      withholdingQty: reqItem.withholdingQty || 1,
      dependentName: reqItem.dependentName || '',
      dependentRrn: reqItem.dependentRrn || '',
      dependentRelation: reqItem.dependentRelation || '',
      memo: reqItem.memo || '',
    });

    if (!isEmploymentCert && reqItem.evidenceFileDataUrl) {
      setEvidenceFile({
        name: reqItem.evidenceFileName || '기존 첨부 가족관계증명서',
        existingUrl: reqItem.evidenceFileDataUrl,
      });
    } else {
      setEvidenceFile(null);
    }

    setDetailReq(null);
    setIsRejectMode(false);
    setRejectReason('');
    setModalStep('FORM');
    setLocalModalOpen(true);
  };

  // [MEMBER] 새 문서 신청 등록 및 반려 건 보완 재신청
  const handleCreateRequest = async (e) => {
    e.preventDefault();
    const isEmploymentCert = form.docType === DOC_CATEGORIES[0];

    if (!form.joinDate) {
      alert('임직원의 입사일자를 선택해 주세요.');
      return;
    }
    if (isEmploymentCert && !form.birthDate) {
      alert('임직원의 생년월일을 선택해 주세요.');
      return;
    }
    if (!form.desiredDate) {
      alert('희망 처리 기한(언제까지 필요한지)을 반드시 선택해 주세요.');
      return;
    }
    if (!isEmploymentCert && !evidenceFile) {
      alert('피부양자 본인 기준의 가족관계증명서(상세) 증빙 파일을 첨부해 주세요.');
      return;
    }

    setSubmitting(true);
    try {
      let finalEvidenceName = null;
      let finalEvidenceUrl = null;

      if (!isEmploymentCert && evidenceFile) {
        if (evidenceFile.rawFile) {
          const uploadedEvidence = await uploadFileToStorage(
            evidenceFile.rawFile,
            `evidence_docs/${user.branch}`
          );
          finalEvidenceName = uploadedEvidence.name;
          finalEvidenceUrl = uploadedEvidence.url;
        } else if (evidenceFile.existingUrl) {
          finalEvidenceName = evidenceFile.name;
          finalEvidenceUrl = evidenceFile.existingUrl;
        }
      }

      const summaryPurpose = isEmploymentCert
        ? form.purpose.trim()
        : `피부양자 등재 (${form.dependentName.trim()} · ${form.dependentRelation.trim()})`;

      const formPayload = {
        docType: form.docType,
        targetName: form.targetName.trim(),
        targetEmpNo: form.targetEmpNo.trim(),
        joinDate: form.joinDate,
        department: form.department.trim(),
        desiredDate: form.desiredDate,
        position: isEmploymentCert ? form.position.trim() : '',
        birthDate: isEmploymentCert ? form.birthDate : '',
        purpose: summaryPurpose,
        quantity: isEmploymentCert ? Number(form.quantity) || 1 : 1,
        needWithholding: isEmploymentCert ? form.needWithholding : false,
        withholdingYear:
          isEmploymentCert && form.needWithholding ? form.withholdingYear.trim() : '',
        withholdingQty:
          isEmploymentCert && form.needWithholding ? Number(form.withholdingQty) || 1 : 0,
        dependentName: !isEmploymentCert ? form.dependentName.trim() : '',
        dependentRrn: !isEmploymentCert ? form.dependentRrn.trim() : '',
        dependentRelation: !isEmploymentCert ? form.dependentRelation.trim() : '',
        evidenceFileName: finalEvidenceName,
        evidenceFileDataUrl: finalEvidenceUrl,
        memo: form.memo.trim(),
        status: 'PENDING', // 재신청 시 다시 본사 대기중 상태로 전환
      };

      if (editingReq) {
        await updateDoc(doc(db, 'hr_requests', editingReq.id), {
          ...formPayload,
          resubmittedAtClient: Date.now(),
        });
      } else {
        await addDoc(collection(db, 'hr_requests'), {
          ...formPayload,
          requesterUid: user.uid,
          requesterName: user.name,
          branch: user.branch,
          issuedFiles: [],
          fileName: null,
          fileDataUrl: null,
          masterComment: '',
          createdAt: serverTimestamp(),
          createdAtClient: Date.now(),
        });
      }

      setForm(INITIAL_FORM);
      setEvidenceFile(null);
      closeRequestModal();
    } catch (err) {
      console.error(err);
      alert('신청 저장 중 오류가 발생했습니다. 첨부 파일 용량이나 네트워크를 확인해 주세요.');
    } finally {
      setSubmitting(false);
    }
  };

  // [MASTER] 발급할 문서 파일 선택 (다중 첨부 · 파일당 20MB 지원)
  const handleFileSelect = (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const oversized = files.find((f) => f.size > 20 * 1024 * 1024);
    if (oversized) {
      alert(`${oversized.name} 파일이 20MB를 초과합니다. 20MB 이하 파일로 등록해 주세요.`);
      e.target.value = '';
      return;
    }

    setSelectedFiles((prev) => [
      ...prev,
      ...files.map((f) => ({ name: f.name, rawFile: f })),
    ]);
    e.target.value = '';
  };

  // [MASTER] 문서 파일 Storage 업로드 및 발급·처리 완료
  const handleMasterIssue = async (e) => {
    e.preventDefault();
    if (!selectedReq) return;

    const isEmploymentCert = selectedReq.docType === DOC_CATEGORIES[0];
    if (isEmploymentCert && selectedFiles.length === 0) {
      alert('발급할 증명서 파일을 첨부해 주세요.');
      return;
    }

    setUploading(true);
    try {
      // 선택한 파일들을 Firebase Storage에 업로드
      const uploadedFiles = await Promise.all(
        selectedFiles.map((item) =>
          uploadFileToStorage(item.rawFile, `issued_docs/${selectedReq.id}`)
        )
      );

      const ref = doc(db, 'hr_requests', selectedReq.id);
      await updateDoc(ref, {
        status: 'COMPLETED',
        issuedFiles: uploadedFiles,
        fileName: uploadedFiles[0]?.name || null,
        fileDataUrl: uploadedFiles[0]?.url || null,
        masterComment:
          masterComment.trim() ||
          (isEmploymentCert
            ? '검토 후 증명서 발급이 완료되었습니다.'
            : '건강보험 피부양자 등재 처리가 완료되었습니다.'),
        issuedBy: user.name,
        issuedAtClient: Date.now(),
      });
      setSelectedReq(null);
      setSelectedFiles([]);
      setMasterComment('');
    } catch (err) {
      console.error(err);
      alert('파일 업로드 또는 처리 중 오류가 발생했습니다. Storage 권한을 확인해 주세요.');
    } finally {
      setUploading(false);
    }
  };

  // [MASTER] 발급 내역 보안 폐기 / 복구 모달 오픈
  const handleDiscard = (req) => {
    if (!isMaster || !req) return;
    setConfirmModal({ type: 'DISCARD', target: req });
  };

  const handleRestoreDiscard = (req) => {
    if (!isMaster || !req) return;
    setConfirmModal({ type: 'RESTORE', target: req });
  };

  // [MASTER] 반려 처리 (브라우저 기본 prompt 제거 · 인라인 사유 입력 방식)
  const handleReject = async (reqItem) => {
    if (!isMaster || !reqItem) return;
    const reason = rejectReason.trim();
    if (!reason) {
      setIsRejectMode(true);
      setTimeout(() => rejectInputRef.current?.focus(), 50);
      return;
    }

    setRejecting(true);
    try {
      await updateDoc(doc(db, 'hr_requests', reqItem.id), {
        status: 'REJECTED',
        masterComment: reason,
      });
      setDetailReq(null);
      setIsRejectMode(false);
      setRejectReason('');
    } catch (err) {
      console.error(err);
      alert('반려 처리 중 오류가 발생했습니다.');
    } finally {
      setRejecting(false);
    }
  };

  // 내역 삭제 모달 오픈 및 통합 확인 실행
  const handleDelete = (reqOrId) => {
    const target =
      typeof reqOrId === 'object'
        ? reqOrId
        : requests.find((r) => r.id === reqOrId);
    if (!target) return;
    setConfirmModal({ type: 'DELETE', target });
  };

  const executeConfirmAction = async () => {
    if (!confirmModal?.target) return;
    const { type, target } = confirmModal;

    try {
      if (type === 'DISCARD') {
        await updateDoc(doc(db, 'hr_requests', target.id), {
          isDiscarded: true,
          discardedAtClient: Date.now(),
          discardedBy: user.name,
        });
        if (detailReq?.id === target.id) {
          setDetailReq((prev) => (prev ? { ...prev, isDiscarded: true } : null));
        }
      } else if (type === 'RESTORE') {
        await updateDoc(doc(db, 'hr_requests', target.id), {
          isDiscarded: false,
        });
        if (detailReq?.id === target.id) {
          setDetailReq((prev) => (prev ? { ...prev, isDiscarded: false } : null));
        }
      } else if (type === 'DELETE') {
        await deleteDoc(doc(db, 'hr_requests', target.id));
        if (detailReq?.id === target.id) {
          setDetailReq(null);
        }
      }
      setConfirmModal(null);
    } catch (err) {
      console.error(err);
    }
  };

  // 권한 + 메뉴 모드(접수/발급 vs 발급내역) + 사업장/검색어 필터링
  const visibleRequests = requests
    .filter((r) => (isMaster ? true : r.branch === user.branch))
    .filter((r) =>
      isHistoryMode ? r.status === 'COMPLETED' : r.status !== 'COMPLETED'
    )
    .filter((r) =>
      isMaster && branchFilter !== 'ALL' ? r.branch === branchFilter : true
    )
    .filter((r) => {
      if (!searchKeyword.trim()) return true;
      const kw = searchKeyword.trim().toLowerCase();
      return (
        r.targetName?.toLowerCase().includes(kw) ||
        r.docType?.toLowerCase().includes(kw) ||
        r.requesterName?.toLowerCase().includes(kw)
      );
    });

  const todayYmd = getTodayYmd();

  // 희망 처리일 배지 정보 계산 ('overdue' | 'today' | 'upcoming')
  const getDesiredDateInfo = (ymd, status) => {
    if (!ymd || status === 'COMPLETED') return null;
    const shortDate = ymd.slice(5).replace('-', '.');

    const targetMs = new Date(`${ymd}T00:00:00`).getTime();
    const todayMs = new Date(`${todayYmd}T00:00:00`).getTime();
    const diffDays = Math.round((targetMs - todayMs) / (1000 * 60 * 60 * 24));

    if (diffDays < 0) {
      return {
        shortDate,
        label: `${Math.abs(diffDays)}일 지연`,
        tone: 'overdue',
      };
    }
    if (diffDays === 0) {
      return {
        shortDate,
        label: '오늘 마감',
        tone: 'today',
      };
    }
    return {
      shortDate,
      label: `D-${diffDays}`,
      tone: 'upcoming',
    };
  };

  // [MASTER 기본 대시보드 전용] 전체 PENDING 건 중 기한 경과 & 오늘 마감 건 추출
  const masterPendingList = isMaster && !isHistoryMode
    ? requests
        .filter((r) => r.status === 'PENDING' && r.desiredDate)
        .filter((r) => (branchFilter !== 'ALL' ? r.branch === branchFilter : true))
    : [];

  const overdueTasks = masterPendingList
    .filter((r) => r.desiredDate < todayYmd)
    .sort((a, b) => a.desiredDate.localeCompare(b.desiredDate));

  const todayTasks = masterPendingList.filter((r) => r.desiredDate === todayYmd);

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
      <div className="p-5 bg-gradient-to-r from-[#0B1E3B] via-[#102A52] to-[#17376E] text-white border-b border-blue-950 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-extrabold text-white tracking-tight">
                {isHistoryMode
                  ? '발급 완료 문서 내역'
                  : isMaster
                  ? '문서 접수 및 발급 처리'
                  : `${user.branch} 문서 신청 및 진행 현황`}
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-white/10 border border-white/15 text-[11px] font-extrabold text-sky-300">
                총 {visibleRequests.length}건
              </span>
            </div>
            <p className="text-xs text-blue-200/80 mt-0.5">
              {isHistoryMode
                ? '발급이 완료된 인사 문서 이력을 조회하고 첨부 파일을 다운로드합니다.'
                : isMaster
                ? '사업장에서 접수된 대기 건을 검토하고 문서 파일을 등록해 발급 처리합니다.'
                : '필요한 인사 문서를 본사에 신청하고 실시간 진행 상태를 확인합니다.'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {/* 검색창 */}
            <div className="relative w-full sm:w-52">
              <input
                type="text"
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
                placeholder="대상자명 · 문서종류 검색"
                className="w-full pl-8 pr-3 py-2 text-xs bg-white text-slate-900 font-semibold placeholder:text-slate-400 placeholder:font-normal border border-white/20 rounded-xl shadow-xs focus:outline-none focus:ring-2 focus:ring-sky-400"
              />
              <Search className="w-3.5 h-3.5 text-blue-600 absolute left-2.5 top-2.5" />
            </div>

            {/* MEMBER 전용: 접수 화면에서만 새 문서 신청 버튼 노출 */}
            {!isMaster && !isHistoryMode && (
              <button
                type="button"
                onClick={() => {
                  setEditingReq(null);
                  setForm(INITIAL_FORM);
                  setEvidenceFile(null);
                  setModalStep('SELECT');
                  setLocalModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-500 hover:bg-blue-400 text-white text-xs font-extrabold shadow-sm transition cursor-pointer shrink-0"
              >
                <FilePlus2 className="w-4 h-4" />
                <span>문서 신청</span>
              </button>
            )}
          </div>
        </div>

        {/* MASTER 전용: 사업장별 필터 탭 (스케줄러 필터와 동일 톤) */}
        {isMaster && (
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
        )}
      </div>

      {/* 베젤 내부 영역 (상단 기한 브리핑 + 문서 목록 카드) */}
      <div className="p-3 sm:p-4 space-y-3.5">
        {/* MASTER 접수 화면 전용: 미처리 지연 건 & 오늘 마감 건 브리핑 (블루·네이비 톤온톤) */}
        {isMaster && !isHistoryMode && (overdueTasks.length > 0 || todayTasks.length > 0) && (
          <div
            className={`grid grid-cols-1 ${
              overdueTasks.length > 0 && todayTasks.length > 0 ? 'lg:grid-cols-2' : ''
            } gap-3`}
          >
            {/* 1. 기한이 지난 미처리 요청 (핑크·로즈 경고 톤) */}
            {overdueTasks.length > 0 && (
              <div className="p-4 rounded-xl bg-rose-50/95 border border-rose-300 shadow-sm space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-rose-600 text-white flex items-center justify-center shrink-0">
                      <AlertTriangle className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-extrabold text-rose-950">
                        희망 기한이 지난 미처리 요청
                      </h4>
                      <p className="text-[11px] text-rose-700 font-semibold">
                        우선 확인이 필요한 지연 문서 {overdueTasks.length}건
                      </p>
                    </div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-rose-600 text-white text-[11px] font-extrabold">
                    지연 {overdueTasks.length}건
                  </span>
                </div>

                <div className="space-y-1.5">
                  {overdueTasks.map((item) => {
                    const dInfo = getDesiredDateInfo(item.desiredDate, item.status);
                    return (
                      <div
                        key={item.id}
                        onClick={() => {
                          setRevealedRrnId(null);
                          setIsRejectMode(false);
                          setRejectReason('');
                          setDetailReq(item);
                        }}
                        className="px-3 py-2 rounded-lg bg-white hover:bg-rose-100/60 border border-rose-200/90 flex items-center justify-between gap-2 cursor-pointer transition shadow-2xs"
                      >
                        <div className="flex items-center gap-2 min-w-0 text-xs">
                          <span className="px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-900 text-[10px] font-extrabold shrink-0">
                            {item.branch}
                          </span>
                          <strong className="font-extrabold text-slate-900 truncate">
                            {item.targetName}
                          </strong>
                          <span className="text-slate-500 text-[11px] truncate">
                            · {item.docType}
                          </span>
                        </div>
                        <span className="text-[11px] font-extrabold text-rose-600 shrink-0">
                          {dInfo?.shortDate} 희망 ({dInfo?.label})
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 2. 오늘까지 희망 처리일인 요청 */}
            {todayTasks.length > 0 && (
              <div className="p-4 rounded-xl bg-white border border-blue-400/70 shadow-sm space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-[#2563EB] text-white flex items-center justify-center shrink-0">
                      <CalendarClock className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-extrabold text-[#0B1E3B]">
                        오늘 마감 예정인 문서 요청
                      </h4>
                      <p className="text-[11px] text-blue-700 font-semibold">
                        오늘({todayYmd.slice(5).replace('-', '.')}) 희망 마감 문서 {todayTasks.length}건
                      </p>
                    </div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#2563EB] text-white text-[11px] font-extrabold">
                    오늘 {todayTasks.length}건
                  </span>
                </div>

                <div className="space-y-1.5">
                  {todayTasks.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => {
                        setRevealedRrnId(null);
                        setIsRejectMode(false);
                        setRejectReason('');
                        setDetailReq(item);
                      }}
                      className="px-3 py-2 rounded-lg bg-blue-50/70 hover:bg-blue-100/70 border border-blue-200 flex items-center justify-between gap-2 cursor-pointer transition"
                    >
                      <div className="flex items-center gap-2 min-w-0 text-xs">
                        <span className="px-1.5 py-0.5 rounded bg-white border border-blue-200 text-[#0B1E3B] text-[10px] font-extrabold shrink-0">
                          {item.branch}
                        </span>
                        <strong className="font-extrabold text-[#0B1E3B] truncate">
                          {item.targetName}
                        </strong>
                        <span className="text-slate-600 text-[11px] truncate">
                          · {item.docType}
                        </span>
                      </div>
                      <span className="text-[11px] font-extrabold text-blue-700 shrink-0">
                        오늘 마감
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 문서 목록 카드 */}
        <div className="bg-white rounded-xl border border-slate-400/80 shadow-sm overflow-hidden">
          {/* 목록 서브 헤더 바 */}
          <div className="px-4 py-2.5 bg-[#132C52] text-white border-b border-slate-400/80 flex items-center justify-between text-xs font-extrabold select-none">
            <span>진행 상태 · 신청 문서 정보</span>
            <span className="hidden sm:inline text-blue-200">열람 · 관리</span>
          </div>

          {/* 리스트 본문 (슬레이트 바탕 + 항목 하단 경계선으로 빈 공간 구분) */}
          <div className="bg-slate-100/90 min-h-[360px]">
            {visibleRequests.length === 0 ? (
              <div className="py-20 text-center px-4">
                <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-200/80 text-blue-500 flex items-center justify-center mx-auto mb-3">
                  <FileText className="w-6 h-6" />
                </div>
                <p className="text-sm font-bold text-[#0B1E3B]">
                  {isHistoryMode
                    ? '발급 완료된 문서 내역이 없습니다.'
                    : '현재 대기 중인 문서 접수 내역이 없습니다.'}
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  {isHistoryMode
                    ? '문서 발급 처리가 완료되면 이곳에 이력과 파일이 자동으로 보관됩니다.'
                    : isMaster
                    ? '사업장에서 새 문서를 신청하면 실시간으로 이곳에 접수됩니다.'
                    : '우측 상단 [문서 신청] 버튼을 눌러 본사에 문서를 요청해 보세요.'}
                </p>
              </div>
            ) : (
              visibleRequests.map((req) => {
                const isEmploymentCert = req.docType === DOC_CATEGORIES[0];
                const isDiscarded = Boolean(req.isDiscarded);
                const isLockedForMember = !isMaster && isDiscarded;
                const dInfo = !isLockedForMember
                  ? getDesiredDateInfo(req.desiredDate, req.status)
                  : null;

                return (
                  <div
                    key={req.id}
                    onClick={() => {
                      if (isLockedForMember) return;
                      setRevealedRrnId(null);
                      setIsRejectMode(false);
                      setRejectReason('');
                      setDetailReq(req);
                    }}
                    className={`px-4 py-3.5 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-300/90 ${
                      isLockedForMember
                        ? 'bg-slate-200/70 opacity-65 cursor-not-allowed select-none'
                        : isDiscarded
                        ? 'bg-slate-200/60 hover:bg-slate-200 cursor-pointer group'
                        : dInfo?.tone === 'overdue'
                        ? 'bg-rose-50/60 hover:bg-rose-100/60 cursor-pointer group'
                        : req.status === 'PENDING'
                        ? 'bg-white hover:bg-blue-50/50 cursor-pointer group'
                        : 'bg-slate-50/90 hover:bg-blue-50/40 cursor-pointer group'
                    }`}
                  >
                    {/* 좌측 식별 정보 및 블루 톤온톤 배지 */}
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      {isDiscarded ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-extrabold bg-slate-300 text-slate-600 border border-slate-400/50 shrink-0">
                          <Ban className="w-3 h-3" /> 보안 폐기됨
                        </span>
                      ) : (
                        <>
                          {req.status === 'PENDING' && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-extrabold bg-[#2563EB] text-white shadow-2xs shrink-0">
                              <Clock className="w-3 h-3 text-sky-200" /> 접수·대기중
                            </span>
                          )}
                          {req.status === 'COMPLETED' && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-extrabold bg-[#DBEAFE] text-[#1E3A8A] border border-[#93C5FD] shrink-0">
                              <CheckCircle2 className="w-3 h-3" /> 발급완료
                            </span>
                          )}
                          {req.status === 'REJECTED' && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-extrabold bg-[#071429] text-sky-200 ring-1 ring-blue-400/40 shrink-0">
                              <XCircle className="w-3 h-3 text-sky-300" /> 반려됨
                            </span>
                          )}
                        </>
                      )}

                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-extrabold px-2 py-0.5 rounded-md border shrink-0 ${
                          isLockedForMember
                            ? 'bg-slate-200 border-slate-300 text-slate-500'
                            : 'bg-slate-100 border-slate-300 text-[#0B1E3B]'
                        }`}
                      >
                        <Building2
                          className={`w-3 h-3 ${
                            isLockedForMember ? 'text-slate-400' : 'text-blue-600'
                          }`}
                        />
                        {req.branch}
                      </span>

                      <span
                        className={`text-[11px] font-extrabold px-2 py-0.5 rounded-md shrink-0 ${
                          isLockedForMember
                            ? 'bg-slate-400 text-white'
                            : isEmploymentCert
                            ? 'bg-[#0B1E3B] text-white'
                            : 'bg-[#1E40AF] text-white'
                        }`}
                      >
                        {req.docType}
                      </span>

                      <span
                        className={`text-sm font-extrabold transition truncate ${
                          isLockedForMember
                            ? 'text-slate-500 line-through decoration-slate-400'
                            : 'text-[#0B1E3B] group-hover:text-blue-700'
                        }`}
                      >
                        {req.targetName}
                      </span>

                      {dInfo && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-extrabold shrink-0 ${
                            dInfo.tone === 'overdue'
                              ? 'bg-rose-600 text-white shadow-2xs'
                              : dInfo.tone === 'today'
                              ? 'bg-[#1D4ED8] text-white'
                              : 'bg-[#DBEAFE] text-[#0B1E3B] border border-[#93C5FD]'
                          }`}
                        >
                          <CalendarClock className="w-3 h-3" />
                          <span>
                            {dInfo.shortDate} 희망 · {dInfo.label}
                          </span>
                        </span>
                      )}

                      <span className="text-[11px] text-slate-500 font-semibold ml-0.5 shrink-0">
                        · {formatDate(req.createdAtClient)} 접수
                      </span>
                    </div>

                    {/* 우측 액션 버튼 영역 */}
                    <div
                      className="flex items-center gap-1.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {isLockedForMember ? (
                        <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-300/80 text-slate-500 text-xs font-bold cursor-not-allowed">
                          <Ban className="w-3.5 h-3.5" />
                          열람 불가 (폐기됨)
                        </span>
                      ) : (
                        <>
                          {!isMaster && req.status === 'REJECTED' ? (
                            <button
                              type="button"
                              onClick={() => openResubmitModal(req)}
                              className="px-3 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-extrabold shadow-2xs transition cursor-pointer"
                            >
                              보완 재신청
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setRevealedRrnId(null);
                                setIsRejectMode(false);
                                setRejectReason('');
                                setDetailReq(req);
                              }}
                              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-[#0B1E3B] border border-slate-300 hover:border-[#0B1E3B] text-[#0B1E3B] hover:text-white text-xs font-extrabold transition cursor-pointer"
                            >
                              상세 열람
                            </button>
                          )}

                          {/* MASTER 전용: 발급 내역 화면에서 [폐기] 버튼 노출 */}
                          {isMaster && isHistoryMode && !isDiscarded && (
                            <button
                              type="button"
                              onClick={() => handleDiscard(req)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0B1E3B] hover:bg-[#1E3A8A] text-sky-200 text-xs font-extrabold shadow-2xs transition cursor-pointer"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>폐기</span>
                            </button>
                          )}

                          {(isMaster || req.status === 'PENDING' || req.status === 'REJECTED') && (
                            <button
                              type="button"
                              onClick={() => handleDelete(req)}
                              title="내역 완전 삭제"
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-[#1E3A8A] border border-slate-300 hover:border-[#1E3A8A] text-slate-600 hover:text-white transition cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
      {/* [모달 1] MEMBER 인사 서류 선택 및 맞춤 신청 모달 */}
      {isModalOpen && (
        <div
          onClick={closeRequestModal}
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#0B1E3B] w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
          >
            {/* 모달 상단 헤더 */}
            <div className="bg-[#0B1E3B] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                {modalStep === 'FORM' ? (
                  <button
                    type="button"
                    onClick={() => setModalStep('SELECT')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-blue-200 hover:text-white text-[11px] font-bold transition cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>서류 변경</span>
                  </button>
                ) : (
                  <FilePlus2 className="w-4 h-4 text-blue-400" />
                )}
                <h4 className="text-sm font-extrabold tracking-tight">
                  {modalStep === 'SELECT'
                    ? `접수할 인사 서류 선택 (${user.branch})`
                    : `${form.docType} 작성`}
                </h4>
              </div>
              <button
                type="button"
                onClick={closeRequestModal}
                className="text-blue-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* STEP 1: 신청할 문서 종류 2종 선택 화면 */}
            {modalStep === 'SELECT' ? (
              <div className="bg-slate-100 p-5 space-y-3">
                <p className="text-xs font-bold text-slate-600 px-0.5">
                  본사에 신청하실 서류를 선택하면 전용 입력 양식이 열립니다.
                </p>

                <button
                  type="button"
                  onClick={() => {
                    setForm({ ...INITIAL_FORM, docType: DOC_CATEGORIES[0] });
                    setEvidenceFile(null);
                    setModalStep('FORM');
                  }}
                  className="w-full p-4 rounded-xl bg-white hover:bg-blue-50/80 border border-slate-300 hover:border-blue-600 shadow-sm flex items-center justify-between gap-4 text-left transition group cursor-pointer"
                >
                  <div className="flex items-center gap-3.5">
                    <div className="w-11 h-11 rounded-xl bg-[#0B1E3B] group-hover:bg-blue-600 text-white flex items-center justify-center shrink-0 transition">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-sm font-extrabold text-[#0B1E3B] group-hover:text-blue-700">
                        {DOC_CATEGORIES[0]}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        재직증명서 발급 요청 및 원천징수영수증 동시 신청
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-slate-400 group-hover:text-blue-600 shrink-0 transition" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setForm({ ...INITIAL_FORM, docType: DOC_CATEGORIES[1] });
                    setEvidenceFile(null);
                    setModalStep('FORM');
                  }}
                  className="w-full p-4 rounded-xl bg-white hover:bg-indigo-50/80 border border-slate-300 hover:border-indigo-600 shadow-sm flex items-center justify-between gap-4 text-left transition group cursor-pointer"
                >
                  <div className="flex items-center gap-3.5">
                    <div className="w-11 h-11 rounded-xl bg-indigo-700 group-hover:bg-indigo-600 text-white flex items-center justify-center shrink-0 transition">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-sm font-extrabold text-[#0B1E3B] group-hover:text-indigo-700">
                        {DOC_CATEGORIES[1]}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        가족 피부양자 등재 신청 및 가족관계증명서(상세) 증빙 접수
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-slate-400 group-hover:text-indigo-600 shrink-0 transition" />
                </button>

                <div className="pt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={closeRequestModal}
                    className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-200 cursor-pointer"
                  >
                    닫기
                  </button>
                </div>
              </div>
            ) : (
              /* STEP 2: 선택된 문서 전용 고대비 작성 양식 */
              <form
                onSubmit={handleCreateRequest}
                className="custom-scrollbar bg-slate-100 p-5 space-y-4 overflow-y-auto"
              >
                {editingReq?.masterComment && (
                  <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 text-xs">
                    <span className="block text-[10px] font-extrabold text-rose-600 mb-0.5">
                      본사 반려 사유 (확인 후 내용을 수정해 재접수해 주세요)
                    </span>
                    <p className="font-extrabold text-rose-900">
                      {editingReq.masterComment}
                    </p>
                  </div>
                )}

                <div className="p-4 rounded-xl bg-slate-200/90 space-y-3">
                  <p className="text-xs font-extrabold text-[#0B1E3B]">
                    신청 대상 임직원 정보
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-extrabold text-slate-700 mb-1">이름 *</label>
                      <input
                        type="text"
                        required
                        placeholder="성명 입력"
                        value={form.targetName}
                        onChange={(e) => setForm({ ...form, targetName: e.target.value })}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl text-slate-900 font-semibold placeholder:text-slate-400 placeholder:font-normal shadow-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/25"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-extrabold text-slate-700 mb-1">사번 *</label>
                      <input
                        type="text"
                        required
                        placeholder="사번 입력"
                        value={form.targetEmpNo}
                        onChange={(e) => setForm({ ...form, targetEmpNo: e.target.value })}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl text-slate-900 font-semibold placeholder:text-slate-400 placeholder:font-normal shadow-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/25"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-extrabold text-slate-700 mb-1">부서 *</label>
                      <input
                        type="text"
                        required
                        placeholder="소속 부서 입력"
                        value={form.department}
                        onChange={(e) => setForm({ ...form, department: e.target.value })}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl text-slate-900 font-semibold placeholder:text-slate-400 placeholder:font-normal shadow-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/25"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-extrabold text-slate-700 mb-1">입사일자 *</label>
                      <CustomDatePicker
                        value={form.joinDate}
                        onChange={(ymd) => setForm({ ...form, joinDate: ymd })}
                        placeholder="입사일 선택"
                      />
                    </div>

                    {form.docType === DOC_CATEGORIES[0] && (
                      <>
                        <div>
                          <label className="block text-[11px] font-extrabold text-slate-700 mb-1">직위 *</label>
                          <input
                            type="text"
                            required
                            placeholder="예: 사원, 대리, 과장"
                            value={form.position}
                            onChange={(e) => setForm({ ...form, position: e.target.value })}
                            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl text-slate-900 font-semibold placeholder:text-slate-400 placeholder:font-normal shadow-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/25"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-extrabold text-slate-700 mb-1">생년월일 *</label>
                          <CustomDatePicker
                            value={form.birthDate}
                            onChange={(ymd) => setForm({ ...form, birthDate: ymd })}
                            placeholder="생년월일 선택"
                          />
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {form.docType === DOC_CATEGORIES[0] ? (
                  <div className="p-4 rounded-xl bg-blue-100/85 border border-blue-200 space-y-3">
                    <p className="text-xs font-extrabold text-[#0B1E3B]">발급 상세 정보</p>
                    <div className="grid grid-cols-3 gap-3">
                      <div className="col-span-2">
                        <label className="block text-[11px] font-extrabold text-slate-700 mb-1">사용 용도 *</label>
                        <input
                          type="text"
                          required
                          placeholder="예: 금융기관 제출용 / 관공서 제출용"
                          value={form.purpose}
                          onChange={(e) => setForm({ ...form, purpose: e.target.value })}
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl text-slate-900 font-semibold placeholder:text-slate-400 placeholder:font-normal shadow-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/25"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-extrabold text-slate-700 mb-1">신청 수량(부) *</label>
                        <input
                          type="number"
                          min="1"
                          max="20"
                          required
                          value={form.quantity}
                          onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl text-slate-900 font-semibold shadow-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/25"
                        />
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-blue-300/70">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.needWithholding}
                          onChange={(e) => setForm({ ...form, needWithholding: e.target.checked })}
                          className="w-4 h-4 rounded border-slate-400 text-blue-600 focus:ring-blue-500"
                        />
                        <span className="text-xs font-extrabold text-[#0B1E3B]">
                          원천징수영수증 함께 발급 신청
                        </span>
                      </label>

                      {form.needWithholding && (
                        <div className="mt-2.5 grid grid-cols-2 gap-3 bg-white/90 p-3.5 rounded-xl border border-blue-300">
                          <div>
                            <label className="block text-[11px] font-extrabold text-slate-700 mb-1">발급 대상 연도 *</label>
                            <input
                              type="text"
                              required
                              placeholder="예: 2025년"
                              value={form.withholdingYear}
                              onChange={(e) => setForm({ ...form, withholdingYear: e.target.value })}
                              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 font-semibold shadow-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/25"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-extrabold text-slate-700 mb-1">원천징수 신청 수량(부) *</label>
                            <input
                              type="number"
                              min="1"
                              max="20"
                              required
                              value={form.withholdingQty}
                              onChange={(e) => setForm({ ...form, withholdingQty: e.target.value })}
                              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 font-semibold shadow-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/25"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-indigo-100/85 border border-indigo-200 space-y-3">
                    <p className="text-xs font-extrabold text-[#0B1E3B]">피부양자 등재 대상자 정보</p>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-extrabold text-slate-700 mb-1">추가할 피부양자 이름 *</label>
                        <input
                          type="text"
                          required
                          placeholder="피부양자 성명 입력"
                          value={form.dependentName}
                          onChange={(e) => setForm({ ...form, dependentName: e.target.value })}
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl text-slate-900 font-semibold placeholder:text-slate-400 placeholder:font-normal shadow-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/25"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-extrabold text-slate-700 mb-1">피부양자와의 관계 *</label>
                        <input
                          type="text"
                          required
                          placeholder="예: 배우자, 자녀, 부, 모"
                          value={form.dependentRelation}
                          onChange={(e) => setForm({ ...form, dependentRelation: e.target.value })}
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl text-slate-900 font-semibold placeholder:text-slate-400 placeholder:font-normal shadow-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/25"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-extrabold text-slate-700 mb-1">피부양자 주민등록번호 *</label>
                      <input
                        type="text"
                        required
                        placeholder="하이픈(-)을 포함하여 입력"
                        value={form.dependentRrn}
                        onChange={(e) => setForm({ ...form, dependentRrn: e.target.value })}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl font-mono text-slate-900 font-semibold placeholder:text-slate-400 placeholder:font-sans placeholder:font-normal shadow-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/25"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-extrabold text-slate-800 mb-1">
                        증빙 첨부 : 피부양자 본인 기준 가족관계증명서(상세) *
                      </label>
                      <input
                        ref={evidenceInputRef}
                        type="file"
                        accept={DOC_FILE_ACCEPT}
                        onChange={handleEvidenceSelect}
                        className="hidden"
                      />
                      <div
                        onClick={() => evidenceInputRef.current?.click()}
                        className="border-2 border-dashed border-indigo-400 hover:border-indigo-600 bg-white rounded-xl p-3.5 text-center cursor-pointer shadow-sm transition overflow-hidden"
                      >
                        <Paperclip className="w-4 h-4 text-indigo-600 mx-auto mb-1" />
                        {evidenceFile ? (
                          <p
                            title={evidenceFile.name}
                            className="text-xs font-extrabold text-indigo-700 truncate px-2"
                          >
                            {evidenceFile.name}
                          </p>
                        ) : (
                          <>
                            <p className="text-xs font-bold text-slate-800">
                              클릭하여 가족관계증명서(상세) 파일 첨부
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              반드시 피부양자 본인 기준으로 상세 발급된 서류를 첨부해 주세요
                            </p>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-extrabold text-[#0B1E3B] flex items-center gap-1.5">
                      <CalendarClock className="w-3.5 h-3.5 text-amber-600" />
                      <span>희망 처리 기한 (언제까지 발급되어야 하나요?) *</span>
                    </label>
                    <span className="text-[10px] font-bold text-amber-700">필수 선택</span>
                  </div>
                  <CustomDatePicker
                    value={form.desiredDate}
                    minDate={todayYmd}
                    onChange={(ymd) => setForm({ ...form, desiredDate: ymd })}
                    placeholder="희망 완료 날짜를 선택해 주세요"
                  />
                </div>

                <div className="p-3.5 rounded-xl bg-slate-200/90">
                  <label className="block text-[11px] font-extrabold text-slate-700 mb-1">본사 전달 메모 (선택)</label>
                  <input
                    type="text"
                    placeholder="추가 요청사항이 있으면 입력해 주세요."
                    value={form.memo}
                    onChange={(e) => setForm({ ...form, memo: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl text-slate-900 font-semibold placeholder:text-slate-400 placeholder:font-normal shadow-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/25"
                  />
                </div>

                <div className="pt-1 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={closeRequestModal}
                    className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-200 cursor-pointer"
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    {submitting
                      ? '처리 중...'
                      : editingReq
                      ? '수정본 재접수하기'
                      : '본사에 서류 접수하기'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
      {/* [모달 2] MASTER 문서 파일 등록 및 처리 완료 모달 */}
      {selectedReq && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh]">
            <div className="bg-[#0B1E3B] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <h4 className="text-sm font-extrabold flex items-center gap-2">
                <UploadCloud className="w-4 h-4 text-blue-400" />
                {selectedReq.docType === DOC_CATEGORIES[0]
                  ? '증명서 파일 등록 및 발급 처리'
                  : '피부양자 등재 검토 및 완료 처리'}
              </h4>
              <button
                type="button"
                onClick={() => setSelectedReq(null)}
                className="text-blue-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

              <form onSubmit={handleMasterIssue} className="custom-scrollbar p-5 space-y-4 overflow-y-auto">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
                <p className="font-extrabold text-[#0B1E3B] text-sm">
                  [{selectedReq.docType}] {selectedReq.targetName} ({selectedReq.targetEmpNo})
                </p>
                <p className="text-slate-600">
                  사업장/부서: {selectedReq.branch} · {selectedReq.department}
                </p>

                {selectedReq.docType === DOC_CATEGORIES[0] ? (
                  <>
                    <p className="text-slate-600">
                      용도/수량: {selectedReq.purpose} ({selectedReq.quantity || 1}부)
                    </p>
                    {selectedReq.needWithholding && (
                      <p className="font-extrabold text-blue-700 bg-blue-100/70 px-2.5 py-1.5 rounded-lg mt-1">
                        📌 원천징수영수증 동시 발급 요청: {selectedReq.withholdingYear}년 ({selectedReq.withholdingQty}부)
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <p className="text-slate-700">
                      등재 대상: <strong>{selectedReq.dependentName}</strong> ({selectedReq.dependentRelation})
                    </p>
                    <p className="text-slate-700 font-mono">
                      주민등록번호: {selectedReq.dependentRrn}
                    </p>
                  </>
                )}
              </div>

              {/* 파일 선택 영역 */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {selectedReq.docType === DOC_CATEGORIES[0]
                    ? '발급 문서 파일 첨부 (재직증명서·원천징수영수증 동시 선택 가능) *'
                    : '처리 확인서 파일 첨부 (선택사항)'}
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={DOC_FILE_ACCEPT}
                  multiple
                  onChange={handleFileSelect}
                  className="hidden"
                />
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-blue-200 hover:border-blue-500 bg-blue-50/40 rounded-xl p-4 text-center cursor-pointer transition"
                >
                  <Paperclip className="w-5 h-5 text-blue-600 mx-auto mb-1" />
                  <p className="text-xs font-bold text-slate-700">
                    클릭하여 문서(PDF·엑셀·한글 등) 또는 이미지 추가
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    여러 개의 파일을 한 번에 선택하거나 추가할 수 있습니다 (파일당 20MB 이하)
                  </p>
                </div>

                {selectedFiles.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {selectedFiles.map((f, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between gap-2 min-w-0 bg-slate-100 px-3 py-1.5 rounded-lg text-xs"
                      >
                        <span title={f.name} className="font-bold text-blue-700 truncate min-w-0 flex-1">
                          {f.name}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedFiles((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  사업장 전달 코멘트 (선택)
                </label>
                <input
                  type="text"
                  placeholder="예: 직인 날인본 첨부합니다 / 공단 신고 완료되었습니다."
                  value={masterComment}
                  onChange={(e) => setMasterComment(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="pt-1 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedReq(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={
                    uploading ||
                    (selectedReq.docType === DOC_CATEGORIES[0] && selectedFiles.length === 0)
                  }
                  className="px-4 py-2 rounded-xl bg-[#0B1E3B] hover:bg-[#15325E] text-white text-xs font-bold shadow-sm cursor-pointer disabled:opacity-40"
                >
                  {uploading ? '처리 중...' : '처리 완료 및 회신'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* [모달 3] 항목 클릭 시 열리는 보안 상세 정보 열람 모달 (무테두리 · 고대비 통일) */}
      {detailReq && (isMaster || !detailReq.isDiscarded) && (
        <div
          onClick={() => {
            setDetailReq(null);
            setRevealedRrnId(null);
          }}
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#0B1E3B] w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
          >
            {/* 모달 상단 헤더 */}
            <div className="bg-[#0B1E3B] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <FileText className="w-4 h-4 text-blue-400" />
                <h4 className="text-sm font-extrabold tracking-tight">
                  신청 상세 정보 보안 열람
                </h4>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDetailReq(null);
                  setRevealedRrnId(null);
                }}
                className="text-blue-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 모달 본문 (고대비 슬레이트 베이스) */}
            <div className="custom-scrollbar flex-1 bg-slate-100 p-5 space-y-4 overflow-y-auto text-xs">
              {/* 상단 상태 & 문서 요약 카드 */}
              <div className="p-3.5 rounded-xl bg-white border border-slate-300 shadow-sm flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2.5 py-1 rounded-lg bg-slate-200 text-[#0B1E3B] font-extrabold">
                    {detailReq.branch}
                  </span>
                  <span
                    className={`px-2.5 py-1 rounded-lg text-white font-extrabold ${
                      detailReq.docType === DOC_CATEGORIES[0]
                        ? 'bg-[#0B1E3B]'
                        : 'bg-[#1E40AF]'
                    }`}
                  >
                    {detailReq.docType}
                  </span>
                </div>
                <span className="text-[11px] text-slate-500 font-bold">
                  {formatDate(detailReq.createdAtClient)} 접수 · 담당 {detailReq.requesterName}
                </span>
              </div>

              {/* 희망 처리 기한 표시 (평소 블루 톤온톤 · 지연 시 핑크 경고) */}
              {detailReq.desiredDate &&
                (() => {
                  const dInfo = getDesiredDateInfo(detailReq.desiredDate, detailReq.status);
                  const isOverdue = dInfo?.tone === 'overdue';
                  return (
                    <div
                      className={`p-3.5 rounded-xl border flex items-center justify-between gap-2 ${
                        isOverdue
                          ? 'bg-rose-50 border-rose-300'
                          : 'bg-[#DBEAFE]/70 border-[#93C5FD]'
                      }`}
                    >
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-extrabold ${
                          isOverdue ? 'text-rose-950' : 'text-[#0B1E3B]'
                        }`}
                      >
                        <CalendarClock
                          className={`w-4 h-4 ${
                            isOverdue ? 'text-rose-600' : 'text-[#1D4ED8]'
                          }`}
                        />
                        희망 처리 기한 : {detailReq.desiredDate} 까지
                      </span>
                      {dInfo && (
                        <span
                          className={`px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold ${
                            isOverdue
                              ? 'bg-rose-600 text-white'
                              : dInfo.tone === 'today'
                              ? 'bg-[#1D4ED8] text-white'
                              : 'bg-[#2563EB] text-white'
                          }`}
                        >
                          {dInfo.label}
                        </span>
                      )}
                    </div>
                  );
                })()}

              {/* 공통: 대상 임직원 인적사항 (진한 슬레이트 컨테이너 + 화이트 필드 박스) */}
              <div className="p-4 rounded-xl bg-slate-200/90 space-y-3">
                <p className="text-xs font-extrabold text-[#0B1E3B]">
                  대상 임직원 인적사항
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="bg-white border border-slate-300 rounded-xl px-3 py-2 shadow-sm">
                    <span className="block text-[10px] font-bold text-slate-500 mb-0.5">
                      이름
                    </span>
                    <strong className="text-xs font-extrabold text-slate-900">
                      {detailReq.targetName}
                    </strong>
                  </div>
                  <div className="bg-white border border-slate-300 rounded-xl px-3 py-2 shadow-sm">
                    <span className="block text-[10px] font-bold text-slate-500 mb-0.5">
                      사번
                    </span>
                    <strong className="text-xs font-extrabold text-slate-900">
                      {detailReq.targetEmpNo || '-'}
                    </strong>
                  </div>
                  <div className="bg-white border border-slate-300 rounded-xl px-3 py-2 shadow-sm">
                    <span className="block text-[10px] font-bold text-slate-500 mb-0.5">
                      부서
                    </span>
                    <strong className="text-xs font-extrabold text-slate-900">
                      {detailReq.department || '-'}
                    </strong>
                  </div>
                  <div className="bg-white border border-slate-300 rounded-xl px-3 py-2 shadow-sm">
                    <span className="block text-[10px] font-bold text-slate-500 mb-0.5">
                      입사일자
                    </span>
                    <strong className="text-xs font-extrabold text-slate-900">
                      {detailReq.joinDate || '-'}
                    </strong>
                  </div>

                  {detailReq.docType === DOC_CATEGORIES[0] && (
                    <>
                      <div className="bg-white border border-slate-300 rounded-xl px-3 py-2 shadow-sm">
                        <span className="block text-[10px] font-bold text-slate-500 mb-0.5">
                          직위
                        </span>
                        <strong className="text-xs font-extrabold text-slate-900">
                          {detailReq.position || '-'}
                        </strong>
                      </div>
                      <div className="bg-white border border-slate-300 rounded-xl px-3 py-2 shadow-sm">
                        <span className="block text-[10px] font-bold text-slate-500 mb-0.5">
                          생년월일
                        </span>
                        <strong className="text-xs font-extrabold text-slate-900">
                          {detailReq.birthDate || '-'}
                        </strong>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* 서류별 세부 신청 내역 */}
              {detailReq.docType === DOC_CATEGORIES[0] ? (
                <div className="p-4 rounded-xl bg-blue-100/85 border border-blue-200 space-y-3">
                  <p className="text-xs font-extrabold text-[#0B1E3B]">
                    발급 상세 정보
                  </p>
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="col-span-2 bg-white border border-slate-300 rounded-xl px-3 py-2 shadow-sm">
                      <span className="block text-[10px] font-bold text-slate-500 mb-0.5">
                        사용 용도
                      </span>
                      <strong className="text-xs font-extrabold text-slate-900">
                        {detailReq.purpose}
                      </strong>
                    </div>
                    <div className="bg-white border border-slate-300 rounded-xl px-3 py-2 shadow-sm">
                      <span className="block text-[10px] font-bold text-slate-500 mb-0.5">
                        신청 수량
                      </span>
                      <strong className="text-xs font-extrabold text-slate-900">
                        {detailReq.quantity || 1}부
                      </strong>
                    </div>
                  </div>

                  <div className="bg-white border border-blue-300 rounded-xl px-3.5 py-2.5 shadow-sm flex items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold text-slate-600">
                      원천징수영수증 동시 발급
                    </span>
                    {detailReq.needWithholding ? (
                      <strong className="text-xs font-extrabold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg border border-blue-200">
                        신청함 ({detailReq.withholdingYear}년 · {detailReq.withholdingQty}부)
                      </strong>
                    ) : (
                      <span className="text-xs font-bold text-slate-400">미신청</span>
                    )}
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-indigo-100/85 border border-indigo-200 space-y-3">
                  <p className="text-xs font-extrabold text-[#0B1E3B]">
                    피부양자 등재 대상자 정보
                  </p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="bg-white border border-slate-300 rounded-xl px-3 py-2 shadow-sm">
                      <span className="block text-[10px] font-bold text-slate-500 mb-0.5">
                        추가 피부양자 이름
                      </span>
                      <strong className="text-xs font-extrabold text-slate-900">
                        {detailReq.dependentName}
                      </strong>
                    </div>
                    <div className="bg-white border border-slate-300 rounded-xl px-3 py-2 shadow-sm">
                      <span className="block text-[10px] font-bold text-slate-500 mb-0.5">
                        임직원과의 관계
                      </span>
                      <strong className="text-xs font-extrabold text-slate-900">
                        {detailReq.dependentRelation}
                      </strong>
                    </div>
                  </div>

                  {/* 주민등록번호 보안 마스킹 박스 */}
                  <div className="bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 shadow-sm flex items-center justify-between gap-2">
                    <div>
                      <span className="block text-[10px] font-bold text-slate-500 mb-0.5">
                        피부양자 주민등록번호
                      </span>
                      <span className="font-mono text-xs font-extrabold text-slate-900">
                        {revealedRrnId === detailReq.id
                          ? detailReq.dependentRrn
                          : '보안 마스킹 처리됨 (우측 열람 클릭)'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setRevealedRrnId(
                          revealedRrnId === detailReq.id ? null : detailReq.id
                        )
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0B1E3B] hover:bg-blue-700 text-white text-[11px] font-extrabold transition cursor-pointer shrink-0"
                    >
                      {revealedRrnId === detailReq.id ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" /> 숨김
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" /> 번호 열람
                        </>
                      )}
                    </button>
                  </div>

                  {detailReq.evidenceFileDataUrl && (
                    <a
                      href={detailReq.evidenceFileDataUrl}
                      download={
                        detailReq.evidenceFileName ||
                        `${detailReq.dependentName}_가족관계증명서_상세.pdf`
                      }
                      className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold shadow-sm transition"
                    >
                      <Paperclip className="w-4 h-4" />
                      <span>첨부 증빙(가족관계증명서 상세) 다운로드</span>
                    </a>
                  )}
                </div>
              )}

              {/* 전달 메모 · 본사 코멘트 · 인라인 반려 사유 입력 */}
              {(detailReq.memo || detailReq.masterComment || isRejectMode) && (
                <div
                  className={`p-4 rounded-xl border space-y-2.5 transition ${
                    isRejectMode
                      ? 'bg-rose-50 border-rose-300'
                      : 'bg-slate-200/90 border-transparent'
                  }`}
                >
                  {detailReq.memo && (
                    <div className="bg-white border border-slate-300 rounded-xl px-3 py-2 shadow-sm">
                      <span className="block text-[10px] font-bold text-slate-500 mb-0.5">
                        사업장 전달 메모
                      </span>
                      <p className="text-xs font-semibold text-slate-800">{detailReq.memo}</p>
                    </div>
                  )}

                  {isRejectMode && isMaster && detailReq.status === 'PENDING' ? (
                    <div>
                      <label className="block text-[11px] font-extrabold text-rose-700 mb-1">
                        반려 사유 입력 (필수) *
                      </label>
                      <input
                        ref={rejectInputRef}
                        type="text"
                        placeholder="예: 필수 증빙 누락으로 확인 후 재신청 바랍니다."
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-rose-400 ring-2 ring-rose-500/20 focus:border-rose-600 rounded-xl text-slate-900 font-semibold shadow-sm focus:outline-none"
                      />
                    </div>
                  ) : (
                    detailReq.masterComment && (
                      <div className="bg-white border border-blue-300 rounded-xl px-3 py-2 shadow-sm">
                        <span className="block text-[10px] font-bold text-blue-600 mb-0.5">
                          본사 처리 코멘트
                        </span>
                        <p className="text-xs font-extrabold text-[#0B1E3B]">
                          {detailReq.masterComment}
                        </p>
                      </div>
                    )
                  )}
                </div>
              )}

              {/* 발급 완료된 첨부 파일 다운로드 영역 */}
              {detailReq.status === 'COMPLETED' &&
                (detailReq.issuedFiles?.length > 0 || detailReq.fileDataUrl) && (
                  <div className="p-4 rounded-xl bg-blue-100/85 border border-blue-200 space-y-2.5 overflow-hidden">
                    <p className="text-xs font-extrabold text-[#0B1E3B]">
                      발급 완료 문서 다운로드
                    </p>
                    <div className="flex flex-col gap-2 min-w-0">
                      {(detailReq.issuedFiles?.length > 0
                        ? detailReq.issuedFiles
                        : [
                            {
                              name:
                                detailReq.fileName ||
                                `${detailReq.targetName}_${detailReq.docType}.pdf`,
                              url: detailReq.fileDataUrl,
                            },
                          ]
                      ).map((file, idx) => (
                        <a
                          key={idx}
                          href={file.url || file.dataUrl}
                          target="_blank"
                          rel="noreferrer"
                          download={file.name}
                          title={file.name}
                          className="w-full max-w-full min-w-0 flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold shadow-sm transition"
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <Download className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{file.name}</span>
                          </div>
                          <span className="text-[10px] font-bold text-blue-100 shrink-0">
                            받기
                          </span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}
            </div>

            {/* 모달 하단 액션 바 */}
            <div className="px-5 py-3.5 bg-slate-200/95 border-t border-slate-300/80 flex items-center justify-between shrink-0">
              {isMaster && detailReq.status === 'PENDING' ? (
                isRejectMode ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={rejecting || !rejectReason.trim()}
                      onClick={() => handleReject(detailReq)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-sm transition cursor-pointer disabled:opacity-40"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>{rejecting ? '처리 중...' : '반려 확정 전송'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsRejectMode(false);
                        setRejectReason('');
                      }}
                      className="px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-600 text-xs font-bold transition cursor-pointer"
                    >
                      취소
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const target = detailReq;
                        setDetailReq(null);
                        setSelectedReq(target);
                        setSelectedFiles([]);
                        setMasterComment('');
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1E3B] hover:bg-[#15325E] text-white text-xs font-extrabold shadow-sm transition cursor-pointer"
                    >
                      <UploadCloud className="w-3.5 h-3.5 text-blue-400" />
                      <span>
                        {detailReq.docType === DOC_CATEGORIES[0]
                          ? '문서 파일 등록 · 발급하기'
                          : '검토 및 완료 처리하기'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsRejectMode(true);
                        setTimeout(() => rejectInputRef.current?.focus(), 50);
                      }}
                      className="px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-rose-50 hover:text-rose-600 text-slate-700 text-xs font-bold transition cursor-pointer"
                    >
                      반려
                    </button>
                  </div>
                )
              ) : isMaster && detailReq.status === 'COMPLETED' ? (
                <div>
                  {detailReq.isDiscarded ? (
                    <button
                      type="button"
                      onClick={() => handleRestoreDiscard(detailReq)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-blue-50 text-blue-700 text-xs font-bold transition cursor-pointer"
                    >
                      <span>지사 열람 권한 복구</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleDiscard(detailReq)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1E3B] hover:bg-[#1E3A8A] text-sky-200 text-xs font-extrabold shadow-sm transition cursor-pointer"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>보안 폐기 (지사 열람 차단)</span>
                    </button>
                  )}
                </div>
              ) : !isMaster && detailReq.status === 'REJECTED' ? (
                <button
                  type="button"
                  onClick={() => openResubmitModal(detailReq)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-extrabold shadow-sm transition cursor-pointer"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  <span>내용 수정 · 재신청하기</span>
                </button>
              ) : (
                <div />
              )}

              <button
                type="button"
                onClick={() => {
                  setDetailReq(null);
                  setRevealedRrnId(null);
                  setIsRejectMode(false);
                  setRejectReason('');
                }}
                className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* [모달 4] 시스템 팝업 대체용 커스텀 확인 모달 (폐기 · 복구 · 삭제 통합) */}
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
                {confirmModal.type === 'DISCARD' ? (
                  <>
                    <Ban className="w-4 h-4 text-sky-300" />
                    발급 문서 보안 폐기
                  </>
                ) : confirmModal.type === 'RESTORE' ? (
                  <>
                    <ShieldCheck className="w-4 h-4 text-sky-300" />
                    열람 제한(폐기) 해제
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4 text-sky-300" />
                    신청 내역 삭제 확인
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
                  [{confirmModal.target.branch}] {confirmModal.target.targetName} ·{' '}
                  {confirmModal.target.docType}
                </p>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  {confirmModal.type === 'DISCARD'
                    ? '보안 폐기 시 사업장(MEMBER) 계정에서는 상세 열람 및 첨부 파일 다운로드가 즉시 차단됩니다.'
                    : confirmModal.type === 'RESTORE'
                    ? '해당 발급 건의 보안 폐기를 해제하여 사업장 계정의 열람 권한을 복구합니다.'
                    : '이 문서 신청 내역을 완전히 삭제하시겠습니까? 삭제 후에는 복구할 수 없습니다.'}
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
                  {confirmModal.type === 'DISCARD'
                    ? '보안 폐기 실행'
                    : confirmModal.type === 'RESTORE'
                    ? '제한 해제하기'
                    : '삭제하기'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
